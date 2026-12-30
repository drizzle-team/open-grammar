import {
	addAlternatives,
	fallback,
	optional,
	removeAlternatives,
	rule,
	sequence,
	token,
} from '../../../../generator/rules.ts';
import {
	ALTER,
	AS,
	BLOB,
	carglist,
	cmd,
	columnname,
	createkw,
	dbnm,
	DROP,
	fullname,
	FUNCTION,
	ID,
	idlist,
	ifexists,
	ifnotexists,
	INDEX,
	kwcolumn_opt,
	LP,
	nm,
	ON,
	RP,
	sortlist,
	STRING,
	TABLE,
	table_option,
	TO,
	transtype,
	uniqueflag,
	USING,
	where_opt,
} from '../../../sqlite/grammar/sqlite.ts';

/**
 * The syntax that libSQL adds to SQLite: the differences of its parse.y from the parse.y of SQLite 3.47.0, its base.
 * SHA-256 hash of the libSQL parse.y, after `normalizeSource` in generator/upstream-hash.ts.
 */
export const upstreamFiles = {
	'parse.y': '8b9db87ad37d9ad91edcbd4673d0de9866afd6e8da14fff0487f73ec23622b43',
} as const;

/** The upstream snapshot of libSQL: the files of the commit bb96e508ea6b of its main branch. */
export const upstreamDir = new URL('../../upstream/bb96e508ea6b/', import.meta.url);

export const LANGUAGE = token('LANGUAGE');
export const RANDOM = token('RANDOM');
export const READONLY = token('READONLY');

/** The four words are keywords of libSQL, and each can still be a name. SQLite has FUNCTION as a token without a keyword. */
export const keywordFallbacks = fallback(ID, FUNCTION, LANGUAGE, RANDOM, READONLY);

/** libSQL starts a READONLY transaction as a DEFERRED one. */
export const readOnlyTransaction = addAlternatives(transtype, READONLY);

/** `RANDOM ROWID`. The grammar check of `table_option` accepts only ROWID after RANDOM, as it does after WITHOUT. */
export const randomRowid = addAlternatives(table_option, sequence(RANDOM, nm));

/** The index type of CREATE INDEX: `USING name, ...` or nothing. */
export const indextype = rule(() => optional(sequence(USING, idlist)));

/**
 * libSQL writes `ALTER TABLE t ALTER COLUMN a TO a definition` with `COLUMNKW`. The SQLite grammar has
 * `ALTER kwcolumn_opt nm DROP NOT NULL`, which the libSQL grammar does not have, and both rules in one grammar conflict after COLUMN.
 * The rule here therefore has `kwcolumn_opt`, and the grammar checks of libSQL reject it without COLUMN.
 */
export const statements = addAlternatives(
	cmd,
	sequence(createkw, FUNCTION, ifnotexists, nm, LANGUAGE, nm, AS, STRING),
	sequence(createkw, FUNCTION, ifnotexists, nm, LANGUAGE, nm, AS, BLOB),
	sequence(DROP, FUNCTION, ifexists, nm),
	sequence(createkw, uniqueflag, INDEX, ifnotexists, nm, dbnm, indextype, ON, nm, LP, sortlist, RP, where_opt),
	sequence(ALTER, TABLE, fullname, ALTER, kwcolumn_opt, columnname, TO, columnname, carglist),
);

/** CREATE INDEX of libSQL has an index type after the name. */
export const createIndexWithoutType = removeAlternatives(
	cmd,
	sequence(createkw, uniqueflag, INDEX, ifnotexists, nm, dbnm, ON, nm, LP, sortlist, RP, where_opt),
);
