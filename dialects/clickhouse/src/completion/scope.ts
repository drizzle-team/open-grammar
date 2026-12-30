import { tokensOf } from '../../../../shared/ast/cst.ts';
import type { TextRange } from '../../../../shared/ast/node.ts';
import { childOfKind, pathTo, rangeOf, resolvedRelation } from '../../../../shared/completion/index.ts';
import type { StatementNames } from '../../../../shared/knowledge/index.ts';
import {
	isSameName,
	type JoinSides,
	type Scope,
	type ScopeRelation,
	type SelectAlias,
	type UsingJoin,
} from '../../../../shared/names/index.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { unquote } from '../ast/build/names.ts';
import { nameRules } from '../names.ts';

function isNode(element: CstElement | undefined): element is CstNode {
	return element !== undefined && 'children' in element;
}

/** The nodes of the kind below the node, without the nodes inside another query. */
function findOwn(node: CstNode, kind: string, into: CstNode[] = []): CstNode[] {
	for (const child of node.children) {
		if (!isNode(child)) continue;
		if (child.kind === kind) into.push(child);
		else if (child.kind !== 'select_core') findOwn(child, kind, into);
	}
	return into;
}

function firstOwn(node: CstNode, kind: string): CstNode | undefined {
	return findOwn(node, kind)[0];
}

