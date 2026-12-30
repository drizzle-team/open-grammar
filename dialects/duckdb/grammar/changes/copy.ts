import {
	addAlternatives,
	choice,
	list,
	removeAlternatives,
	rule,
	sequence,
	token,
} from '../../../../generator/rules.ts';
import {
	BY,
	ColId,
	columnList,
	copy_file_name,
	copy_opt_item,
	generic_opt_arg,
	generic_opt_elem,
	IDENT,
	ORDER,
	PARTITION,
	PARTITIONED,
	sortby_list,
} from '../duckdb.ts';

/**
 * The options of COPY in DuckDB 2.0. SHA-256 hash of the file, after `normalizeSource` in generator/upstream-hash.ts. The path
 * is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/copy.gram':
		'9ae2f3ad6a761e635b1b1fcb26d61a12b850a2829cfdf2e9f55c1592428d3b67',
} as const;

/**
 * Inside the option list of a COPY statement, the token filter makes COPY_OPTION_BY from BY after PARTITION, PARTITIONED or
 * ORDER, and SORTED_LIST from a parenthesis after an option name whose content has ASC, DESC or NULLS at its top level.
 * Without them, `PARTITION by(x)` would be an option with a call, and `(v)` an expression as much as a sorted list.
 */
export const COPY_OPTION_BY = token('COPY_OPTION_BY');
export const SORTED_LIST = token('SORTED_LIST');

export const copyByOptions = addAlternatives(
	generic_opt_elem,
	sequence(choice(PARTITION, PARTITIONED, ORDER), COPY_OPTION_BY, generic_opt_arg),
);
export const sortedOptionValue = addAlternatives(generic_opt_arg, sequence(SORTED_LIST, sortby_list, ')'));

/**
 * PARTITION BY also takes a list in parentheses, and PARTITIONED BY is the same option. The PEG grammar also takes a comma
 * between these options, which conflicts with the lists without parentheses of PARTITION BY and FORCE QUOTE.
 */
export const partitionOptions = addAlternatives(
	copy_opt_item,
	sequence(PARTITION, BY, '(', columnList, ')'),
	sequence(PARTITIONED, BY, columnList),
	sequence(PARTITIONED, BY, '(', columnList, ')'),
	sequence(PARTITIONED, BY, '*'),
);

/**
 * A file name without quotes can have several dots, as in `data.csv.gz`. Its first part is an IDENT, as in the legacy grammar,
 * because an unreserved keyword there conflicts with TO PROGRAM.
 */
export const withoutFileNameWithDot = removeAlternatives(copy_file_name, sequence(IDENT, '.', ColId));
export const CopyFileNameSuffix = rule(() => sequence('.', ColId));
export const fileNameWithDots = addAlternatives(copy_file_name, sequence(IDENT, list(CopyFileNameSuffix)));
