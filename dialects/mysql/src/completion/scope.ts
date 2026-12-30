import { findAll } from '../../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../../shared/ast/cst.ts';
import {
	childOfKind,
	findFirst,
	hasMissingToken,
	pathTo,
	rangeOf,
	resolvedRelation,
} from '../../../../shared/completion/index.ts';
import type { StatementChange, StatementNames } from '../../../../shared/knowledge/index.ts';
import {
	isSameName,
	type JoinSides,
	type LocalName,
	type NameRules,
	type Scope,
	type ScopeRelation,
	type SelectAlias,
	type UsingJoin,
} from '../../../../shared/names/index.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { unquote } from '../ast/build/names.ts';
import { findNode, hasPart, nodePartsOf, partsOf } from '../ast/cst.ts';
import { keywords } from '../keywords.ts';

type MutableRelation = { -readonly [K in keyof ScopeRelation]: ScopeRelation[K] };

/** The local variables, the parameters and the labels of a program compare without case on every server. */
const isSameLocalName = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();

/** The nodes that hold a query of their own. A walk over the FROM items does not go into them. */
const queryKinds: ReadonlySet<string> = new Set([
	'select_with_parens',
	'with_clause',
	'expression',
	'json_table_columns',
]);

/** The children of select_no_parens that hold the query itself or its CTEs. The other children are the tail: ORDER BY, LIMIT and INTO. */
const querySideKinds: ReadonlySet<string> = new Set(['select_clause', 'simple_select', 'with_clause']);

/** The value of a name token: a name in backticks or in double quotes loses its quotes, and a string alias is its content. */
function nameOfToken(source: string, token: CstToken): string {
	const text = source.slice(token.start, token.end);
	if (token.tokenClass === 'string') return unquote(token.kind === 'NATIONAL_STRING' ? text.slice(1) : text, true);
	return token.tokenClass === 'quoted_identifier' && text.length >= 2 ? unquote(text, false) : text;
}

/** The table_ref nodes of the FROM items of a from_list, left to right. The ODBC form `{ OJ table }` holds one too. */
function itemsOf(list: CstNode): CstNode[] {
	return nodePartsOf(list, 'from_item').flatMap((item) => nodePartsOf(item, 'table_ref'));
}

/** The words of a join_expression in upper case, such as LEFT, NATURAL or STRAIGHT_JOIN. */
function joinWordsOf(join: CstNode): string[] {
	return partsOf(join)
		.filter((part): part is CstToken => part.type === 'token')
		.map((token) => token.kind);
}

class ScopeReader {
	readonly source: string;
	readonly placeholder: CstToken;
	/** The ancestors of the placeholder from the root. */
	readonly ancestry: readonly CstElement[];
	readonly path: ReadonlySet<CstElement>;
	readonly names: NameRules;
	readonly usingJoins: UsingJoin[] = [];
	/** The CTEs that the query that is being read sees, the innermost WITH clause first. */
	expressions: readonly ScopeRelation[] = [];

	constructor(source: string, placeholder: CstToken, ancestry: readonly CstElement[], names: NameRules) {
		this.source = source;
		this.placeholder = placeholder;
		this.ancestry = ancestry;
		this.path = new Set(ancestry);
		this.names = names;
	}

	isSameName(left: string, right: string): boolean {
		return isSameName(this.names, left, right);
	}

	nameOf(token: CstToken): string {
		return nameOfToken(this.source, token);
	}

	/** The name of a node such as `identifier` or `alias_clause`: its last token, after AS. Undefined when it holds the placeholder or nothing. */
	nameIn(element: CstElement | undefined | null): string | undefined {
		if (element === undefined || element === null) return undefined;
		const tokens = tokensOf(element).filter((token) => !token.isMissing);
		if (tokens.length === 0 || tokens.includes(this.placeholder)) return undefined;
		return this.nameOf(tokens[tokens.length - 1]);
	}

	/** The names of a dotted name such as `qualified_name` or `column_ref`, without the dots. */
	dottedNames(element: CstElement): string[] | undefined {
		const tokens = tokensOf(element).filter((token) => !token.isMissing);
		if (tokens.length === 0 || tokens.includes(this.placeholder)) return undefined;
		return tokens.filter((token) => token.kind !== '.').map((token) => this.nameOf(token));
	}

	/** The names of a name_list_in_parentheses. */
	nameList(node: CstNode | undefined | null): string[] | undefined {
		if (node === undefined || node === null) return undefined;
		const list = findNode(node, 'name_list') ?? node;
		const names: string[] = [];
		for (const item of nodePartsOf(list, 'identifier')) {
			const name = this.nameIn(item);
			if (name !== undefined) names.push(name);
		}
		return names;
	}

	resolved(relation: ScopeRelation): ScopeRelation {
		return resolvedRelation(relation, this.expressions, (left, right) => this.isSameName(left, right));
	}

	/** A table of a FROM item, a target or a definition. `place` is the whole item. */
	table(
		place: CstElement,
		qualifiedName: CstNode | undefined | null,
		aliasNode?: CstNode | null,
	): ScopeRelation | undefined {
		if (qualifiedName === undefined || qualifiedName === null) return undefined;
		const names = this.dottedNames(qualifiedName);
		if (names === undefined || names.length === 0) return undefined;
		const relation: MutableRelation = {
			kind: 'table',
			name: names[names.length - 1],
			...rangeOf(place),
			nameRange: rangeOf(qualifiedName),
		};
		if (names.length >= 2) relation.schema = names[names.length - 2];
		const alias = this.nameIn(aliasNode ?? undefined);
		if (alias !== undefined) relation.alias = alias;
		return relation;
	}