/** The value of a name node: the text, without the quotes of a quoted name. */
function nameText(source: string, node: CstNode): string {
	const tokens = tokensOf(node);
	const text = tokens.map((token) => source.slice(token.start, token.end)).join('');
	return /^[`"]/.test(text) ? unquote(text) : text;
}

function aliasOf(source: string, node: CstNode): string | undefined {
	const alias = firstOwn(node, 'alias');
	const name = alias === undefined ? undefined : (childOfKind(alias, 'name') ?? childOfKind(alias, 'bare_alias'));
	return name === undefined ? undefined : nameText(source, name);
}

/** The parts of a qualified name node. */
function partsOf(source: string, node: CstNode): string[] {
	return findOwn(node, 'name').map((name) => nameText(source, name));
}

/** A select item that is a column without an alias: an operand of names with dots. */
function columnNameOf(source: string, expression: CstNode): string | undefined {
	let current: CstNode = expression;
	while (current.children.length === 1 && isNode(current.children[0])) current = current.children[0];
	if (current.kind === 'name') return nameText(source, current);
	if (
		current.kind !== 'operand'
		|| !current.children.every((child) => (isNode(child) ? child.kind === 'name' : child.kind === '.'))
	) return undefined;
	const names = current.children.filter(isNode);
	return names.length === 0 ? undefined : nameText(source, names[names.length - 1]);
}

/** The output names of a select core and the relations of its stars. */
function outputsOf(
	source: string,
	core: CstNode,
	commonTableExpressions: readonly ScopeRelation[],
): Pick<ScopeRelation, 'columns' | 'starRelations'> {
	const columns: string[] = [];
	let hasStar = false;
	for (const item of findOwn(childOfKind(core, 'select_list') ?? core, 'aliased_expression')) {
		const alias = aliasOf(source, item);
		const expression = childOfKind(item, 'expression');
		if (alias !== undefined) columns.push(alias);
		else if (tokensOf(item).some((token) => token.kind === '*')) hasStar = true;
		else if (expression !== undefined) {
			const name = columnNameOf(source, expression);
			if (name !== undefined) columns.push(name);
		}
	}
	return hasStar
		? { columns, starRelations: fromItemsOf(source, core, commonTableExpressions).map((item) => item.relation) }
		: { columns };
}

/** The first select core of a query in brackets. */
function coreOf(node: CstNode): CstNode | undefined {
	return firstNested(node, 'select_core');
}

function firstNested(node: CstNode, kind: string): CstNode | undefined {
	for (const child of node.children) {
		if (!isNode(child)) continue;
		if (child.kind === kind) return child;
		const found = firstNested(child, kind);
		if (found !== undefined) return found;
	}
	return undefined;
}

/** The relation of a table expression of FROM. */
function relationOf(
	source: string,
	expression: CstNode,
	commonTableExpressions: readonly ScopeRelation[],
): ScopeRelation | undefined {
	const tableSource = childOfKind(expression, 'table_source');
	const inner = tableSource?.children.find(isNode);
	if (inner === undefined) return undefined;
	const alias = aliasOf(source, expression);
	const range = rangeOf(expression);
	const withAlias = alias === undefined ? {} : { alias };
	if (inner.kind === 'qualified_name') {
		const parts = partsOf(source, inner);
		// A name that the recovery inserted has no text.
		if (parts.length === 0 || parts.includes('')) return undefined;
		const relation: ScopeRelation = {
			kind: 'table',
			name: parts[parts.length - 1],
			...(parts.length > 1 ? { schema: parts[0] } : {}),
			...withAlias,
			...range,
			nameRange: rangeOf(inner),
		};
		return resolvedRelation(relation, commonTableExpressions, (left, right) => isSameName(nameRules, left, right));
	}
	if (inner.kind === 'select_with_parens') {
		const core = coreOf(inner);
		return {
			kind: 'subquery',
			...withAlias,
			...range,
			...(core === undefined ? {} : outputsOf(source, core, commonTableExpressions)),
		};
	}
	return { kind: 'function', ...withAlias, ...range };
}

interface FromItem {
	readonly relation: ScopeRelation;
	/** The join, the table expression or the ARRAY JOIN that holds the relation. */
	readonly element: CstNode;
	readonly expression: CstNode;
}

/** The FROM items of a select core in source order. */
function fromItemsOf(source: string, core: CstNode, commonTableExpressions: readonly ScopeRelation[]): FromItem[] {
	const from = firstOwn(core, 'from_clause');
	const tables = from === undefined ? undefined : childOfKind(from, 'tables');
	const items: FromItem[] = [];
	for (const child of tables?.children ?? []) {
		if (!isNode(child)) continue;
		const expression = child.kind === 'table_expression'
			? child
			: child.kind === 'join_clause'
			? childOfKind(child, 'table_expression')
			: undefined;
		const relation = expression === undefined ? undefined : relationOf(source, expression, commonTableExpressions);
		if (expression !== undefined && relation !== undefined) items.push({ relation, element: child, expression });
	}
	return items;
}

function commonTableExpressionsOf(source: string, core: CstNode, outer: readonly ScopeRelation[]): ScopeRelation[] {
	const withClause = firstOwn(core, 'with_clause');
	const result: ScopeRelation[] = [];
	for (const element of withClause === undefined ? [] : findOwn(withClause, 'with_element')) {
		const query = childOfKind(element, 'select_with_parens');
		const nameNode = childOfKind(element, 'expression');
		const name = nameNode === undefined ? undefined : columnNameOf(source, nameNode);
		if (query === undefined || name === undefined) continue;
		const inner = coreOf(query);
		result.push({
			kind: 'cte',
			name,
			...rangeOf(element),
			...(inner === undefined ? {} : outputsOf(source, inner, [...outer, ...result])),
		});
	}
	return result;
}

function contains(range: TextRange, token: CstToken): boolean {
	return range.start <= token.start && token.end <= range.end;
}

/**
 * The relations at the placeholder, by the rules of ClickHouse. The clauses of a query see all its FROM items. ON sees the
 * items up to its own join, and the name of a FROM item the items before it. A subquery in FROM sees none of the items of
 * the query around it, and a subquery in an expression sees them after its own. An alias of the select list counts in every
 * clause outside FROM. A statement without a query, such as INSERT, DELETE or ALTER TABLE, sees its table.
 */
export function scopeAt(source: string, root: CstNode, placeholder: CstToken): Scope {
	const path: CstElement[] = [];
	pathTo(root, placeholder, path);
	const relations: ScopeRelation[] = [];
	const commonTableExpressions: ScopeRelation[] = [];
	const selectAliases: SelectAlias[] = [];
	const usingJoins: UsingJoin[] = [];
	let joinSides: JoinSides | undefined;
	let isRelationBlocked = false;
	let hasQuery = false;
	const cores = path.filter((element): element is CstNode => isNode(element) && element.kind === 'select_core')
		.reverse();
	const outerExpressions: ScopeRelation[] = [];
	for (const core of [...cores].reverse()) {
		outerExpressions.push(...commonTableExpressionsOf(source, core, outerExpressions));
	}
	commonTableExpressions.push(...outerExpressions);
	for (const core of cores) {
		hasQuery = true;
		const items = fromItemsOf(source, core, outerExpressions);
		for (const item of items) {
			if (item.element.kind === 'join_clause' && item.element.children.some((child) => child.kind === 'USING')) {
				const using = findOwn(item.element, 'expression').flatMap((expression) =>
					columnNameOf(source, expression) ?? []
				);
				usingJoins.push({ start: items[0].element.start, end: item.element.end, columns: using });
			}
		}
		const from = firstOwn(core, 'from_clause');
		let visible = items;
		if (from !== undefined && contains(from, placeholder)) {
			const index = items.findIndex((item) => contains(item.element, placeholder));
			const item = items[index];
			if (item !== undefined && contains(item.expression, placeholder)) {
				visible = items.slice(0, index);
				if (
					childOfKind(item.expression, 'table_source')?.children.some((child) =>
						isNode(child) && child.kind === 'select_with_parens' && contains(child, placeholder)
					)
				) visible = [];
			} else if (item !== undefined) {
				visible = items.slice(0, index + 1);
				const tokens = tokensOf(item.element);
				const on = tokens.findIndex((token) => token.kind === 'ON');
				if (on >= 0 && tokens[on + 1] === placeholder) {
					joinSides = { left: items.slice(0, index).map((entry) => entry.relation), right: [item.relation] };
				}
			} else {
				visible = items.filter((entry) => entry.element.end <= placeholder.start);
			}
		} else {
			for (const item of findOwn(childOfKind(core, 'select_list') ?? core, 'aliased_expression')) {
				const alias = aliasOf(source, item);
				const expression = childOfKind(item, 'expression');
				if (alias !== undefined && expression !== undefined && !contains(item, placeholder)) {
					selectAliases.push({ name: alias, expression: rangeOf(expression) });
				}
			}
		}
		if (!isRelationBlocked) relations.push(...visible.map((item) => item.relation));
		// A subquery in FROM sees no relation of the queries around it.
		if (from !== undefined && contains(from, placeholder)) isRelationBlocked = true;
	}
	if (!hasQuery) {
		const statement = path.find((element): element is CstNode =>
			isNode(element) && element.kind.endsWith('_statement') && element.kind !== 'query_statement'
			&& element.kind !== 'non_query_statement'
		);
		const name = statement === undefined ? undefined : firstNested(statement, 'qualified_name');
		const parts = name === undefined ? [] : partsOf(source, name);
		if (name !== undefined && parts.length > 0 && !contains(name, placeholder)) {
			relations.push({
				kind: 'table',
				name: parts[parts.length - 1],
				...(parts.length > 1 ? { schema: parts[0] } : {}),
				...rangeOf(name),
				nameRange: rangeOf(name),
			});
		}
	}
	return {
		relations,
		commonTableExpressions,
		selectAliases,
		usingJoins,
		...(joinSides === undefined ? {} : { joinSides }),
	};
}

/** The tables that the CST of a statement without an AST names, and the columns that it qualifies with one of them. */
export function readStatementNames(source: string, root: CstNode): StatementNames {
	const relations: ScopeRelation[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (!isNode(element)) continue;
		if (element.kind === 'table_expression') {
			const relation = relationOf(source, element, []);
			if (relation?.kind === 'table') relations.push(relation);
		}
		for (const child of element.children) pending.push(child);
	}
	return { relations: relations.sort((left, right) => left.start - right.start), columns: [] };
}
