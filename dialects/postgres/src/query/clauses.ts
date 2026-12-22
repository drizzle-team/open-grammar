import { readProductionTexts } from '../../../../shared/ast/cst.ts';
import { ParseRunner } from '../../../../shared/parser/dialect-parser.ts';
import { grammarOf } from '../../../../shared/parser/parser.ts';
import type { CstNode, ParseError } from '../../../../shared/parser/types.ts';
import { buildExclusionElement, buildTableConstraint } from '../ast/build/columns.ts';
import {
	buildAssignmentTarget,
	buildDelete,
	buildIndexElement,
	buildInsert,
	buildMerge,
	buildMergeWhenClause,
	buildOnConflict,
	buildReturning,
	buildSetClauses,
	buildUpdate,
	buildWhereOrCurrent,
} from '../ast/build/dml.ts';
import {
	buildConstant,
	buildExpression,
	buildExpressionList,
	buildIndirectionStep,
	buildIndirectionSteps,
	buildStringLiteral,
} from '../ast/build/expressions.ts';
import {
	buildFrameBound,
	buildFunctionArgument,
	buildFunctionExpression,
	buildJsonBehaviorClause,
	buildJsonFormat,
	buildJsonInput,
	buildJsonKeyValue,
	buildJsonOnError,
	buildJsonPassing,
	buildJsonReturning,
	buildLabeledExpressions,
	buildOptionalJsonFormat,
	buildOver,
	buildSortClause,
	buildSortList,
	buildWindowDefinition,
	buildWindowFrame,
	buildWindowSpecification,
	buildXmlPassing,
} from '../ast/build/functions.ts';
import { buildNameList, buildOperatorName, buildOptionalNameList, buildQualifiedName, buildQualifiedNameList } from '../ast/build/names.ts';
import { buildDefinitionArgument, buildDefinitionElement, buildNumericOnly, buildRelationOptions } from '../ast/build/options.ts';
import {
	buildAlias,
	buildCommonTableExpression,
	buildCycleClause,
	buildDistinct,
	buildFromList,
	buildFunctionColumns,
	buildGroupingElements,
	buildInto,
	buildJsonTableColumns,
	buildLockingClause,
	buildOptionalWithClause,
	buildPreparableStatement,
	buildRelationExpression,
	buildSearchClause,
	buildSelectStatement,
	buildTableReference,
	buildTableSample,
	buildTargetList,
	buildWhere,
	buildWithClause,
	buildXmlTableColumn,
} from '../ast/build/queries.ts';
import { buildOptionalColumns, buildOptionalRelationOptions, buildTableAccessMethod, buildTablespace } from '../ast/build/relations.ts';
import { buildFunctionType, buildInterval, buildSimpleTypeName, buildTypeName } from '../ast/build/type-names.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import { nodeAt, type BuildContext } from '../ast/cst.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import { queryDialect } from './dialect.ts';
import { momentOf } from './resolve.ts';

declare const clauseBrand: unique symbol;

/** A statement or a part of a statement that `parseClause` can parse on its own. `Result` is the type of its AST. The values are the members of `clauses`. */
export interface Clause<Result> {
	/** The start token of the parse. */
	readonly mode: string;
	readonly build: (ctx: BuildContext, node: CstNode) => Result;
	/** Only the type has this field. It stops a caller from writing a clause by hand. */
	readonly [clauseBrand]: true;
}

const defineClause = <Result>(mode: string, build: Clause<Result>['build']): Clause<Result> => ({ mode, build }) as Clause<Result>;

/** A build function for a rule that can have no text, which gives null. */
const buildFilled =
	<Result>(build: Clause<Result>['build']): Clause<Result | null>['build'] =>
	(ctx, node) =>
		node.children.length === 0 ? null : build(ctx, node);

