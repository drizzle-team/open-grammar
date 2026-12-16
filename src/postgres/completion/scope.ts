import type { CstElement, CstNode, CstToken } from '../../core/types.ts';
import { keywords } from '../generated/keywords.ts';
import { tokenValue } from '../lexer.ts';
import type { JoinSides, ScopeRelation, SelectAlias, TextRange, UsingJoin } from './types.ts';

/** The relations and CTEs that the statement makes visible at one token. */
export interface Scope {
	readonly relations: ScopeRelation[];
	readonly commonTableExpressions: ScopeRelation[];
	readonly selectAliases: SelectAlias[];
	readonly usingJoins: UsingJoin[];
	readonly joinSides?: JoinSides;
}

/** The path from the root to the token, or false if the token is not in the tree. */
function pathTo(root: CstElement, target: CstToken, path: CstElement[]): boolean {
	// The walk ignores the ranges, because a node can end before a zero-width missing token in it.
	const positions: number[] = [0];
	path.push(root);
	while (path.length > 0) {
		const element = path[path.length - 1];
		if (element === target) return true;
		if (element.type === 'node') {
			const position = positions[positions.length - 1];
			if (position < element.children.length) {
				positions[positions.length - 1] = position + 1;
				path.push(element.children[position]);
				positions.push(0);
				continue;
			}
		}
		path.pop();
		positions.pop();
	}
	return false;
}

/** Puts the children of the node on the stack, so that they come off it in source order. */
function pushChildren(pending: CstElement[], node: CstNode): void {
	for (let index = node.children.length - 1; index >= 0; index--) pending.push(node.children[index]);
}

function childOfKind(node: CstNode, kind: string): CstNode | undefined {
	for (const child of node.children) if (child.type === 'node' && child.kind === kind) return child;
	return undefined;
}

function hasTokenChild(node: CstNode, kind: string): boolean {
	return node.children.some((child) => child.type === 'token' && child.kind === kind);
}

function rangeOf(element: CstElement): TextRange {
	return { start: element.start, end: element.end };
}

type MutableRelation = { -readonly [K in keyof ScopeRelation]: ScopeRelation[K] };

/** The kinds of node that hold FROM items: the items themselves, or a list of them. */
const fromListKinds: ReadonlySet<string> = new Set(['from_clause', 'from_list', 'using_clause']);
/** The tokens before a FROM item. A query in parentheses after one of them is a subquery in FROM. */
const fromItemStarts: ReadonlySet<string> = new Set(['FROM', 'JOIN', ',', 'USING', 'LATERAL_P']);

function tokensOf(root: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') pushChildren(pending, element);
		else if (!element.isMissing) tokens.push(element);
	}
	return tokens;
}

/** The first node of the kind in the subtree, without a look into the subtrees of the stop kinds. */
function findFirst(root: CstElement, kind: string, stopKinds: ReadonlySet<string>): CstNode | undefined {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) return element;
		for (let index = element.children.length - 1; index >= 0; index--) {
			const child = element.children[index];
			if (child.type === 'node' && !stopKinds.has(child.kind)) pending.push(child);
		}
	}
	return undefined;
}

const subqueryKinds: ReadonlySet<string> = new Set(['select_with_parens', 'with_clause']);
/** The children of select_no_parens that hold the query itself or its CTEs. */
const querySideKinds: ReadonlySet<string> = new Set(['select_clause', 'simple_select', 'with_clause']);

class ScopeReader {
	readonly source: string;
	readonly placeholder: CstToken;
	/** The ancestors of the placeholder. A subquery or a function call is not visible inside itself. */
	readonly path: ReadonlySet<CstElement>;
	/** The USING joins that `fromItems` reads. Their names count only for a join whose relations are visible. */
	readonly usingJoins: UsingJoin[] = [];
	/** The CTEs that the query that is being read sees, the innermost WITH clause first. */
	expressions: readonly ScopeRelation[] = [];

	constructor(source: string, placeholder: CstToken, path: ReadonlySet<CstElement>) {
		this.source = source;
		this.placeholder = placeholder;
		this.path = path;
	}

	nameOf(token: CstToken): string {
		return tokenValue(this.source, { ...token, isTrivia: false });
	}

