// The trees of the queries of the corpus as DuckDB 2.0.1 gives them through json_serialize_sql, in a short form: the class
// or type of each node and its main fields, such as `select[col(a)|from:table(t)]`. The AST gets the same short form
// through a mapping from its nodes to the classes of DuckDB, so a test compares the two without storing the trees.
//
// node tests/duckdb/conformance/trees.ts [--text]   writes tests/duckdb/conformance/trees.json
//
// trees.json keeps a hash of each short form. With --text it keeps the short forms themselves, which helps to read a difference.
//
// json_serialize_sql serializes SELECT statements only. For CREATE TABLE AS, CREATE VIEW, INSERT, COPY and PREPARE, it
// gets the text of the query inside them, and the test maps the query of the AST of the whole statement. The other
// statements hold no query, and DuckDB serializes no part of them. Each statement runs in a child process, because DuckDB stops the process on a few
// statements of deep nesting.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
	Expression,
	FromItem,
	FunctionArgument,
	GroupingElement,
	SelectStatement,
	SortItem,
	Statement,
	Target,
	WindowDefinition,
} from '../../../dialects/duckdb/src/ast/index.ts';
import { createDocument } from '../../../dialects/duckdb/src/index.ts';
import { conformanceDir, duckdbVersion, readCorpus } from './oracle.ts';

export const treesPath = join(conformanceDir, 'trees.json');

/** A short hash of a text. trees.json keeps the hashes of the statements and of their trees, because the trees take 7 MB. */
export function hashOf(text: string): string {
	return createHash('sha256').update(text).digest('base64url').slice(0, 12);
}

/** The hash of the short form of the tree of each statement that json_serialize_sql serializes, by the hash of its text. */
export function readTrees(): ReadonlyMap<string, string> {
	const data = JSON.parse(readFileSync(treesPath, 'utf8')) as {
		readonly duckdb: string;
		readonly trees: Readonly<Record<string, string>>;
	};
	if (data.duckdb !== duckdbVersion) {
		throw new Error(`trees.json has the trees of DuckDB ${data.duckdb}. Write it again for ${duckdbVersion}.`);
	}
	return new Map(Object.entries(data.trees));
}

/** A query of the corpus with the AST that the test maps: a whole statement, or the query inside another statement. */
export interface TreeText {
	/** The text that json_serialize_sql gets. */
	readonly sql: string;
	readonly statement: string;
	readonly query: SelectStatement;
}

/** The query inside a statement that json_serialize_sql does not serialize: CREATE TABLE AS, CREATE VIEW, INSERT, COPY and PREPARE. */
function innerQuery(node: Statement): SelectStatement | null {
	switch (node.kind) {
		case 'createTableAs':
		case 'createView':
			return node.query;
		case 'insert':
		case 'copy':
			return node.query;
		case 'prepare':
			return node.statement.kind === 'select' || node.statement.kind === 'values'
					|| node.statement.kind === 'setOperation'
				? node.statement
				: null;
		default:
			return null;
	}
}

/**
 * The queries of the corpus that the trees can hold, from the texts that the PEG parser and the parser accept with one
 * statement: each query, and the query inside CREATE TABLE AS, CREATE VIEW, INSERT, COPY and PREPARE as a text of its own.
 */
export function treeTexts(): TreeText[] {
	const result: TreeText[] = [];
	for (const statement of new Set(readCorpus().filter((entry) => entry.peg === true).map((entry) => entry.sql))) {
		const document = createDocument(statement);
		const contents = document.statements.filter((item) => item.cst.end > item.cst.start);
		if (document.errors.length > 0 || contents.length !== 1) continue;
		let ast: Statement;
		try {
			ast = document.ast(contents[0]);
		} catch {
			continue;
		}
		if (ast.kind === 'select' || ast.kind === 'values' || ast.kind === 'setOperation') {
			result.push({ sql: statement, statement, query: ast });
		}
		const inner = innerQuery(ast);
		if (inner !== null) result.push({ sql: statement.slice(inner.start, inner.end), statement, query: inner });
	}
	return result;
}

type Json = { readonly [key: string]: unknown };

function list(items: readonly string[]): string {
	return items.join(',');
}

function lower(names: readonly unknown[]): string {
	return names.map((name) => String(name).toLowerCase()).join('.');
}