	/** The relations of the FROM items below a from_list, a table_ref or a join_expression, and the USING joins between them. */
	fromItems(root: CstElement, into: ScopeRelation[]): void {
		const pending: CstElement[] = [root];
		while (pending.length > 0) {
			const element = pending.pop() as CstElement;
			if (element.type === 'token' || queryKinds.has(element.kind)) continue;
			if (element.kind === 'table_ref') {
				const relation = this.itemRelation(element);
				if (relation !== null) {
					if (relation !== undefined) into.push(relation);
					continue;
				}
			}
			if (element.kind === 'join_expression') {
				const qualifier = findNode(element, 'join_qual');
				if (qualifier !== null && hasPart(qualifier, 'USING')) {
					this.usingJoins.push({
						...rangeOf(element),
						columns: this.nameList(findNode(qualifier, 'name_list_in_parentheses')) ?? [],
					});
				}
			}
			const children = partsOf(element).filter((child) =>
				child.type === 'node'
				&& (child.kind === 'table_ref' || child.kind === 'join_expression' || child.kind === 'from_list'
					|| child.kind === 'from_item')
			);
			for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]);
		}
	}

	/** The relation of a table_ref that is no join and no list in parentheses: undefined when it gives none, null for a join or a list. */
	itemRelation(item: CstNode): ScopeRelation | undefined | null {
		const parts = partsOf(item);
		const alias = parts.find((part): part is CstNode => part.type === 'node' && part.kind === 'alias_clause');
		const columnList = parts.find((part): part is CstNode =>
			part.type === 'node' && part.kind === 'name_list_in_parentheses'
		);
		const name = parts.find((part): part is CstNode => part.type === 'node' && part.kind === 'qualified_name');
		if (name !== undefined) return this.table(item, name, alias);
		const subquery = parts.find((part): part is CstNode => part.type === 'node' && part.kind === 'select_with_parens');
		if (subquery !== undefined) {
			if (this.path.has(subquery)) return undefined;
			const aliasName = this.nameIn(alias);
			const columns = this.nameList(columnList);
			return {
				kind: 'subquery',
				...rangeOf(item),
				...(columns !== undefined ? { columns } : this.output(subquery)),
				...(aliasName !== undefined ? { alias: aliasName } : {}),
			};
		}
		if (hasPart(item, 'JSON_TABLE')) {
			const aliasName = this.nameIn(alias);
			const columns = findNode(item, 'json_table_columns');
			const names = columns === null ? [] : findAll(columns, 'json_table_column').flatMap((column) => {
				const own = findNode(column, 'identifier');
				const value = this.nameIn(own ?? undefined);
				return value !== undefined ? [value] : [];
			});
			return {
				kind: 'function',
				...rangeOf(item),
				columns: names,
				...(aliasName !== undefined ? { alias: aliasName } : {}),
			};
		}
		return null;
	}

	/**
	 * The relations of a FROM list that the placeholder sees, or undefined when the placeholder is not in the list. `lateral` holds
	 * the FROM items that the list sees before its own.
	 */
	visibleFrom(list: CstNode, lateral: readonly ScopeRelation[] = []): ScopeRelation[] | undefined {
		const items = itemsOf(list);
		const index = items.findIndex((item) => this.path.has(item));
		if (index < 0) return undefined;
		const left = [...lateral];
		for (const item of items.slice(0, index)) this.fromItems(item, left);
		return this.visibleIn(items[index], left);
	}

	/**
	 * The relations that the placeholder sees inside the FROM item that holds it. A derived table sees the items to its left only
	 * with LATERAL, and JSON_TABLE always. The right side of a join also sees its left side, except in a RIGHT join. ON sees the two
	 * sides of its join, and the tables before a join without ON that the servers group with its left side.
	 */
	visibleIn(item: CstNode, lateral: readonly ScopeRelation[]): ScopeRelation[] {
		let current = item;
		let visible = lateral;
		for (;;) {
			const inner = partsOf(current).find((child): child is CstNode => child.type === 'node' && this.path.has(child));
			if (inner === undefined) return [];
			if (current.kind === 'table_ref') {
				if (inner.kind === 'join_expression') current = inner;
				else if (inner.kind === 'select_with_parens') return hasPart(current, 'LATERAL') ? [...visible] : [];
				else if (inner.kind === 'from_list') return this.visibleFrom(inner, visible) ?? [];
				else return [...visible];
				continue;
			}
			if (current.kind !== 'join_expression') return [];
			const [left, right] = nodePartsOf(current, 'table_ref');
			if (inner === left) {
				// The servers read a RIGHT JOIN as a LEFT JOIN with the sides swapped, so a LATERAL derived table on the left sees the right side.
				if (joinWordsOf(current).includes('RIGHT') && right !== undefined) {
					const extended = [...visible];
					this.fromItems(right, extended);
					visible = extended;
				}
				current = inner;
			} else if (inner === right) {
				if (!joinWordsOf(current).includes('RIGHT') && left !== undefined) {
					const extended = [...visible];
					this.fromItems(left, extended);
					visible = extended;
				}
				current = inner;
			} else if (inner.kind === 'join_qual') {
				return this.joinSides(current).flat();
			} else {
				return [];
			}
		}
	}

	/**
	 * The two sides of a join with ON or USING. A join without ON or USING joins the table on its left with the left side of the
	 * join on its right, as the servers group `a JOIN b JOIN c ON x` as `(a JOIN b) JOIN c ON x`.
	 */
	joinSides(join: CstNode): [ScopeRelation[], ScopeRelation[]] {
		const [left, right] = nodePartsOf(join, 'table_ref');
		const leftSide: ScopeRelation[] = [];
		const rightSide: ScopeRelation[] = [];
		if (right !== undefined) this.fromItems(right, rightSide);
		let position = this.ancestry.indexOf(join);
		const before: ScopeRelation[][] = [];
		while (position >= 2) {
			const reference = this.ancestry[position - 1];
			const outer = this.ancestry[position - 2];
			if (
				reference.type !== 'node' || reference.kind !== 'table_ref' || outer.type !== 'node'
				|| outer.kind !== 'join_expression'
			) break;
			const [outerLeft, outerRight] = nodePartsOf(outer, 'table_ref');
			if (
				outerRight !== reference || findNode(outer, 'join_qual') !== null || joinWordsOf(outer).includes('NATURAL')
				|| outerLeft === undefined
			) break;
			const found: ScopeRelation[] = [];
			this.fromItems(outerLeft, found);
			before.unshift(found);
			position -= 2;
		}
		for (const found of before) leftSide.push(...found);
		if (left !== undefined) this.fromItems(left, leftSide);
		return [leftSide, rightSide];
	}

	/** The output columns of a query: the names of its select list, the names of VALUES, and the relations that a star stands for. */
	output(query: CstNode): Pick<ScopeRelation, 'columns' | 'starRelations'> {
		const around = this.expressions;
		const withClause = findFirst(query, 'with_clause', new Set(['simple_select']));
		if (withClause !== undefined) this.readExpressions(expressionsOf(withClause));
		const select = findFirst(query, 'simple_select', new Set(['with_clause']));
		const result = select !== undefined ? this.selectOutput(select) : {};
		this.expressions = around;
		return result;
	}

	selectOutput(select: CstNode): Pick<ScopeRelation, 'columns' | 'starRelations'> {
		const values = findNode(select, 'values_clause');
		if (values !== null) {
			const first = partsOf(values).find((part): part is CstNode => part.type === 'node' && part.kind === 'value_list');
			const count = first === undefined
				? 0
				: nodePartsOf(first, 'expression').length
					+ partsOf(first).filter((part) => part.type === 'token' && part.kind === 'DEFAULT').length;
			return { columns: Array.from({ length: count }, (_, index) => `column_${index}`) };
		}
		const simple = partsOf(select).find((part): part is CstNode =>
			part.type === 'node' && part.kind === 'simple_select'
		);
		if (simple !== undefined) return this.selectOutput(simple);
		const list = findNode(select, 'target_list');
		if (list === null) return {};
		const found: ScopeRelation[] = [];
		this.selectRelations(select, found);
		const sources = found.map((relation) => this.resolved(relation));
		const columns: string[] = [];
		const starRelations: ScopeRelation[] = [];
		if (partsOf(list)[0]?.type === 'token') starRelations.push(...sources);
		for (const target of nodePartsOf(list, 'target_el')) {
			const alias = findNode(target, 'target_alias');
			if (alias !== null) {
				const name = this.nameIn(alias);
				if (name !== undefined) columns.push(name);
				continue;
			}
			if (hasPart(target, '*')) {
				const names = (nodePartsOf(target, 'identifier').map((node) =>
					this.nameIn(node)
				).filter((name) => name !== undefined) as string[]).reverse();
				const source = sources.find((relation) => {
					const label = relation.alias ?? relation.name;
					return label !== undefined && this.isSameName(label, names[0] ?? '')
						&& (names[1] === undefined
							|| (relation.schema !== undefined && this.isSameName(relation.schema, names[1])));
				});
				if (source !== undefined) {
					starRelations.push(source);
				}
				continue;
			}
			const expression = findNode(target, 'expression');
			const reference =
				expression !== null && expression.children.length === 1 && expression.children[0].type === 'node'
					? findNode(expression.children[0] as CstNode, 'column_ref')
					: null;
			if (expression === null || reference === null || (expression.children[0] as CstNode).children.length !== 1) {
				continue;
			}
			const names = this.dottedNames(reference);
			if (names !== undefined) columns.push(names[names.length - 1]);
		}
		return { columns, ...(starRelations.length > 0 ? { starRelations } : {}) };
	}

	/** The relations of the FROM clause of a simple_select. */
	selectRelations(select: CstNode, into: ScopeRelation[]): void {
		const from = findNode(select, 'from_clause');
		const list = from === null ? null : findNode(from, 'from_list');
		if (list !== null) this.fromItems(list, into);
	}

	/** Reads the CTEs in source order. Each one sees the CTEs before it, itself with RECURSIVE, and those around the WITH clause. */
	readExpressions(nodes: readonly CstNode[]): void {
		const outer = this.expressions;
		const own: ScopeRelation[] = [];
		for (const node of nodes) {
			const nameNode = findNode(node, 'identifier');
			const name = this.nameIn(nameNode ?? undefined);
			if (
				nameNode === null || name === undefined
				|| own.some((expression) => this.isSameName(expression.name as string, name))
			) continue;
			const query = findNode(node, 'select_with_parens');
			const columns = this.nameList(findNode(node, 'name_list_in_parentheses'));
			this.expressions = [
				...own,
				...outer.filter((expression) =>
					!own.some((inner) => this.isSameName(inner.name as string, expression.name as string))
				),
			];
			const output = columns !== undefined
				? { columns }
				: query !== null && !this.path.has(query)
				? this.output(query)
				: {};
			own.push({ kind: 'cte', name, ...rangeOf(node), nameRange: rangeOf(nameNode), ...output });
		}
		this.expressions = [
			...own,
			...outer.filter((expression) =>
				!own.some((inner) => this.isSameName(inner.name as string, expression.name as string))
			),
		];
	}

	/**
	 * The relations that a statement node itself names and that the placeholder sees: the FROM items of a query, the tables of
	 * UPDATE and DELETE, the target of INSERT, and the table of a definition.
	 */
	queryRelations(node: CstNode, into: ScopeRelation[]): void {
		switch (node.kind) {
			case 'simple_select': {
				const from = findNode(node, 'from_clause');
				const list = from === null ? null : findNode(from, 'from_list');
				if (list === null) return;
				into.push(...(this.visibleFrom(list) ?? this.allFromItems(list)));
				return;
			}
			case 'update_statement': {
				const list = findNode(node, 'from_list');
				if (list !== null) into.push(...(this.visibleFrom(list) ?? this.allFromItems(list)));
				return;
			}
			case 'delete_rest': {
				const list = findNode(node, 'from_list');
				if (list !== null) {
					into.push(...(this.visibleFrom(list) ?? this.allFromItems(list)));
					return;
				}
				const relation = this.table(node, findNode(node, 'qualified_name'), findNode(node, 'alias_clause'));
				if (relation !== undefined) into.push(relation);
				return;
			}
			case 'insert_statement':
			case 'replace_statement':
				this.insertRelations(node, into);
				return;
			case 'create_table_statement':
			case 'alter_table_statement':
			case 'create_index_statement':
			case 'drop_index_statement': {
				const written = this.writtenTable(node);
				if (written !== undefined) into.push(written);
				return;
			}
			case 'create_trigger':
				into.push(...this.triggerRows(node));
				return;
			case 'error':
				this.errorRelations(node, into);
				return;
		}
	}

	allFromItems(list: CstNode): ScopeRelation[] {
		const found: ScopeRelation[] = [];
		this.fromItems(list, found);
		return found;
	}

	/** The target of INSERT, and in ON DUPLICATE KEY UPDATE the new row under the name of its row alias. */
	insertRelations(node: CstNode, into: ScopeRelation[]): void {
		const target = findNode(node, 'insert_target');
		const relation = target === null ? undefined : this.table(target, findNode(target, 'qualified_name'));
		if (relation === undefined) return;
		const rest = findNode(node, 'insert_rest');
		// A query of INSERT ... SELECT sees its own FROM items only.
		if (
			rest !== null && this.path.has(rest)
			&& nodePartsOf(rest, 'select_statement').some((query) => this.path.has(query))
		) return;
		into.push(relation);
		const assignments = partsOf(node).find((part): part is CstNode =>
			part.type === 'node' && part.kind === 'set_clause_list'
		);
		const alias = rest === null ? null : findFirst(rest, 'row_alias', new Set(['select_statement']));
		if (assignments === undefined || !this.path.has(assignments) || alias === undefined || alias === null) return;
		const name = this.nameIn(findNode(alias, 'identifier'));
		if (name === undefined) return;
		const columns = this.nameList(findNode(alias, 'name_list_in_parentheses'));
		into.push({ ...relation, alias: name, ...(columns !== undefined ? { columns } : {}) });
	}

	/**
	 * The table whose columns a column place of a definition names: the table after REFERENCES for the list after it, else the
	 * table that the statement creates or changes, or the table after ON.
	 */
	writtenTable(node: CstNode): ScopeRelation | undefined {
		if (!this.path.has(node)) return undefined;
		for (const element of this.path) {
			if (element.type !== 'node' || element.kind !== 'references_clause') continue;
			const list = findNode(element, 'key_part_list');
			if (list !== null && this.path.has(list)) return this.table(element, findNode(element, 'qualified_name'));
		}
		const names = nodePartsOf(node, 'qualified_name');
		const name = node.kind === 'create_index_statement' || node.kind === 'drop_index_statement'
			? names[names.length - 1]
			: names[0];
		if (node.kind === 'create_table_statement') {
			const body = findNode(node, 'create_table_body');
			if (body === null || !this.path.has(findNode(body, 'table_element_list') as CstElement)) return undefined;
		}
		return this.table(node, name);
	}

	/** The table of a trigger as NEW and OLD in its body. An INSERT trigger has no OLD row, and a DELETE trigger no NEW row. */
	triggerRows(node: CstNode): ScopeRelation[] {
		const body = findNode(node, 'program_statement');
		const names = nodePartsOf(node, 'qualified_name');
		const table = names.length >= 2 ? this.table(names[1], names[1]) : undefined;
		if (body === null || !this.path.has(body) || table === undefined) return [];
		const event = partsOf(node).find((part): part is CstToken =>
			part.type === 'token' && (part.kind === 'INSERT' || part.kind === 'UPDATE' || part.kind === 'DELETE')
		);
		// NEW and OLD compare without case for every value of lower_case_table_names, so the row takes the spelling of the body.
		const tokens = tokensOf(body);
		const spelling = (word: string): string => {
			const index = tokens.findIndex((token, position) =>
				this.nameOf(token).toUpperCase() === word && tokens[position + 1]?.kind === '.'
			);
			return index < 0 ? word : this.nameOf(tokens[index]);
		};
		const rows: ScopeRelation[] = [];
		if (event?.kind !== 'DELETE') rows.push({ ...table, alias: spelling('NEW') });
		if (event?.kind !== 'INSERT') rows.push({ ...table, alias: spelling('OLD') });
		return rows;
	}

	/** The relations of an error node. The parse stopped without a repair, so the children are the trees of the parse stack. */
	errorRelations(node: CstNode, into: ScopeRelation[]): void {
		const children = node.children;
		const index = children.findIndex((child) => this.path.has(child));
		const fromKinds = new Set(['from_list', 'from_clause', 'table_ref', 'from_item']);
		const isFromPart = (child: CstElement | undefined): child is CstNode =>
			child?.type === 'node' && fromKinds.has(child.kind);
		const onPath = children[index];
		if (isFromPart(onPath)) {
			const before: ScopeRelation[] = [];
			for (const child of children.slice(0, index)) if (isFromPart(child)) this.fromItems(child, before);
			const list = onPath.kind === 'from_clause' ? findNode(onPath, 'from_list') : onPath;
			if (list !== null) {
				into.push(
					...(list.kind === 'from_list'
						? (this.visibleFrom(list, before) ?? [])
						: list.kind === 'table_ref'
						? this.visibleIn(list, before)
						: []),
				);
			}
			return;
		}
		const opening = children[index - 1];
		const start = children[index - 2];
		if (
			onPath !== undefined && opening?.type === 'token' && opening.kind === '(' && start?.type === 'token'
			&& (start.kind === 'FROM' || start.kind === 'JOIN' || start.kind === ',')
		) return;
		for (const child of children) {
			if (child.type !== 'node') continue;
			if (child.kind === 'insert_target') {
				const relation = this.table(child, findNode(child, 'qualified_name'));
				if (relation !== undefined) into.push(relation);
			} else if (
				child.kind === 'qualified_name'
				&& children.some((other) => other.type === 'token' && (other.kind === 'UPDATE' || other.kind === 'FROM'))
			) {
				const relation = this.table(child, child);
				if (relation !== undefined) into.push(relation);
			} else if (isFromPart(child)) {
				this.fromItems(child, into);
			}
		}
	}
}