	/** The name of a node such as ColId or name, or undefined if it holds the placeholder or nothing. */
	nameIn(element: CstElement | undefined): string | undefined {
		if (element === undefined) return undefined;
		const tokens = tokensOf(element);
		if (tokens.length === 0 || tokens.includes(this.placeholder)) return undefined;
		return this.nameOf(tokens[0]);
	}

	/** The names of a dotted name, without the dots. */
	dottedNames(element: CstElement): string[] | undefined {
		const tokens = tokensOf(element);
		if (tokens.length === 0 || tokens.includes(this.placeholder)) return undefined;
		return tokens.filter((token) => token.kind !== '.').map((token) => this.nameOf(token));
	}

	/** The names of a name_list or a TableFuncElementList. */
	nameList(node: CstNode | undefined): string[] | undefined {
		if (node === undefined) return undefined;
		const names: string[] = [];
		for (const child of node.children) {
			if (child.type !== 'node') continue;
			const name = this.nameIn(child.kind === 'TableFuncElement' ? child.children[0] : child);
			if (name !== undefined) names.push(name);
		}
		return names;
	}

	/** The alias and the column alias list of an alias clause, func_alias_clause or opt_alias_clause. */
	alias(node: CstNode | undefined): { alias?: string; columns?: string[] } {
		if (node === undefined) return {};
		const clause = childOfKind(node, 'alias_clause') ?? node;
		const alias = this.nameIn(childOfKind(clause, 'ColId'));
		const columns = this.nameList(childOfKind(clause, 'name_list') ?? childOfKind(clause, 'TableFuncElementList'));
		return { ...(alias !== undefined ? { alias } : {}), ...(columns !== undefined ? { columns } : {}) };
	}

	/** The relation as a reference to a CTE, when its name is one of a visible CTE. */
	resolved(relation: ScopeRelation): ScopeRelation {
		if (relation.kind !== 'table' || relation.schema !== undefined) return relation;
		const expression = this.expressions.find((candidate) => candidate.name === relation.name);
		if (expression === undefined) return relation;
		const { columns, starRelations } = expression;
		if (relation.columns !== undefined || columns === undefined) return { ...relation, kind: 'cte' };
		return { ...relation, kind: 'cte', columns, ...(starRelations !== undefined ? { starRelations } : {}) };
	}

	/** Reads the CTEs in source order. Each one sees the CTEs before it and those that are visible around the WITH clause. */
	readExpressions(nodes: readonly CstNode[]): void {
		const outer = this.expressions;
		const own: ScopeRelation[] = [];
		for (const node of nodes) {
			const relation = this.commonTableExpression(node);
			if (relation === undefined || own.some((expression) => expression.name === relation.name)) continue;
			own.push(relation);
			this.expressions = [...own, ...outer.filter((expression) => !own.some((inner) => inner.name === expression.name))];
		}
	}

	/**
	 * The output columns of a query or of a statement with RETURNING: the names that its output list gives,
	 * by an alias or a plain column reference, and the relations that a star stands for.
	 */
	output(query: CstNode): Pick<ScopeRelation, 'columns' | 'starRelations'> {
		const changing = findFirst(query, 'returning_clause', new Set(['with_clause', 'simple_select']));
		const statement = changing !== undefined ? query.children.find((child): child is CstNode => child.type === 'node') : findFirst(query, 'simple_select', new Set(['with_clause']));
		const list = findFirst(changing ?? statement ?? query, 'target_list', subqueryKinds);
		if (statement === undefined || list === undefined) return {};
		const around = this.expressions;
		const withClause = findFirst(query, 'with_clause', new Set(['simple_select', 'select_with_parens']));
		if (withClause !== undefined) this.readExpressions(commonTableExpressionsOf(withClause));
		const found: ScopeRelation[] = [];
		this.queryRelations(statement, found);
		const sources = found.map((relation) => this.resolved(relation));
		this.expressions = around;

		const columns: string[] = [];
		const starRelations: ScopeRelation[] = [];
		for (const target of list.children) {
			if (target.type !== 'node' || target.kind !== 'target_el') continue;
			const label = childOfKind(target, 'ColLabel') ?? childOfKind(target, 'BareColLabel');
			if (label !== undefined) {
				const name = this.nameIn(label);
				if (name !== undefined) columns.push(name);
				continue;
			}
			let expression: CstElement = target.children[0];
			while (expression.type === 'node' && expression.kind !== 'columnref' && expression.children.length === 1) expression = expression.children[0];
			if (expression.type === 'token') {
				if (expression.kind === '*') starRelations.push(...sources);
				continue;
			}
			if (expression.kind !== 'columnref') continue;
			const tokens = tokensOf(expression);
			const last = tokens[tokens.length - 1];
			if (last === undefined || last === this.placeholder) continue;
			if (last.kind === '*') {
				const [qualifier, schema] = tokens.slice(0, -1).filter((token) => token.kind !== '.').map((token) => this.nameOf(token)).reverse();
				const source = sources.find((relation) => (relation.alias ?? relation.name) === qualifier && (schema === undefined || relation.schema === schema));
				if (source !== undefined) starRelations.push(source);
			} else if (last.tokenClass === 'identifier' || last.tokenClass === 'keyword' || last.tokenClass === 'quoted_identifier') {
				columns.push(this.nameOf(last));
			}
		}
		return { columns, ...(starRelations.length > 0 ? { starRelations } : {}) };
	}

