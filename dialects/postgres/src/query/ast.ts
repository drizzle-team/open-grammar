import { buildExclusionElement, buildTableConstraint } from '../ast/build/columns.ts';
import {
	buildAssignmentTarget,
	buildConflictTarget,
	buildDelete,
	buildIndexElement,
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
	buildWhereOrCurrent,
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
	buildXmlPassing,
} from '../ast/build/functions.ts';
import { buildNameList, buildOperatorName, buildQualifiedName, buildQualifiedNameList } from '../ast/build/names.ts';
import { buildDefinitionArgument, buildDefinitionElement, buildNumericOnly } from '../ast/build/options.ts';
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
	buildWhere,
	buildXmlNamespace,
	buildXmlTableColumn,
} from '../ast/build/queries.ts';
import { buildOptionalRelationOptions, buildTableAccessMethod, buildTablespace } from '../ast/build/relations.ts';
import { buildInterval, buildTypeName } from '../ast/build/type-names.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import { buildFilled, defineAst } from './definition.ts';

// Every export of this file is a definition, because the entry point exports the whole file as `ast`.

/** An expression, as `pg_get_expr` gives a column default or the condition of a check, such as `lower(email) <> 'x'`. */
export const expression = defineAst('MODE_a_expr', buildExpression);
/** A list of expressions, such as `lower(a), (a + b)`. */
export const expressionList = defineAst('MODE_expr_list', buildExpressionList);
/** The fields and subscripts after a value or no text, such as `.address[1]`. */
export const indirection = defineAst('MODE_opt_indirection', buildIndirectionSteps);
/** One field or subscript after a value, such as `[1]`. */
export const indirectionStep = defineAst('MODE_indirection_el', buildIndirectionStep);
/** A `WHEN` clause of a `CASE` expression, such as `WHEN a > 0 THEN 'positive'`. */
export const whenClause = defineAst('MODE_when_clause', buildWhenClause);
/** The `PASSING` clause of `XMLEXISTS`, such as `PASSING BY REF data`. */
export const xmlPassing = defineAst('MODE_xmlexists_argument', buildXmlPassing);
/** A string, such as `'a'`. */
export const stringLiteral = defineAst('MODE_Sconst', buildStringLiteral);
/** A number with an optional sign, such as `-1.5`. The result for a number such as `1` is an `integerLiteral`. */
export const numericLiteral = defineAst('MODE_NumericOnly', buildNumericOnly);
/** A type name, such as `numeric(10, 2)[]`. */
export const typeName = defineAst('MODE_TYPE_NAME', buildTypeName);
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
/** A window in parentheses, such as `(PARTITION BY a ORDER BY b)`. */
export const windowSpecification = defineAst('MODE_window_specification', buildWindowSpecification);
/** A window of a `WINDOW` clause, such as `w AS (PARTITION BY a)`. */
export const windowDefinition = defineAst('MODE_window_definition', buildWindowDefinition);
/** An `OVER` clause or no text, such as `OVER w`. */
export const over = defineAst('MODE_over_clause', buildOver);
/** The frame of a window or no text, such as `ROWS BETWEEN 1 PRECEDING AND CURRENT ROW`. */
export const windowFrame = defineAst('MODE_opt_frame_clause', buildFilled(buildWindowFrame));
/** A bound of the frame of a window, such as `1 PRECEDING`. */
export const frameBound = defineAst('MODE_frame_bound', buildFrameBound);
/** A query with or without parentheses, such as `VALUES (1), (2)`. */
export const select = defineAst('MODE_SelectStmt', buildSelectStatement);
/** An `INSERT` statement, such as `INSERT INTO users (id) VALUES (1)`. */
export const insert = defineAst('MODE_InsertStmt', buildInsert);
/** An `UPDATE` statement, such as `UPDATE users SET id = 1`. */
export const update = defineAst('MODE_UpdateStmt', buildUpdate);
/** A `DELETE` statement, such as `DELETE FROM users WHERE id = 1`. */
const deleteStatement = defineAst('MODE_DeleteStmt', buildDelete);
/** A `MERGE` statement, such as `MERGE INTO a USING b ON a.id = b.id WHEN MATCHED THEN DELETE`. */
export const merge = defineAst('MODE_MergeStmt', buildMerge);
/** A `SELECT`, `INSERT`, `UPDATE`, `DELETE` or `MERGE` statement, such as `DELETE FROM users`. */
export const preparableStatement = defineAst('MODE_PreparableStmt', buildPreparableStatement);
/** A `CREATE VIEW` statement, such as `CREATE VIEW v AS SELECT 1`. */
export const createView = defineAst('MODE_ViewStmt', buildCreateView);
/** A `CREATE MATERIALIZED VIEW` statement, such as `CREATE MATERIALIZED VIEW v AS SELECT 1`. */
export const createMaterializedView = defineAst('MODE_CreateMatViewStmt', buildCreateMaterializedView);
/** A `WITH` clause or no text, such as `WITH c AS (SELECT 1)`. */
const withClause = defineAst('MODE_opt_with_clause', buildOptionalWithClause);
/** A query of a `WITH` clause with its name, such as `c (id) AS (SELECT 1)`. */
export const commonTableExpression = defineAst('MODE_common_table_expr', buildCommonTableExpression);
/** A `SEARCH` clause or no text, such as `SEARCH DEPTH FIRST BY id SET position`. */
export const searchClause = defineAst('MODE_opt_search_clause', buildFilled(buildSearchClause));
/** A `CYCLE` clause or no text, such as `CYCLE id SET is_cycle USING path`. */
export const cycleClause = defineAst('MODE_opt_cycle_clause', buildFilled(buildCycleClause));
/** A `DISTINCT` clause, such as `DISTINCT ON (a)`. */
export const distinct = defineAst('MODE_distinct_clause', buildDistinct);
/** The output columns of a query, such as `id, lower(email) AS email`. */
export const targetList = defineAst('MODE_target_list', buildTargetList);
/** An `INTO` clause or no text, such as `INTO TEMPORARY copy`. */
export const into = defineAst('MODE_into_clause', buildFilled(buildInto));
/** A `WHERE` clause or no text, such as `WHERE a > 0`. The result is the condition. */
export const where = defineAst('MODE_where_clause', buildWhere);
/** The `WHERE` clause of an `UPDATE` or `DELETE` statement or no text, such as `WHERE CURRENT OF c`. */
export const whereOrCurrentOf = defineAst('MODE_where_or_current_clause', buildWhereOrCurrent);
/** The items of a `GROUP BY` clause, such as `a, ROLLUP (b, c)`. */
export const groupByList = defineAst('MODE_group_by_list', buildGroupingElements);
/** An `ORDER BY` clause, such as `ORDER BY a DESC, b`. */
export const orderBy = defineAst('MODE_sort_clause', buildSortClause);
/** The locking clauses of a query, such as `FOR UPDATE OF users NOWAIT`. The result of `FOR READ ONLY` is an empty list. */
export const locking = defineAst('MODE_for_locking_clause', buildLockingClause);
/** The items of a `FROM` clause, such as `users u, posts`. */
export const fromList = defineAst('MODE_from_list', buildFromList);
/** One item of a `FROM` clause, such as `users u JOIN posts p ON p.user_id = u.id`. */
export const fromItem = defineAst('MODE_table_ref', buildTableReference);
/** A relation with an optional `ONLY` and an optional alias, such as `ONLY users AS u`. */
export const relation = defineAst('MODE_relation_expr_opt_alias', (ctx, node) => buildRelationExpression(ctx, node, null, null));
/** An alias of an item of a `FROM` clause, such as `AS u (id, email)`. */
export const alias = defineAst('MODE_alias_clause', buildAlias);
/** A `TABLESAMPLE` clause, such as `TABLESAMPLE system (10) REPEATABLE (1)`. */
export const tableSample = defineAst('MODE_tablesample_clause', buildTableSample);
/** The column definitions of a function in a `FROM` clause, such as `a integer, b text`. */
export const functionColumnList = defineAst('MODE_TableFuncElementList', buildFunctionColumns);
/** A function of `ROWS FROM` with optional column definitions, such as `f(1) AS (a integer)`. */
export const rowsFromItem = defineAst('MODE_rowsfrom_item', buildRowsFromItem);
/** A column of `XMLTABLE`, such as `id integer PATH '@id' NOT NULL`. */
export const xmlTableColumn = defineAst('MODE_xmltable_column_el', buildXmlTableColumn);
/** A namespace of `XMLTABLE`, such as `'http://example.com' AS x`. */
export const xmlNamespace = defineAst('MODE_xml_namespace_el', buildXmlNamespace);
/** The columns of `JSON_TABLE`, such as `id FOR ORDINALITY, name text PATH '$.name'`. */
export const jsonTableColumnList = defineAst('MODE_json_table_column_definition_list', buildJsonTableColumns);
/** The table of an `INSERT` statement, such as `app.users`. The node does not hold an alias, because the alias is a field of the `insert` node. */
export const insertTarget = defineAst('MODE_insert_target', buildInsertTarget);
/** The assignments of an `UPDATE` statement, such as `a = 1, (b, c) = (2, 3)`. */
export const assignmentList = defineAst('MODE_set_clause_list', buildSetClauses);
/** A column that an `UPDATE` statement sets, such as `address.city`. */
export const assignmentTarget = defineAst('MODE_set_target', buildAssignmentTarget);
/** An `ON CONFLICT` clause or no text, such as `ON CONFLICT (id) DO NOTHING`. */
export const onConflict = defineAst('MODE_opt_on_conflict', buildOnConflict);
/** The target of an `ON CONFLICT` clause or no text, such as `(id) WHERE a > 0`. The result of `ON CONSTRAINT name` is a `conflictConstraint`. */
export const conflictTarget = defineAst('MODE_opt_conf_expr', buildConflictTarget);
/** A `WHEN` clause of a `MERGE` statement, such as `WHEN MATCHED THEN DELETE`. */
export const mergeWhenClause = defineAst('MODE_merge_when_clause', buildMergeWhenClause);
/** The `UPDATE` action of a `MERGE` statement, such as `UPDATE SET a = 1`. */
export const mergeUpdate = defineAst('MODE_merge_update', buildMergeUpdate);
/** The `DELETE` action of a `MERGE` statement, which is `DELETE`. */
export const mergeDelete = defineAst('MODE_merge_delete', buildMergeDelete);
/** The `INSERT` action of a `MERGE` statement, such as `INSERT (a) VALUES (1)`. */
export const mergeInsert = defineAst('MODE_merge_insert', buildMergeInsert);
/** A `RETURNING` clause or no text, such as `RETURNING id`. */
export const returning = defineAst('MODE_returning_clause', buildReturning);
/** An alias of the old or the new row in a `RETURNING` clause, such as `OLD AS o`. */
export const returningAlias = defineAst('MODE_returning_option', buildReturningAlias);
/** A column of an index with its options, such as `lower(email) DESC NULLS LAST`. */
export const indexElement = defineAst('MODE_index_elem', buildIndexElement);
/** A constraint of a table as `pg_get_constraintdef` gives it, such as `CHECK ((a > 0)) NOT VALID`. */
export const tableConstraint = defineAst('MODE_TableConstraint', buildTableConstraint);
/** An element of an `EXCLUDE` constraint, such as `room WITH =`. */
export const exclusionElement = defineAst('MODE_ExclusionConstraintElem', buildExclusionElement);
/** The value of an option, such as `on` or `70`. */
export const definitionArgument = defineAst('MODE_def_arg', buildDefinitionArgument);
/** One option of a relation, such as `toast.autovacuum_enabled = false`. */
export const definitionElement = defineAst('MODE_reloption_elem', buildDefinitionElement);
/** A `WITH` clause with options or no text, such as `WITH (security_barrier = true)`. */
export const relationOptions = defineAst('MODE_opt_reloptions', buildOptionalRelationOptions);
/** A `TABLESPACE` clause or no text, such as `TABLESPACE fast`. */
export const tablespace = defineAst('MODE_OptTableSpace', buildTablespace);
/** A `USING` clause with the access method of a table or no text, such as `USING heap`. */
export const accessMethod = defineAst('MODE_table_access_method_clause', buildTableAccessMethod);
/** The input of a JSON function, such as `data FORMAT JSON`. */
export const jsonInput = defineAst('MODE_json_value_expr', buildJsonInput);
/** A key and a value of a JSON object, such as `'id' : id`. */
export const jsonKeyValue = defineAst('MODE_json_name_and_value', buildJsonKeyValue);
/** A `FORMAT` clause or no text, such as `FORMAT JSON ENCODING UTF8`. */
export const jsonFormat = defineAst('MODE_json_format_clause_opt', buildOptionalJsonFormat);
/** The `RETURNING` clause of a JSON function or no text, such as `RETURNING jsonb`. */
export const jsonReturning = defineAst('MODE_json_returning_clause_opt', buildJsonReturning);
/** The `PASSING` clause of a JSON function or no text, such as `PASSING a AS x`. */
export const jsonPassing = defineAst('MODE_json_passing_clause_opt', buildJsonPassing);
/** An `ON ERROR` clause or no text, such as `NULL ON ERROR`. */
export const jsonOnError = defineAst('MODE_json_on_error_clause_opt', buildJsonOnError);
/** The `ON EMPTY` and `ON ERROR` clauses or no text, such as `NULL ON EMPTY ERROR ON ERROR`. */
export const jsonBehaviorClause = defineAst('MODE_json_behavior_clause_opt', buildJsonBehaviorClause);

// `delete` and `with` are reserved words, so they cannot be the names of constants.
export { deleteStatement as delete, withClause as with };
