import type { NameRules } from '../../../shared/utils/names.ts';
import type { Expression } from './ast/types/expressions.ts';

const systemColumns: ReadonlySet<string> = new Set(['ctid', 'xmin', 'cmin', 'xmax', 'cmax', 'tableoid']);

/**
 * The functions of `pg_catalog` in Postgres 19 that accept a table row, so that `t.name` calls `name(t)` when `t` has no column `name`.
 * The list comes from a test of every function name of `pg_catalog` against Postgres.
 */
const rowFunctionNames: ReadonlySet<string> = new Set([
	'any_out', 'any_value', 'anycompatible_out', 'anycompatiblenonarray_out', 'anyelement_out', 'anynonarray_out', 'array_agg', 'concat', 'count',
	'error_on_null', 'hash_record', 'json_agg', 'json_agg_strict', 'json_build_array', 'json_build_object', 'jsonb_agg', 'jsonb_agg_strict',
	'jsonb_build_array', 'jsonb_build_object', 'max', 'min', 'num_nonnulls', 'num_nulls', 'pg_collation_for', 'pg_column_compression',
	'pg_column_size', 'pg_column_toast_chunk_id', 'pg_restore_attribute_stats', 'pg_restore_extended_stats', 'pg_restore_relation_stats',
	'pg_typeof', 'quote_literal', 'quote_nullable', 'record_out', 'record_send', 'row_to_json', 'to_json', 'to_jsonb',
]);

const sqlValueFunctionNames: Readonly<Record<string, string>> = {
	currentDate: 'current_date',
	currentTime: 'current_time',
	currentTimestamp: 'current_timestamp',
	localTime: 'localtime',
	localTimestamp: 'localtimestamp',
	currentRole: 'current_role',
	currentUser: 'current_user',
	user: 'user',
	sessionUser: 'session_user',
	systemUser: 'system_user',
	currentCatalog: 'current_catalog',
	currentSchema: 'current_schema',
};

/** The column names that Postgres gives to these expressions. */
const fixedNames: Readonly<Record<string, string>> = {
	arrayConstructor: 'array',
	arraySubquery: 'array',
	row: 'row',
	exists: 'exists',
	coalesce: 'coalesce',
	greatest: 'greatest',
	least: 'least',
	nullIf: 'nullif',
	grouping: 'grouping',
	mergeAction: 'merge_action',
	extract: 'extract',
	overlay: 'overlay',
	position: 'position',
	substring: 'substring',
	substringSimilar: 'substring',
	normalize: 'normalize',
	collationFor: 'pg_collation_for',
	atTimeZone: 'timezone',
	atLocal: 'timezone',
	normalizedTest: 'is_normalized',
	overlaps: 'overlaps',
	xmlConcat: 'xmlconcat',
	xmlElement: 'xmlelement',
	xmlExists: 'xmlexists',
	xmlForest: 'xmlforest',
	xmlParse: 'xmlparse',
	xmlProcessingInstruction: 'xmlpi',
	xmlRoot: 'xmlroot',
	xmlSerialize: 'xmlserialize',
	jsonObject: 'json_object',
	jsonArray: 'json_array',
	jsonArrayQuery: 'json_array',
	jsonParse: 'json',
	jsonScalar: 'json_scalar',
	jsonSerialize: 'json_serialize',
	jsonQuery: 'json_query',
	jsonValue: 'json_value',
	jsonExists: 'json_exists',
	jsonObjectAggregate: 'json_objectagg',
	jsonArrayAggregate: 'json_arrayagg',
};

export const nameRules: NameRules = {
	nameKey: (name) => name,
	columnKey: (name) => name,
	matchesOtherCase: () => true,
	catalogSchema: 'pg_catalog',
	catalogRelationName: /^pg_/,
	defaultSearchPath: () => ['public'],
	creationSchemaOf: (searchPath) => searchPath.find((name) => name !== 'pg_catalog') ?? 'public',
	systemColumns,
	canCallFunctionWithRow: true,
	rowFunctionNames,
	hasWholeRowReferences: true,
	hasReturningRows: true,
	areExcludedColumnsVisible: true,
	isEveryCommonTableExpressionVisible: false,
	areLaterCommonTableExpressionsVisibleWithRecursive: true,
	isWithOfQueryTermSeparate: false,
	canStarQualifierBeAmbiguous: true,
	outputNameVisibility: () => 'none',
	canOutputNameResolveAmbiguousGroupName: false,
	areTargetColumnsVisibleInInsertValues: false,
	insertValueFunctionName: null,
	canOutputNameBeAmbiguous: true,
	isSetOperationOrderLimitedToOutputs: true,
	areSystemColumnsVisibleThroughJoins: false,
	isOutputNameFromText: false,
	isDatabaseSchema: false,
	unnamedColumn: '?column?',
	valuesColumnName: (index) => `column${index + 1}`,
	expressionName(expression: Expression) {
		switch (expression.kind) {
			case 'sqlValueFunction':
				return sqlValueFunctionNames[expression.function];
			case 'trim':
				return expression.side === 'both' ? 'btrim' : expression.side === 'leading' ? 'ltrim' : 'rtrim';
			default:
				return fixedNames[expression.kind];
		}
	},
};
