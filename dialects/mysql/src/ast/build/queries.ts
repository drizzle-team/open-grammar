import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { createImpliedNode, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, findNode, nodeOf, nodePartsOf, partsOf, tokenPartsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type { Expression, LocalVariable, SortItem, UserVariable, WindowDefinition } from '../types/expressions.ts';
import type {
	Alias,
	CommonTableExpression,
	ExportOption,
	FromItem,
	GroupingElement,
	IndexHint,
	Join,
	JsonTableColumn,
	LockingClause,
	SelectInto,
	SelectModifier,
	SelectStatement,
	Target,
	WithClause,
} from '../types/queries.ts';
import {
	aliasOf,
	buildBinaryValue,
	buildExpression,
	buildJsonBehaviors,
	buildSortClause,
	buildUserVariable,
	buildValueList,
	buildWindowSpecification,
} from './expressions.ts';
import { buildStringConstant, encodingNameOf, nameListOf, nameOf, qualifiedNameOf } from './names.ts';
import { buildDataType } from './types.ts';

function isNodePart<K extends string>(part: CstElement | undefined, kind?: K): part is CstNode & { readonly kind: K } {
	return part !== undefined && part.type === 'node' && part.kind === kind;
}

function isTokenPart<K extends string>(part: CstElement | undefined, ...kinds: K[]): part is CstToken & { readonly kind: K } {
	return part !== undefined && part.type === 'token' && (kinds as readonly string[]).includes(part.kind);
}

/** The query of a rule that holds one, through redundant parentheses in a loop. */
function innerQueryNode(node: CstNode): CstNode {
	let current = node;
	for (;;) {
		if (current.kind === 'select_statement' || current.kind === 'select_clause') current = current.children[0] as CstNode;
		else if (current.kind === 'select_with_parens') current = current.children[1] as CstNode;
		else return current;
	}
}

/** A query of `select_statement`, `select_with_parens`, `select_no_parens`, `select_clause` or `simple_select`. */
export function buildSelectStatement(ctx: BuildContext, node: CstNode): SelectStatement {
	const inner = innerQueryNode(node);
	if (inner.kind === 'simple_select') return buildSimpleSelect(ctx, inner);
	if (inner.kind !== 'select_no_parens') throw unexpectedNode(inner);
	const parts = partsOf(inner);
	const body = parts.find((part): part is CstNode => isNodePart(part, 'select_clause') || isNodePart(part, 'simple_select')) as CstNode;
	const query = buildSelectStatement(ctx, body);
	const withNode = findNode(inner, 'with_clause');
	const tailParts = nodePartsOf(inner, 'select_tail_part');
	if (withNode === null && tailParts.length === 0) return query;
	const isParenthesized = body.kind === 'select_clause' && body.children[0].kind === 'select_with_parens';
	return applyTail(ctx, inner, query, withNode === null ? null : buildWithClause(ctx, withNode), tailParts, isParenthesized);
}

/** The query in parentheses of `select_with_parens`. */
export function buildSelectWithParens(ctx: BuildContext, node: CstNode): SelectStatement {
	return buildSelectStatement(ctx, node);
}

interface Tail {
	orderBy: readonly SortItem[];
	limit: Expression | null;
	offset: Expression | null;
	into: SelectInto | null;
	locking: LockingClause[];
}

function readTail(ctx: BuildContext, tailParts: readonly CstNode[]): Tail {
	const tail: Tail = { orderBy: [], limit: null, offset: null, into: null, locking: [] };
	for (const tailPart of tailParts) {
		const part = tailPart.children[0] as CstNode;
		switch (part.kind) {
			case 'sort_clause':
				tail.orderBy = buildSortClause(ctx, part);
				break;
			case 'select_limit':
				Object.assign(tail, buildLimit(ctx, part));
				break;
			case 'select_into':
				tail.into = buildSelectInto(ctx, part);
				break;
			case 'for_locking_item':
				tail.locking.push(buildLocking(ctx, part));
				break;
			default:
				throw unexpectedNode(part);
		}
	}
	return tail;
}

/**
 * The clauses after a query and the WITH before it. They go into the query, as in Postgres, when the query has no
 * parentheses or none of these clauses of its own. INTO after the select list stays when the clauses after it have none.
 * Otherwise the query in parentheses keeps its clauses, which apply first, and a `parenthesizedQuery` holds the outer ones.
 */
function applyTail(ctx: BuildContext, node: CstNode, query: SelectStatement, withClause: WithClause | null, tailParts: readonly CstNode[], isParenthesized: boolean): SelectStatement {
	const tail = readTail(ctx, tailParts);
	const hasTail = tailParts.length > 0;
	const hasOwnTail = query.orderBy.length > 0 || query.limit !== null || query.offset !== null || query.into !== null || query.locking.length > 0;
	if (!isParenthesized || ((!hasTail || !hasOwnTail) && (withClause === null || query.with === null))) {
		return createNodeOf(node, { ...query, ...(hasTail ? { ...tail, into: tail.into ?? query.into } : {}), with: withClause ?? query.with });
	}
	return createNodeOf(node, { kind: 'parenthesizedQuery', query, with: withClause, ...tail });
}

/** `LIMIT n`, `LIMIT offset, n` and `LIMIT n OFFSET offset`. */
export function buildLimit(ctx: BuildContext, node: CstNode): { limit: Expression; offset: Expression | null } {
	const values = nodePartsOf(node, 'limit_value').map((value) => buildLimitValue(ctx, value));
	const isComma = tokenPartsOf(node).some((token) => token.kind === ',');
	return { limit: isComma ? values[1] : values[0], offset: values.length < 2 ? null : isComma ? values[0] : values[1] };
}

function buildLimitValue(ctx: BuildContext, node: CstNode): Expression {
	const part = node.children[0];
	if (part.type === 'node') return createNodeOf(node, { kind: 'localVariable', name: nameOf(ctx, part) });
	if (part.kind === 'PARAM_MARKER') return createNodeOf(node, { kind: 'parameter', number: ctx.parameters.get(part.start) ?? 0 });
	const value = BigInt(textOf(ctx.source, part));
	return Number.isSafeInteger(Number(value)) ? createNodeOf(node, { kind: 'integerLiteral', value: Number(value) }) : createNodeOf(node, { kind: 'numericLiteral', value: value.toString() });
}

export function buildWithClause(ctx: BuildContext, node: CstNode): WithClause {
	const queries = nodePartsOf(node, 'common_table_expr').map((item): CommonTableExpression => {
		const columns = findNode(item, 'name_list_in_parentheses');
		return createNodeOf(item, {
			kind: 'commonTableExpression',
			name: nameOf(ctx, nodeOf(item, 'identifier')),
			columns: columns === null ? [] : nameListOf(ctx, columns),
			query: buildSelectWithParens(ctx, nodeOf(item, 'select_with_parens')),
		});
	});
	return createNodeOf(node, { kind: 'with', isRecursive: tokenPartsOf(node).some((token) => token.kind === 'RECURSIVE'), queries });
}

const modifierNames: Readonly<Record<string, SelectModifier>> = {
	HIGH_PRIORITY: 'highPriority',
	STRAIGHT_JOIN: 'straightJoin',
	SQL_SMALL_RESULT: 'sqlSmallResult',
	SQL_BIG_RESULT: 'sqlBigResult',
	SQL_BUFFER_RESULT: 'sqlBufferResult',
	SQL_NO_CACHE: 'sqlNoCache',
	SQL_CALC_FOUND_ROWS: 'sqlCalcFoundRows',
};

const modifierOrder = Object.values(modifierNames);

/** `simple_select`: a query block, VALUES, TABLE, or a set operation. Set operations nest on the left, so they are a loop. */
function buildSimpleSelect(ctx: BuildContext, node: CstNode): SelectStatement {
	const levels: CstNode[] = [];
	let current = node;
	for (;;) {
		const first = current.children[0];
		if (!isNodePart(first, 'select_clause')) break;
		levels.push(current);
		const left = first.children[0];
		if (!isNodePart(left, 'simple_select')) {
			current = left as CstNode;
			break;
		}
		current = left;
	}
	let result = current.kind === 'simple_select' ? buildQueryBlock(ctx, current) : buildSelectStatement(ctx, current);
	for (let index = levels.length - 1; index >= 0; index--) {
		const level = levels[index];
		const parts = partsOf(level);
		const word = (parts[1] as CstToken).kind;
		result = createNodeOf(level, {
			kind: 'setOperation',
			operator: word === 'UNION' ? 'union' : word === 'INTERSECT' ? 'intersect' : 'except',
			isAll: tokenPartsOf(nodeOf(level, 'set_quantifier')).some((token) => token.kind === 'ALL'),
			left: result,
			right: buildSelectStatement(ctx, parts[parts.length - 1] as CstNode),
			with: null,
			orderBy: [],
			limit: null,
			offset: null,
			into: null,
			locking: [],
		});
	}
	return result;
}

const emptyTail = { with: null, orderBy: [], limit: null, offset: null, into: null, locking: [] } as const;

/** A `simple_select` that is no set operation: SELECT, VALUES or TABLE. */
function buildQueryBlock(ctx: BuildContext, node: CstNode): SelectStatement {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'values_clause')) return createNodeOf(node, { kind: 'values', rows: buildRows(ctx, first), ...emptyTail });
	if (isTokenPart(first, 'TABLE')) {
		// The manual: TABLE t gives the output of SELECT * FROM t.
		const name = nodeOf(node, 'qualified_name');
		const star = createImpliedNode<Expression & { readonly kind: 'allColumns' }>(first, { kind: 'allColumns', qualifier: [] });
		return createNodeOf(node, {
			kind: 'select',
			targets: [createImpliedNode<Target>(first, { kind: 'target', expression: star, alias: null })],
			from: [createNodeOf(name, { kind: 'relation', name: qualifiedNameOf(ctx, name), alias: null, partitions: [], indexHints: [], tableSample: null })],
			where: null,
			groupBy: [],
			having: null,
			windows: [],
			...emptyTail,
			hint: null,
			isDistinct: false,
			modifiers: [],
			hasRollup: false,
			qualify: null,
		});
	}
	const hint = parts.find((part) => isTokenPart(part, 'HINT'));
	const modifierList = findNode(node, 'modifier_list');
	const words = modifierList === null ? [] : tokenPartsOf(modifierList).map((token) => token.kind);
	const into = findNode(nodeOf(node, 'block_into'), 'select_into');
	const where = findNode(nodeOf(node, 'where_clause'), 'expression');
	const having = findNode(nodeOf(node, 'having_clause'), 'expression');
	const qualify = findNode(nodeOf(node, 'qualify_clause'), 'expression');
	const group = nodeOf(node, 'group_clause');
	return createNodeOf(node, {
		kind: 'select',
		targets: buildTargetList(ctx, nodeOf(node, 'target_list')),
		from: buildFromClause(ctx, nodeOf(node, 'from_clause')),
		where: where === null ? null : buildExpression(ctx, where),
		groupBy: nodePartsOf(group, 'group_by_item').map((item) => buildGroupingElement(ctx, item)),
		having: having === null ? null : buildExpression(ctx, having),
		windows: nodePartsOf(nodeOf(node, 'window_clause'), 'window_definition').map((item) => buildWindowDefinition(ctx, item)),
		...emptyTail,
		into: into === null ? null : buildSelectInto(ctx, into),
		hint: hint === undefined ? null : textOf(ctx.source, hint),
		isDistinct: words.includes('DISTINCT') || words.includes('DISTINCTROW'),
		modifiers: modifierOrder.filter((modifier) => words.some((word) => modifierNames[word] === modifier)),
		hasRollup: tokenPartsOf(group).some((token) => token.kind === 'ROLLUP'),
		qualify: qualify === null ? null : buildExpression(ctx, qualify),
	});
}

