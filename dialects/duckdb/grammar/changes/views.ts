import { addAlternatives, keyword, sequence } from '../../../../generator/rules.ts';
import {
	AS,
	columnList,
	CREATE,
	EXISTS,
	IF,
	NOT,
	opt_check_option,
	opt_column_list,
	opt_reloptions,
	OptTemp,
	OR,
	qualified_name,
	RECURSIVE,
	REPLACE,
	SelectStmt,
	VIEW,
	ViewStmt,
} from '../duckdb.ts';

/**
 * The secure views of DuckDB 2.0. SHA-256 hash of the file, after `normalizeSource` in generator/upstream-hash.ts. The path
 * is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_view.gram':
		'1296e10c9e45c479c7dcc50f950d53a2dc8f43f453229f76d41185561da20a96',
} as const;

export const SECURE = keyword('secure', 'unreserved', 'as label');

/** SECURE before VIEW, and a recursive view without a column list, which the transformer rejects. */
export const viewForms = addAlternatives(
	ViewStmt,
	sequence(
		CREATE,
		OptTemp,
		SECURE,
		VIEW,
		qualified_name,
		opt_column_list,
		opt_reloptions,
		AS,
		SelectStmt,
		opt_check_option,
	),
	sequence(
		CREATE,
		OptTemp,
		SECURE,
		VIEW,
		IF,
		NOT,
		EXISTS,
		qualified_name,
		opt_column_list,
		opt_reloptions,
		AS,
		SelectStmt,
		opt_check_option,
	),
	sequence(
		CREATE,
		OR,
		REPLACE,
		OptTemp,
		SECURE,
		VIEW,
		qualified_name,
		opt_column_list,
		opt_reloptions,
		AS,
		SelectStmt,
		opt_check_option,
	),
	sequence(
		CREATE,
		OptTemp,
		SECURE,
		RECURSIVE,
		VIEW,
		qualified_name,
		'(',
		columnList,
		')',
		opt_reloptions,
		AS,
		SelectStmt,
		opt_check_option,
	),
	sequence(
		CREATE,
		OR,
		REPLACE,
		OptTemp,
		SECURE,
		RECURSIVE,
		VIEW,
		qualified_name,
		'(',
		columnList,
		')',
		opt_reloptions,
		AS,
		SelectStmt,
		opt_check_option,
	),
	sequence(CREATE, OptTemp, RECURSIVE, VIEW, qualified_name, opt_reloptions, AS, SelectStmt, opt_check_option),
);