	/** The aliases of the select list of a simple_select. */
	selectAliases(select: CstNode): SelectAlias[] {
		const list = findFirst(select, 'target_list', subqueryKinds);
		const aliases: SelectAlias[] = [];
		for (const target of list?.children ?? []) {
			if (target.type !== 'node' || target.kind !== 'target_el') continue;
			const name = this.nameIn(childOfKind(target, 'ColLabel') ?? childOfKind(target, 'BareColLabel'));
			const expression = childOfKind(target, 'a_expr');
			if (name !== undefined && expression !== undefined) aliases.push({ name, expression: rangeOf(expression) });
		}
		return aliases;
	}

	/** A table of a FROM item, a target or a definition. `place` is the whole item. */
	table(place: CstElement, qualifiedName: CstNode | undefined, aliasNode: CstNode | undefined, aliasName?: CstNode): ScopeRelation | undefined {
		if (qualifiedName === undefined) return undefined;
		const names = this.dottedNames(qualifiedName);
		if (names === undefined || names.length === 0) return undefined;
		const relation: MutableRelation = { kind: 'table', name: names[names.length - 1], ...rangeOf(place), nameRange: rangeOf(qualifiedName) };
		if (names.length >= 2) relation.schema = names[names.length - 2];
		const alias = aliasName !== undefined ? { alias: this.nameIn(aliasName) } : this.alias(aliasNode);
		if (alias.alias !== undefined) relation.alias = alias.alias;
		if ('columns' in alias && alias.columns !== undefined) relation.columns = alias.columns;
		return relation;
	}