/** The rows of `VALUES ROW(...), ROW(...)`. A row starts at each ROW. */
function buildRows(ctx: BuildContext, node: CstNode): Expression[][] {
	const rows: Expression[][] = [];
	for (const part of partsOf(node)) {
		if (isTokenPart(part, 'ROW')) rows.push([]);
		else if (isNodePart(part, 'value_list')) rows[rows.length - 1].push(...buildValueList(ctx, part));
	}
	return rows;
}

/** The items of `target_list`. `*` and `t.*` are `allColumns`. */
function buildTargetList(ctx: BuildContext, node: CstNode): Target[] {
	return partsOf(node).flatMap((part): Target[] => {
		if (isTokenPart(part, '*')) return [createNodeOf(part, { kind: 'target', expression: createNodeOf(part, { kind: 'allColumns', qualifier: [] }), alias: null })];
		if (!isNodePart(part, 'target_el')) return [];
		const parts = partsOf(part);
		if (isTokenPart(parts[parts.length - 1], '*')) {
			return [createNodeOf(part, { kind: 'target', expression: createNodeOf(part, { kind: 'allColumns', qualifier: qualifiedNameOf(ctx, part) }), alias: null })];
		}
		const alias = findNode(part, 'target_alias');
		return [createNodeOf(part, { kind: 'target', expression: buildExpression(ctx, parts[0] as CstNode), alias: alias === null ? null : aliasOf(ctx, alias) })];
	});
}