/** The clauses by the names of their rules in `gram.y`. */
export const clauses = {
	/** An expression, as `pg_get_expr` gives a column default or the condition of a check, such as `lower(email) <> 'x'`. */
	a_expr: defineClause('MODE_a_expr', buildExpression),
	/** An expression without operators such as `AND`, `IN` and `IS NULL` outside of parentheses, such as `a + 1`. */
	b_expr: defineClause('MODE_b_expr', buildExpression),
	/** An expression without an operator outside of parentheses, such as `lower(email)` or `(a + b)`. */
	c_expr: defineClause('MODE_c_expr', buildExpression),
	/** A constant, such as `DATE '2020-01-01'`. A constant with a type is a cast of a string. */
	AexprConst: defineClause('MODE_AexprConst', buildConstant),
	/** A list of expressions, such as `lower(a), (a + b)`. */
	expr_list: defineClause('MODE_expr_list', buildExpressionList),
	/** A type name, such as `numeric(10, 2)[]`. */
	Typename: defineClause('MODE_TYPE_NAME', buildTypeName),
	/** A type name without array bounds and `SETOF`, such as `numeric(10, 2)`. */
	SimpleTypename: defineClause('MODE_SimpleTypename', buildSimpleTypeName),
	/** A type of a function argument or result, such as `users.id%TYPE`. */
	func_type: defineClause('MODE_func_type', buildFunctionType),
	/** The fields of an interval type or no text, such as `DAY TO SECOND(3)`. */
	opt_interval: defineClause('MODE_opt_interval', buildInterval),
	/** A column of an index with its options, such as `lower(email) DESC NULLS LAST`. */
	index_elem: defineClause('MODE_index_elem', buildIndexElement),
	/** A constraint of a table as `pg_get_constraintdef` gives it, such as `CHECK ((a > 0)) NOT VALID`. */
	TableConstraint: defineClause('MODE_TableConstraint', buildTableConstraint),
	/** An element of an `EXCLUDE` constraint, such as `room WITH =`. */
	ExclusionConstraintElem: defineClause('MODE_ExclusionConstraintElem', buildExclusionElement),
	/** One name, such as `users`. The result is a path with one part. */
	name: defineClause('MODE_name', buildQualifiedName),
	/** A list of names, such as `a, b`. */
	name_list: defineClause('MODE_name_list', buildNameList),
	/** A list of names in parentheses or no text, such as `(a, b)`. */
	opt_name_list: defineClause('MODE_opt_name_list', buildOptionalNameList),
	/** A name with an optional schema, such as `app.email_ops`. */
	any_name: defineClause('MODE_any_name', buildQualifiedName),
	/** The name of a relation with an optional schema, such as `app.users`. */
	qualified_name: defineClause('MODE_qualified_name', buildQualifiedName),
	/** A list of relation names, such as `app.users, posts`. */
	qualified_name_list: defineClause('MODE_qualified_name_list', buildQualifiedNameList),
	/** The names after the first name of a dotted name, such as `.users.id`. */
	attrs: defineClause('MODE_attrs', buildQualifiedName),
	/** A list of columns, such as `id, email`. */
	columnList: defineClause('MODE_columnList', buildNameList),
	/** A list of columns in parentheses or no text, such as `(id, email)`. */
	opt_column_list: defineClause('MODE_opt_column_list', buildOptionalColumns),
	/** An operator with an optional schema, such as `pg_catalog.+`. */
	any_operator: defineClause('MODE_any_operator', buildOperatorName),
	/** An operator without a schema, such as `@>`. */
	all_Op: defineClause('MODE_all_Op', buildOperatorName),
	/** An arithmetic operator or a comparison, such as `<=`. */
	MathOp: defineClause('MODE_MathOp', buildOperatorName),
	/** An operator that is no arithmetic operator and no comparison, or any operator in `OPERATOR()`, such as `OPERATOR(pg_catalog.+)`. */
	qual_Op: defineClause('MODE_qual_Op', buildOperatorName),
	/** Any operator, also in `OPERATOR()`, such as `+` or `OPERATOR(pg_catalog.+)`. */
	qual_all_Op: defineClause('MODE_qual_all_Op', buildOperatorName),
	/** An operator that can stand before `ANY` or `ALL`, such as `NOT LIKE`. */
	subquery_Op: defineClause('MODE_subquery_Op', buildOperatorName),
	/** A string, such as `'a'`. */
	Sconst: defineClause('MODE_Sconst', buildStringLiteral),
	/** A number with an optional sign, such as `-1.5`. */
	NumericOnly: defineClause('MODE_NumericOnly', buildNumericOnly),
	/** A function call without `FILTER` and `OVER`, such as `count(DISTINCT a)`. */
	func_application: defineClause('MODE_func_application', buildFunctionExpression),
	/** A function call with all its clauses, such as `sum(a) FILTER (WHERE b) OVER w`. */
	func_expr: defineClause('MODE_func_expr', buildFunctionExpression),
	/** A function call without `FILTER` and `OVER`, or a function with its own syntax, such as `COALESCE(a, 0)`. */
	func_expr_windowless: defineClause('MODE_func_expr_windowless', buildFunctionExpression),
	/** A function with its own syntax, such as `EXTRACT(YEAR FROM a)`. */
	func_expr_common_subexpr: defineClause('MODE_func_expr_common_subexpr', buildFunctionExpression),
	/** A JSON aggregate without `FILTER` and `OVER`, such as `JSON_ARRAYAGG(a ORDER BY b)`. */
	json_aggregate_func: defineClause('MODE_json_aggregate_func', buildFunctionExpression),
	/** An argument of a function call with an optional name, such as `a => 1`. */
	func_arg_expr: defineClause('MODE_func_arg_expr', buildFunctionArgument),
	/** The items of `XMLFOREST` or `XMLATTRIBUTES`, such as `a AS x, b`. */
	labeled_expr_list: defineClause('MODE_labeled_expr_list', buildLabeledExpressions),
	/** One field or subscript after a value, such as `[1]`. */
	indirection_el: defineClause('MODE_indirection_el', buildIndirectionStep),
	/** The fields and subscripts after a value, such as `.address[1]`. */
	indirection: defineClause('MODE_indirection', buildIndirectionSteps),
	/** The fields and subscripts after a value or no text, such as `[1:2]`. */
	opt_indirection: defineClause('MODE_opt_indirection', buildIndirectionSteps),
	/** A window in parentheses, such as `(PARTITION BY a ORDER BY b)`. */
	window_specification: defineClause('MODE_window_specification', buildWindowSpecification),
	/** A window of a `WINDOW` clause, such as `w AS (PARTITION BY a)`. */
	window_definition: defineClause('MODE_window_definition', buildWindowDefinition),
	/** An `OVER` clause or no text, such as `OVER w`. */
	over_clause: defineClause('MODE_over_clause', buildOver),
	/** The frame of a window or no text, such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. */
	opt_frame_clause: defineClause('MODE_opt_frame_clause', buildFilled(buildWindowFrame)),
	/** A bound of the frame of a window, such as `1 PRECEDING`. */
	frame_bound: defineClause('MODE_frame_bound', buildFrameBound),
	/** A query in parentheses, such as `(SELECT 1)`. */
	select_with_parens: defineClause('MODE_select_with_parens', buildSelectStatement),
	/** A query without parentheses around it, such as `SELECT 1 ORDER BY 1`. */
	select_no_parens: defineClause('MODE_select_no_parens', buildSelectStatement),
	/** A query without its own `WITH`, `ORDER BY`, `LIMIT` and locking clauses, or a query in parentheses, such as `(SELECT 1 LIMIT 1)`. */
	select_clause: defineClause('MODE_select_clause', buildSelectStatement),
	/** A query without its own `WITH`, `ORDER BY`, `LIMIT` and locking clauses, such as `SELECT 1 UNION SELECT 2`. */
	simple_select: defineClause('MODE_simple_select', buildSelectStatement),
	/** A query with or without parentheses, such as `VALUES (1), (2)`. */
	SelectStmt: defineClause('MODE_SelectStmt', buildSelectStatement),
	/** An `INSERT` statement, such as `INSERT INTO users (id) VALUES (1)`. */
	InsertStmt: defineClause('MODE_InsertStmt', buildInsert),
	/** An `UPDATE` statement, such as `UPDATE users SET id = 1`. */
	UpdateStmt: defineClause('MODE_UpdateStmt', buildUpdate),
	/** A `DELETE` statement, such as `DELETE FROM users WHERE id = 1`. */
	DeleteStmt: defineClause('MODE_DeleteStmt', buildDelete),
	/** A `MERGE` statement, such as `MERGE INTO a USING b ON a.id = b.id WHEN MATCHED THEN DELETE`. */
	MergeStmt: defineClause('MODE_MergeStmt', buildMerge),
	/** A `SELECT`, `INSERT`, `UPDATE`, `DELETE` or `MERGE` statement, such as `DELETE FROM users`. */
	PreparableStmt: defineClause('MODE_PreparableStmt', buildPreparableStatement),
	/** A `CREATE VIEW` statement, such as `CREATE VIEW v AS SELECT 1`. */
	ViewStmt: defineClause('MODE_ViewStmt', buildCreateView),
	/** A `CREATE MATERIALIZED VIEW` statement, such as `CREATE MATERIALIZED VIEW v AS SELECT 1`. */
	CreateMatViewStmt: defineClause('MODE_CreateMatViewStmt', buildCreateMaterializedView),
	/** A `WITH` clause, such as `WITH c AS (SELECT 1)`. */
	with_clause: defineClause('MODE_with_clause', buildWithClause),
	/** A `WITH` clause or no text, such as `WITH c AS (SELECT 1)`. */
	opt_with_clause: defineClause('MODE_opt_with_clause', buildOptionalWithClause),
	/** A query of a `WITH` clause with its name, such as `c (id) AS (SELECT 1)`. */
	common_table_expr: defineClause('MODE_common_table_expr', buildCommonTableExpression),
	/** A `SEARCH` clause or no text, such as `SEARCH DEPTH FIRST BY id SET position`. */
	opt_search_clause: defineClause('MODE_opt_search_clause', buildFilled(buildSearchClause)),
	/** A `CYCLE` clause or no text, such as `CYCLE id SET is_cycle USING path`. */
	opt_cycle_clause: defineClause('MODE_opt_cycle_clause', buildFilled(buildCycleClause)),
	/** A `DISTINCT` clause, such as `DISTINCT ON (a)`. */
	distinct_clause: defineClause('MODE_distinct_clause', buildDistinct),
	/** The output columns of a query, such as `id, lower(email) AS email`. */
	target_list: defineClause('MODE_target_list', buildTargetList),
	/** An `INTO` clause or no text, such as `INTO TEMPORARY copy`. */
	into_clause: defineClause('MODE_into_clause', buildFilled(buildInto)),
	/** The items of a `FROM` clause, such as `users u, posts`. */
	from_list: defineClause('MODE_from_list', buildFromList),
	/** One item of a `FROM` clause, such as `users u JOIN posts p ON p.user_id = u.id`. */
	table_ref: defineClause('MODE_table_ref', buildTableReference),
	/** A relation with an optional `ONLY`, such as `ONLY app.users`. */
	relation_expr: defineClause('MODE_relation_expr', (ctx, node) => buildRelationExpression(ctx, node, null, null)),
	/** The table of an `UPDATE` or `DELETE` statement with an optional alias, such as `ONLY users AS u`. */
	relation_expr_opt_alias: defineClause('MODE_relation_expr_opt_alias', (ctx, node) => buildRelationExpression(ctx, node, null, null)),
	/** An alias of an item of a `FROM` clause, such as `AS u (id, email)`. */
	alias_clause: defineClause('MODE_alias_clause', buildAlias),
	/** A `TABLESAMPLE` clause, such as `TABLESAMPLE system (10) REPEATABLE (1)`. */
	tablesample_clause: defineClause('MODE_tablesample_clause', buildTableSample),
	/** The column definitions of a function in a `FROM` clause, such as `a integer, b text`. */
	TableFuncElementList: defineClause('MODE_TableFuncElementList', buildFunctionColumns),
	/** A column of `XMLTABLE`, such as `id integer PATH '@id' NOT NULL`. */
	xmltable_column_el: defineClause('MODE_xmltable_column_el', buildXmlTableColumn),
	/** A `WHERE` clause or no text, such as `WHERE a > 0`. */
	where_clause: defineClause('MODE_where_clause', buildWhere),
	/** The `WHERE` clause of an `UPDATE` or `DELETE` statement or no text, such as `WHERE CURRENT OF c`. */
	where_or_current_clause: defineClause('MODE_where_or_current_clause', buildWhereOrCurrent),
	/** The items of a `GROUP BY` clause, such as `a, ROLLUP (b, c)`. */
	group_by_list: defineClause('MODE_group_by_list', buildGroupingElements),
	/** An `ORDER BY` clause, such as `ORDER BY a DESC, b`. */
	sort_clause: defineClause('MODE_sort_clause', buildSortClause),
	/** The items of an `ORDER BY` clause, such as `a DESC, b`. */
	sortby_list: defineClause('MODE_sortby_list', buildSortList),
	/** The locking clauses of a query, such as `FOR UPDATE OF users NOWAIT`. The result of `FOR READ ONLY` is an empty list. */
	for_locking_clause: defineClause('MODE_for_locking_clause', buildLockingClause),
	/** The assignments of an `UPDATE` statement, such as `a = 1, (b, c) = (2, 3)`. */
	set_clause_list: defineClause('MODE_set_clause_list', buildSetClauses),
	/** A column that an `UPDATE` statement sets, such as `address.city`. */
	set_target: defineClause('MODE_set_target', buildAssignmentTarget),
	/** An `ON CONFLICT` clause or no text, such as `ON CONFLICT (id) DO NOTHING`. */
	opt_on_conflict: defineClause('MODE_opt_on_conflict', buildOnConflict),
	/** A `WHEN` clause of a `MERGE` statement, such as `WHEN MATCHED THEN DELETE`. */
	merge_when_clause: defineClause('MODE_merge_when_clause', buildMergeWhenClause),
	/** A `RETURNING` clause or no text, such as `RETURNING id`. */
	returning_clause: defineClause('MODE_returning_clause', buildReturning),
	/** The value of an option, such as `on` or `70`. */
	def_arg: defineClause('MODE_def_arg', buildDefinitionArgument),
	/** One option of a relation, such as `toast.autovacuum_enabled = false`. */
	reloption_elem: defineClause('MODE_reloption_elem', buildDefinitionElement),
	/** The options of a relation in parentheses, such as `(fillfactor = 70)`. */
	reloptions: defineClause('MODE_reloptions', buildRelationOptions),
	/** A `WITH` clause with options or no text, such as `WITH (security_barrier = true)`. */
	opt_reloptions: defineClause('MODE_opt_reloptions', buildOptionalRelationOptions),
	/** A `TABLESPACE` clause or no text, such as `TABLESPACE fast`. */
	OptTableSpace: defineClause('MODE_OptTableSpace', buildTablespace),
	/** A `USING` clause with the access method of a table or no text, such as `USING heap`. */
	table_access_method_clause: defineClause('MODE_table_access_method_clause', buildTableAccessMethod),
	/** The input of a JSON function, such as `data FORMAT JSON`. */
	json_value_expr: defineClause('MODE_json_value_expr', buildJsonInput),
	/** A key and a value of a JSON object, such as `'id' : id`. */
	json_name_and_value: defineClause('MODE_json_name_and_value', buildJsonKeyValue),
	/** A `FORMAT` clause, such as `FORMAT JSON`. */
	json_format_clause: defineClause('MODE_json_format_clause', buildJsonFormat),
	/** A `FORMAT` clause or no text, such as `FORMAT JSON ENCODING UTF8`. */
	json_format_clause_opt: defineClause('MODE_json_format_clause_opt', buildOptionalJsonFormat),
	/** The `RETURNING` clause of a JSON function or no text, such as `RETURNING jsonb`. */
	json_returning_clause_opt: defineClause('MODE_json_returning_clause_opt', buildJsonReturning),
	/** The `PASSING` clause of a JSON function or no text, such as `PASSING a AS x`. */
	json_passing_clause_opt: defineClause('MODE_json_passing_clause_opt', buildJsonPassing),
	/** An `ON ERROR` clause or no text, such as `NULL ON ERROR`. */
	json_on_error_clause_opt: defineClause('MODE_json_on_error_clause_opt', buildJsonOnError),
	/** The `ON EMPTY` and `ON ERROR` clauses or no text, such as `NULL ON EMPTY ERROR ON ERROR`. */
	json_behavior_clause_opt: defineClause('MODE_json_behavior_clause_opt', buildJsonBehaviorClause),
	/** The columns of `JSON_TABLE`, such as `id FOR ORDINALITY, name text PATH '$.name'`. */
	json_table_column_definition_list: defineClause('MODE_json_table_column_definition_list', buildJsonTableColumns),
	/** The `PASSING` clause of `XMLEXISTS`, such as `PASSING BY REF data`. */
	xmlexists_argument: defineClause('MODE_xmlexists_argument', buildXmlPassing),
};