/** The common_table_expr nodes of a with_clause. */
function expressionsOf(withClause: CstNode): CstNode[] {
	return nodePartsOf(withClause, 'common_table_expr');
}

/**
 * The query whose select-list aliases the placeholder can name. MySQL takes an output name in GROUP BY, HAVING and ORDER BY,
 * also inside an expression, but not in WHERE and not in the select list itself.
 */
function aliasQueryOf(ancestors: readonly CstNode[]): CstNode | undefined {
	for (let index = 1; index < ancestors.length; index++) {
		const node = ancestors[index];
		const child = ancestors[index - 1];
		if (
			node.kind === 'select_with_parens' || node.kind === 'where_clause' || node.kind === 'target_list'
			|| node.kind === 'from_clause'
		) return undefined;
		if (node.kind === 'simple_select') {
			return child.kind === 'group_clause' || child.kind === 'having_clause'
				? node
				: undefined;
		}
		if (node.kind === 'sort_clause') {
			const owner = ancestors.slice(index + 1).find((ancestor) =>
				ancestor.kind === 'select_no_parens' || ancestor.kind === 'simple_select'
				|| ancestor.kind === 'select_with_parens'
			);
			if (owner?.kind !== 'select_no_parens') return undefined;
			const select = findNode(owner, 'select_clause') ?? findNode(owner, 'simple_select');
			return select === null
				? undefined
				: select.kind === 'simple_select'
				? select
				: findFirst(select, 'simple_select', new Set(['select_with_parens']));
		}
	}
	return undefined;
}