// The short form of the trees of DuckDB.

function judgeExpression(value: unknown): string {
	if (value === null || value === undefined) return '';
	const node = value as Json;
	const children = (key: string): string => list(((node[key] as unknown[]) ?? []).map(judgeExpression));
	const argumentsOf = (): string =>
		list(((node.arguments as Json[]) ?? []).map((argument) => judgeExpression(argument.expression)));
	switch (node.class) {
		case 'COLUMN_REF':
			return `col(${lower(node.column_names as string[])})`;
		case 'CONSTANT':
			return 'const';
		case 'PARAMETER':
			return 'param';
		case 'POSITIONAL_REFERENCE':
			return 'positional';
		case 'DEFAULT':
			return 'default';
		case 'STAR':
			return node.columns === true ? `columns(${judgeExpression(node.expr)})` : 'star';
		case 'FUNCTION':
			return `fn:${String(node.function_name).toLowerCase()}(${argumentsOf()})`;
		case 'WINDOW':
			return `window:${String(node.function_name).toLowerCase()}(${argumentsOf()}|partition:${
				children('partitions')
			}|order:${list(((node.orders as Json[]) ?? []).map((order) => judgeExpression(order.expression)))})`;
		case 'OPERATOR':
			return `op:${String(node.type).toLowerCase()}(${children('children')})`;
		case 'COMPARISON':
			return `cmp:${String(node.type).toLowerCase()}(${judgeExpression(node.left)},${judgeExpression(node.right)})`;
		case 'CONJUNCTION':
			return `${node.type === 'CONJUNCTION_AND' ? 'and' : 'or'}(${children('children')})`;
		case 'CAST':
			return `cast(${judgeExpression(node.child)})`;
		case 'COLLATE':
			return `collate(${judgeExpression(node.child)})`;
		case 'BETWEEN':
			return `between(${judgeExpression(node.input)},${judgeExpression(node.lower)},${judgeExpression(node.upper)})`;
		case 'CASE':
			return `case(${
				list(((node.case_checks as Json[]) ?? []).map((check) =>
					`${judgeExpression(check.when_expr)}:${judgeExpression(check.then_expr)}`
				))
			},${judgeExpression(node.else_expr)})`;
		case 'SUBQUERY':
			return `subquery:${String(node.subquery_type).toLowerCase()}(${judgeExpression(node.child)},${
				judgeStatement((node.subquery as Json).node)
			})`;
		case 'LAMBDA':
			return `lambda(${judgeExpression(node.lhs)},${judgeExpression(node.expr)})`;
		default:
			return `?${String(node.class)}`;
	}
}

function judgeFrom(value: unknown): string {
	const node = value as Json | null;
	if (node === null || node === undefined) return '';
	switch (node.type) {
		case 'EMPTY':
			return '';
		case 'BASE_TABLE':
			return `table(${lower((node.qualified_name as { path: string[] } | undefined)?.path ?? [node.table_name])})`;
		case 'JOIN':
			return `join:${String(node.join_type).toLowerCase()}/${String(node.ref_type).toLowerCase()}(${
				judgeFrom(node.left)
			},${judgeFrom(node.right)}|on:${judgeExpression(node.condition)}|using:${
				lower((node.using_columns as string[]) ?? [])
			})`;
		case 'SUBQUERY':
			return `subquery(${judgeStatement((node.subquery as Json).node)})`;
		case 'TABLE_FUNCTION':
			return `function(${judgeExpression(node.function)})`;
		case 'EXPRESSION_LIST':
			return `values(${((node.values as unknown[][]) ?? []).length})`;
		case 'PIVOT':
			return `pivot(${judgeFrom(node.source)})`;
		case 'SHOW_REF':
			return `show(${judgeStatement(node.query)})`;
		default:
			return `?${String(node.type)}`;
	}
}