export interface ParsedClause<Result> {
	/** The AST of the clause, or null if the text has an error. It is also null for a clause such as `where_clause` that can have no text and has none. */
	readonly ast: Result | null;
	/** The root node. Its kind is `error` if the text has a syntax error. */
	readonly cst: CstNode;
	/** The first error as Postgres reports it, or no error. */
	readonly errors: readonly ParseError[];
}

const runner = new ParseRunner(queryDialect, grammarOf(queryDialect.tables));
const productionTexts = readProductionTexts(queryDialect.tables);

/**
 * Parses a text that holds one clause and nothing else, for example a column default.
 *
 * @example
 * parseClause(clauses.a_expr, "lower(email) <> 'x'").ast?.kind; // 'binaryExpression'
 */
export function parseClause<Result>(clause: Clause<Result>, source: string): ParsedClause<Result> {
	const { cst, errors } = runner.parseClause(source, clause.mode);
	const ast = errors.length > 0 ? null : clause.build({ source, productionTexts, builders: {} }, nodeAt(cst, 1));
	return { ast, cst, errors };
}

export interface SameClauseOptions {
	/** The type of the column that owns the expression. A cast of the whole expression to this type makes no difference. */
	readonly type?: string;
	/** The types of the columns that the expression can name, by column name. A cast of a column to its own type makes no difference. */
	readonly columnTypes?: Readonly<Record<string, string>>;
	/** The table that owns the expression. A column with this table before its name is the column without it. */
	readonly table?: string;
	/** The new names of renamed columns of the table, by old name. Postgres renames a column in the expressions that use it. */
	readonly renamedColumns?: Readonly<Record<string, string>>;
}

