import type { FilterResult, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { keywords } from './generated/keywords.ts';

const keywordKinds: ReadonlySet<string> = new Set(keywords.map((keyword) => keyword.token));
const unreservedKinds: ReadonlySet<string> = new Set(
	keywords.filter((keyword) => keyword.category === 'unreserved').map((keyword) => keyword.token),
);
const reservedWords: ReadonlySet<string> = new Set(
	keywords.filter((keyword) => keyword.category === 'reserved').map((keyword) => keyword.name.toUpperCase()),
);

/** The table hints that can stand in brackets without WITH directly after a table, as `t (NOLOCK)`. */
const oldTableHints: ReadonlySet<string> = new Set([
	'FASTFIRSTROW',
	'HOLDLOCK',
	'INDEX',
	'NOEXPAND',
	'NOLOCK',
	'NOWAIT',
	'PAGLOCK',
	'READCOMMITTED',
	'READCOMMITTEDLOCK',
	'READPAST',
	'READUNCOMMITTED',
	'REPEATABLEREAD',
	'ROWLOCK',
	'SERIALIZABLE',
	'SNAPSHOT',
	'TABLOCK',
	'TABLOCKX',
	'UPDLOCK',
	'XLOCK',
	'FORCESEEK',
	'FORCESCAN',
]);

/** The pairs and triples of words that the filter makes one token, because their first word alone can be an alias or a value. */
const phrases: readonly { readonly words: readonly string[]; readonly kind: string }[] = [
	{ words: ['AT', 'TIME', 'ZONE'], kind: 'AT_TIME_ZONE' },
	{ words: ['NEXT', 'VALUE', 'FOR'], kind: 'NEXT_VALUE_FOR' },
	{ words: ['WITH', 'CHECK', 'OPTION'], kind: 'WITH_CHECK_OPTION' },
	{ words: ['NULL', 'ON', 'NULL'], kind: 'NULL_ON_NULL' },
	{ words: ['ABSENT', 'ON', 'NULL'], kind: 'ABSENT_ON_NULL' },
	{ words: ['IGNORE', 'NULLS'], kind: 'NULLS_TREATMENT' },
	{ words: ['RESPECT', 'NULLS'], kind: 'NULLS_TREATMENT' },
	{ words: ['FOR', 'SYSTEM_TIME'], kind: 'FOR_SYSTEM_TIME' },
	{ words: ['FOR', 'PATH'], kind: 'FOR_PATH' },
];
const phrasesByFirstWord = new Map<string, (typeof phrases)[number][]>();
for (const phrase of phrases) {
	phrasesByFirstWord.set(phrase.words[0], [...(phrasesByFirstWord.get(phrase.words[0]) ?? []), phrase]);
}

/** The first words of the kinds of objects of DROP. DROP before another word is a clause of an ALTER, as in `ALTER ROLE r DROP MEMBER u`. */
const dropKindWords: ReadonlySet<string> = new Set([
	'AGGREGATE',
	'APPLICATION',
	'ASSEMBLY',
	'ASYMMETRIC',
	'AVAILABILITY',
	'BROKER',
	'CERTIFICATE',
	'COLUMN',
	'CONTRACT',
	'COUNTER',
	'CREDENTIAL',
	'CRYPTOGRAPHIC',
	'DATABASE',
	'DEFAULT',
	'ENDPOINT',
	'EVENT',
	'EXTERNAL',
	'FEDERATION',
	'FULLTEXT',
	'FUNCTION',
	'INDEX',
	'LOGIN',
	'MASTER',
	'MATERIALIZED',
	'MESSAGE',
	'PARTITION',
	'PROC',
	'PROCEDURE',
	'QUEUE',
	'REMOTE',
	'RESOURCE',
	'ROLE',
	'ROUTE',
	'RULE',
	'SCHEMA',
	'SEARCH',
	'SECURITY',
	'SENSITIVITY',
	'SEQUENCE',
	'SERVER',
	'SERVICE',
	'SIGNATURE',
	'STATISTICS',
	'SYMMETRIC',
	'SYNONYM',
	'TABLE',
	'TRIGGER',
	'TYPE',
	'USER',
	'VIEW',
	'WORKLOAD',
	'XML',
]);

/** True when DROP before these words is a clause: no kind of object follows, or COLUMN or EVENT without the rest of a kind. */
function isDropClause(next: string, afterNext: string): boolean {
	if (!dropKindWords.has(next)) return true;
	if (next === 'COLUMN') return afterNext !== 'MASTER' && afterNext !== 'ENCRYPTION';
	if (next === 'EVENT') return afterNext !== 'SESSION' && afterNext !== 'NOTIFICATION';
	return false;
}

/** The unreserved words that start a table element only before the given tokens, as `CONNECTION (` of an edge table. Elsewhere they are names. */
const wordsWithFollowers: ReadonlyMap<string, ReadonlySet<string>> = new Map([
	['CONNECTION', new Set(['('])],
	['PERIOD', new Set(['FOR'])],
]);

/** True when AFTER or BEFORE at `index` follows `PREDICATE f(...) ON t`, the block predicate of a security policy. */
function followsPredicate(source: string, tokens: readonly LexToken[], index: number): boolean {
	for (let back = index - 1; back >= 0 && back >= index - 40; back--) {
		const word = source.slice(tokens[back].start, tokens[back].end).toUpperCase();
		if (word === 'PREDICATE') return true;
		if (tokens[back].kind === ';' || word === 'TRIGGER') return false;
	}
	return false;
}

function isName(token: LexToken | undefined): boolean {
	return token !== undefined
		&& (token.kind === 'IDENT' || token.kind === 'QUOTED_IDENT' || unreservedKinds.has(token.kind));
}

/** The index after the bracket that closes the one at `open`, or -1. */
function closingIndex(tokens: readonly LexToken[], open: number): number {
	let depth = 0;
	for (let index = open; index < tokens.length; index++) {
		const kind = tokens[index].kind;
		if (kind === '(') depth++;
		else if (kind === ')' && --depth === 0) return index + 1;
	}
	return -1;
}

/**
 * True when WITH at `index` starts the CTEs of a statement: before XMLNAMESPACES or CHANGE_TRACKING_CONTEXT and `(`, or
 * before a name, its optional columns in brackets, AS and `(`. `WITH RECOMPILE AS` of a procedure is no CTE.
 */
function startsCtes(source: string, tokens: readonly LexToken[], index: number): boolean {
	const next = tokens[index + 1];
	if (next === undefined) return false;
	if ((next.kind === 'XMLNAMESPACES' || next.kind === 'CHANGE_TRACKING_CONTEXT') && tokens[index + 2]?.kind === '(') {
		return true;
	}
	if (!isName(next)) return false;
	let after = index + 2;
	if (tokens[after]?.kind === '(') {
		after = closingIndex(tokens, after);
		if (after < 0) return false;
	}
	return tokens[after]?.kind === 'AS' && tokens[after + 1]?.kind === '(';
}

/**
 * Gives the tokens that one token of lookahead cannot decide:
 *
 * - WITH that starts CTEs becomes WITH_CTE, so that WITH after a table or a query is no start of a statement.
 * - `(` before SELECT becomes QUERY_PARENTHESIS, which tells a query in brackets from a list in brackets.
 * - `(` after a name and before an old table hint becomes HINT_PARENTHESIS, as `t (NOLOCK)`.
 * - The phrases of `phrases` become one token each.
 */
export function filterTokens(source: string, tokens: readonly LexToken[]): FilterResult {
	const result: GrammarToken[] = [];
	const words: (string | undefined)[] = new Array(tokens.length);
	const upper = (index: number): string => {
		const token = tokens[index];
		if (token === undefined) return '';
		return (words[index] ??= source.slice(token.start, token.end).toUpperCase());
	};
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		let kind = token.kind;
		let count = 1;
		const phrase = phrasesByFirstWord.get(upper(index))?.find((candidate) =>
			candidate.words.every((word, offset) =>
				upper(index + offset) === word && tokens[index + offset].kind !== 'QUOTED_IDENT'
			)
		);
		if (phrase !== undefined) {
			kind = phrase.kind;
			count = phrase.words.length;
		} else if (kind === 'DROP' && isDropClause(upper(index + 1), upper(index + 2))) {
			kind = 'DROP_CLAUSE';
		} else if (
			kind === 'ALTER'
			&& (['FILTER', 'BLOCK'].includes(upper(index + 1))
				|| (upper(index + 1) === 'COLUMN' && !['MASTER', 'ENCRYPTION'].includes(upper(index + 2))))
		) {
			kind = 'ALTER_CLAUSE';
		} else if (upper(index) === 'START' && upper(index + 1) === 'UPDATE' && upper(index + 2) === 'POPULATION') {
			kind = 'START_UPDATE';
			count = 2;
		} else if (kind === 'MERGE' && upper(index + 1) === 'RANGE' && tokens[index + 2]?.kind === '(') {
			kind = 'MERGE_RANGE';
			count = 2;
		} else if (
			(kind === 'AFTER' || kind === 'BEFORE') && ['INSERT', 'UPDATE', 'DELETE'].includes(upper(index + 1))
			&& followsPredicate(source, tokens, index)
		) {
			kind = 'DML_EVENT';
			count = 2;
		} else if (wordsWithFollowers.has(kind) && !wordsWithFollowers.get(kind)!.has(tokens[index + 1]?.kind ?? '')) {
			kind = 'IDENT';
		} else if (
			kind === 'IF' && tokens[index + 1]?.kind === 'EXISTS' && tokens[index + 2] !== undefined
			&& tokens[index + 2].kind !== '('
		) {
			kind = 'IF_EXISTS';
			count = 2;
		} else if (kind === 'SET' && tokens[index + 1]?.kind === '(') {
			kind = 'SET_OPTIONS';
		} else if (kind === 'END' && upper(index + 1) === 'CONVERSATION') {
			kind = 'END_CONVERSATION';
			count = 2;
		} else if (kind === 'WITH' && startsCtes(source, tokens, index)) {
			kind = 'WITH_CTE';
		} else if (kind === 'WITHIN' || (kind === 'IDENT' && upper(index) === 'WITHIN')) {
			if (upper(index + 1) === 'GROUP' && tokens[index + 2]?.kind === '(') {
				kind = 'WITHIN_GROUP';
				count = 2;
			}
		} else if (kind === '(') {
			const next = tokens[index + 1];
			if (next?.kind === 'SELECT') kind = 'QUERY_PARENTHESIS';
			else if (
				isName(tokens[index - 1]) && next !== undefined && oldTableHints.has(upper(index + 1))
				&& next.kind !== 'QUOTED_IDENT'
			) {
				const after = tokens[index + 2]?.kind;
				if (after === ')' || after === ',' || (upper(index + 1) === 'INDEX' && (after === '(' || after === '='))) {
					const close = closingIndex(tokens, index);
					kind = close > 0 && (tokens[close]?.kind === 'AS' || isName(tokens[close]))
						? 'HINT_PARENTHESIS_BEFORE_ALIAS'
						: 'HINT_PARENTHESIS';
				}
			}
		}
		const last = tokens[index + count - 1];
		result.push({ kind, start: token.start, end: last.end, tokenIndex: index, tokenCount: count });
		index += count - 1;
	}
	return { tokens: result };
}