function judgeModifiers(node: Json): string {
	const parts: string[] = [];
	for (const modifier of (node.modifiers as Json[]) ?? []) {
		if (modifier.type === 'ORDER_MODIFIER') {
			parts.push(
				`order(${list(((modifier.orders as Json[]) ?? []).map((order) => judgeExpression(order.expression)))})`,
			);
		} else if (modifier.type === 'LIMIT_MODIFIER' || modifier.type === 'LIMIT_PERCENT_MODIFIER') {
			parts.push(`limit(${judgeExpression(modifier.limit)},${judgeExpression(modifier.offset)})`);
		} else if (modifier.type === 'DISTINCT_MODIFIER') {
			parts.push(`distinct(${list(((modifier.distinct_on_targets as unknown[]) ?? []).map(judgeExpression))})`);
		}
	}
	return parts.join('');
}

function judgeWith(node: Json): string {
	const entries = ((node.cte_map as { map?: Json[] } | undefined)?.map ?? []).map((entry) =>
		`${String(entry.key).toLowerCase()}:${judgeStatement((entry.value as Json).query_node)}`
	);
	return entries.length === 0 ? '' : `with[${list(entries)}]`;
}

/** The short form of a statement of json_serialize_sql. */
export function judgeStatement(value: unknown): string {
	const node = value as Json | null;
	if (node === null || node === undefined) return '';
	const modifiers = judgeModifiers(node) + judgeWith(node);
	const children = (key: string): string => list(((node[key] as unknown[]) ?? []).map(judgeExpression));
	switch (node.type) {
		case 'SELECT_NODE':
			return `select[${list(((node.select_list as unknown[]) ?? []).map(judgeExpression))}|from:${
				judgeFrom(node.from_table)
			}|where:${judgeExpression(node.where_clause)}|group:${
				((node.group_sets as unknown[]) ?? []).length > 0 ? 'yes' : 'no'
			}${node.aggregate_handling === 'FORCE_AGGREGATES' ? 'all' : ''}(${children('group_expressions')})|having:${
				judgeExpression(node.having)
			}|qualify:${judgeExpression(node.qualify)}]${modifiers}`;
		case 'SET_OPERATION_NODE':
			return `${String(node.setop_type).toLowerCase()}${node.setop_all === true ? 'all' : ''}(${
				list(((node.children as unknown[]) ?? []).map(judgeStatement))
			})${modifiers}`;
		case 'RECURSIVE_CTE_NODE':
			return `union${node.union_all === true ? 'all' : ''}(${judgeStatement(node.left)},${
				judgeStatement(node.right)
			})${modifiers}`;
		default:
			return `?${String(node.type)}`;
	}
}

// The same short form for the AST.

function call(name: string, items: readonly string[]): string {
	return `fn:${name.toLowerCase()}(${list(items)})`;
}

/** The names that DuckDB gives the aggregates `first` and `last` in a window. */
const windowNames: Readonly<Record<string, string>> = { first: 'first_value', last: 'last_value' };

const intervalPlurals: Readonly<Record<string, string>> = {
	year: 'years',
	month: 'months',
	day: 'days',
	hour: 'hours',
	minute: 'minutes',
	second: 'seconds',
	millisecond: 'milliseconds',
	microsecond: 'microseconds',
	week: 'weeks',
	quarter: 'quarters',
	decade: 'decades',
	century: 'centuries',
	millennium: 'millennia',
};

const comparisonTypes: Readonly<Record<string, string>> = {
	'=': 'compare_equal',
	'<>': 'compare_notequal',
	'<': 'compare_lessthan',
	'>': 'compare_greaterthan',
	'<=': 'compare_lessthanorequalto',
	'>=': 'compare_greaterthanorequalto',
};

function argument(item: FunctionArgument): string {
	return item.kind === 'namedArgument' ? expression(item.value) : expression(item);
}