export interface NormalizeContext {
	readonly columnTypes: Readonly<Record<string, Plain | null>>;
	readonly table: string | undefined;
	readonly renamedColumns: Readonly<Record<string, string>>;
	/** The tables by the aliases that Postgres made for them, filled during the walk. */
	readonly tablesByAlias: Map<string, string>;
}

const literalKinds = new Set(['stringLiteral', 'integerLiteral', 'numericLiteral', 'booleanLiteral', 'nullLiteral']);

const intervalUnits: Readonly<Record<string, readonly [part: 0 | 1 | 2, factor: number]>> = {
	year: [0, 12], yr: [0, 12], y: [0, 12], month: [0, 1], mon: [0, 1], week: [1, 7], w: [1, 7], day: [1, 1], d: [1, 1],
	hour: [2, 3_600_000_000], hr: [2, 3_600_000_000], h: [2, 3_600_000_000], minute: [2, 60_000_000], min: [2, 60_000_000], m: [2, 60_000_000],
	second: [2, 1_000_000], sec: [2, 1_000_000], s: [2, 1_000_000], millisecond: [2, 1000], ms: [2, 1000], microsecond: [2, 1], us: [2, 1],
};

/** An interval as months, days and microseconds, or the text if it has another form than `1 day 2 hours 00:00:03`. */
function canonicalInterval(text: string): string {
	const parts = [0, 0, 0];
	const pattern = /\s*(?:([+-]?)(\d+):(\d+)(?::(\d+(?:\.\d+)?))?|([+-]?\d+(?:\.\d+)?)\s*([a-z]+))/giy;
	let end = 0;
	for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
		end = pattern.lastIndex;
		if (match[6] === undefined) {
			const sign = match[1] === '-' ? -1 : 1;
			parts[2] += sign * (Number(match[2]) * 3_600_000_000 + Number(match[3]) * 60_000_000 + Math.round(Number(match[4] ?? 0) * 1_000_000));
			continue;
		}
		const word = match[6].toLowerCase();
		const unit = intervalUnits[word] ?? intervalUnits[word.replace(/s$/, '')];
		if (unit === undefined) return text;
		parts[unit[0]] += Math.round(Number(match[5]) * unit[1]);
	}
	return end > 0 && text.slice(end).trim() === '' ? `interval ${parts.join(' ')}` : text;
}

