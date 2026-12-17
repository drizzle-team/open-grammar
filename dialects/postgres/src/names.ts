import type { NameRules } from '../../../shared/names/index.ts';
import type { Expression } from './ast/types/expressions.ts';
import { keywords } from './generated/keywords.ts';
import type { ProblemMessage, ProblemRules } from '../../../shared/problems/name-problems.ts';
import { cstOf, find } from '../../../shared/ast/cst-walk.ts';
import { tokensOf } from '../../../shared/ast/cst.ts';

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

/** `"name"` with quotes, as the messages of Postgres write an identifier. */
function quotedName(name: string): string {
	return `"${name}"`;
}

function problem(code: string, message: string): ProblemMessage {
	return { message, code };
}

const droppedObjectWords: Readonly<Record<string, string>> = { table: 'table', view: 'view', materializedView: 'materialized view', foreignTable: 'foreign table', sequence: 'sequence' };

/** The hint of an unknown relation with a close name. It is the only text of the name problems that Postgres does not give. */
function relationHint(name: string): string {
	return `Perhaps you meant the relation ${quotedName(name)}.`;
}

/** The messages, the SQLSTATE codes and the hints of Postgres. */
export const problemRules: ProblemRules = {
	sequenceColumns: ['last_value', 'log_cnt', 'is_called'],
	searchPathChange: /search_path|^set\s+(?:(?:session|local)\s+)?schema\b/i,
	hiddenDefinition: /^(?:do|call|create\s+extension|alter\s+extension|import\s+foreign\s+schema)\b/i,
	unnamedSubquery: 'unnamed_subquery',
	nameQuote: '"',
	isViewCheckedAtCreation: true,
	isUnusedCommonTableExpressionChecked: true,
	relationNameTokens(node) {
		const name = find(cstOf(node), 'qualified_name');
		return name === null ? null : tokensOf(name);
	},
	messages: {
		ambiguousOutputColumn: (clause, name) => problem('42702', `${clause === 'distinctOn' ? 'DISTINCT ON' : clause === 'orderBy' ? 'ORDER BY' : 'GROUP BY'} ${quotedName(name)} is ambiguous`),
		ambiguousColumn: (name) => problem('42702', `column reference ${quotedName(name)} is ambiguous`),
		ambiguousRelation: (name) => problem('42P09', `table reference ${quotedName(name)} is ambiguous`),
		unknownColumn: (name) => problem('42703', `column ${quotedName(name)} does not exist`),
		unknownQualifiedColumn: (qualifier, name) => problem('42703', `column ${qualifier}.${name} does not exist`),
		unknownTargetColumn: (name, relation) => problem('42703', `column ${quotedName(name)} of relation ${quotedName(relation)} does not exist`),
		missingEntry: (qualifier) => problem('42P01', `missing FROM-clause entry for table ${quotedName(qualifier)}`),
		invalidEntry: (qualifier) => problem('42P01', `invalid reference to FROM-clause entry for table ${quotedName(qualifier)}`),
		unknownRelation: (name) => problem('42P01', `relation ${quotedName(name)} does not exist`),
		unknownDroppedRelation: (objectType, name) => problem('42P01', `${droppedObjectWords[objectType]} ${quotedName(name)} does not exist`),
		qualifyColumnHint: 'Try using a table-qualified name.',
		qualifySystemColumnHint: 'To reference that column, you must use a table-qualified name.',
		lateralColumnHint: 'To reference that column, you must mark this subquery with LATERAL.',
		lateralTableHint: 'To reference that table, you must mark this subquery with LATERAL.',
		aliasHint: (alias) => `Perhaps you meant to reference the table alias ${quotedName(alias)}.`,
		columnHint(labels) {
			const quoted = labels.map(quotedName);
			if (quoted.length === 1) return `Perhaps you meant to reference the column ${quoted[0]}.`;
			if (quoted.length === 2) return `Perhaps you meant to reference the column ${quoted[0]} or the column ${quoted[1]}.`;
			return undefined;
		},
		relationHint,
	},
};

/** Keywords that cannot be a table or column name without quotes. */
const quotedKeywords = new Set(keywords.filter((keyword) => keyword.category === 'reserved' || keyword.category === 'type_function_name').map((keyword) => keyword.name));

/** A name that the lexer reads back as the same identifier without quotes. */
export function needsQuotes(name: string): boolean {
	return !/^[a-z_][a-z0-9_$]*$/.test(name) || quotedKeywords.has(name);
}