function selectAliasesOf(reader: ScopeReader, select: CstNode): SelectAlias[] {
	const list = findNode(select, 'target_list');
	const aliases: SelectAlias[] = [];
	for (const target of list === null ? [] : nodePartsOf(list, 'target_el')) {
		const name = reader.nameIn(findNode(target, 'target_alias') ?? undefined);
		const expression = findNode(target, 'expression');
		// An item after a comma that the recovery inserted is a guess.
		if (name !== undefined && expression !== null && !hasMissingToken(target)) {
			aliases.push({ name, expression: rangeOf(expression) });
		}
	}
	return aliases;
}

/** The kinds of node that a label can start. */
const labeledKinds: ReadonlySet<string> = new Set(['block', 'loop_statement', 'while_statement', 'repeat_statement']);

/**
 * The names of the stored program around the placeholder: the parameters of the routine, the declarations of each enclosing
 * block before the placeholder, and the labels of the enclosing blocks and loops. Undefined outside of a stored program.
 */
function localNamesOf(
	reader: ScopeReader,
	ancestors: readonly CstNode[],
	placeholder: CstToken,
): LocalName[] | undefined {
	// A body without its END is an error node, whose children are the parts on the parse stack.
	const isOpenRoutine = (node: CstNode): boolean =>
		node.kind === 'error' && hasPart(node, 'CREATE') && hasPart(node, 'PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT');
	const routine = ancestors.find((node) =>
		node.kind === 'create_procedure' || node.kind === 'create_function' || node.kind === 'create_trigger'
		|| node.kind === 'create_event' || isOpenRoutine(node)
	);
	if (routine === undefined) return undefined;
	const names: LocalName[] = [];
	const add = (element: CstElement | null | undefined, kind: LocalName['kind']): void => {
		const name = reader.nameIn(element ?? undefined);
		if (name !== undefined && !names.some((known) => known.kind === kind && isSameLocalName(known.name, name))) {
			names.push({ name, kind });
		}
	};
	for (const node of ancestors) {
		const isOpen = node.kind === 'error';
		if (labeledKinds.has(node.kind)) add(findNode(node, 'begin_label')?.children[0], 'label');
		if (isOpen) {
			for (const label of nodePartsOf(node, 'begin_label')) {
				if (label.end <= placeholder.start) add(label.children[0], 'label');
			}
		}
		if (node.kind !== 'block' && !isOpen) continue;
		const content = isOpen ? node : findNode(node, 'block_content');
		const lists = content === null ? [] : nodePartsOf(content, 'declaration_list');
		for (
			const item of [
				...lists.flatMap((list) => nodePartsOf(list, 'terminated_declaration')),
				...(content === null ? [] : nodePartsOf(content, 'terminated_declaration')),
			]
		) {
			if (item.end > placeholder.start) continue;
			const declaration = findNode(item, 'declaration');
			if (declaration === null || hasPart(declaration, 'CONDITION') || hasPart(declaration, 'HANDLER')) continue;
			if (hasPart(declaration, 'CURSOR')) add(findNode(declaration, 'identifier'), 'cursor');
			else {for (const variable of nodePartsOf(findNode(declaration, 'name_list') ?? declaration, 'identifier')) {
					add(variable, 'variable');
				}}
		}
	}
	const bodyKinds = new Set(['routine_tail', 'program_statement']);
	const parameterList = findFirst(routine, 'procedure_parameter_list', bodyKinds)
		?? findFirst(routine, 'function_parameter_list', bodyKinds);
	for (
		const parameter of parameterList === undefined
			? []
			: [...nodePartsOf(parameterList, 'procedure_parameter'), ...nodePartsOf(parameterList, 'function_parameter')]
	) add(findNode(parameter, 'identifier'), 'parameter');
	return names;
}