function buildGroupingElement(ctx: BuildContext, node: CstNode): GroupingElement {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'expression')) return buildExpression(ctx, first);
	if (isTokenPart(first, '(')) return createNodeOf(node, { kind: 'emptyGroupingSet' });
	if (isTokenPart(first, 'ROLLUP', 'CUBE')) {
		const items = nodePartsOf(node, 'expression').map((item) => buildExpression(ctx, item));
		return first.kind === 'ROLLUP' ? createNodeOf(node, { kind: 'rollup', items }) : createNodeOf(node, { kind: 'cube', items });
	}
	return createNodeOf(node, { kind: 'groupingSets', items: nodePartsOf(node, 'group_by_item').map((item) => buildGroupingElement(ctx, item)) });
}

function buildWindowDefinition(ctx: BuildContext, node: CstNode): WindowDefinition {
	const parts = partsOf(node);
	return createNodeOf(node, {
		kind: 'windowDefinition',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		specification: buildWindowSpecification(ctx, nodeOf(node, 'window_specification'), parts[2].start, parts[parts.length - 1].end),
	});
}

/** The value of an export option or of a file name: a string, or a hexadecimal or bit value. */
function buildExportValue(ctx: BuildContext, part: CstElement): ExportOption['value'] {
	if (isNodePart(part, 'string_constant')) return buildStringConstant(ctx, part);
	return buildBinaryValue(ctx, part, [part]);
}

