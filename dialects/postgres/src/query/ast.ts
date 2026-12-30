import {
	buildColumnClauses,
	buildColumnDefinition,
	buildExclusionElement,
	buildSequenceOptions,
	buildTableConstraint,
} from '../ast/build/columns.ts';
import {
	buildAssignmentTarget,
	buildConflictTarget,
	buildCurrentOf,
	buildDelete,
	buildIndexElement,
	buildIndexElementList,
	buildInsert,
	buildInsertTarget,
	buildMerge,
	buildMergeDelete,
	buildMergeInsert,
	buildMergeUpdate,
	buildMergeWhenClause,
	buildOnConflict,
	buildReturning,
	buildReturningAlias,
	buildSetClauses,
	buildUpdate,
} from '../ast/build/dml.ts';
import {
	buildExpression,
	buildExpressionList,
	buildIndirectionStep,
	buildIndirectionSteps,
	buildStringLiteral,
	buildWhenClause,
} from '../ast/build/expressions.ts';
import {
	buildFrameBound,
	buildFunctionArgument,
	buildFunctionExpression,
	buildJsonBehaviorClause,
	buildJsonInput,
	buildJsonKeyValue,
	buildJsonOnError,
	buildJsonPassing,
	buildJsonReturning,
	buildLabeledExpressions,
	buildOptionalJsonFormat,
	buildOver,
	buildSortClause,
	buildWindowDefinition,
	buildWindowFrame,
	buildWindowSpecification,
} from '../ast/build/functions.ts';
import { buildCreateIndex } from '../ast/build/indexes.ts';
import { buildNameList, buildOperatorName, buildQualifiedName, buildQualifiedNameList } from '../ast/build/names.ts';
import { buildDefinitionArgument, buildDefinitionElement, buildNumericOnly } from '../ast/build/options.ts';
import { buildCreatePolicy } from '../ast/build/policy-statements.ts';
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
	buildRowsFromItem,
	buildSearchClause,
	buildSelectStatement,
	buildTableReference,
	buildTableSample,
	buildTargetList,
	buildXmlNamespace,
	buildXmlTableColumn,
} from '../ast/build/queries.ts';
import { buildOptionalRelationOptions, buildTableAccessMethod, buildTablespace } from '../ast/build/relations.ts';
import { buildRoleList } from '../ast/build/roles.ts';
import { buildInterval, buildTypeName } from '../ast/build/type-names.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import type { BuildContext } from '../ast/cst.ts';
import type { Relation } from '../ast/types/queries.ts';
import type { ColumnClause } from '../ast/types/tables.ts';
import type { CstNodes } from '../generated/cst.ts';
import { defineAst, defineAstOfKind, defineListOfKind, defineOptionalAst } from './definition.ts';

const buildRelation = (ctx: BuildContext, node: CstNodes['relation_expr']): Relation =>
	buildRelationExpression(ctx, node, null, null);
const buildClauseList = (ctx: BuildContext, node: CstNodes['ColQualList']): ColumnClause[] =>
	buildColumnClauses(ctx, node).clauses;
/** The clause of a text that has only one. The rule is a list, because the attributes of a clause, such as `DEFERRABLE`, are items of their own. */
const buildOnlyClause = (ctx: BuildContext, node: CstNodes['ColQualList']): ColumnClause | null => {
	const { clauses, collation } = buildColumnClauses(ctx, node);
	return clauses.length === 1 && collation === null ? clauses[0] : null;
};

// Every export of this file is a definition, because the entry point exports the whole file as `ast`.
// A definition comes after the definitions of its parts.

