// The queries of MariaDB, from the manual pages "SELECT", "Table Value Constructors", "LIMIT", "Query Limits and
// Timeouts", "SELECT ... OFFSET ... FETCH", "WAIT and NOWAIT", "System-Versioned Tables", "Window Functions Overview",
// "NEXT VALUE FOR", "PREVIOUS VALUE FOR" and "Sequence Overview". The names of the functions of dynamic columns come
// from INFORMATION_SCHEMA.KEYWORDS and the answers of the servers.
import {
	addAlternatives,
	addPrecedence,
	choice,
	left,
	list,
	optional,
	removeAlternatives,
	replaceRule,
	rule,
	sequence,
	token,
} from '../../../../generator/rules.ts';
import { expression, interval_unit, value_list } from '../../../mysql/grammar/expressions.ts';
import {
	call_arguments,
	callable_keyword,
	frame_offset,
	function_call,
	function_name,
	over_clause,
} from '../../../mysql/grammar/functions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { alias_clause, name_list_in_parentheses, qualified_name } from '../../../mysql/grammar/names.ts';
import {
	for_locking_item,
	index_hint,
	limit_value,
	select_limit,
	simple_select,
	table_ref,
	tablesample_clause,
	values_clause,
} from '../../../mysql/grammar/queries.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import {
	COLUMN_ADD,
	COLUMN_CHECK,
	COLUMN_CREATE,
	COLUMN_DELETE,
	EXAMINED,
	LASTVAL,
	NEXTVAL,
	PREVIOUS,
	SETVAL,
	SYSTEM_TIME,
} from './keywords.ts';

/** FOR before SYSTEM_TIME, which the token filter gives, because after a table FOR can also start FOR UPDATE. */
export const FOR_BEFORE_SYSTEM_TIME = token('FOR_BEFORE_SYSTEM_TIME');
/** OFFSET with ROW or ROWS two tokens later, which the token filter gives, because after LIMIT n OFFSET belongs to LIMIT. */
export const OFFSET_ROWS = token('OFFSET_ROWS');
/** VALUES after `(` and before `(`, which the token filter gives, because there VALUES could also be the function VALUES(). */
export const VALUES_QUERY = token('VALUES_QUERY');

export const limit_count = rule(() =>
	choice(limit_value, sequence(limit_value, ',', limit_value), sequence(limit_value, k.OFFSET, limit_value))
);
export const rows_examined = rule(() => sequence(k.ROWS, EXAMINED, t.NUM));
export const table_partitions = rule(() => optional(sequence(k.PARTITION, name_list_in_parentheses)));
export const optional_system_time = rule(() => optional(system_time_clause));
export const table_alias = rule(() => optional(alias_clause));
export const table_index_hints = rule(() => optional(list(index_hint)));

export const lock_wait = rule(() => choice(sequence(k.WAIT, t.NUM), k.NOWAIT, sequence(k.SKIP, k.LOCKED)));
export const fetch_clause = rule(() =>
	sequence(
		k.FETCH,
		choice(k.FIRST, k.NEXT),
		optional(limit_value),
		choice(k.ROW, k.ROWS),
		choice(k.ONLY, sequence(k.WITH, k.TIES)),
	)
);
export const system_time_clause = rule(() => sequence(FOR_BEFORE_SYSTEM_TIME, SYSTEM_TIME, system_time_range));
export const system_time_range = rule(() =>
	choice(
		sequence(k.AS, k.OF, expression),
		sequence(k.FROM, expression, k.TO, expression),
		sequence(k.BETWEEN, expression, k.AND, expression),
		k.ALL,
	)
);

/**
 * After `(`, VALUES before `(` is the function VALUES(), because the token filter makes VALUES there VALUES_QUERY when it
 * starts a table value constructor.
 */
export const valuesFunctionPrecedence = addPrecedence(left(k.VALUES));

/** MariaDB has no TABLE statement. */
export const withoutTableStatement = removeAlternatives(simple_select, sequence(k.TABLE, qualified_name));

/**
 * A table value constructor: `VALUES (...), (...)`, without ROW. The rows of INSERT and REPLACE are a table value
 * constructor too, so INSERT takes VALUE and an empty row here, and a grammar check rejects them in a query.
 */