/** The sides of the join whose whole ON condition is the placeholder. */
function joinSidesOf(reader: ScopeReader, ancestors: readonly CstNode[], placeholder: CstToken): JoinSides | undefined {
	const index = ancestors.findIndex((node) => node.kind === 'join_qual');
	if (index < 0) return undefined;
	const qualifier = ancestors[index];
	const expression = findNode(qualifier, 'expression');
	const tokens = expression === null ? [] : tokensOf(expression);
	if (!hasPart(qualifier, 'ON') || tokens.length !== 1 || tokens[0] !== placeholder) return undefined;
	const join = ancestors[index + 1];
	if (join?.kind !== 'join_expression') return undefined;
	const [left, right] = reader.joinSides(join).map((side) => side.map((relation) => reader.resolved(relation)));
	return left.length > 0 && right.length > 0 ? { left, right } : undefined;
}

/** The sides of the join whose USING list holds the placeholder. */
function usingSidesOf(reader: ScopeReader, ancestors: readonly CstNode[]): JoinSides | undefined {
	const index = ancestors.findIndex((node) => node.kind === 'join_qual');
	const join = ancestors[index + 1];
	if (index < 0 || !hasPart(ancestors[index], 'USING') || join?.kind !== 'join_expression') return undefined;
	const [left, right] = reader.joinSides(join).map((side) => side.map((relation) => reader.resolved(relation)));
	return left.length > 0 && right.length > 0 ? { left, right } : undefined;
}