/** A name and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
export const recoveryCosts: RecoveryCosts = {
	insertion(kind) {
		if (kind === 'IDENT' || kind === ')') return 1;
		if (kind === 'GO' || kind === 'LABEL') return Infinity;
		if (keywordKinds.has(kind)) return 3;
		return 2;
	},
	deletion() {
		return 2;
	},
	tokenClass(kind) {
		if (kind === 'IDENT') return 'identifier';
		if (keywordKinds.has(kind)) return 'keyword';
		return '(),.;'.includes(kind) ? 'punctuation' : 'operator';
	},
};

const definitionWords: ReadonlySet<string> = new Set(['CREATE', 'ALTER', 'DROP']);

/**
 * The message of the server for a token that the grammar does not allow: error 156 near a keyword and 102 near another
 * token. The range of the error is the one of ScriptDOM. `<` after the reserved word that starts a statement, as in the
 * template parameter `USE <database, sysname, d>`, has the range of that word, because ScriptDOM reads both tokens
 * before it chooses the statement. For the same reason, `<` after CREATE, ALTER or DROP and a kind of one word, as in
 * `CREATE TYPE <name, sysname, t>`, has the range of the kind. The message names `<`, as the server does.
 */
export function describeSyntaxError(
	source: string,
	token: GrammarToken | null,
	tokens: readonly GrammarToken[] = [],
	index = -1,
): { readonly message: string; readonly code: string; readonly start?: number; readonly end?: number } {
	if (token === null) return { message: 'Incorrect syntax near the end of the batch.', code: '102' };
	const first = tokens[0];
	const firstWord = first === undefined ? '' : source.slice(first.start, first.end).toUpperCase();
	if (index === 1 && token.kind === '<' && reservedWords.has(firstWord)) {
		return { ...messageAt(source, token), start: first.start, end: first.end };
	}
	const kind = tokens[1];
	if (index === 2 && token.kind === '<' && definitionWords.has(firstWord) && unreservedKinds.has(kind.kind)) {
		return { ...messageAt(source, token), start: kind.start, end: kind.end };
	}
	return messageAt(source, token);
}

function messageAt(source: string, token: GrammarToken): { readonly message: string; readonly code: string } {
	const text = source.slice(token.start, token.end);
	if ((keywordKinds.has(token.kind) && !unreservedKinds.has(token.kind)) || reservedWords.has(text.toUpperCase())) {
		return { message: `Incorrect syntax near the keyword '${text}'.`, code: '156' };
	}
	return { message: `Incorrect syntax near '${text}'.`, code: '102' };
}