export const valuesWithoutRow = replaceRule(values_clause, {
	expected: sequence(k.VALUES, list(sequence(k.ROW, '(', optional(value_list), ')'), { separator: ',' })),
	replacement: sequence(
		choice(k.VALUES, k.VALUE, VALUES_QUERY),
		list(sequence('(', optional(value_list), ')'), { separator: ',' }),
	),
});

/** FOR UPDATE and LOCK IN SHARE MODE, each with WAIT n, NOWAIT or SKIP LOCKED. MariaDB has no FOR SHARE and no OF. */
export const lockingWithoutShare = replaceRule(for_locking_item, {
	expected: choice(
		sequence(
			k.FOR,
			choice(k.UPDATE, k.SHARE),
			optional(sequence(k.OF, list(qualified_name, { separator: ',' }))),
			optional(choice(k.NOWAIT, sequence(k.SKIP, k.LOCKED))),
		),
		sequence(k.LOCK, k.IN, k.SHARE, k.MODE),
	),
	replacement: choice(
		sequence(k.FOR, k.UPDATE, optional(lock_wait)),
		sequence(k.LOCK, k.IN, k.SHARE, k.MODE, optional(lock_wait)),
	),
});

/**
 * LIMIT with ROWS EXAMINED, and `OFFSET n ROWS` with or without `FETCH FIRST n ROWS ONLY` or `WITH TIES`, from the manual
 * pages "LIMIT", "LIMIT ROWS EXAMINED" and "SELECT ... OFFSET ... FETCH".
 */
/** FETCH after `OFFSET n ROWS` continues the same clause. */
export const fetchPrecedence = addPrecedence(left(k.ROW, k.ROWS), left(k.FETCH));
export const mariadbLimit = replaceRule(select_limit, {
	expected: sequence(
		k.LIMIT,
		limit_value,
		optional(choice(sequence(',', limit_value), sequence(k.OFFSET, limit_value))),
	),
	replacement: choice(
		sequence(k.LIMIT, limit_count, optional(rows_examined)),
		sequence(k.LIMIT, rows_examined),
		sequence(OFFSET_ROWS, limit_value, choice(k.ROW, k.ROWS)),
		sequence(OFFSET_ROWS, limit_value, choice(k.ROW, k.ROWS), fetch_clause),
		fetch_clause,
	),
});

/** A table of a system-versioned table at a point or in a range of time, after its name and partitions. */
export const withoutTablesample = removeAlternatives(
	table_ref,
	sequence(
		qualified_name,
		optional(sequence(k.PARTITION, name_list_in_parentheses)),
		optional(alias_clause),
		optional(list(index_hint)),
		optional(tablesample_clause),
	),
);
export const versionedTable = addAlternatives(
	table_ref,
	sequence(qualified_name, table_partitions, optional_system_time, table_alias, table_index_hints),
);

/** NEXT VALUE FOR and PREVIOUS VALUE FOR a sequence, from the manual pages "NEXT VALUE for sequence_name" and "PREVIOUS VALUE FOR". */
export const sequenceValues = addAlternatives(
	function_call,
	sequence(choice(k.NEXT, PREVIOUS), k.VALUE, k.FOR, qualified_name),
);
/**
 * VALUE after NEXT is the word of NEXT VALUE FOR, and not an alias of a column named next. VALUE after EXPLAIN EXTENDED
 * or EXPLAIN PARTITIONS names a column of a table named extended or partitions, and does not start rows.
 */
export const nextValuePrecedence = addPrecedence(left(k.NEXT, PREVIOUS), left(k.VALUE), left(k.EXTENDED, k.PARTITIONS));
/** The functions of sequences and dynamic columns whose names are keywords of MariaDB. */
export const mariadbFunctionNames = addAlternatives(
	callable_keyword,
	NEXTVAL,
	LASTVAL,
	SETVAL,
	COLUMN_ADD,
	COLUMN_CHECK,
	COLUMN_CREATE,
	COLUMN_DELETE,
);

/** A window function whose name is no keyword, such as RANK or NTILE, or an aggregate of a stored function, with OVER. */
export const namedWindowFunction = addAlternatives(
	function_call,
	sequence(function_name, '(', optional(call_arguments), ')', over_clause),
);

/** MariaDB has no INTERVAL as the offset of a frame. */
export const frameWithoutInterval = removeAlternatives(frame_offset, sequence(k.INTERVAL, expression, interval_unit));