/**
 * Reads the relations and CTEs that are visible at the placeholder token. The walk goes from the token up through its
 * ancestors, so the innermost query comes first.
 */
export function scopeAt(source: string, root: CstNode, placeholder: CstToken, names: NameRules): Scope {
	const path: CstElement[] = [];
	if (!pathTo(root, placeholder, path)) {
		return { relations: [], commonTableExpressions: [], selectAliases: [], usingJoins: [] };
	}
	const reader = new ScopeReader(source, placeholder, path, names);
	const ancestors = path.slice(0, -1).reverse() as CstNode[];

	for (const ancestor of ancestors.slice().reverse()) {
		const withClause = ancestor.kind === 'with_clause'
			? undefined
			: (childOfKind(ancestor, 'with_clause') ?? childOfKind(ancestor, 'update_statement_optional_with_clause')
				?? childOfKind(ancestor, 'delete_statement_optional_with_clause'));
		const clause = withClause === undefined
			? undefined
			: withClause.kind === 'with_clause'
			? withClause
			: childOfKind(withClause, 'with_clause');
		if (clause === undefined) continue;
		const nodes = expressionsOf(clause);
		const inside = nodes.findIndex((node) => reader.path.has(node));
		reader.readExpressions(inside >= 0 ? nodes.slice(0, hasPart(clause, 'RECURSIVE') ? inside + 1 : inside) : nodes);
	}
	const commonTableExpressions = [...reader.expressions];

	const relations: ScopeRelation[] = [];
	for (let index = 0; index < ancestors.length; index++) {
		const ancestor = ancestors[index];
		const child = index > 0 ? ancestors[index - 1] : placeholder;
		const found: ScopeRelation[] = [];
		reader.queryRelations(ancestor, found);
		// ORDER BY, LIMIT and INTO after a query see its FROM clause.
		if (ancestor.kind === 'select_no_parens' && child.type === 'node' && !querySideKinds.has(child.kind)) {
			const select = findNode(ancestor, 'select_clause') ?? findNode(ancestor, 'simple_select');
			const simple = select === null
				? undefined
				: select.kind === 'simple_select'
				? select
				: findFirst(select, 'simple_select', new Set(['select_with_parens']));
			if (simple !== undefined) reader.queryRelations(simple, found);
		}
		relations.push(...found.map((relation) => reader.resolved(relation)));
	}
	const aliasQuery = aliasQueryOf(ancestors);
	const usingJoins = reader.usingJoins.filter((join) =>
		relations.some((relation) => relation.start >= join.start && relation.end <= join.end)
	);
	const joinSides = joinSidesOf(reader, ancestors, placeholder);
	const usingSides = usingSidesOf(reader, ancestors);
	const localNames = localNamesOf(reader, ancestors, placeholder);
	return {
		relations,
		commonTableExpressions,
		selectAliases: aliasQuery !== undefined ? selectAliasesOf(reader, aliasQuery) : [],
		usingJoins,
		...(joinSides !== undefined ? { joinSides } : {}),
		...(usingSides !== undefined ? { usingSides } : {}),
		...(localNames !== undefined ? { localNames } : {}),
	};
}

/** The text of the type of a column definition, with single spaces. */
function typeTextOf(source: string, definition: CstNode): string | undefined {
	const typeNode = findNode(definition, 'data_type');
	const tokens = typeNode === null ? [] : tokensOf(typeNode).filter((token) => !token.isMissing);
	return tokens.length > 0
		? source.slice(tokens[0].start, tokens[tokens.length - 1].end).replace(/\s+/g, ' ')
		: undefined;
}

/** The words of ALTER TABLE ... DROP that drop something else than a column. */
const droppedObjects: ReadonlySet<string> = new Set([
	'INDEX',
	'KEY',
	'PRIMARY',
	'FOREIGN',
	'CHECK',
	'CONSTRAINT',
	'PARTITION',
	'DEFAULT',
]);

