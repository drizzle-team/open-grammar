import { addAlternatives, choice, optional, replaceRule, rule, sequence, token } from '../../../../generator/rules.ts';
import {
	a_expr,
	AlterDatabaseStmt,
	analyze_keyword,
	ANTI,
	ASOF,
	AT,
	AUTHORIZATION,
	BINARY,
	BY,
	COLLATION,
	CONCURRENTLY,
	CreateSecretStmt,
	CROSS,
	DropSecretStmt,
	EXPLAIN,
	explain_option_arg,
	explain_option_list,
	ExplainableStmt,
	ExplainStmt,
	FREEZE,
	FULL,
	GLOB,
	ILIKE,
	INNER,
	IS,
	ISNULL,
	JOIN,
	LEFT,
	LIKE,
	NATURAL,
	NOTNULL,
	NumericOnly,
	ON,
	opt_boolean_or_string,
	OUTER,
	OVERLAPS,
	POSITIONAL,
	RIGHT,
	SEMI,
	SIMILAR,
	TABLESAMPLE,
	UNPACK,
	VERBOSE,
} from '../duckdb.ts';

/**
 * EXPLAIN of DuckDB 2.0. SHA-256 hash of the file, after `normalizeSource` in generator/upstream-hash.ts. The path is
 * relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/explain.gram':
		'e71b35b0bac8ea33edaaf71cbb6c62cad808d8f9be48b40a0122ce32270695d7',
} as const;

/**
 * EXPLAIN ANALYZE takes options in parentheses too. A parenthesis there can also open a query, so the token filter makes
 * EXPLAIN_OPTIONS from the parenthesis after EXPLAIN ANALYZE when no query starts after it.
 */
export const EXPLAIN_OPTIONS = token('EXPLAIN_OPTIONS');
export const analyzeWithOptions = addAlternatives(
	ExplainStmt,
	sequence(EXPLAIN, analyze_keyword, EXPLAIN_OPTIONS, explain_option_list, ')', ExplainableStmt),
);

/** The keywords of type_func_name_keyword that are no column names, and so no expression, such as LEFT. */
export const ExplainOptionKeyword = rule(() =>
	choice(
		ANTI,
		ASOF,
		AT,
		AUTHORIZATION,
		BINARY,
		BY,
		COLLATION,
		CONCURRENTLY,
		CROSS,
		FREEZE,
		FULL,
		GLOB,
		ILIKE,
		INNER,
		IS,
		ISNULL,
		JOIN,
		LEFT,
		LIKE,
		NATURAL,
		NOTNULL,
		OUTER,
		OVERLAPS,
		POSITIONAL,
		RIGHT,
		SEMI,
		SIMILAR,
		TABLESAMPLE,
		UNPACK,
		VERBOSE,
	)
);

/**
 * The value of an option is any expression, such as `FORMAT default`, and the transformer checks it. ON and the keywords of
 * ExplainOptionKeyword are no expressions, and the legacy grammar takes them as values.
 */
export const optionValue = replaceRule(explain_option_arg, {
	expected: optional(choice(opt_boolean_or_string, NumericOnly)),
	replacement: optional(choice(a_expr, ON, ExplainOptionKeyword)),
});

/** EXPLAIN of the statements that the PEG grammar explains and the legacy grammar does not. */
export const explainable = addAlternatives(ExplainableStmt, AlterDatabaseStmt, CreateSecretStmt, DropSecretStmt);