/** The short form of an expression of the AST, as DuckDB would give it. */
function expression(node: Expression | null): string {
	if (node === null) return '';
	switch (node.kind) {
		case 'integerLiteral':
		case 'numericLiteral':
		case 'stringLiteral':
		case 'booleanLiteral':
		case 'nullLiteral':
		case 'bitStringLiteral':
		case 'hexStringLiteral':
			return 'const';
		case 'columnReference':
			return `col(${lower(node.name)})`;
		case 'allColumns':
			return 'star';
		case 'columns':
			return `columns(${node.expression.kind === 'allColumns' ? '' : expression(node.expression)})`;
		case 'unpack':
			return `op:operator_unpack(${expression(node.expression)})`;
		case 'parameter':
			return 'param';
		case 'positionalReference':
			return 'positional';
		case 'default':
			return 'default';
		case 'binaryExpression': {
			const operator = node.operator[node.operator.length - 1];
			if (comparisonTypes[operator] !== undefined) {
				return `cmp:${comparisonTypes[operator]}(${expression(node.left)},${expression(node.right)})`;
			}
			if (operator === '->') return `lambda(${expression(node.left)},${expression(node.right)})`;
			if (operator === '~') return call('regexp_matches', [expression(node.left), expression(node.right)]);
			return call(operator, [expression(node.left), expression(node.right)]);
		}
		case 'unaryExpression':
			return call(node.operator[node.operator.length - 1], [expression(node.operand)]);
		case 'postfixExpression':
			return call(node.operator[0] === '!' ? 'factorial' : node.operator[node.operator.length - 1], [
				expression(node.operand),
			]);
		case 'and':
		case 'or':
			return `${node.kind}(${list(node.operands.map(expression))})`;
		case 'not':
			return `op:operator_not(${expression(node.operand)})`;
		case 'nullTest':
			return `op:${node.isNegated ? 'operator_is_not_null' : 'operator_is_null'}(${expression(node.expression)})`;
		case 'booleanTest':
			return node.value === 'unknown'
				? `op:${node.isNegated ? 'operator_is_not_null' : 'operator_is_null'}(${expression(node.expression)})`
				: `cmp:${node.isNegated ? 'compare_distinct_from' : 'compare_not_distinct_from'}(cast(${
					expression(node.expression)
				}),const)`;
		case 'distinctFrom':
			return `cmp:${node.isNegated ? 'compare_not_distinct_from' : 'compare_distinct_from'}(${expression(node.left)},${
				expression(node.right)
			})`;
		case 'like': {
			if (node.escape !== null) {
				const escaped = call(`${node.isCaseInsensitive ? 'ilike' : 'like'}_escape`, [
					expression(node.expression),
					expression(node.pattern),
					expression(node.escape),
				]);
				return node.isNegated ? `op:operator_not(${escaped})` : escaped;
			}
			return call(`${node.isNegated ? '!' : ''}~~${node.isCaseInsensitive ? '*' : ''}`, [
				expression(node.expression),
				expression(node.pattern),
			]);
		}
		case 'patternMatch': {
			const matched = call(node.operator === 'glob' ? '~~~' : 'regexp_full_match', [
				expression(node.expression),
				expression(node.pattern),
			]);
			return node.isNegated ? `op:operator_not(${matched})` : matched;
		}
		case 'between': {
			const between = `between(${expression(node.expression)},${expression(node.lower)},${expression(node.upper)})`;
			return node.isNegated ? `op:operator_not(${between})` : between;
		}
		case 'inList': {
			const inList = `op:compare_in(${list([expression(node.expression), ...node.values.map(expression)])})`;
			return node.isNegated ? `op:operator_not(${inList})` : inList;
		}
		case 'inExpression': {
			const contains = call('contains', [expression(node.list), expression(node.expression)]);
			return node.isNegated ? `op:operator_not(${contains})` : contains;
		}
		case 'inSubquery': {
			const subquery = `subquery:any(${expression(node.expression)},${query(node.query)})`;
			return node.isNegated ? `op:operator_not(${subquery})` : subquery;
		}
		case 'exists':
			return `subquery:exists(,${query(node.query)})`;
		case 'scalarSubquery':
			return `subquery:scalar(,${query(node.query)})`;
		case 'quantifiedComparison': {
			// DuckDB reads `x op ALL (q)` as NOT `x` with the opposite operator `ANY (q)`, and a list as a query of unnest.
			const source = node.query === null
				? `select[${call('unnest', [expression(node.list)])}|from:|where:|group:no()|having:|qualify:]`
				: query(node.query);
			const any = `subquery:any(${expression(node.expression)},${source})`;
			return node.quantifier === 'all' ? `op:operator_not(${any})` : any;
		}
		case 'arrayConstructor':
			return `op:array_constructor(${list(node.elements.map(expression))})`;
		case 'interval': {
			const plural = intervalPlurals[node.unit];
			if (plural === undefined) return '?interval';
			// DuckDB keeps the fraction of seconds and of milliseconds, and truncates the value of the other units.
			const value = node.unit === 'second' || node.unit === 'millisecond'
				? `cast(${expression(node.value)})`
				: `cast(${call('trunc', [`cast(${expression(node.value)})`])})`;
			return call(`to_${plural}`, [value]);
		}
		case 'row':
			return call('row', node.items.map(expression));
		case 'listLiteral':
			return call('list_value', node.items.map(expression));
		case 'structLiteral':
			return call('struct_pack', node.fields.map((field) => expression(field.value)));
		case 'mapLiteral':
			return call('map', [
				call('list_value', node.entries.map((entry) => expression(entry.key))),
				call('list_value', node.entries.map((entry) => expression(entry.value))),
			]);
		case 'lambda':
			return `lambda(${
				node.parameters.length === 1
					? `col(${node.parameters[0].toLowerCase()})`
					: call('row', node.parameters.map((name) => `col(${name.toLowerCase()})`))
			},${expression(node.body)})`;
		case 'subscript':
			return `op:array_extract(${expression(node.expression)},${expression(node.index)})`;
		case 'slice': {
			const empty = call('list_value', []);
			return `op:array_slice(${
				list([
					expression(node.expression),
					node.lower === null ? empty : expression(node.lower),
					node.upper === null ? empty : expression(node.upper),
					...(node.step === null ? [] : [expression(node.step)]),
				])
			})`;
		}
		case 'fieldAccess':
			return `op:struct_extract(${expression(node.expression)},const)`;
		case 'case':
			return `case(${
				list(node.whenClauses.map((clause) =>
					`${
						node.argument === null
							? expression(clause.condition)
							: `cmp:compare_equal(${expression(node.argument)},${expression(clause.condition)})`
					}:${expression(clause.result)}`
				))
			},${node.defaultResult === null ? 'const' : expression(node.defaultResult)})`;
		case 'cast':
			return `cast(${expression(node.expression)})`;
		case 'collate':
			return `collate(${expression(node.expression)})`;
		case 'atTimeZone':
			return call('timezone', [expression(node.zone), expression(node.expression)]);
		case 'coalesce':
			return `op:operator_coalesce(${list(node.arguments.map(expression))})`;
		case 'grouping':
			return `op:grouping_function(${list(node.arguments.map(expression))})`;
		case 'functionCall': {
			const items = [...node.arguments.map(argument), ...(node.variadic === null ? [] : [argument(node.variadic)])];
			const name = node.name.length === 1 ? node.name[0].toLowerCase() : '';
			if (node.over !== null) {
				// DuckDB copies the parts of a named window of the WINDOW clause into the call.
				const windowName = node.over.kind === 'windowReference' ? node.over.name : node.over.referenceName;
				const named = windowName === null
					? undefined
					: windowsInScope.find((item) => item.name.toLowerCase() === windowName.toLowerCase())?.specification;
				const own = node.over.kind === 'windowSpecification' ? node.over : null;
				const partitions = list(
					(own !== null && own.partitionBy.length > 0 ? own.partitionBy : (named?.partitionBy ?? [])).map(expression),
				);
				const orders = list(
					(own !== null && own.orderBy.length > 0 ? own.orderBy : (named?.orderBy ?? [])).map((item) =>
						expression(item.expression)
					),
				);
				return `window:${windowNames[name] ?? node.name[node.name.length - 1].toLowerCase()}(${
					list(items)
				}|partition:${partitions}|order:${orders})`;
			}
			if (name === 'count' && node.hasStar && node.isDistinct) return call('count', ['star']);
			if (name === 'count' && items.length === 0) return call('count_star', []);
			if (name === 'try' && items.length === 1) return `op:operator_try(${items[0]})`;
			if (name === 'coalesce' || name === 'ifnull') return `op:operator_coalesce(${list(items)})`;
			return call(node.name[node.name.length - 1], items);
		}
		default:
			return `?${node.kind}`;
	}
}