/** The changes of ALTER TABLE, RENAME TABLE, DROP TABLE, DROP VIEW, CREATE VIEW and CREATE DATABASE. */
function changesOf(reader: ScopeReader, root: CstNode): StatementChange[] {
	const changes: StatementChange[] = [];
	const source = reader.source;
	for (const statement of findAll(root, 'alter_table_statement')) {
		const relation = reader.table(statement, findNode(statement, 'qualified_name'));
		if (relation === undefined) continue;
		for (const command of findAll(statement, 'alter_table_command')) {
			const parts = partsOf(command);
			const words = parts.filter((part): part is CstToken => part.type === 'token').map((token) => token.kind);
			const names = nodePartsOf(command, 'identifier').map((node) => reader.nameIn(node));
			const definition = findNode(command, 'column_definition');
			const definedName = definition === null
				? undefined
				: reader.nameIn(findNode(definition, 'identifier') ?? undefined);
			const type = definition === null ? undefined : typeTextOf(source, definition);
			if (words[0] === 'ADD') {
				for (
					const added of definition !== null
						? [definition]
						: nodePartsOf(command, 'table_element').map((element) => findNode(element, 'column_definition')).filter((
							node,
						): node is CstNode => node !== null)
				) {
					const name = reader.nameIn(findNode(added, 'identifier') ?? undefined);
					const addedType = typeTextOf(source, added);
					if (name !== undefined) {
						changes.push({
							kind: 'addColumn',
							relation,
							name,
							...(addedType !== undefined ? { type: addedType } : {}),
						});
					}
				}
			} else if (words[0] === 'DROP' && !droppedObjects.has(words[1] ?? '') && names[0] !== undefined) {
				changes.push({ kind: 'dropColumn', relation, name: names[0] });
			} else if (words[0] === 'CHANGE' && names[0] !== undefined && definedName !== undefined) {
				if (names[0].toLowerCase() !== definedName.toLowerCase()) {
					changes.push({ kind: 'renameColumn', relation, name: names[0], newName: definedName });
				}
				if (type !== undefined) changes.push({ kind: 'setColumnType', relation, name: definedName, type });
			} else if (words[0] === 'MODIFY' && definedName !== undefined && type !== undefined) {
				changes.push({ kind: 'setColumnType', relation, name: definedName, type });
			} else if (words[0] === 'RENAME' && words[1] === 'COLUMN' && names[0] !== undefined && names[1] !== undefined) {
				changes.push({ kind: 'renameColumn', relation, name: names[0], newName: names[1] });
			} else if (words[0] === 'RENAME' && words[1] !== 'INDEX' && words[1] !== 'KEY') {
				const newName = reader.dottedNames(findNode(command, 'qualified_name') ?? command)?.at(-1);
				if (newName !== undefined) changes.push({ kind: 'renameRelation', relation, newName });
			}
		}
	}
	for (const statement of findAll(root, 'rename_table_statement')) {
		const names = nodePartsOf(statement, 'qualified_name');
		for (let index = 0; index + 1 < names.length; index += 2) {
			const relation = reader.table(names[index], names[index]);
			const newName = reader.dottedNames(names[index + 1])?.at(-1);
			if (relation !== undefined && newName !== undefined) changes.push({ kind: 'renameRelation', relation, newName });
		}
	}
	for (const statement of findAll(root, 'drop_object_statement')) {
		const kind = findNode(statement, 'drop_object_kind');
		if (kind === null || !hasPart(kind, 'TABLE', 'TABLES', 'VIEW')) continue;
		for (const name of findAll(statement, 'qualified_name')) {
			const relation = reader.table(name, name);
			if (relation !== undefined) changes.push({ kind: 'dropRelation', relation });
		}
	}
	for (const statement of [...findAll(root, 'create_view_statement'), ...findAll(root, 'alter_view_statement')]) {
		const definition = findNode(statement, 'view_definition');
		const relation = definition === null ? undefined : reader.table(statement, findNode(definition, 'qualified_name'));
		const query = definition === null ? null : findNode(definition, 'select_statement');
		if (relation === undefined || query === null) continue;
		const output = reader.output(query);
		const named = reader.nameList(findNode(definition as CstNode, 'name_list_in_parentheses'));
		changes.push({
			kind: 'defineView',
			relation,
			columns: named ?? output.columns ?? [],
			starRelations: named !== undefined ? [] : (output.starRelations ?? []),
		});
	}
	// The first tokens tell PREPARE, DEALLOCATE PREPARE and SAVEPOINT, and the name follows them.
	const [first, second, third] = tokensOf(root).filter((token) => !token.isMissing).slice(0, 3);
	const nameToken = second?.kind === 'PREPARE' ? third : second;
	const nameOfStatement = nameToken === undefined || nameToken.tokenClass === 'string'
		? undefined
		: reader.nameOf(nameToken);
	if (nameOfStatement !== undefined && first !== undefined) {
		const [firstKind, secondKind] = [first.kind, second?.kind];
		if (firstKind === 'PREPARE') {
			changes.push({ kind: 'addSessionName', category: 'preparedStatement', name: nameOfStatement });
		} else if ((firstKind === 'DEALLOCATE' || firstKind === 'DROP') && secondKind === 'PREPARE') {
			changes.push({ kind: 'removeSessionName', category: 'preparedStatement', name: nameOfStatement });
		} else if (firstKind === 'SAVEPOINT') {
			changes.push({ kind: 'addSessionName', category: 'savepoint', name: nameOfStatement });
		}
	}
	for (const routine of [...findAll(root, 'create_procedure'), ...findAll(root, 'create_function')]) {
		const names = reader.dottedNames(findNode(routine, 'qualified_name') ?? routine);
		const name = names?.at(-1);
		if (names !== undefined && name !== undefined) {
			changes.push({
				kind: 'defineFunction',
				name,
				...(names.length >= 2 ? { schema: names[names.length - 2] } : {}),
				...(routine.kind === 'create_procedure' ? { isProcedure: true } : {}),
			});
		}
	}
	for (const statement of findAll(root, 'create_database_statement')) {
		const name = reader.nameIn(findNode(statement, 'identifier') ?? undefined);
		if (name !== undefined) changes.push({ kind: 'defineSchema', name });
	}
	return changes;
}

/** A reserved keyword is never a relation name without quotes, so a broken statement that gives one has read a keyword. */
const keywordWords: ReadonlySet<string> = new Set([...keywords].map((keyword) => keyword.toLowerCase()));

const relationNodeKinds: ReadonlySet<string> = new Set([
	'simple_select',
	'update_statement',
	'delete_rest',
	'insert_statement',
	'replace_statement',
	'error',
]);