/** The elements of an array text such as `{"1 day",2 hours}`, each changed by `change`. */
const mapArrayText = (text: string, change: (element: string) => string): string =>
	text.replace(/"((?:[^"\\]|\\.)*)"|[^{},"\s][^{},"]*/g, (element, quoted: string | undefined) => (quoted === undefined ? change(element.trim()) : change(quoted.replace(/\\(.)/g, '$1'))));

const numberTypes = new Set(['int2', 'int4', 'int8', 'numeric', 'float4', 'float8']);

/** A string of the type in one spelling, for the types of which Postgres stores the value and not its text. */
function canonicalLiteral(literal: Plain, type: Plain): Plain {
	const name = (type.name as readonly string[]).at(-1);
	const isArray = (type.arrayBounds as readonly unknown[]).length > 0;
	const value = literal.value as string;
	const change = name === 'jsonb' || name === 'json' ? canonicalJson : name === 'timestamptz' ? canonicalMoment : name === 'timetz' ? canonicalTime : name === 'interval' ? canonicalInterval : null;
	if (change !== null) return { ...literal, value: isArray ? mapArrayText(value, change) : change(value) };
	if (name !== undefined && numberTypes.has(name) && !isArray) {
		// Postgres stores an integer outside the range of int4, and a negative number, as a string with a cast.
		const number = parseClause(clauses.a_expr, literal.value as string).ast as Plain | null;
		return number !== null && (number.kind === 'integerLiteral' || number.kind === 'numericLiteral') ? { ...literal, kind: number.kind, value: number.value } : literal;
	}
	return literal;
}

/** A point in time in one spelling: the time in UTC if the text has a time zone, else its fields. */
function canonicalMoment(text: string): string {
	const moment = momentOf(text);
	return moment === null ? text : (moment.instant ?? moment.fields);
}

/** A time of day in one spelling. */
const canonicalTime = (text: string): string => (momentOf(`2000-01-01 ${text}`) === null ? text : canonicalMoment(`2000-01-01 ${text}`));

/**
 * A `json` or `jsonb` value in one spelling, because a difference in white space or in the order of keys does not change the value: without white space, with the
 * keys of each object in order, and with each number as its text, so a large number keeps all its digits.
 */
function canonicalJson(text: string): string {
	const ordered = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(ordered);
		if (typeof value !== 'object' || value === null) return value;
		return Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)).map(([key, item]) => [key, ordered(item)]));
	};
	try {
		const numbers = (_key: string, value: unknown, context?: { source?: string }) => (typeof value === 'number' && context?.source !== undefined ? { '\u0000number': context.source } : value);
		return JSON.stringify(ordered(JSON.parse(text, numbers as (key: string, value: unknown) => unknown)));
	} catch {
		return text;
	}
}