function target(item: Target): string {
	return expression(item.expression);
}

/** A FROM list of several items is a chain of implicit cross joins in DuckDB. */
function fromList(items: readonly FromItem[]): string {
	if (items.length === 0) return '';
	let result = from(items[0]);
	for (const item of items.slice(1)) result = `join:inner/cross(${result},${from(item)}|on:|using:)`;
	return result;
}

const joinTypes: Readonly<Record<string, string>> = {
	left: 'left',
	right: 'right',
	full: 'full',
	semi: 'semi',
	anti: 'anti',
	mark: 'mark',
	single: 'single',
	rightSemi: 'right_semi',
	rightAnti: 'right_anti',
};

function from(item: FromItem): string {
	switch (item.kind) {
		case 'relation':
			return `table(${lower(item.name)})`;
		case 'subquerySource':
			return `subquery(${query(item.query)})`;
		case 'functionSource':
			return `function(${expression(item.function)})`;
		case 'join': {
			const reference = item.joinType === 'cross'
				? 'cross'
				: item.joinType === 'positional'
				? 'positional'
				: item.isNatural
				? 'natural'
				: item.isAsof
				? 'asof'
				: item.nearest !== null
				? 'nearest'
				: 'regular';
			const type = joinTypes[item.joinType] ?? 'inner';
			return `join:${type}/${reference}(${from(item.left)},${from(item.right)}|on:${expression(item.on)}|using:${
				lower(item.using)
			}|`.replace(/\|$/, ')');
		}
		case 'pivot':
		case 'unpivot':
			return `pivot(${from(item.source)})`;
		case 'showSource':
			if (item.object === 'externalResources' || item.object === 'allExternalResources') {
				return `function(fn:duckdb_external_resources(${
					list([
						...(item.object === 'allExternalResources' ? ['const'] : []),
						...(item.resourceType === null ? [] : ['const']),
					])
				}))`;
			}
			if (item.object === 'externalResourceTypes') return 'function(fn:duckdb_external_resource_types())';
			if (item.object === 'relation' && item.command !== 'show' && item.name !== null) {
				return `show(select[star|from:table(${lower(item.name)})|where:|group:no()|having:|qualify:])`;
			}
			return `show(${item.query === null ? '' : query(item.query)})`;
	}
}