/** Reads the relations and the column references of a whole statement, without a cursor. */
export function readStatementNames(source: string, root: CstNode, names: NameRules): StatementNames {
	// A token that is not in the tree, so that no name counts as the cursor.
	const absent: CstToken = {
		type: 'token',
		kind: 'IDENT',
		tokenClass: 'identifier',
		start: -1,
		end: -1,
		leading: [],
		isMissing: true,
	};
	const reader = new ScopeReader(source, absent, [], names);
	const found: ScopeRelation[] = [];
	const commonTableExpressionNames: string[] = [];
	const targets: { node: CstNode; relations: ScopeRelation[] }[] = [];
	const unqualified: { reference: CstNode; level: readonly ScopeRelation[] }[] = [];
	const outputNames: string[] = [];
	const pending: { element: CstElement; level: readonly ScopeRelation[] }[] = [{ element: root, level: [] }];
	while (pending.length > 0) {
		const { element, level } = pending.pop() as { element: CstElement; level: readonly ScopeRelation[] };
		if (element.type === 'token') continue;
		let own = level;
		if (relationNodeKinds.has(element.kind)) {
			const relations: ScopeRelation[] = [];
			reader.queryRelations(element, relations);
			found.push(...relations);
			if (element.kind !== 'simple_select') targets.push({ node: element, relations });
			own = element.kind === 'error' ? [] : relations;
		}
		if (element.kind === 'common_table_expr') {
			const name = reader.nameIn(findNode(element, 'identifier') ?? undefined);
			if (name !== undefined) commonTableExpressionNames.push(name);
			outputNames.push(...(reader.nameList(findNode(element, 'name_list_in_parentheses')) ?? []));
		}
		if (element.kind === 'target_alias') {
			const name = reader.nameIn(element);
			if (name !== undefined) outputNames.push(name);
		}
		if (element.kind === 'table_ref') {
			outputNames.push(
				...(reader.nameList(
					partsOf(element).find((part): part is CstNode =>
						part.type === 'node' && part.kind === 'name_list_in_parentheses'
					),
				) ?? []),
			);
		}
		if (element.kind === 'column_ref') unqualified.push({ reference: element, level: own });
		if (element.kind === 'select_no_parens') {
			const select = findNode(element, 'select_clause');
			const simple = select !== null && select.children.length === 1 ? findNode(select, 'simple_select') : null;
			const ordered: ScopeRelation[] = [];
			if (simple !== null) reader.queryRelations(simple, ordered);
			for (let index = element.children.length - 1; index >= 0; index--) {
				const child = element.children[index];
				pending.push({
					element: child,
					level: child.type === 'node' && !querySideKinds.has(child.kind) ? ordered : own,
				});
			}
			continue;
		}
		for (let index = element.children.length - 1; index >= 0; index--) {
			pending.push({ element: element.children[index], level: own });
		}
	}

	const isReal = (relation: ScopeRelation): boolean =>
		relation.kind === 'table'
		&& !(relation.schema === undefined && keywordWords.has((relation.name as string).toLowerCase())
			&& relation.name === (relation.name as string).toUpperCase())
		&& !(relation.schema === undefined
			&& commonTableExpressionNames.some((name) => reader.isSameName(name, relation.name as string)));
	const relations = found.filter(isReal);
	const columns: { relation: ScopeRelation; name: string }[] = [];
	// A name in a program body can be a parameter or a variable.
	const bodies = findAll(root, 'program_statement');
	for (const { reference, level } of unqualified) {
		if (bodies.some((body) => body.start <= reference.start && reference.end <= body.end)) continue;
		const names = reader.dottedNames(reference);
		if (
			names === undefined || names.length !== 1 || level.length !== 1 || !isReal(level[0]) || hasMissingToken(reference)
		) continue;
		if (outputNames.some((name) => reader.names.columnKey(name) === reader.names.columnKey(names[0]))) continue;
		columns.push({ relation: level[0], name: names[0] });
	}
	for (const reference of findAll(root, 'column_ref')) {
		const names = reader.dottedNames(reference);
		if (names === undefined || names.length < 2 || names.length > 3 || hasMissingToken(reference)) continue;
		const qualifier = names[names.length - 2];
		const schema = names.length === 3 ? names[0] : undefined;
		const relation = relations.find((candidate) =>
			candidate.alias !== undefined
				? schema === undefined && reader.isSameName(candidate.alias, qualifier)
				: reader.isSameName(candidate.name as string, qualifier)
					&& (schema === undefined || (candidate.schema !== undefined && reader.isSameName(candidate.schema, schema)))
		);
		if (relation !== undefined) columns.push({ relation, name: names[names.length - 1] });
	}
	// The column list of INSERT and the SET targets of UPDATE and of ON DUPLICATE KEY UPDATE belong to the target.
	for (const { node, relations: own } of targets) {
		const target = own.find(isReal);
		if (
			target === undefined
			|| (node.kind !== 'insert_statement' && node.kind !== 'replace_statement' && own.length !== 1)
		) continue;
		const lists = [
			...findAll(node, 'insert_column_list'),
			...findAll(node, 'set_clause').map((clause) => findNode(clause, 'column_ref')).filter((
				reference,
			): reference is CstNode => reference !== null),
		];
		for (const list of lists) {
			for (const reference of list.kind === 'column_ref' ? [list] : findAll(list, 'column_ref')) {
				const names = reader.dottedNames(reference);
				if (names !== undefined && names.length === 1) columns.push({ relation: target, name: names[0] });
			}
		}
	}

	const changes = changesOf(reader, root);
	const create = findAll(root, 'create_table_statement')[0];
	const createdName = create !== undefined ? reader.table(create, findNode(create, 'qualified_name')) : undefined;
	if (create === undefined || createdName === undefined) {
		return { relations, columns, ...(changes.length > 0 ? { changes } : {}) };
	}
	const createdColumns: { name: string; type?: string }[] = [];
	for (const definition of findAll(create, 'column_definition')) {
		const name = reader.nameIn(findNode(definition, 'identifier') ?? undefined);
		if (name === undefined) continue;
		const typeNode = findNode(definition, 'data_type');
		const typeTokens = typeNode === null ? [] : tokensOf(typeNode).filter((token) => !token.isMissing);
		const type = typeTokens.length > 0
			? source.slice(typeTokens[0].start, typeTokens[typeTokens.length - 1].end).replace(/\s+/g, ' ')
			: undefined;
		createdColumns.push(type !== undefined ? { name, type } : { name });
	}
	return { relations, columns, created: { relation: createdName, columns: createdColumns } };
}