	/** Collects the relations of a FROM list, a table_ref or a joined_table. */
	fromItems(root: CstElement, into: ScopeRelation[]): void {
		const pending: CstElement[] = [root];
		while (pending.length > 0) {
			const element = pending.pop() as CstElement;
			if (element.type === 'token') continue;
			let children: readonly CstElement[] = element.children;
			switch (element.kind) {
				case 'table_ref': {
					const relationExpression = childOfKind(element, 'relation_expr');
					if (relationExpression !== undefined) {
						const relation = this.table(element, findFirst(relationExpression, 'qualified_name', subqueryKinds), childOfKind(element, 'opt_alias_clause'));
						if (relation !== undefined) into.push(relation);
						continue;
					}
					const subquery = childOfKind(element, 'select_with_parens');
					if (subquery !== undefined && this.path.has(subquery)) continue;
					if (subquery !== undefined) {
						const alias = this.alias(childOfKind(element, 'opt_alias_clause'));
						into.push({ kind: 'subquery', ...rangeOf(element), ...(alias.columns === undefined ? this.output(subquery) : {}), ...alias });
						continue;
					}
					const functionNode = childOfKind(element, 'func_table') ?? childOfKind(element, 'xmltable') ?? childOfKind(element, 'json_table');
					if (functionNode !== undefined) {
						if (this.path.has(functionNode)) continue;
						const alias = this.alias(childOfKind(element, 'func_alias_clause') ?? childOfKind(element, 'opt_alias_clause'));
						into.push({ kind: 'function', ...rangeOf(element), ...alias });
						continue;
					}
					children = element.children.filter((child) => child.type === 'node' && child.kind === 'joined_table');
					break;
				}
				case 'joined_table': {
					const qualifier = childOfKind(element, 'join_qual');
					if (qualifier !== undefined && hasTokenChild(qualifier, 'USING')) this.usingJoins.push({ ...rangeOf(element), columns: this.nameList(childOfKind(qualifier, 'name_list')) ?? [] });
					children = element.children.filter((child) => child.type === 'node' && (child.kind === 'table_ref' || child.kind === 'joined_table'));
					break;
				}
				case 'select_with_parens':
				case 'with_clause':
				case 'a_expr':
					continue;
			}
			for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]);
		}
	}

	/** The relations of the FROM items of a list, a FROM clause or a USING clause. */
	itemsOf(list: CstNode): CstNode[] {
		const inner = list.kind === 'from_list' ? list : childOfKind(list, 'from_list');
		return (inner?.children ?? []).filter((child): child is CstNode => child.type === 'node' && child.kind === 'table_ref');
	}

	/**
	 * The relations of a FROM list that the placeholder sees, by the rule of Postgres, or undefined when the placeholder is not in the list.
	 * `lateral` holds the FROM items before the list. An error node can hold them as children of its own.
	 */
	visibleFrom(list: CstNode, lateral: readonly ScopeRelation[] = []): ScopeRelation[] | undefined {
		const items = this.itemsOf(list);
		const index = items.findIndex((item) => this.path.has(item));
		if (index < 0) return undefined;
		const left = [...lateral];
		for (const item of items.slice(0, index)) this.fromItems(item, left);
		return this.visibleIn(items[index], left);
	}

	/**
	 * The relations that the placeholder sees inside the FROM item that holds it. A subquery sees the items to its left
	 * only with LATERAL, and a function always. The right side of a join also sees its left side, except in a RIGHT or FULL join.
	 * ON and USING see only the two sides of their join.
	 */
	visibleIn(item: CstNode, lateral: readonly ScopeRelation[]): ScopeRelation[] {
		let current = item;
		let visible = lateral;
		for (;;) {
			const inner = current.children.find((child): child is CstNode => child.type === 'node' && this.path.has(child));
			if (inner === undefined) return [];
			if (current.kind === 'table_ref') {
				if (inner.kind === 'joined_table') current = inner;
				else if (inner.kind === 'select_with_parens') return hasTokenChild(current, 'LATERAL_P') ? [...visible] : [];
				// A function sees the items to its left. So do the name and the alias of a FROM item, for a consumer that relates a new table to them.
				else return [...visible];
				continue;
			}
			if (current.kind !== 'joined_table') return [];
			const [left, right] = current.children.filter((child): child is CstNode => child.type === 'node' && child.kind === 'table_ref');
			if (inner.kind === 'joined_table' || inner === left) {
				current = inner;
			} else if (inner === right) {
				const joinType = childOfKind(current, 'join_type');
				const isOuterRight = joinType !== undefined && (hasTokenChild(joinType, 'RIGHT') || hasTokenChild(joinType, 'FULL'));
				if (!isOuterRight && left !== undefined) {
					const extended = [...visible];
					this.fromItems(left, extended);
					visible = extended;
				}
				current = inner;
			} else if (inner.kind === 'join_qual') {
				const sides: ScopeRelation[] = [];
				for (const side of [left, right]) if (side !== undefined) this.fromItems(side, sides);
				return sides;
			} else {
				return [];
			}
		}
	}

	/**
	 * The relations that a statement node itself names and that the placeholder sees: its FROM clause,
	 * and the target of an UPDATE, DELETE, INSERT or MERGE. Inside a FROM item, only the rule of `visibleIn` applies.
	 */
	queryRelations(node: CstNode, into: ScopeRelation[]): void {
		switch (node.kind) {
			case 'simple_select': {
				const from = childOfKind(node, 'from_clause');
				if (from === undefined) return;
				const visible = this.visibleFrom(from);
				if (visible !== undefined) into.push(...visible);
				else this.fromItems(from, into);
				return;
			}
			case 'UpdateStmt':
			case 'DeleteStmt':
			case 'MergeStmt': {
				const from = childOfKind(node, 'from_clause') ?? childOfKind(node, 'using_clause');
				const source = childOfKind(node, 'table_ref');
				// A FROM item of UPDATE or DELETE, or the source of MERGE, does not see the target.
				const visible = from !== undefined ? this.visibleFrom(from) : source !== undefined && this.path.has(source) ? this.visibleIn(source, []) : undefined;
				if (visible !== undefined) {
					into.push(...visible);
					return;
				}
				this.targetRelation(childOfKind(node, 'relation_expr_opt_alias'), into);
				if (from !== undefined) this.fromItems(from, into);
				if (source !== undefined) this.fromItems(source, into);
				return;
			}
			case 'InsertStmt':
				this.insertTarget(childOfKind(node, 'insert_target'), into);
				return;
			case 'error':
				this.errorRelations(node, into);
				return;
		}
	}

	/** The relations of an error node. The parse stopped without a repair, so the children are the trees of the parse stack. */
	errorRelations(node: CstNode, into: ScopeRelation[]): void {
		const children = node.children;
		const index = children.findIndex((child) => this.path.has(child));
		const isFromPart = (child: CstElement): boolean => child.type === 'node' && (fromListKinds.has(child.kind) || child.kind === 'table_ref');
		const before = (): ScopeRelation[] => {
			const found: ScopeRelation[] = [];
			for (const child of children.slice(0, index)) if (isFromPart(child)) this.fromItems(child, found);
			return found;
		};
		const onPath = children[index];
		if (onPath?.type === 'node' && isFromPart(onPath)) {
			into.push(...(onPath.kind === 'table_ref' ? this.visibleIn(onPath, before()) : (this.visibleFrom(onPath, before()) ?? [])));
			return;
		}
		// An unclosed query in parentheses after the start of a FROM item is a subquery in FROM.
		const opening = children[index - 1];
		const start = children[index - 2];
		if (onPath?.type === 'node' && opening?.type === 'token' && opening.kind === '(' && start?.type === 'token' && fromItemStarts.has(start.kind)) {
			if (start.kind === 'LATERAL_P') into.push(...before());
			return;
		}
		for (const child of children) {
			if (child.type !== 'node') continue;
			if (child.kind === 'relation_expr_opt_alias') this.targetRelation(child, into);
			else if (child.kind === 'insert_target') this.insertTarget(child, into);
			else if (isFromPart(child)) this.fromItems(child, into);
		}
	}

	insertTarget(node: CstNode | undefined, into: ScopeRelation[]): void {
		if (node === undefined) return;
		const relation = this.table(node, childOfKind(node, 'qualified_name'), undefined, childOfKind(node, 'ColId'));
		if (relation !== undefined) into.push(relation);
	}

	targetRelation(node: CstNode | undefined, into: ScopeRelation[]): void {
		if (node === undefined) return;
		const relationExpression = childOfKind(node, 'relation_expr');
		if (relationExpression === undefined) return;
		const relation = this.table(node, findFirst(relationExpression, 'qualified_name', subqueryKinds), undefined, childOfKind(node, 'ColId'));
		if (relation !== undefined) into.push(relation);
	}

	commonTableExpression(node: CstNode): ScopeRelation | undefined {
		const nameNode = childOfKind(node, 'name');
		const name = this.nameIn(nameNode);
		if (nameNode === undefined || name === undefined) return undefined;
		const nameList = childOfKind(node, 'opt_name_list');
		const query = childOfKind(node, 'PreparableStmt');
		const columns = nameList !== undefined ? this.nameList(childOfKind(nameList, 'name_list')) : undefined;
		const output = columns !== undefined ? { columns } : query !== undefined ? this.output(query) : {};
		return { kind: 'cte', name, ...rangeOf(node), nameRange: rangeOf(nameNode), ...output };
	}
}

