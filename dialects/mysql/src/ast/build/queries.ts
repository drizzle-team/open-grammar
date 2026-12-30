import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { createImpliedNode, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { NodeOfProduction } from '../../../../../shared/ast/typed-cst.ts';
import type { CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	findNode,
	hasPart,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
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

/** A `simple_select` with two queries and an operator between them. */
type SetOperationNode = NodeOfProduction<
	CstNodes['simple_select'],
	| 'select_clause UNION set_quantifier select_clause'
	| 'select_clause INTERSECT set_quantifier select_clause'
	| 'select_clause EXCEPT set_quantifier select_clause'
>;

/** The query of a rule that holds one, through redundant parentheses in a loop. */
function innerQueryNode(
	node: CstNodes['select_statement' | 'simple_select' | 'select_clause' | 'select_with_parens'],
): CstNodes['simple_select' | 'select_no_parens'] {
	let current:
		CstNodes['select_statement' | 'simple_select' | 'select_clause' | 'select_with_parens' | 'select_no_parens'] = node;
	for (;;) {
		if (current.kind === 'select_statement' || current.kind === 'select_clause') current = current.children[0];
		else if (current.kind === 'select_with_parens') current = current.children[1];
		else return current;
	}
}

/** A query of `select_statement`, `select_with_parens`, `select_no_parens`, `select_clause` or `simple_select`. */
export function buildSelectStatement(
	ctx: BuildContext,
	node: CstNodes['select_statement' | 'simple_select' | 'select_clause' | 'select_with_parens'],
): SelectStatement {
	const inner = innerQueryNode(node);
	if (inner.kind === 'simple_select') return buildSimpleSelect(ctx, inner);
	const body = findNode(inner, 'select_clause') ?? nodeOf(inner, 'simple_select');
	const query = buildSelectStatement(ctx, body);
	const withNode = findNode(inner, 'with_clause');
	const tailParts = nodePartsOf(inner, 'select_tail_part');
	if (withNode === null && tailParts.length === 0) return query;
	const isParenthesized = body.kind === 'select_clause' && body.children[0].kind === 'select_with_parens';
	return applyTail(
		ctx,
		inner,
		query,
		withNode === null ? null : buildWithClause(ctx, withNode),
		tailParts,
		isParenthesized,
	);
}

/** The query in parentheses of `select_with_parens`. */
export function buildSelectWithParens(ctx: BuildContext, node: CstNodes['select_with_parens']): SelectStatement {
	return buildSelectStatement(ctx, node);
}

interface Tail {
	orderBy: readonly SortItem[];
	limit: Expression | null;
	offset: Expression | null;
	into: SelectInto | null;
	locking: LockingClause[];
}

function readTail(ctx: BuildContext, tailParts: readonly CstNodes['select_tail_part'][]): Tail {
	const tail: Tail = { orderBy: [], limit: null, offset: null, into: null, locking: [] };
	for (const tailPart of tailParts) {
		const [part] = tailPart.children;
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
		}
	}
	return tail;
}

/**
 * The clauses after a query and the WITH before it. They go into the query, as in Postgres, when the query has no
 * parentheses or none of these clauses of its own. INTO after the select list stays when the clauses after it have none.
 * Otherwise the query in parentheses keeps its clauses, which apply first, and a `parenthesizedQuery` holds the outer ones.
 */
function applyTail(
	ctx: BuildContext,
	node: CstNodes['select_no_parens'],
	query: SelectStatement,
	withClause: WithClause | null,
	tailParts: readonly CstNodes['select_tail_part'][],
	isParenthesized: boolean,
): SelectStatement {
	const tail = readTail(ctx, tailParts);
	const hasTail = tailParts.length > 0;
	const hasOwnTail = query.orderBy.length > 0 || query.limit !== null || query.offset !== null || query.into !== null
		|| query.locking.length > 0;
	if (!isParenthesized || ((!hasTail || !hasOwnTail) && (withClause === null || query.with === null))) {
		return createNodeOf(node, {
			...query,
			...(hasTail ? { ...tail, into: tail.into ?? query.into } : {}),
			with: withClause ?? query.with,
		});
	}
	return createNodeOf(node, { kind: 'parenthesizedQuery', query, with: withClause, ...tail });
}

/** `LIMIT n`, `LIMIT offset, n` and `LIMIT n OFFSET offset`. */
export function buildLimit(
	ctx: BuildContext,
	node: CstNodes['select_limit'],
): { limit: Expression; offset: Expression | null } {
	const values = nodePartsOf(node, 'limit_value').map((value) => buildLimitValue(ctx, value));
	const isComma = tokenPartsOf(node).some((token) => token.kind === ',');
	return { limit: isComma ? values[1] : values[0], offset: values.length < 2 ? null : isComma ? values[0] : values[1] };
}

function buildLimitValue(ctx: BuildContext, node: CstNodes['limit_value']): Expression {
	const part = node.children[0];
	if (part.type === 'node') return createNodeOf(node, { kind: 'localVariable', name: nameOf(ctx, part) });
	if (part.kind === 'PARAM_MARKER') {
		return createNodeOf(node, { kind: 'parameter', number: ctx.parameters.get(part.start) ?? 0 });
	}
	const value = BigInt(textOf(ctx.source, part));
	return Number.isSafeInteger(Number(value))
		? createNodeOf(node, { kind: 'integerLiteral', value: Number(value) })
		: createNodeOf(node, { kind: 'numericLiteral', value: value.toString() });
}

export function buildWithClause(ctx: BuildContext, node: CstNodes['with_clause']): WithClause {
	const queries = nodePartsOf(node, 'common_table_expr').map((item): CommonTableExpression => {
		const columns = findNode(item, 'name_list_in_parentheses');
		return createNodeOf(item, {
			kind: 'commonTableExpression',
			name: nameOf(ctx, nodeOf(item, 'identifier')),
			columns: columns === null ? [] : nameListOf(ctx, columns),
			query: buildSelectWithParens(ctx, nodeOf(item, 'select_with_parens')),
		});
	});
	return createNodeOf(node, {
		kind: 'with',
		isRecursive: tokenPartsOf(node).some((token) => token.kind === 'RECURSIVE'),
		queries,
	});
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

/** The node when it is a set operation, or null. */
function setOperationOf(ctx: BuildContext, node: CstNodes['simple_select']): SetOperationNode | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'select_clause UNION set_quantifier select_clause':
		case 'select_clause INTERSECT set_quantifier select_clause':
		case 'select_clause EXCEPT set_quantifier select_clause':
			return matched;
		default:
			return null;
	}
}

