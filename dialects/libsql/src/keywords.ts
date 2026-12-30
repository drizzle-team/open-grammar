import { keywordTokens } from '../../sqlite/src/keywords.ts';

/**
 * The SHA-256 hash of the libSQL file whose keyword table `aKeywordTable` this list follows,
 * after `normalizeSource` in generator/upstream-hash.ts.
 */
export const upstreamFiles = {
	'mkkeywordhash.c': '80c8cf938f200600666d94d6b7e497a1983aa85f9478cd9d2d484e10b2b7f5c1',
} as const;

/** The keywords of SQLite and the four keywords that libSQL adds, in lower case, with the token of each. */
export const libsqlKeywordTokens: ReadonlyMap<string, string> = new Map([
	...keywordTokens,
	['function', 'FUNCTION'],
	['language', 'LANGUAGE'],
	['random', 'RANDOM'],
	['readonly', 'READONLY'],
]);