function withClauseOf(node: CstNode): CstNode | undefined {
	const direct = childOfKind(node, 'with_clause');
	if (direct !== undefined) return direct;
	const optional = childOfKind(node, 'opt_with_clause');
	return optional !== undefined ? childOfKind(optional, 'with_clause') : undefined;
}

function commonTableExpressionsOf(withClause: CstNode): CstNode[] {
	const result: CstNode[] = [];
	const pending = withClause.children.slice().reverse();
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type !== 'node') continue;
		if (element.kind === 'common_table_expr') result.push(element);
		else if (element.kind === 'cte_list') for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
	return result;
}

/**
 * The query whose select-list aliases the placeholder can name. Postgres takes an output name in ORDER BY and GROUP BY,
 * but only as a whole item, not inside an expression. For a set operation, ORDER BY names the output of the first query.
 */
function aliasQueryOf(ancestors: readonly CstNode[], placeholder: CstToken): CstNode | undefined {
	const index = ancestors.findIndex((node) => node.kind === 'sortby' || node.kind === 'group_by_item');
	if (index < 0) return undefined;
	const item = ancestors[index];
	const expression = item.children[0];
	if (expression.type !== 'node' || expression.kind !== 'a_expr' || tokensOf(expression).length !== 1 || !tokensOf(expression).includes(placeholder)) return undefined;
	const listKind = item.kind === 'sortby' ? 'sortby_list' : 'group_by_list';
	let above = index + 1;
	while (ancestors[above]?.kind === listKind) above++;
	const [clause, query] = [ancestors[above], ancestors[above + 1]];
	if (item.kind === 'group_by_item') return clause?.kind === 'group_clause' && query?.kind === 'simple_select' ? query : undefined;
	// Before LIMIT, OFFSET or FOR UPDATE, the grammar puts the sort_clause into an opt_sort_clause.
	const owner = query?.kind === 'opt_sort_clause' ? ancestors[above + 2] : query;
	if (clause?.kind !== 'sort_clause' || owner?.kind !== 'select_no_parens') return undefined;
	const select = childOfKind(owner, 'select_clause');
	return select !== undefined ? findFirst(select, 'simple_select', subqueryKinds) : undefined;
}