const exportOptionNames: Readonly<Record<string, ExportOption['option']>> = {
	TERMINATED: 'terminatedBy',
	ENCLOSED: 'enclosedBy',
	OPTIONALLY: 'optionallyEnclosedBy',
	ESCAPED: 'escapedBy',
	STARTING: 'startingBy',
};

/** The options of FIELDS and LINES in the written order. `COLUMNS` is `FIELDS`. */
export function buildExportOptions(ctx: BuildContext, node: CstNode): ExportOption[] {
	const options: ExportOption[] = [];
	let clause: ExportOption['clause'] = 'fields';
	for (const part of partsOf(node)) {
		if (isTokenPart(part, 'FIELDS', 'COLUMNS')) clause = 'fields';
		else if (isTokenPart(part, 'LINES')) clause = 'lines';
		else if (isNodePart(part, 'export_option')) {
			const parts = partsOf(part);
			options.push(createNodeOf(part, { kind: 'exportOption', clause, option: exportOptionNames[(parts[0] as CstToken).kind], value: buildExportValue(ctx, parts[parts.length - 1]) }));
		}
	}
	return options;
}

/** `INTO OUTFILE`, `INTO DUMPFILE` or `INTO` variables. */
function buildSelectInto(ctx: BuildContext, node: CstNode): SelectInto {
	const parts = partsOf(node);
	const word = parts[1];
	if (isTokenPart(word, 'OUTFILE')) {
		const charset = findNode(node, 'export_charset');
		return createNodeOf(node, {
			kind: 'intoOutfile',
			file: buildStringConstant(ctx, nodeOf(node, 'string_constant')),
			characterSet: charset === null ? null : encodingNameOf(ctx, nodeOf(charset, 'encoding_name')),
			options: buildExportOptions(ctx, node),
		});
	}
	if (isTokenPart(word, 'DUMPFILE')) return createNodeOf(node, { kind: 'intoDumpfile', file: buildStringConstant(ctx, nodeOf(node, 'string_constant')) });
	const variables = parts.slice(1).flatMap((part): (UserVariable | LocalVariable)[] => {
		if (isTokenPart(part, 'USER_VARIABLE')) return [buildUserVariable(ctx, part)];
		if (isNodePart(part, 'identifier')) return [createNodeOf(part, { kind: 'localVariable', name: nameOf(ctx, part) })];
		return [];
	});
	return createNodeOf(node, { kind: 'intoVariables', variables });
}