/** Whether the select groups, and the grouped expressions once each, as DuckDB lists them for all grouping sets together. */
function grouping(items: readonly GroupingElement[]): string {
	const expressions: string[] = [];
	const keys = new Set<string>();
	const pending: GroupingElement[] = [...items];
	for (let item = pending.shift(); item !== undefined; item = pending.shift()) {
		// DuckDB reads a row in GROUP BY, such as `(a, b)`, as the set of its items.
		if (item.kind === 'rollup' || item.kind === 'cube' || item.kind === 'groupingSets' || item.kind === 'row') {
			pending.unshift(...item.items);
		} else if (item.kind !== 'emptyGroupingSet') {
			const key = JSON.stringify(
				item,
				(name, value: unknown) => (name === 'start' || name === 'end' ? undefined : value),
			);
			if (!keys.has(key)) expressions.push(expression(item));
			keys.add(key);
		}
	}
	return `${items.length > 0 ? 'yes' : 'no'}${''}(${list(expressions)})`;
}

function selectText(node: Extract<SelectStatement, { readonly kind: 'select' }>): string {
	return `select[${list(node.targets.map(target))}|from:${fromList(node.from)}|where:${expression(node.where)}|group:${
		groupingWithAll(node)
	}|having:${expression(node.having)}|qualify:${expression(node.qualify)}]${tail(node)}`;
}

function groupingWithAll(node: Extract<SelectStatement, { readonly kind: 'select' }>): string {
	const text = grouping(node.groupBy);
	return node.isGroupByAll ? text.replace('(', 'all(') : text;
}

function withClause(node: SelectStatement): string {
	if (node.with === null) return '';
	const entries = node.with.queries.map((item) =>
		`${item.name.toLowerCase()}:${
			item.query.kind === 'select' || item.query.kind === 'values' || item.query.kind === 'setOperation'
				? recursiveQuery(item.query, node.with !== null && node.with.isRecursive)
				: `?${item.query.kind.toUpperCase()}_QUERY_NODE`
		}`
	);
	return `with[${list(entries)}]`;
}

/** A query of WITH RECURSIVE: DuckDB makes a recursive node of a UNION of the query, which is no chain. */
function recursiveQuery(node: SelectStatement, isRecursive: boolean): string {
	if (!isRecursive || node.kind !== 'setOperation' || node.operator !== 'union') return query(node);
	return `union${node.isAll ? 'all' : ''}(${query(node.left)},${query(node.right)})${tail(node)}`;
}

