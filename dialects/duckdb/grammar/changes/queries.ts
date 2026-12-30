import { addAlternatives, removeAlternatives, sequence, token } from '../../../../generator/rules.ts';
import {
	ALL,
	CUBE,
	cube_clause,
	d_expr,
	DISTINCT,
	except_list,
	except_name,
	except_name_list_opt_comma,
	execute_param_clause,
	expr_list,
	FCONST,
	func_alias_clause,
	func_application,
	func_arg_list,
	func_name,
	func_table,
	grouping_or_grouping_id,
	in_expr,
	insert_column_list,
	insert_rest,
	LATERAL,
	opt_alias_clause,
	opt_repeatable_clause,
	opt_tablesample_clause,
	REPEATABLE,
	ROLLUP,
	rollup_clause,
	row,
	select_with_parens,
	SelectStmt,
	struct_expr,
	table_ref,
} from '../duckdb.ts';

/**
 * The queries of DuckDB 2.0. SHA-256 hash of each file, after `normalizeSource` in generator/upstream-hash.ts. The path is
 * relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/expression.gram':
		'3609a7c90914c5463482b6fae49ba32cbf166f01a8693bdd882729b4660ead18',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/select.gram':
		'8dcdf332489cea8c400a782fb642a7fbf4cd5c4adc327fb6de6eb542e9aab366',
} as const;

/**
 * EXCEPT after `*` names the columns to leave out, as EXCLUDE does, and the token filter makes EXCEPT_LA for it: before a name,
 * or before a parenthesis with a name after it. Before SELECT, VALUES or a parenthesized query, EXCEPT is the set operation.
 */
export const EXCEPT_LA = token('EXCEPT_LA');

export const starExcept = addAlternatives(
	except_list,
	sequence(EXCEPT_LA, '(', except_name_list_opt_comma, ')'),
	sequence(EXCEPT_LA, except_name),
);

/** Empty lists, which the PEG grammar takes and its transformer checks: `COUNT(DISTINCT)`, `GROUPING()`, `CUBE ()`, `IN ()`, `{}` and `EXECUTE q()`. */
export const emptyCalls = addAlternatives(
	func_application,
	sequence(func_name, '(', DISTINCT, ')'),
	sequence(func_name, '(', ALL, ')'),
);
export const emptyGrouping = addAlternatives(d_expr, sequence(grouping_or_grouping_id, '(', ')'));
export const emptyCube = addAlternatives(cube_clause, sequence(CUBE, '(', ')'));
export const emptyRollup = addAlternatives(rollup_clause, sequence(ROLLUP, '(', ')'));
export const emptyIn = addAlternatives(in_expr, sequence('(', ')'));
export const emptyStruct = addAlternatives(struct_expr, sequence('{', '}'));
export const emptyParameters = addAlternatives(execute_param_clause, sequence('(', ')'));

/**
 * A row can end with a comma, so `(42,)` is a row of one value. The empty row `()` of the PEG grammar is missing, because it
 * conflicts with the empty grouping set of GROUP BY, which the PEG grammar tries first.
 */
export const trailingComma = addAlternatives(row, sequence('(', expr_list, ',', ')'));

/** A seed of REPEATABLE above the range of a 32-bit integer is a FCONST of the lexer, and the transformer checks its range. */
export const largeSeed = addAlternatives(opt_repeatable_clause, sequence(REPEATABLE, '(', FCONST, ')'));

/** TABLESAMPLE after a LATERAL subquery or function, which the transformer rejects. */
export const withoutLateralWithoutSample = removeAlternatives(
	table_ref,
	sequence(LATERAL, func_table, func_alias_clause),
	sequence(LATERAL, select_with_parens, opt_alias_clause),
);
export const lateralSample = addAlternatives(
	table_ref,
	sequence(LATERAL, func_table, func_alias_clause, opt_tablesample_clause),
	sequence(LATERAL, select_with_parens, opt_alias_clause, opt_tablesample_clause),
);

/**
 * A list can end with a comma in the PEG grammar, here the arguments of a call before the closing parenthesis and the
 * columns of INSERT. A comma at the end of ORDER BY conflicts with a column named ROWS or RANGE, which can start a window
 * frame, and a comma after the CTEs with a CTE named by an unreserved keyword such as UPDATE.
 */
export const callTrailingComma = addAlternatives(func_application, sequence(func_name, '(', func_arg_list, ',', ')'));
export const insertTrailingComma = addAlternatives(
	insert_rest,
	sequence('(', insert_column_list, ',', ')', SelectStmt),
);