/** `FOR UPDATE`, `FOR SHARE` and `LOCK IN SHARE MODE`, which is `FOR SHARE`. */
function buildLocking(ctx: BuildContext, node: CstNode): LockingClause {
	const words = tokenPartsOf(node).map((token) => token.kind);
	return createNodeOf(node, {
		kind: 'lockingClause',
		strength: words.includes('UPDATE') ? 'update' : 'share',
		tables: nodePartsOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
		waitPolicy: words.includes('NOWAIT') ? 'noWait' : words.includes('SKIP') ? 'skipLocked' : 'wait',
	});
}

/** FROM. `FROM DUAL` has no items, and the items of a list do not see each other. */
function buildFromClause(ctx: BuildContext, node: CstNode): FromItem[] {
	const list = findNode(node, 'from_list');
	return list === null ? [] : buildFromList(ctx, list);
}

/** The items of `from_list`. The ODBC form `{ OJ table }` adds nothing. */
export function buildFromList(ctx: BuildContext, node: CstNode): FromItem[] {
	return nodePartsOf(node, 'from_item').map((item) => buildTableReference(ctx, nodeOf(item, 'table_ref')));
}

/** A step of a left-deep chain of joins: the join of the CST, the item on its right and its condition. */
interface JoinStep {
	readonly node: CstNode;
	readonly right: FromItem;
}

interface JoinChain {
	readonly base: FromItem;
	readonly steps: JoinStep[];
}

/** The `join_expression` of a `table_ref`, or null. */
function joinOf(node: CstNode): CstNode | null {
	const child = node.children[0];
	return isNodePart(child, 'join_expression') ? child : null;
}

function sidesOf(join: CstNode): [CstNode, CstNode] {
	const sides = nodePartsOf(join, 'table_ref');
	return [sides[0], sides[1]];
}

/** True for an inner join without ON or USING whose right side is a join without parentheses. */
function isRegrouped(join: CstNode): boolean {
	const words = tokenPartsOf(join).map((token) => token.kind);
	const hasCondition = findNode(join, 'join_qual') !== null;
	return !hasCondition && !words.some((word) => word === 'NATURAL' || word === 'LEFT' || word === 'RIGHT') && joinOf(sidesOf(join)[1]) !== null;
}

function pushAll(steps: JoinStep[], more: readonly JoinStep[]): void {
	for (const step of more) steps.push(step);
}

/**
 * The join tree of a `table_ref` as a left-deep chain. One token of lookahead makes the CST group `a JOIN b JOIN c ON x`
 * as `a JOIN (b JOIN c ON x)`. The servers group it as `(a JOIN b) JOIN c ON x`: a join without ON or USING joins the
 * table on its left, so it goes to the first table of the join on its right. A join with ON or USING keeps its right side,
 * as `a JOIN b JOIN c ON x ON y` is `a JOIN (b JOIN c ON x) ON y`, and parentheses keep the join inside them. The chains
 * of both sides can be long, so the walk is a loop on each side.
 */