/** The sides of the join whose whole ON condition is the placeholder. `visible` holds the relations that the condition sees. */
function joinSidesOf(reader: ScopeReader, ancestors: readonly CstNode[], placeholder: CstToken, visible: readonly ScopeRelation[]): JoinSides | undefined {
	const index = ancestors.findIndex((node) => tokensOf(node).length > 1);
	if (index < 1) return undefined;
	const parent = ancestors[index];
	const position = parent.children.indexOf(ancestors[index - 1]);
	const before = parent.children[position - 1];
	if (before?.type !== 'token' || before.kind !== 'ON' || ancestors[index - 1].children.length === 0) return undefined;
	const join = ancestors[index + 1];
	if (parent.kind !== 'join_qual' || join?.kind !== 'joined_table') return visible.length > 1 ? { left: visible.slice(0, -1), right: visible.slice(-1) } : undefined;
	const [left, right] = join.children
		.filter((child) => child.type === 'node' && child.kind === 'table_ref')
		.map((side) => {
			const relations: ScopeRelation[] = [];
			reader.fromItems(side, relations);
			return relations.map((relation) => reader.resolved(relation));
		});
	return left !== undefined && right !== undefined ? { left, right } : undefined;
}

/**
 * Reads the relations and CTEs that are visible at the placeholder token. The walk goes from the
 * token up through its ancestors, so the innermost query comes first.
 */