const setOperators = { UNION: 'union', INTERSECT: 'intersect', EXCEPT: 'except' } as const;

/** `simple_select`: a query block, VALUES, TABLE, or a set operation. Set operations nest on the left, so they are a loop. */
function buildSimpleSelect(ctx: BuildContext, node: CstNodes['simple_select']): SelectStatement {
	const levels: SetOperationNode[] = [];
	let current: CstNodes['simple_select' | 'select_with_parens'] = node;
	while (current.kind === 'simple_select') {
		const operation = setOperationOf(ctx, current);
		if (operation === null) break;
		levels.push(operation);
		current = operation.children[0].children[0];
	}
	let result = current.kind === 'simple_select' ? buildQueryBlock(ctx, current) : buildSelectStatement(ctx, current);
	for (let index = levels.length - 1; index >= 0; index--) {
		const level = levels[index];
		result = createNodeOf(level, {
			kind: 'setOperation',
			operator: setOperators[level.children[1].kind],
			isAll: hasPart(level.children[2], 'ALL'),
			left: result,
			right: buildSelectStatement(ctx, level.children[3]),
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
function buildQueryBlock(ctx: BuildContext, node: CstNodes['simple_select']): SelectStatement {
	const [first] = node.children;
	if (isNodePart(first, 'values_clause')) {
		return createNodeOf(node, { kind: 'values', rows: buildRows(ctx, first), ...emptyTail });
	}
	if (isTokenPart(first, 'TABLE')) {
		// The manual: TABLE t gives the output of SELECT * FROM t.
		const name = nodeOf(node, 'qualified_name');
		const star = createImpliedNode<Expression & { readonly kind: 'allColumns' }>(first, {
			kind: 'allColumns',
			qualifier: [],
		});
		return createNodeOf(node, {
			kind: 'select',
			targets: [createImpliedNode<Target>(first, { kind: 'target', expression: star, alias: null })],
			from: [
				createNodeOf(name, {
					kind: 'relation',
					name: qualifiedNameOf(ctx, name),
					alias: null,
					partitions: [],
					indexHints: [],
					tableSample: null,
				}),
			],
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
	const hint = partsOf(node).find((part) => isTokenPart(part, 'HINT'));
	const modifierList = findNode(node, 'modifier_list');
	const words: string[] = modifierList === null ? [] : tokenPartsOf(modifierList).map((token) => token.kind);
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
		windows: nodePartsOf(nodeOf(node, 'window_clause'), 'window_definition').map((item) =>
			buildWindowDefinition(ctx, item)
		),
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
function buildRows(ctx: BuildContext, node: CstNodes['values_clause']): Expression[][] {
	const rows: Expression[][] = [];
	for (const part of partsOf(node)) {
		if (isTokenPart(part, 'ROW')) rows.push([]);
		else if (isNodePart(part, 'value_list')) rows[rows.length - 1].push(...buildValueList(ctx, part));
	}
	return rows;
}

/** The items of `target_list`. `*` and `t.*` are `allColumns`. */
function buildTargetList(ctx: BuildContext, node: CstNodes['target_list']): Target[] {
	return partsOf(node).flatMap((part): Target[] => {
		if (isTokenPart(part, '*')) {
			return [
				createNodeOf(part, {
					kind: 'target',
					expression: createNodeOf(part, { kind: 'allColumns', qualifier: [] }),
					alias: null,
				}),
			];
		}
		if (!isNodePart(part, 'target_el')) return [];
		const [first] = part.children;
		if (first.kind !== 'expression') {
			return [
				createNodeOf(part, {
					kind: 'target',
					expression: createNodeOf(part, { kind: 'allColumns', qualifier: qualifiedNameOf(ctx, part) }),
					alias: null,
				}),
			];
		}
		const alias = findNode(part, 'target_alias');
		return [
			createNodeOf(part, {
				kind: 'target',
				expression: buildExpression(ctx, first),
				alias: alias === null ? null : aliasOf(ctx, alias),
			}),
		];
	});
}

function buildGroupingElement(ctx: BuildContext, node: CstNodes['group_by_item']): GroupingElement {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'expression')) return buildExpression(ctx, first);
	if (isTokenPart(first, '(')) return createNodeOf(node, { kind: 'emptyGroupingSet' });
	if (isTokenPart(first, 'ROLLUP', 'CUBE')) {
		const items = nodePartsOf(node, 'expression').map((item) => buildExpression(ctx, item));
		return first.kind === 'ROLLUP'
			? createNodeOf(node, { kind: 'rollup', items })
			: createNodeOf(node, { kind: 'cube', items });
	}
	return createNodeOf(node, {
		kind: 'groupingSets',
		items: nodePartsOf(node, 'group_by_item').map((item) => buildGroupingElement(ctx, item)),
	});
}

function buildWindowDefinition(ctx: BuildContext, node: CstNodes['window_definition']): WindowDefinition {
	const parts = partsOf(node);
	return createNodeOf(node, {
		kind: 'windowDefinition',
		name: nameOf(ctx, nodeOf(node, 'identifier')),
		specification: buildWindowSpecification(
			ctx,
			nodeOf(node, 'window_specification'),
			parts[2].start,
			parts[parts.length - 1].end,
		),
	});
}

/** The value of an export option or of a file name: a string, or a hexadecimal or bit value. */
function buildExportValue(ctx: BuildContext, part: CstNodes['string_constant'] | CstToken): ExportOption['value'] {
	if (part.type === 'node') return buildStringConstant(ctx, part);
	return buildBinaryValue(ctx, part, [part]);
}

const exportOptionNames = {
	TERMINATED: 'terminatedBy',
	ENCLOSED: 'enclosedBy',
	OPTIONALLY: 'optionallyEnclosedBy',
	ESCAPED: 'escapedBy',
	STARTING: 'startingBy',
} as const;

/** The options of FIELDS and LINES in the written order. `COLUMNS` is `FIELDS`. */
export function buildExportOptions(
	ctx: BuildContext,
	node: CstNodes['select_into' | 'load_statement' | 'file_format_option'],
): ExportOption[] {
	const options: ExportOption[] = [];
	let clause: ExportOption['clause'] = 'fields';
	for (const part of partsOf(node)) {
		if (isTokenPart(part, 'FIELDS', 'COLUMNS')) clause = 'fields';
		else if (isTokenPart(part, 'LINES')) clause = 'lines';
		else if (isNodePart(part, 'export_option')) {
			const value = findNode(part, 'string_constant') ?? tokenPartsOf(part)[part.children.length - 1];
			options.push(
				createNodeOf(part, {
					kind: 'exportOption',
					clause,
					option: exportOptionNames[part.children[0].kind],
					value: buildExportValue(ctx, value),
				}),
			);
		}
	}
	return options;
}

/** `INTO OUTFILE`, `INTO DUMPFILE` or `INTO` variables. */
function buildSelectInto(ctx: BuildContext, node: CstNodes['select_into']): SelectInto {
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
	if (isTokenPart(word, 'DUMPFILE')) {
		return createNodeOf(node, {
			kind: 'intoDumpfile',
			file: buildStringConstant(ctx, nodeOf(node, 'string_constant')),
		});
	}
	const variables = parts.slice(1).flatMap((part): (UserVariable | LocalVariable)[] => {
		if (isTokenPart(part, 'USER_VARIABLE')) return [buildUserVariable(ctx, part)];
		if (isNodePart(part, 'identifier')) return [createNodeOf(part, { kind: 'localVariable', name: nameOf(ctx, part) })];
		return [];
	});
	return createNodeOf(node, { kind: 'intoVariables', variables });
}

/** `FOR UPDATE`, `FOR SHARE` and `LOCK IN SHARE MODE`, which is `FOR SHARE`. */
function buildLocking(ctx: BuildContext, node: CstNodes['for_locking_item']): LockingClause {
	const words = tokenPartsOf(node).map((token) => token.kind);
	return createNodeOf(node, {
		kind: 'lockingClause',
		strength: words.includes('UPDATE') ? 'update' : 'share',
		tables: nodePartsOf(node, 'qualified_name').map((name) => qualifiedNameOf(ctx, name)),
		waitPolicy: words.includes('NOWAIT') ? 'noWait' : words.includes('SKIP') ? 'skipLocked' : 'wait',
	});
}

/** FROM. `FROM DUAL` has no items, and the items of a list do not see each other. */
function buildFromClause(ctx: BuildContext, node: CstNodes['from_clause']): FromItem[] {
	const list = findNode(node, 'from_list');
	return list === null ? [] : buildFromList(ctx, list);
}

/** The items of `from_list`. The ODBC form `{ OJ table }` adds nothing. */
export function buildFromList(ctx: BuildContext, node: CstNodes['from_list']): FromItem[] {
	return nodePartsOf(node, 'from_item').map((item) => buildTableReference(ctx, nodeOf(item, 'table_ref')));
}

/** A step of a left-deep chain of joins: the join of the CST, the item on its right and its condition. */
interface JoinStep {
	readonly node: CstNodes['join_expression'];
	readonly right: FromItem;
}

interface JoinChain {
	readonly base: FromItem;
	readonly steps: JoinStep[];
}

/** The `join_expression` of a `table_ref`, or null. */
function joinOf(node: CstNodes['table_ref']): CstNodes['join_expression'] | null {
	const child = node.children[0];
	return isNodePart(child, 'join_expression') ? child : null;
}

function sidesOf(join: CstNodes['join_expression']): [CstNodes['table_ref'], CstNodes['table_ref']] {
	const sides = nodePartsOf(join, 'table_ref');
	return [sides[0], sides[1]];
}

/** True for an inner join without ON or USING whose right side is a join without parentheses. */
function isRegrouped(join: CstNodes['join_expression']): boolean {
	const words = tokenPartsOf(join).map((token) => token.kind);
	const hasCondition = findNode(join, 'join_qual') !== null;
	return !hasCondition && !words.some((word) => word === 'NATURAL' || word === 'LEFT' || word === 'RIGHT')
		&& joinOf(sidesOf(join)[1]) !== null;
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
function chainOf(ctx: BuildContext, node: CstNodes['table_ref']): JoinChain {
	const joins: CstNodes['join_expression'][] = [];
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

function regroupedChain(ctx: BuildContext, first: CstNodes['join_expression']): JoinChain {
	const chain = chainOf(ctx, sidesOf(first)[0]);
	let pending = first;
	let current = sidesOf(first)[1];
	for (;;) {
		const join = joinOf(current) as CstNodes['join_expression'];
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
export function buildTableReference(ctx: BuildContext, node: CstNodes['table_ref']): FromItem {
	return materialize(ctx, chainOf(ctx, node));
}

export function buildAlias(
	ctx: BuildContext,
	node: CstNodes['alias_clause'] | null,
	columns: CstNodes['name_list_in_parentheses'] | null = null,
): Alias | null {
	if (node === null) return null;
	const identifier = findNode(node, 'identifier');
	const keyword = findNode(node, 'alias_keyword');
	return createNodeOfAt(node, node.start, (columns ?? node).end, {
		kind: 'alias',
		name: identifier !== null ? nameOf(ctx, identifier) : keyword !== null ? nameOf(ctx, keyword) : nameOf(ctx, node),
		columns: columns === null ? [] : nameListOf(ctx, columns),
	});
}

function buildIndexHint(ctx: BuildContext, node: CstNodes['index_hint']): IndexHint {
	const parts = partsOf(node);
	const words: string[] = tokenPartsOf(node).map((token) => token.kind);
	const action = node.children[0].kind;
	const forIndex = words.indexOf('FOR');
	const scopeWord = forIndex < 0 ? null : words[forIndex + 1];
	const close = parts.findIndex((part) => isTokenPart(part, '('));
	return createNodeOf(node, {
		kind: 'indexHint',
		action: action === 'USE' ? 'use' : action === 'IGNORE' ? 'ignore' : 'force',
		scope: scopeWord === null ? null : scopeWord === 'JOIN' ? 'join' : scopeWord === 'ORDER' ? 'orderBy' : 'groupBy',
		indexes: parts.slice(close + 1).flatMap((
			part,
		) => (isNodePart(part, 'identifier')
			? [nameOf(ctx, part)]
			: isTokenPart(part, 'PRIMARY')
			? [textOf(ctx.source, part)]
			: [])
		),
	});
}

/** An item of FROM that is no join. */
function buildTableLeaf(ctx: BuildContext, node: CstNodes['table_ref']): FromItem {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'qualified_name table_ref_optional_PARTITION_name_list_in_parentheses table_ref_optional_alias_clause table_ref_optional_list table_ref_optional_tablesample_clause': {
			const sample = findNode(matched, 'tablesample_clause');
			const partitions = findNode(matched, 'name_list_in_parentheses');
			return createNodeOf(node, {
				kind: 'relation',
				name: qualifiedNameOf(ctx, matched.children[0]),
				alias: buildAlias(ctx, findNode(matched, 'alias_clause')),
				partitions: partitions === null ? [] : nameListOf(ctx, partitions),
				indexHints: nodePartsOf(matched, 'index_hint').map((hint) => buildIndexHint(ctx, hint)),
				tableSample: sample === null
					? null
					: createNodeOf(sample, {
						kind: 'tableSample',
						method: hasPart(sample, 'SYSTEM') ? 'system' : 'bernoulli',
						percentage: buildExpression(ctx, nodeOf(sample, 'expression')),
					}),
			});
		}
		case 'select_with_parens':
		case 'LATERAL select_with_parens':
			return createNodeOf(node, {
				kind: 'subquerySource',
				query: buildSelectWithParens(ctx, nodeOf(matched, 'select_with_parens')),
				alias: null,
				isLateral: hasPart(node, 'LATERAL'),
			});
		case 'select_with_parens alias_clause table_ref_optional_name_list_in_parentheses':
		case 'LATERAL select_with_parens alias_clause table_ref_optional_name_list_in_parentheses':
			return createNodeOf(node, {
				kind: 'subquerySource',
				query: buildSelectWithParens(ctx, nodeOf(matched, 'select_with_parens')),
				alias: buildAlias(ctx, nodeOf(matched, 'alias_clause'), findNode(matched, 'name_list_in_parentheses')),
				isLateral: hasPart(node, 'LATERAL'),
			});
		case 'JSON_TABLE ( expression , string_constant COLUMNS json_table_columns ) table_ref_optional_alias_clause':
			return createNodeOf(node, {
				kind: 'jsonTable',
				document: buildExpression(ctx, matched.children[2]),
				path: buildStringConstant(ctx, matched.children[4]),
				columns: buildJsonTableColumns(ctx, matched.children[6]),
				alias: buildAlias(ctx, findNode(matched, 'alias_clause')),
			});
		case '( from_list )': {
			// The manual: a comma is an inner join without a condition, so `(a, b)` is `a JOIN b`.
			const list = matched.children[1];
			const items = buildFromList(ctx, list);
			let result = items[0];
			for (const item of items.slice(1)) {
				result = createNodeOfAt(list, result.start, item.end, {
					kind: 'join',
					joinType: 'inner',
					isNatural: false,
					left: result,
					right: item,
					on: null,
					using: [],
					isStraight: false,
				});
			}
			return result;
		}
		case 'join_expression':
			throw unexpectedNode(node);
	}
}

function buildJsonTableColumns(ctx: BuildContext, node: CstNodes['json_table_columns']): JsonTableColumn[] {
	return nodePartsOf(node, 'json_table_column').map((column): JsonTableColumn => {
		const { text, matched } = matchProduction(ctx, column);
		switch (text) {
			case 'NESTED PATH string_constant COLUMNS json_table_columns':
				return createNodeOf(column, {
					kind: 'jsonTableNestedColumns',
					path: buildStringConstant(ctx, matched.children[2]),
					columns: buildJsonTableColumns(ctx, matched.children[4]),
				});
			case 'identifier FOR ORDINALITY':
				return createNodeOf(column, { kind: 'ordinalityColumn', name: nameOf(ctx, matched.children[0]) });
			case 'identifier json_column_type json_table_column_optional_EXISTS PATH string_constant json_table_column_optional_json_on_conditions': {
				const columnType = matched.children[1];
				const collation = findNode(columnType, 'encoding_name');
				const fields = {
					name: nameOf(ctx, matched.children[0]),
					type: buildDataType(ctx, nodeOf(columnType, 'data_type')),
					collation: collation === null ? null : encodingNameOf(ctx, collation),
					path: buildStringConstant(ctx, matched.children[4]),
					...buildJsonBehaviors(ctx, findNode(matched, 'json_on_conditions')),
				};
				if (hasPart(matched, 'EXISTS')) return createNodeOf(column, { kind: 'jsonTableExistsColumn', ...fields });
				return createNodeOf(column, { kind: 'jsonTableValueColumn', ...fields });
			}
		}
	});
}
