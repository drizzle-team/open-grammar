import { addAlternatives, choice, nothing, replaceRule, sequence } from '../../../../generator/rules.ts';
import {
	CASCADE,
	ColId,
	CREATE,
	create_secret_generic_opt_list,
	CreateSecretStmt,
	DROP,
	DropSecretStmt,
	EXISTS,
	FROM,
	IDENT,
	IF,
	IN,
	NOT,
	opt_persist,
	opt_secret_name,
	opt_storage_drop_specifier,
	opt_storage_specifier,
	OR,
	REPLACE,
	RESTRICT,
	SECRET,
	TEMP,
} from '../duckdb.ts';

/**
 * The secrets of DuckDB 2.0. SHA-256 hash of each file, after `normalizeSource` in generator/upstream-hash.ts. The path is
 * relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_secret.gram':
		'282e5883fd372d604d0f6751d96ccf5ea9cc5fb06931d1dd6be324160f7da67f',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/drop.gram':
		'195da35eb44f1f50cfca154d535e7d691c3d4685ee70d65016b7191d45cca74a',
} as const;

/** The storage of a secret is a name that may be a keyword, such as `IN connection`. */
export const storageName = replaceRule(opt_storage_specifier, {
	expected: choice(nothing, sequence(IN, IDENT)),
	replacement: choice(nothing, sequence(IN, ColId)),
});
export const dropStorageName = replaceRule(opt_storage_drop_specifier, {
	expected: choice(nothing, sequence(FROM, IDENT)),
	replacement: choice(nothing, sequence(FROM, ColId)),
});

export const temporarySecret = addAlternatives(opt_persist, TEMP);

/** OR REPLACE with IF NOT EXISTS, which the transformer rejects. */
export const replaceIfNotExists = addAlternatives(
	CreateSecretStmt,
	sequence(
		CREATE,
		OR,
		REPLACE,
		opt_persist,
		SECRET,
		IF,
		NOT,
		EXISTS,
		opt_secret_name,
		opt_storage_specifier,
		'(',
		create_secret_generic_opt_list,
		')',
	),
);

/** CASCADE and RESTRICT, which the transformer rejects. */
export const dropBehavior = addAlternatives(
	DropSecretStmt,
	sequence(DROP, opt_persist, SECRET, ColId, opt_storage_drop_specifier, choice(CASCADE, RESTRICT)),
	sequence(DROP, opt_persist, SECRET, IF, EXISTS, ColId, opt_storage_drop_specifier, choice(CASCADE, RESTRICT)),
);