/** An expression, as `pg_get_expr` gives a column default or the condition of a check, such as `lower(email) <> 'x'`. */
export const expression = defineAst('MODE_a_expr', buildExpression);
/** A list of expressions, such as `lower(a), (a + b)`. */
export const expressionList = defineAst('MODE_expr_list', buildExpressionList);
/** The fields and subscripts after a value or no text, such as `.address[1]`. */
export const indirection = defineAst('MODE_opt_indirection', buildIndirectionSteps);
/** One field or subscript after a value, such as `[1]`. */
export const indirectionStep = defineAst('MODE_indirection_el', buildIndirectionStep);
/** A `WHEN` clause of a `CASE` expression, such as `WHEN a > 0 THEN 'positive'`. */
export const whenClause = defineAst('MODE_when_clause', buildWhenClause, { condition: expression, result: expression });
/** A string, such as `'a'`. */
export const stringLiteral = defineAst('MODE_Sconst', buildStringLiteral);
/** A number with an optional sign, such as `-1.5`. The result for a number such as `1` is an `integerLiteral`. */
export const numericLiteral = defineAst('MODE_NumericOnly', buildNumericOnly);
/** A type name, such as `numeric(10, 2)[]`. */
export const typeName = defineAst('MODE_TYPE_NAME', buildTypeName, { modifiers: expressionList });
/** The fields of an interval type or no text, such as `DAY TO SECOND(3)`. */
export const intervalFields = defineAst('MODE_opt_interval', buildInterval);
/** A name with an optional schema, such as `app.users`. */
export const qualifiedName = defineAst('MODE_qualified_name', buildQualifiedName);
/** A list of names with an optional schema, such as `app.users, posts`. */
export const qualifiedNameList = defineAst('MODE_qualified_name_list', buildQualifiedNameList);
/** A list of names, such as `a, b`. */
export const nameList = defineAst('MODE_name_list', buildNameList);
/** An operator as an expression has it, such as `+`, `NOT LIKE` or `OPERATOR(pg_catalog.+)`. */
export const operator = defineAst('MODE_subquery_Op', buildOperatorName);
/** An operator with an optional schema, without `OPERATOR()`, such as `pg_catalog.+`. */
export const qualifiedOperator = defineAst('MODE_any_operator', buildOperatorName);
/** A function call with all its clauses, or a function with its own syntax, such as `sum(a) FILTER (WHERE b) OVER w`. */
export const functionExpression = defineAst('MODE_func_expr', buildFunctionExpression);
/** An argument of a function call with an optional name, such as `a => 1`. */
export const functionArgument = defineAst('MODE_func_arg_expr', buildFunctionArgument);
/** The items of `XMLFOREST` or `XMLATTRIBUTES`, such as `a AS x, b`. */
export const labeledExpressionList = defineAst('MODE_labeled_expr_list', buildLabeledExpressions);
/** An `ORDER BY` clause, such as `ORDER BY a DESC, b`. */
export const orderBy = defineAst('MODE_sort_clause', buildSortClause);
/** A bound of the frame of a window, such as `1 PRECEDING`. */
export const frameBound = defineAst('MODE_frame_bound', buildFrameBound, { offset: expression });
/** The frame of a window or no text, such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. */
export const windowFrame = defineOptionalAst('MODE_opt_frame_clause', buildWindowFrame, {
	startBound: frameBound,
	endBound: frameBound,
});
/** A window in parentheses, such as `(PARTITION BY a ORDER BY b)`. */
export const windowSpecification = defineAst('MODE_window_specification', buildWindowSpecification, {
	partitionBy: expressionList,
	orderBy,
	frame: windowFrame,
});
/** A window of a `WINDOW` clause, such as `w AS (PARTITION BY a)`. */
export const windowDefinition = defineAst('MODE_window_definition', buildWindowDefinition, {
	specification: windowSpecification,
});
/** An `OVER` clause or no text, such as `OVER w`. */
export const over = defineAst('MODE_over_clause', buildOver);
/** A `WITH` clause or no text, such as `WITH c AS (SELECT 1)`. */
const withClause = defineAst('MODE_opt_with_clause', buildOptionalWithClause);
/** A `DISTINCT` clause, such as `DISTINCT ON (a)`. */
export const distinct = defineAst('MODE_distinct_clause', buildDistinct, { on: expressionList });
/** The output columns of a query, such as `id, lower(email) AS email`. */
export const targetList = defineAst('MODE_target_list', buildTargetList);
/** An `INTO` clause or no text, such as `INTO TEMPORARY copy`. */
export const into = defineOptionalAst('MODE_into_clause', buildInto, { table: qualifiedName });
/** The items of a `FROM` clause, such as `users u, posts`. */
export const fromList = defineAst('MODE_from_list', buildFromList);
/** The items of a `GROUP BY` clause, such as `a, ROLLUP (b, c)`. */
export const groupByList = defineAst('MODE_group_by_list', buildGroupingElements);
/** The locking clauses of a query, such as `FOR UPDATE OF users NOWAIT`. The result of `FOR READ ONLY` is an empty list. */
export const locking = defineAst('MODE_for_locking_clause', buildLockingClause);
/** A query with or without parentheses, such as `VALUES (1), (2)`. */
export const select = defineAst('MODE_SelectStmt', buildSelectStatement, {
	with: withClause,
	distinct,
	targets: targetList,
	into,
	from: fromList,
	where: expression,
	groupBy: groupByList,
	having: expression,
	orderBy,
	limit: expression,
	offset: expression,
	locking,
});
/** The table of an `INSERT` statement, such as `app.users`. The node does not hold an alias, because the alias is a field of the `insert` node. */
export const insertTarget = defineAst('MODE_insert_target', buildInsertTarget, { name: qualifiedName });
/** The columns of an index, such as `lower(email) DESC, id`. */
export const indexElementList = defineAst('MODE_index_params', buildIndexElementList);
/** The target of an `ON CONFLICT` clause or no text, such as `(id) WHERE a > 0`. The result of `ON CONSTRAINT name` is a `conflictConstraint`. */
export const conflictTarget = defineAst('MODE_opt_conf_expr', buildConflictTarget, {
	elements: indexElementList,
	where: expression,
});
/** The assignments of an `UPDATE` statement, such as `a = 1, (b, c) = (2, 3)`. */
export const assignmentList = defineAst('MODE_set_clause_list', buildSetClauses);
/** An `ON CONFLICT` clause or no text, such as `ON CONFLICT (id) DO NOTHING`. */
export const onConflict = defineAst('MODE_opt_on_conflict', buildOnConflict, {
	target: conflictTarget,
	assignments: assignmentList,
	where: expression,
});
/** A `RETURNING` clause or no text, such as `RETURNING id`. */
export const returning = defineAst('MODE_returning_clause', buildReturning, { targets: targetList });
/** An `INSERT` statement, such as `INSERT INTO users (id) VALUES (1)`. */
export const insert = defineAst('MODE_InsertStmt', buildInsert, {
	with: withClause,
	table: insertTarget,
	query: select,
	onConflict,
	returning,
});
/** An alias of an item of a `FROM` clause, such as `AS u (id, email)`. */
export const alias = defineAst('MODE_alias_clause', buildAlias, { columns: nameList });
/** A `TABLESAMPLE` clause, such as `TABLESAMPLE system (10) REPEATABLE (1)`. */
export const tableSample = defineAst('MODE_tablesample_clause', buildTableSample, {
	method: qualifiedName,
	arguments: expressionList,
	repeatable: expression,
});
/** A relation with an optional `ONLY` and an optional alias, such as `ONLY users AS u`. */
export const relation = defineAst('MODE_relation_expr_opt_alias', buildRelation, {
	name: qualifiedName,
	alias,
	tableSample,
});
/** An `UPDATE` statement, such as `UPDATE users SET id = 1`. */
export const update = defineAst('MODE_UpdateStmt', buildUpdate, {
	with: withClause,
	table: relation,
	assignments: assignmentList,
	from: fromList,
	where: expression,
	returning,
});
/** A `DELETE` statement, such as `DELETE FROM users WHERE id = 1`. */
const deleteStatement = defineAst('MODE_DeleteStmt', buildDelete, {
	with: withClause,
	table: relation,
	using: fromList,
	where: expression,
	returning,
});
/** One item of a `FROM` clause, such as `users u JOIN posts p ON p.user_id = u.id`. */
export const fromItem = defineAst('MODE_table_ref', buildTableReference);
/** A `MERGE` statement, such as `MERGE INTO a USING b ON a.id = b.id WHEN MATCHED THEN DELETE`. */
export const merge = defineAst('MODE_MergeStmt', buildMerge, {
	with: withClause,
	target: relation,
	source: fromItem,
	condition: expression,
	returning,
});
/** A `SELECT`, `INSERT`, `UPDATE`, `DELETE` or `MERGE` statement, such as `DELETE FROM users`. */
export const preparableStatement = defineAst('MODE_PreparableStmt', buildPreparableStatement);
/** A `WITH` clause with options or no text, such as `WITH (security_barrier = true)`. */
export const relationOptions = defineAst('MODE_opt_reloptions', buildOptionalRelationOptions);
/** A `CREATE VIEW` statement, such as `CREATE VIEW v AS SELECT 1`. */
export const createView = defineAst('MODE_ViewStmt', buildCreateView, {
	name: qualifiedName,
	columns: nameList,
	query: select,
});
/** A `USING` clause with the access method of a table or no text, such as `USING heap`. */
export const accessMethod = defineAst('MODE_table_access_method_clause', buildTableAccessMethod);
/** A `TABLESPACE` clause or no text, such as `TABLESPACE fast`. */
export const tablespace = defineAst('MODE_OptTableSpace', buildTablespace);
/** A `CREATE MATERIALIZED VIEW` statement, such as `CREATE MATERIALIZED VIEW v AS SELECT 1`. */
export const createMaterializedView = defineAst('MODE_CreateMatViewStmt', buildCreateMaterializedView, {
	name: qualifiedName,
	columns: nameList,
	query: select,
});
/** A `CREATE INDEX` statement, such as `CREATE INDEX i ON users (lower(email)) WHERE id > 0`. */
export const createIndex = defineAst('MODE_IndexStmt', buildCreateIndex, {
	table: qualifiedName,
	elements: indexElementList,
	include: indexElementList,
	where: expression,
});
/** A list of roles, such as `admin, CURRENT_USER`. */
export const roleList = defineAst('MODE_role_list', buildRoleList);
/** A `CREATE POLICY` statement, such as `CREATE POLICY p ON users USING (id > 0)`. */
export const createPolicy = defineAst('MODE_CreatePolicyStmt', buildCreatePolicy, {
	table: qualifiedName,
	roles: roleList,
	using: expression,
	withCheck: expression,
});
/** A `SEARCH` clause or no text, such as `SEARCH DEPTH FIRST BY id SET position`. */
export const searchClause = defineOptionalAst('MODE_opt_search_clause', buildSearchClause, { columns: nameList });
/** A `CYCLE` clause or no text, such as `CYCLE id SET is_cycle USING path`. */
export const cycleClause = defineOptionalAst('MODE_opt_cycle_clause', buildCycleClause, {
	columns: nameList,
	markValue: expression,
	markDefault: expression,
});
/** A query of a `WITH` clause with its name, such as `c (id) AS (SELECT 1)`. */
export const commonTableExpression = defineAst('MODE_common_table_expr', buildCommonTableExpression, {
	columns: nameList,
	query: preparableStatement,
	search: searchClause,
	cycle: cycleClause,
});
/** The condition of an `UPDATE` or `DELETE` statement on the row of a cursor, such as `CURRENT OF c`. */
export const currentOf = defineAst('MODE_current_of_clause', buildCurrentOf);
/** The column definitions of a function in a `FROM` clause, such as `a integer, b text`. */
export const functionColumnList = defineAst('MODE_TableFuncElementList', buildFunctionColumns);
/** A function of `ROWS FROM` with optional column definitions, such as `f(1) AS (a integer)`. */
export const rowsFromItem = defineAst('MODE_rowsfrom_item', buildRowsFromItem, {
	function: functionExpression,
	columnDefinitions: functionColumnList,
});
/** A column of `XMLTABLE`, such as `id integer PATH '@id' NOT NULL`. */
export const xmlTableColumn = defineAst('MODE_xmltable_column_el', buildXmlTableColumn, {
	type: typeName,
	path: expression,
	defaultValue: expression,
});
/** A namespace of `XMLTABLE`, such as `'http://example.com' AS x`. */
export const xmlNamespace = defineAst('MODE_xml_namespace_el', buildXmlNamespace, { uri: expression });
/** The columns of `JSON_TABLE`, such as `id FOR ORDINALITY, name text PATH '$.name'`. */
export const jsonTableColumnList = defineAst('MODE_json_table_column_definition_list', buildJsonTableColumns);
/** A column that an `UPDATE` statement sets, such as `address.city`. */
export const assignmentTarget = defineAst('MODE_set_target', buildAssignmentTarget, { indirection });
/** A `WHEN` clause of a `MERGE` statement, such as `WHEN MATCHED THEN DELETE`. */
export const mergeWhenClause = defineAst('MODE_merge_when_clause', buildMergeWhenClause, { condition: expression });
/** The `UPDATE` action of a `MERGE` statement, such as `UPDATE SET a = 1`. */
export const mergeUpdate = defineAst('MODE_merge_update', buildMergeUpdate, { assignments: assignmentList });
/** The `DELETE` action of a `MERGE` statement, which is `DELETE`. */
export const mergeDelete = defineAst('MODE_merge_delete', buildMergeDelete);
/** The `INSERT` action of a `MERGE` statement, such as `INSERT (a) VALUES (1)`. */
export const mergeInsert = defineAst('MODE_merge_insert', buildMergeInsert, { values: expressionList });
/** An alias of the old or the new row in a `RETURNING` clause, such as `OLD AS o`. */
export const returningAlias = defineAst('MODE_returning_option', buildReturningAlias);
/** A column of an index with its options, such as `lower(email) DESC NULLS LAST`. */
export const indexElement = defineAst('MODE_index_elem', buildIndexElement, {
	expression,
	collation: qualifiedName,
	operatorClass: qualifiedName,
});
/** A constraint of a table as `pg_get_constraintdef` gives it, such as `CHECK ((a > 0)) NOT VALID`. */
export const tableConstraint = defineAst('MODE_TableConstraint', buildTableConstraint);
/** A `CHECK` constraint of a table, such as `CONSTRAINT positive CHECK (a > 0)`. */
export const checkConstraint = defineAstOfKind('MODE_TableConstraint', buildTableConstraint, 'checkConstraint', {
	expression,
});
/** A `UNIQUE` constraint of a table, such as `UNIQUE (a, b)`. */
export const uniqueConstraint = defineAstOfKind('MODE_TableConstraint', buildTableConstraint, 'uniqueConstraint', {
	columns: nameList,
	include: nameList,
});
/** A `PRIMARY KEY` constraint of a table, such as `PRIMARY KEY (id)`. */
export const primaryKeyConstraint = defineAstOfKind(
	'MODE_TableConstraint',
	buildTableConstraint,
	'primaryKeyConstraint',
	{ columns: nameList, include: nameList },
);
/** A `FOREIGN KEY` constraint of a table, such as `FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`. */
export const foreignKeyConstraint = defineAstOfKind(
	'MODE_TableConstraint',
	buildTableConstraint,
	'foreignKeyConstraint',
	{ columns: nameList, referencedTable: qualifiedName, referencedColumns: nameList, onDeleteColumns: nameList },
);
/** An `EXCLUDE` constraint of a table, such as `EXCLUDE USING gist (room WITH =)`. */
export const exclusionConstraint = defineAstOfKind(
	'MODE_TableConstraint',
	buildTableConstraint,
	'exclusionConstraint',
	{ include: nameList, where: expression },
);
/** A `NOT NULL` constraint of a table, such as `NOT NULL email`. */
export const notNullConstraint = defineAstOfKind('MODE_TableConstraint', buildTableConstraint, 'notNullConstraint');
/** An element of an `EXCLUDE` constraint, such as `room WITH =`. */
export const exclusionElement = defineAst('MODE_ExclusionConstraintElem', buildExclusionElement, {
	element: indexElement,
	operator: qualifiedOperator,
});
/** The default of a column, such as `DEFAULT now()`. */
export const columnDefault = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnDefault', { expression });
/** The expression of a generated column, such as `GENERATED ALWAYS AS (a + b) STORED`. */
export const columnGenerated = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnGenerated', { expression });
/** The options of a sequence without parentheses, such as `START WITH 10 INCREMENT BY 2`. */
export const sequenceOptions = defineAst('MODE_SeqOptList', buildSequenceOptions, {
	dataType: typeName,
	startValue: numericLiteral,
	restart: numericLiteral,
	increment: numericLiteral,
	minValue: numericLiteral,
	maxValue: numericLiteral,
	cache: numericLiteral,
});
/** The identity of a column, such as `GENERATED ALWAYS AS IDENTITY (START WITH 10)`. */
export const columnIdentity = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnIdentity', {
	options: sequenceOptions,
});
/** A `NOT NULL` constraint of a column, such as `CONSTRAINT required NOT NULL`. */
export const columnNotNull = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnNotNull');
/** A `NULL` clause of a column, which is `NULL`. */
export const columnNull = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnNull');
/** A `CHECK` constraint of a column, such as `CHECK (a > 0)`. */
export const columnCheck = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnCheck', { expression });
/** The `CHECK` constraints of a column or no text, such as `CHECK (a > 0) CHECK (a < 9)`. */
export const columnCheckList = defineListOfKind('MODE_ColQualList', buildClauseList, 'columnCheck');
/** A `PRIMARY KEY` constraint of a column, such as `PRIMARY KEY`. */
export const columnPrimaryKey = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnPrimaryKey');
/** A `UNIQUE` constraint of a column, such as `UNIQUE NULLS NOT DISTINCT DEFERRABLE`. */
export const columnUnique = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnUnique');
/** A foreign key of a column, such as `REFERENCES users (id) ON DELETE CASCADE`. */
export const columnForeignKey = defineAstOfKind('MODE_ColQualList', buildOnlyClause, 'columnForeignKey', {
	table: qualifiedName,
	columns: nameList,
	onDeleteColumns: nameList,
});
/** The foreign keys of a column or no text, such as `REFERENCES users REFERENCES people`. */
export const columnForeignKeyList = defineListOfKind('MODE_ColQualList', buildClauseList, 'columnForeignKey');
/** A column of a `CREATE TABLE` statement, such as `id integer DEFAULT 1 NOT NULL`. */
export const columnDefinition = defineAst('MODE_columnDef', buildColumnDefinition, {
	type: typeName,
	collation: qualifiedName,
	default: columnDefault,
	generated: columnGenerated,
	identity: columnIdentity,
	notNull: columnNotNull,
	explicitNull: columnNull,
	checks: columnCheckList,
	primaryKey: columnPrimaryKey,
	unique: columnUnique,
	references: columnForeignKeyList,
});
/** The value of an option, such as `on` or `70`. */
export const definitionArgument = defineAst('MODE_def_arg', buildDefinitionArgument);
/** One option of a relation, such as `toast.autovacuum_enabled = false`. */
export const definitionElement = defineAst('MODE_reloption_elem', buildDefinitionElement, {
	value: definitionArgument,
});
/** A `FORMAT` clause or no text, such as `FORMAT JSON ENCODING UTF8`. */
export const jsonFormat = defineAst('MODE_json_format_clause_opt', buildOptionalJsonFormat);
/** The input of a JSON function, such as `data FORMAT JSON`. */
export const jsonInput = defineAst('MODE_json_value_expr', buildJsonInput, { expression, format: jsonFormat });
/** A key and a value of a JSON object, such as `'id' : id`. */
export const jsonKeyValue = defineAst('MODE_json_name_and_value', buildJsonKeyValue, {
	key: expression,
	value: jsonInput,
});
/** The `RETURNING` clause of a JSON function or no text, such as `RETURNING jsonb`. */
export const jsonReturning = defineAst('MODE_json_returning_clause_opt', buildJsonReturning, {
	type: typeName,
	format: jsonFormat,
});
/** The `PASSING` clause of a JSON function or no text, such as `PASSING a AS x`. */
export const jsonPassing = defineAst('MODE_json_passing_clause_opt', buildJsonPassing);
/** An `ON ERROR` clause or no text, such as `NULL ON ERROR`. */
export const jsonOnError = defineAst('MODE_json_on_error_clause_opt', buildJsonOnError, { expression });
/** The `ON EMPTY` and `ON ERROR` clauses or no text, such as `NULL ON EMPTY ERROR ON ERROR`. */
export const jsonBehaviorClause = defineAst('MODE_json_behavior_clause_opt', buildJsonBehaviorClause);

// `delete` and `with` are reserved words, so they cannot be the names of constants.
export { deleteStatement as delete, withClause as with };