function tail(node: SelectStatement): string {
	const parts: string[] = [];
	if (node.kind === 'select' && node.isDistinct) parts.push(`distinct(${list(node.distinctOn.map(expression))})`);
	if (node.orderBy.length > 0) {
		parts.push(`order(${list(node.orderBy.map((item: SortItem) => expression(item.expression)))})`);
	}
	if (node.limit !== null || node.offset !== null) {
		parts.push(`limit(${expression(node.limit)},${expression(node.offset)})`);
	}
	return parts.join('') + withClause(node);
}

/** The windows of the WINDOW clause of the select that the mapping is in. */
let windowsInScope: readonly WindowDefinition[] = [];

/** The short form of a query of the AST, as DuckDB would give it. */
export function query(node: SelectStatement): string {
	switch (node.kind) {
		case 'select': {
			const outer = windowsInScope;
			windowsInScope = node.windows;
			const text = selectText(node);
			windowsInScope = outer;
			return text;
		}
		case 'values':
			return `select[star|from:values(${node.rows.length})|where:|group:no()|having:|qualify:]${tail(node)}`;
		case 'setOperation': {
			const operator = node.operator === 'union' && node.isByName ? 'union_by_name' : node.operator;
			// DuckDB makes one node of a chain of UNION or of INTERSECT without clauses of its own.
			const operands: SelectStatement[] = [node.right];
			let left = node.left;
			while (
				node.operator !== 'except' && left.kind === 'setOperation' && left.operator === node.operator
				&& left.isAll === node.isAll && left.isByName === node.isByName && left.with === null
				&& left.orderBy.length === 0 && left.limit === null && left.offset === null
			) {
				operands.unshift(left.right);
				left = left.left;
			}
			operands.unshift(left);
			return `${operator}${node.isAll ? 'all' : ''}(${list(operands.map(query))})${tail(node)}`;
		}
	}
}

/** The trees of json_serialize_sql of a list of statements, in a child process, up to the statement on which DuckDB stops. */
function serializeAll(texts: readonly string[]): (string | null)[] {
	const output = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--child'], {
		input: JSON.stringify(texts),
		encoding: 'utf8',
		maxBuffer: 1 << 30,
	});
	return output.stdout
		.split('\n')
		.filter((line) => line !== '')
		.map((line) => JSON.parse(line) as string | null);
}

async function serveChild(): Promise<void> {
	const { DuckDBInstance } = await import('@duckdb/node-api');
	const texts = JSON.parse(await new Response(process.stdin as unknown as ReadableStream).text()) as string[];
	const instance = await DuckDBInstance.create(':memory:', {
		autoinstall_known_extensions: 'false',
		autoload_known_extensions: 'false',
	});
	const connection = await instance.connect();
	const prepared = await connection.prepare('SELECT json_serialize_sql($1)');
	for (const text of texts) {
		prepared.bindVarchar(1, text);
		const result = JSON.parse(String((await prepared.runAndReadAll()).getRows()[0][0])) as {
			error?: boolean;
			statements?: { node: unknown }[];
		};
		process.stdout.write(
			`${
				JSON.stringify(
					result.error === true || result.statements?.length !== 1 ? null : judgeStatement(result.statements[0].node),
				)
			}\n`,
		);
	}
}

if (import.meta.main) {
	if (process.argv.includes('--child')) await serveChild();
	else {
		const texts = [...new Set(treeTexts().map((item) => item.sql))];
		const trees: Record<string, string> = {};
		for (let start = 0; start < texts.length;) {
			const batch = texts.slice(start, start + 2000);
			const results = serializeAll(batch);
			results.forEach((result, index) => {
				if (result !== null) trees[hashOf(batch[index])] = process.argv.includes('--text') ? result : hashOf(result);
			});
			// The statement after the last answer stopped DuckDB, so the next batch starts after it.
			start += results.length === batch.length ? batch.length : results.length + 1;
		}
		writeFileSync(treesPath, `${JSON.stringify({ duckdb: duckdbVersion, trees })}\n`);
		console.log(`${Object.keys(trees).length} trees of ${texts.length} statements.`);
	}
}