type Plain = { readonly kind: string; readonly [field: string]: unknown };

/** The types between which Postgres casts a string without a change of the value. */
const stringTypes = new Set(['text', 'varchar', 'bpchar']);

const isPlain = (value: unknown): value is Plain => typeof value === 'object' && value !== null && typeof (value as Plain).kind === 'string';
const binary = (operator: string, left: unknown, right: unknown): Plain => ({ kind: 'binaryExpression', operator: [operator], left, right });
const typeKey = (type: unknown): string => JSON.stringify(type);
/** The name of a type without modifiers, or null for an array type and a type of a schema. */
const plainTypeName = (type: Plain): string | null => {
	const name = type.name as readonly string[];
	return name.length === 1 && (type.arrayBounds as readonly unknown[]).length === 0 ? name[0] : null;
};
/** Postgres writes the schema of a type only if the search path does not have it, so a type without a schema matches the type of any schema. */
const withoutSchema = (type: Plain): Plain => ({ ...type, name: (type.name as readonly string[]).slice(-1) });
const isSameType = (left: Plain, right: Plain): boolean => {
	const leftName = plainTypeName(left);
	const rightName = plainTypeName(right);
	if (leftName !== null && rightName !== null && stringTypes.has(leftName) && stringTypes.has(rightName)) return true;
	const hasBothSchemas = (left.name as readonly string[]).length > 1 && (right.name as readonly string[]).length > 1;
	return hasBothSchemas ? typeKey(left) === typeKey(right) : typeKey(withoutSchema(left)) === typeKey(withoutSchema(right));
};