export function scopeAt(source: string, root: CstNode, placeholder: CstToken): Scope {
	const path: CstElement[] = [];
	if (!pathTo(root, placeholder, path)) return { relations: [], commonTableExpressions: [], selectAliases: [], usingJoins: [] };
	const onPath = new Set<CstElement>(path);
	const reader = new ScopeReader(source, placeholder, onPath);
	const ancestors = path.slice(0, -1).reverse() as CstNode[];

	for (const ancestor of ancestors.slice().reverse()) {
		const withClause = ancestor.kind === 'error' ? ancestor.children.find((child): child is CstNode => child.type === 'node' && child.kind === 'with_clause') : withClauseOf(ancestor);
		if (withClause === undefined) continue;
		const nodes = commonTableExpressionsOf(withClause);
		let visible = nodes;
		const inside = nodes.findIndex((node) => onPath.has(node));
		if (inside >= 0) visible = nodes.slice(0, hasTokenChild(withClause, 'RECURSIVE') ? inside + 1 : inside);
		reader.readExpressions(visible);
	}
	const commonTableExpressions = [...reader.expressions];

	const relations: ScopeRelation[] = [];
	/** The relations of the innermost query that has any. */
	let innermost: readonly ScopeRelation[] = [];
	for (let index = 0; index < ancestors.length; index++) {
		const ancestor = ancestors[index];
		const child = index > 0 ? ancestors[index - 1] : placeholder;
		const found: ScopeRelation[] = [];
		reader.queryRelations(ancestor, found);
		// ORDER BY, LIMIT and FOR UPDATE follow the query that they apply to, so they see its FROM clause.
		if (ancestor.kind === 'select_no_parens' && child.type === 'node' && !querySideKinds.has(child.kind)) {
			const select = childOfKind(ancestor, 'select_clause');
			const simple = select !== undefined ? findFirst(select, 'simple_select', subqueryKinds) : undefined;
			if (simple !== undefined) reader.queryRelations(simple, found);
		}
		if (relations.length === 0) innermost = found.map((relation) => reader.resolved(relation));
		relations.push(...found.map((relation) => reader.resolved(relation)));
	}
	const aliasQuery = aliasQueryOf(ancestors, placeholder);
	// A join counts when its relations are visible. A join that the reader read for an item that is not visible does not.
	const usingJoins = reader.usingJoins.filter((join) => relations.some((relation) => relation.start >= join.start && relation.end <= join.end));
	const joinSides = joinSidesOf(reader, ancestors, placeholder, innermost);
	return { relations, commonTableExpressions, selectAliases: aliasQuery !== undefined ? reader.selectAliases(aliasQuery) : [], usingJoins, ...(joinSides !== undefined ? { joinSides } : {}) };
}

/** What a statement CST shows about the database, for a statement that has no AST. */
export interface StatementNames {
	/** The real tables that the statement names. CTEs, subqueries and functions are not in the list. */
	readonly relations: readonly ScopeRelation[];
	/** The columns that the statement ties to one of its relations. */
	readonly columns: readonly { readonly relation: ScopeRelation; readonly name: string }[];
	/** The table and its columns, for CREATE TABLE. */
	readonly created?: { readonly relation: ScopeRelation; readonly columns: readonly { readonly name: string; readonly type?: string }[] };
}

/** A reserved keyword is never a relation name without quotes, so a broken statement that gives one has read a keyword. */
const reservedWords: ReadonlySet<string> = new Set(keywords.filter((keyword) => keyword.category === 'reserved').map((keyword) => keyword.name));

/** The node kinds whose FROM clause or target `ScopeReader.queryRelations` reads. */
const relationNodeKinds: ReadonlySet<string> = new Set(['simple_select', 'UpdateStmt', 'DeleteStmt', 'MergeStmt', 'InsertStmt', 'error']);

function hasMissingToken(root: CstElement): boolean {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') pushChildren(pending, element);
		else if (element.isMissing === true) return true;
	}
	return false;
}

function descendantsOfKind(root: CstElement, kind: string): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) found.push(element);
		pushChildren(pending, element);
	}
	return found;
}