function chainOf(ctx: BuildContext, node: CstNode): JoinChain {
	const joins: CstNode[] = [];
	let current = node;
	let chain: JoinChain;
	for (;;) {
		const join = joinOf(current);
		if (join === null) {
			chain = { base: buildTableLeaf(ctx, current), steps: [] };
			break;
		}
		if (isRegrouped(join)) {
			chain = regroupedChain(ctx, join);
			break;
		}
		joins.push(join);
		current = sidesOf(join)[0];
	}
	for (let index = joins.length - 1; index >= 0; index--) {
		const join = joins[index];
		chain.steps.push({ node: join, right: buildTableReference(ctx, sidesOf(join)[1]) });
	}
	return chain;
}

function regroupedChain(ctx: BuildContext, first: CstNode): JoinChain {
	const chain = chainOf(ctx, sidesOf(first)[0]);
	let pending = first;
	let current = sidesOf(first)[1];
	for (;;) {
		const join = joinOf(current) as CstNode;
		const isNext = isRegrouped(join);
		const inner = chainOf(ctx, isNext ? sidesOf(join)[0] : current);
		chain.steps.push({ node: pending, right: inner.base });
		pushAll(chain.steps, inner.steps);
		if (!isNext) return chain;
		pending = join;
		current = sidesOf(join)[1];
	}
}

/** The join nodes of a chain, from the left. */
function materialize(ctx: BuildContext, chain: JoinChain): FromItem {
	let result = chain.base;
	for (const { node, right } of chain.steps) {
		const words = tokenPartsOf(node).map((token) => token.kind);
		const qualifier = findNode(node, 'join_qual');
		const on = qualifier === null ? null : findNode(qualifier, 'expression');
		const using = qualifier === null ? null : findNode(qualifier, 'name_list_in_parentheses');
		const fields: Omit<Join, 'start' | 'end' | 'cst'> = {
			kind: 'join',
			joinType: words.includes('LEFT') ? 'left' : words.includes('RIGHT') ? 'right' : 'inner',
			isNatural: words.includes('NATURAL'),
			left: result,
			right,
			on: on === null ? null : buildExpression(ctx, on),
			using: using === null ? [] : nameListOf(ctx, using),
			isStraight: words.includes('STRAIGHT_JOIN'),
		};
		result = createNodeOfAt(node, result.start, qualifier === null ? right.end : qualifier.end, fields);
	}
	return result;
}

/** A `table_ref`: a table, a derived table, JSON_TABLE, a list in parentheses or a join. */
export function buildTableReference(ctx: BuildContext, node: CstNode): FromItem {
	return materialize(ctx, chainOf(ctx, node));
}

export function buildAlias(ctx: BuildContext, node: CstNode | null, columns: CstNode | null = null): Alias | null {
	if (node === null) return null;
	const name = findNode(node, 'identifier') ?? findNode(node, 'alias_keyword');
	return createNodeOfAt(node, node.start, (columns ?? node).end, {
		kind: 'alias',
		name: name === null ? nameOf(ctx, node) : nameOf(ctx, name),
		columns: columns === null ? [] : nameListOf(ctx, columns),
	});
}

function buildIndexHint(ctx: BuildContext, node: CstNode): IndexHint {
	const parts = partsOf(node);
	const words = tokenPartsOf(node).map((token) => token.kind);
	const action = (parts[0] as CstToken).kind;
	const forIndex = words.indexOf('FOR');
	const scopeWord = forIndex < 0 ? null : words[forIndex + 1];
	const close = parts.findIndex((part) => isTokenPart(part, '('));
	return createNodeOf(node, {
		kind: 'indexHint',
		action: action === 'USE' ? 'use' : action === 'IGNORE' ? 'ignore' : 'force',
		scope: scopeWord === null ? null : scopeWord === 'JOIN' ? 'join' : scopeWord === 'ORDER' ? 'orderBy' : 'groupBy',
		indexes: parts.slice(close + 1).flatMap((part) => (isNodePart(part, 'identifier') ? [nameOf(ctx, part)] : isTokenPart(part, 'PRIMARY') ? [textOf(ctx.source, part)] : [])),
	});
}