/** The name that Postgres gives a target without an alias, for the expressions for which it writes this name as the alias. */
const targetName = (expression: Plain): string | null => {
	if (expression.kind === 'columnReference' || expression.kind === 'functionCall') return (expression.name as readonly string[]).at(-1) ?? null;
	return null;
};

function parseType(text: string | undefined): Plain | null {
	if (text === undefined) return null;
	const { ast } = parseClause(clauses.Typename, text);
	return ast === null ? null : (normalize(ast, { columnTypes: {}, table: undefined, renamedColumns: {}, tablesByAlias: new Map() }) as Plain);
}

/**
 * The tree without positions, in the form that Postgres stores: `IN` as `= ANY (ARRAY[...])`, `BETWEEN` as two
 * comparisons, `LIKE` as its operator, and without the casts, table names and aliases that Postgres adds or removes.
 */
export function normalize(value: unknown, context: NormalizeContext): unknown {
	if (Array.isArray(value)) return value.map((item) => normalize(item, context));
	if (typeof value !== 'object' || value === null) return value;
	const node: Record<string, unknown> = {};
	for (const [field, child] of Object.entries(value)) {
		if (field !== 'start' && field !== 'end' && field !== 'cst') node[field] = normalize(child, context);
	}
	if (!isPlain(node)) return node;
	switch (node.kind) {
		case 'typeName': {
			// `numeric(6)` is `numeric(6, 0)`.
			const modifiers = node.modifiers as readonly Plain[];
			const name = node.name as readonly string[];
			const withScale = name.at(-1) === 'numeric' && modifiers.length === 2 && modifiers[1].value === 0 ? { ...node, modifiers: [modifiers[0]] } : node;
			return name.length === 2 && name[0] === 'pg_catalog' ? { ...withScale, name: [name[1]] } : withScale;
		}
		case 'functionCall': {
			const name = node.name as readonly string[];
			return name.length === 2 && name[0] === 'pg_catalog' ? { ...node, name: [name[1]] } : node;
		}
		case 'and':
		case 'or':
			return { ...node, operands: (node.operands as Plain[]).flatMap((operand) => (operand.kind === node.kind ? (operand.operands as Plain[]) : [operand])) };
		case 'binaryExpression': {
			// Postgres stores a comparison of two rows as a comparison of each pair of items.
			const [operator] = node.operator as readonly string[];
			const [left, right] = [node.left, node.right] as Plain[];
			const isRowPair = isPlain(left) && isPlain(right) && left.kind === 'row' && right.kind === 'row' && (left.items as unknown[]).length === (right.items as unknown[]).length;
			if (!isRowPair || (node.operator as readonly string[]).length !== 1 || (operator !== '=' && operator !== '<>')) return node;
			return { kind: operator === '=' ? 'and' : 'or', operands: (left.items as unknown[]).map((item, index) => binary(operator, item, (right.items as unknown[])[index])) };
		}
		case 'inList':
			if ((node.values as unknown[]).length === 1) return binary(node.isNegated ? '<>' : '=', node.expression, (node.values as unknown[])[0]);
			return {
				kind: 'arrayComparison',
				expression: node.expression,
				operator: [node.isNegated ? '<>' : '='],
				quantifier: node.isNegated ? 'all' : 'any',
				array: { kind: 'arrayConstructor', elements: node.values },
			};
		case 'between':
			if (node.isSymmetric) return node;
			return node.isNegated
				? { kind: 'or', operands: [binary('<', node.expression, node.lower), binary('>', node.expression, node.upper)] }
				: { kind: 'and', operands: [binary('>=', node.expression, node.lower), binary('<=', node.expression, node.upper)] };
		case 'like':
			if (node.escape !== null) return node;
			return binary(`${node.isNegated ? '!' : ''}~~${node.isCaseInsensitive ? '*' : ''}`, node.expression, node.pattern);
		case 'columnReference': {
			let name = node.name as readonly string[];
			const table = name.length > 1 ? context.tablesByAlias.get(name[name.length - 2]) : undefined;
			if (table !== undefined) name = [...name.slice(0, -2), table, name[name.length - 1]];
			if (name.length > 1 && name[name.length - 2] === context.table) name = name.slice(-1);
			if (name.length === 1 && Object.hasOwn(context.renamedColumns, name[0])) name = [context.renamedColumns[name[0]]];
			return { ...node, name };
		}
		case 'indexElement': {
			const column = node.column as string | null;
			const direction = node.direction ?? 'asc';
			return {
				...node,
				column: column !== null && Object.hasOwn(context.renamedColumns, column) ? context.renamedColumns[column] : column,
				direction,
				nulls: node.nulls ?? (direction === 'desc' ? 'first' : 'last'),
			};
		}
		case 'relation': {
			// Postgres gives a table of a subquery the alias `name_1` if the name is already in use.
			const alias = node.alias as Plain | null;
			const name = (node.name as readonly string[]).at(-1);
			if (alias === null || !new RegExp(`^${name}_\\d+$`).test(alias.name as string) || (alias.columns as readonly unknown[]).length > 0) return node;
			context.tablesByAlias.set(alias.name as string, name as string);
			return { ...node, alias: null };
		}
		case 'case':
			// Postgres stores a CASE without ELSE with `ELSE NULL`.
			return isPlain(node.defaultResult) && node.defaultResult.kind === 'nullLiteral' ? { ...node, defaultResult: null } : node;
		case 'target':
			return node.alias !== null && node.alias === targetName(node.expression as Plain) ? { ...node, alias: null } : node;
		case 'cast': {
			const inner = node.expression as Plain;
			// Postgres gives a literal the type that its place needs and stores the literal with a cast to that type.
			if (literalKinds.has(inner.kind)) return inner.kind === 'stringLiteral' ? canonicalLiteral(inner, node.type as Plain) : inner;
			if (inner.kind === 'columnReference') {
				const name = inner.name as readonly string[];
				const columnType = context.columnTypes[name[name.length - 1]];
				if (columnType != null && isSameType(node.type as Plain, columnType)) return inner;
			}
			return node;
		}
		default:
			return node;
	}
}