/** Reads the relations and the qualified column references of a whole statement, without a cursor. */
export function readStatementNames(source: string, root: CstNode): StatementNames {
	// A token that is not in the tree, so that no name counts as the cursor.
	const absent: CstToken = { type: 'token', kind: 'IDENT', tokenClass: 'identifier', start: -1, end: -1, leading: [], isMissing: true };
	const reader = new ScopeReader(source, absent, new Set());
	const found: ScopeRelation[] = [];
	const commonTableExpressionNames = new Set<string>();
	const targets: { node: CstNode; relations: ScopeRelation[] }[] = [];
	/** The unqualified column references, each with the relations of its own query level. */
	const unqualified: { reference: CstNode; level: readonly ScopeRelation[] }[] = [];
	/** The explicit output names and column alias lists. An unqualified column with one of these names can be one of them. */
	const outputNames = new Set<string>();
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
			// The trees of the parse stack in an error node can come from different query levels.
			own = element.kind === 'error' ? [] : relations;
		}
		// A name in a function body can be a parameter.
		if (element.kind === 'CreateFunctionStmt') own = [];
		if (element.kind === 'common_table_expr') {
			const name = reader.nameIn(childOfKind(element, 'name'));
			if (name !== undefined) commonTableExpressionNames.add(name);
			for (const column of reader.nameList(childOfKind(childOfKind(element, 'opt_name_list') ?? element, 'name_list')) ?? []) outputNames.add(column);
		}
		if (element.kind === 'target_el') {
			const label = reader.nameIn(childOfKind(element, 'ColLabel') ?? childOfKind(element, 'BareColLabel'));
			if (label !== undefined) outputNames.add(label);
		}
		if (element.kind === 'alias_clause') for (const column of reader.nameList(childOfKind(element, 'name_list')) ?? []) outputNames.add(column);
		if (element.kind === 'columnref') unqualified.push({ reference: element, level: own });
		if (element.kind === 'select_no_parens') {
			// ORDER BY, LIMIT and FOR UPDATE follow the query that they apply to, so they belong to its level.
			const select = childOfKind(element, 'select_clause');
			const simple = select !== undefined && select.children.length === 1 ? childOfKind(select, 'simple_select') : undefined;
			const ordered: ScopeRelation[] = [];
			if (simple !== undefined) reader.queryRelations(simple, ordered);
			for (let index = element.children.length - 1; index >= 0; index--) {
				const child = element.children[index];
				pending.push({ element: child, level: child.type === 'node' && !querySideKinds.has(child.kind) ? ordered : own });
			}
			continue;
		}
		for (let index = element.children.length - 1; index >= 0; index--) pending.push({ element: element.children[index], level: own });
	}

	const isReal = (relation: ScopeRelation): boolean =>
		relation.kind === 'table' && !reservedWords.has(relation.name as string) && !(relation.schema === undefined && commonTableExpressionNames.has(relation.name as string));
	const relations = found.filter(isReal);
	const columns: { relation: ScopeRelation; name: string }[] = [];
	// An unqualified column belongs to the relation of its query level when the FROM list holds exactly that one real relation.
	for (const { reference, level } of unqualified) {
		if (level.length !== 1 || !isReal(level[0])) continue;
		const tokens = tokensOf(reference);
		// A repair inserts missing tokens, and the read of such a reference would take a keyword after them as the name.
		if (tokens.length !== 1 || hasMissingToken(reference)) continue;
		const name = reader.nameOf(tokens[0]);
		if (reservedWords.has(name) || outputNames.has(name)) continue;
		columns.push({ relation: level[0], name });
	}
	for (const reference of descendantsOfKind(root, 'columnref')) {
		const names = reader.dottedNames(reference);
		if (names === undefined || names.length < 2 || names.length > 3) continue;
		const qualifier = names[names.length - 2];
		const schema = names.length === 3 ? names[0] : undefined;
		const relation = relations.find((candidate) =>
			candidate.alias !== undefined ? schema === undefined && candidate.alias === qualifier : candidate.name === qualifier && (schema === undefined || candidate.schema === schema),
		);
		if (relation !== undefined) columns.push({ relation, name: names[names.length - 1] });
	}
	// The column list of INSERT and the SET targets of UPDATE belong to the target, the first relation of the statement.
	for (const { node, relations: own } of targets) {
		const target = own.find(isReal);
		if (target === undefined) continue;
		for (const kind of ['insert_column_item', 'set_target']) {
			for (const item of descendantsOfKind(node, kind)) {
				const name = reader.nameIn(childOfKind(item, 'ColId'));
				if (name !== undefined) columns.push({ relation: target, name });
			}
		}
	}

	const create = descendantsOfKind(root, 'CreateStmt')[0];
	const createdName = create !== undefined ? reader.table(create, childOfKind(create, 'qualified_name'), undefined) : undefined;
	if (create === undefined || createdName === undefined) return { relations, columns };
	const createdColumns: { name: string; type?: string }[] = [];
	const elements = childOfKind(create, 'OptTableElementList');
	for (const definition of elements !== undefined ? descendantsOfKind(elements, 'columnDef') : []) {
		const name = reader.nameIn(childOfKind(definition, 'ColId'));
		if (name === undefined) continue;
		const typeNode = childOfKind(definition, 'Typename');
		const typeTokens = typeNode !== undefined ? tokensOf(typeNode) : [];
		const type = typeTokens.length > 0 ? source.slice(typeTokens[0].start, typeTokens[typeTokens.length - 1].end).replace(/\s+/g, ' ') : undefined;
		createdColumns.push(type !== undefined ? { name, type } : { name });
	}
	return { relations, columns, created: { relation: createdName, columns: createdColumns } };
}