/** An item of FROM that is no join. */
function buildTableLeaf(ctx: BuildContext, node: CstNode): FromItem {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'qualified_name')) {
		const sample = findNode(node, 'tablesample_clause');
		const partition = parts.findIndex((part) => isTokenPart(part, 'PARTITION'));
		return createNodeOf(node, {
			kind: 'relation',
			name: qualifiedNameOf(ctx, first),
			alias: buildAlias(ctx, findNode(node, 'alias_clause')),
			partitions: partition < 0 ? [] : nameListOf(ctx, parts[partition + 1] as CstNode),
			indexHints: nodePartsOf(node, 'index_hint').map((hint) => buildIndexHint(ctx, hint)),
			tableSample:
				sample === null
					? null
					: createNodeOf(sample, { kind: 'tableSample', method: tokenPartsOf(sample).some((token) => token.kind === 'SYSTEM') ? 'system' : 'bernoulli', percentage: buildExpression(ctx, nodeOf(sample, 'expression')) }),
		});
	}
	if (isNodePart(first, 'select_with_parens') || isTokenPart(first, 'LATERAL')) {
		return createNodeOf(node, {
			kind: 'subquerySource',
			query: buildSelectWithParens(ctx, nodeOf(node, 'select_with_parens')),
			alias: buildAlias(ctx, findNode(node, 'alias_clause'), findNode(node, 'name_list_in_parentheses')),
			isLateral: isTokenPart(first, 'LATERAL'),
		});
	}
	if (isTokenPart(first, 'JSON_TABLE')) {
		return createNodeOf(node, {
			kind: 'jsonTable',
			document: buildExpression(ctx, nodeOf(node, 'expression')),
			path: buildStringConstant(ctx, nodeOf(node, 'string_constant')),
			columns: buildJsonTableColumns(ctx, nodeOf(node, 'json_table_columns')),
			alias: buildAlias(ctx, findNode(node, 'alias_clause')),
		});
	}
	if (isTokenPart(first, '(')) {
		// The manual: a comma is an inner join without a condition, so `(a, b)` is `a JOIN b`.
		const list = nodeOf(node, 'from_list');
		const items = buildFromList(ctx, list);
		let result = items[0];
		for (const item of items.slice(1)) {
			result = createNodeOfAt(list, result.start, item.end, { kind: 'join', joinType: 'inner', isNatural: false, left: result, right: item, on: null, using: [], isStraight: false });
		}
		return result;
	}
	throw unexpectedNode(node);
}

function buildJsonTableColumns(ctx: BuildContext, node: CstNode): JsonTableColumn[] {
	return nodePartsOf(node, 'json_table_column').map((column): JsonTableColumn => {
		const parts = partsOf(column);
		if (isTokenPart(parts[0], 'NESTED')) {
			return createNodeOf(column, { kind: 'jsonTableNestedColumns', path: buildStringConstant(ctx, nodeOf(column, 'string_constant')), columns: buildJsonTableColumns(ctx, nodeOf(column, 'json_table_columns')) });
		}
		const name = nameOf(ctx, nodeOf(column, 'identifier'));
		if (isTokenPart(parts[1], 'FOR')) return createNodeOf(column, { kind: 'ordinalityColumn', name });
		const columnType = nodeOf(column, 'json_column_type');
		const collation = findNode(columnType, 'encoding_name');
		const fields = {
			name,
			type: buildDataType(ctx, nodeOf(columnType, 'data_type')),
			collation: collation === null ? null : encodingNameOf(ctx, collation),
			path: buildStringConstant(ctx, nodeOf(column, 'string_constant')),
			...buildJsonBehaviors(ctx, findNode(column, 'json_on_conditions')),
		};
		if (parts.some((part) => isTokenPart(part, 'EXISTS'))) return createNodeOf(column, { kind: 'jsonTableExistsColumn', ...fields });
		return createNodeOf(column, { kind: 'jsonTableValueColumn', ...fields });
	});
}