/**
 * True if the two texts of one clause mean the same, for example the default of a column as the schema has it and as
 * `pg_get_expr` gives it. Parentheses, the case of keywords, the spelling of a type and the casts that Postgres adds
 * make no difference. A literal with a cast is equal to the literal without it, so a change of only the type of a
 * literal is not seen. A text with an error is equal only to the same text. The clause must give a node or a list of
 * nodes. Two lists are equal if they have equal nodes in the same order.
 *
 * @example
 * isSameClause(clauses.a_expr, "email <> 'x' and age in (1, 2)", "(((email)::text <> 'x'::text) AND (age = ANY (ARRAY[1, 2])))", { columnTypes: { email: 'varchar(255)' } }); // true
 * isSameClause(clauses.Typename, 'int', 'integer'); // true
 */
export function isSameClause(clause: Clause<AstNode | readonly AstNode[] | null>, left: string, right: string, options: SameClauseOptions = {}): boolean {
	/** The AST, which is null for a clause without text, or undefined for a text with an error. */
	const astOf = (source: string): AstNode | readonly AstNode[] | null | undefined => {
		try {
			const { ast, errors } = parseClause(clause, source);
			return errors.length > 0 ? undefined : ast;
		} catch {
			return undefined;
		}
	};
	const leftAst = astOf(left);
	const rightAst = astOf(right);
	return leftAst === undefined || rightAst === undefined ? left.trim() === right.trim() : hasSameMeaning(leftAst, rightAst, options);
}

/**
 * True if the two nodes mean the same, with the rules of `isSameClause`. The nodes can come from `parseClause`, from a
 * statement or from `walk`, for example the `expression` of two columns of an index.
 *
 * @example
 * isSameNode(parseClause(clauses.a_expr, 'a in (1, 2)').ast!, parseClause(clauses.a_expr, '(a = ANY (ARRAY[1, 2]))').ast!); // true
 */
export function isSameNode(left: AstNode, right: AstNode, options: SameClauseOptions = {}): boolean {
	return hasSameMeaning(left, right, options);
}

function hasSameMeaning(left: AstNode | readonly AstNode[] | null, right: AstNode | readonly AstNode[] | null, options: SameClauseOptions): boolean {
	const type = parseType(options.type);
	const columnTypes = Object.fromEntries(Object.entries(options.columnTypes ?? {}).map(([name, text]) => [name, parseType(text)]));
	const keyOf = (ast: AstNode | readonly AstNode[] | null): string => {
		const context: NormalizeContext = { columnTypes, table: options.table, renamedColumns: options.renamedColumns ?? {}, tablesByAlias: new Map() };
		let tree = normalize(ast, context);
		// A subquery can use a column before the FROM clause that gives the alias, so the aliases need a second walk.
		if (context.tablesByAlias.size > 0) tree = normalize(tree, context);
		if (type !== null && isPlain(tree) && tree.kind === 'cast' && isSameType(tree.type as Plain, type)) tree = tree.expression;
		if (type !== null && isPlain(tree) && tree.kind === 'stringLiteral') tree = canonicalLiteral(tree, type);
		return JSON.stringify(tree);
	};
	return keyOf(left) === keyOf(right);
}
