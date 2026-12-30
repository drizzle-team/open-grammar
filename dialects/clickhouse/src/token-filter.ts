import type { FilterResult, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { LexToken } from '../../../shared/parser/types.ts';
import { keywords } from './generated/keywords.ts';

/** The keywords that cannot be an alias without AS. Where such a keyword is a name, its kind is KEYWORD_NAME. */
const restrictedKeywords: ReadonlySet<string> = new Set(
	keywords.filter((keyword) => !keyword.isBareLabel).map((keyword) => keyword.token),
);
const keywordKinds: ReadonlySet<string> = new Set(keywords.map((keyword) => keyword.token));

/** The words of an interval kind, as `parseIntervalKind` in src/Parsers/parseIntervalKind.cpp reads them. */
export const intervalUnits: ReadonlySet<string> = new Set([
	'NANOSECOND',
	'NANOSECONDS',
	'SQL_TSI_NANOSECOND',
	'NS',

	'MICROSECOND',
	'MICROSECONDS',
	'SQL_TSI_MICROSECOND',

	'MILLISECOND',
	'MILLISECONDS',
	'SQL_TSI_MILLISECOND',
	'MS',

	'SECOND',
	'SECONDS',
	'SQL_TSI_SECOND',
	'SS',
	'S',

	'MINUTE',
	'MINUTES',
	'SQL_TSI_MINUTE',
	'MI',
	'N',

	'HOUR',
	'HOURS',
	'SQL_TSI_HOUR',
	'HH',
	'H',

	'DAY',
	'DAYS',
	'SQL_TSI_DAY',
	'DD',
	'D',

	'WEEK',
	'WEEKS',
	'SQL_TSI_WEEK',
	'WK',
	'WW',

	'MONTH',
	'MONTHS',
	'SQL_TSI_MONTH',
	'MM',
	'M',

	'QUARTER',
	'QUARTERS',
	'SQL_TSI_QUARTER',
	'QQ',
	'Q',

	'YEAR',
	'YEARS',
	'SQL_TSI_YEAR',
	'YYYY',
	'YY',
]);

/** The names whose arguments have keywords, as `getFunctionLayer` in src/Parsers/ExpressionListParsers.cpp knows them, with their token before `(`. */
const specialFunctions: ReadonlyMap<string, string> = new Map([
	['CAST', 'CAST_FUNCTION'],
	['TRY_CAST', 'CAST_FUNCTION'],
	['EXTRACT', 'EXTRACT_FUNCTION'],
	['SUBSTRING', 'SUBSTRING_FUNCTION'],
	['OVERLAY', 'OVERLAY_FUNCTION'],
	['OVERLAYUTF8', 'OVERLAY_FUNCTION'],
	['TRIM', 'TRIM_FUNCTION'],
	['LTRIM', 'TRIM_FUNCTION'],
	['RTRIM', 'TRIM_FUNCTION'],
	['POSITION', 'POSITION_FUNCTION'],
	...[
		'DATEADD',
		'DATE_ADD',
		'TIMESTAMPADD',
		'TIMESTAMP_ADD',
		'DATESUB',
		'DATE_SUB',
		'TIMESTAMPSUB',
		'TIMESTAMP_SUB',
		'DATEDIFF',
		'DATE_DIFF',
		'TIMESTAMPDIFF',
		'TIMESTAMP_DIFF',
	].map((name) => [name, 'DATE_FUNCTION'] as const),
]);

/** The keywords that the grammar reads only as the first word of a phrase, with the words that can follow them. Before other words, they are names. */
const phraseStarts: ReadonlyMap<string, readonly (readonly string[])[]> = new Map([
	['IF', [['EXISTS'], ['NOT', 'EXISTS'], ['EMPTY']]],
	['PRIMARY', [['KEY']]],
	['FOREIGN', [['KEY']]],
	['ID', [['STRING'], ['LEFT_BRACE']]],
	['GROUPING', [['SETS']]],
	['IS', [['NULL'], ['NOT'], ['TRUE'], ['FALSE'], ['UNKNOWN'], ['DISTINCT']]],
	['AT', [['TIME'], ['LOCAL']]],
	['OUTER', [['JOIN']]],
	['TEMPORARY', [['TABLE'], ['VIEW'], ['DICTIONARY'], ['DATABASE']]],
	['UNIQUE', [['KEY'], ['INDEX']]],
]);

/** The pairs of words that the filter makes one token. */
const mergedPairs: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
	['IN', new Map([['PARTITION', 'IN_PARTITION']])],
	['FROM', new Map([['INFILE', 'FROM_INFILE']])],
	['SETTINGS', new Map([['PROFILE', 'SETTINGS_PROFILE'], ['PROFILES', 'SETTINGS_PROFILE']])],
]);

/** The words of the kinds of EXPLAIN. */
const explainKinds: ReadonlySet<string> = new Set([
	'AST',
	'SYNTAX',
	'QUERY',
	'TREE',
	'PIPELINE',
	'PLAN',
	'ESTIMATE',
	'TABLE',
	'OVERRIDE',
	'CURRENT',
	'TRANSACTION',
	'ANALYZE',
	'WHATIF',
]);

const comparisonKinds: ReadonlySet<string> = new Set([
	'=',
	'NOT_EQUALS',
	'SPACESHIP',
	'<',
	'>',
	'LESS_OR_EQUALS',
	'GREATER_OR_EQUALS',
]);
const joinWords: ReadonlySet<string> = new Set([
	'NATURAL',
	'ANY',
	'ALL',
	'ASOF',
	'SEMI',
	'ANTI',
	'ONLY',
	'INNER',
	'LEFT',
	'RIGHT',
	'FULL',
	'CROSS',
	'PASTE',
	'JOIN',
]);
const openKinds: ReadonlySet<string> = new Set(['(', '[', 'LEFT_BRACE']);
const closeKinds: ReadonlySet<string> = new Set([')', ']', 'RIGHT_BRACE']);

/** The kind of a keyword where it is a name: its fallback. */
function nameKind(kind: string): string {
	return restrictedKeywords.has(kind) ? 'KEYWORD_NAME' : 'IDENT';
}

function isName(token: LexToken | undefined): boolean {
	return token !== undefined
		&& (token.kind === 'IDENT' || token.kind === 'QUOTED_IDENT' || keywordKinds.has(token.kind));
}

/**
 * The upstream parser tries the constructs of a keyword and reads the word as a name when they fail. One token of
 * lookahead cannot do that, so this filter looks further:
 *
 * - NOT before IN, LIKE, ILIKE or SIMILAR becomes NOT_LA, and before BETWEEN NOT_BETWEEN, because there it binds like
 *   these words. GLOBAL before IN or NOT IN becomes GLOBAL_LA.
 * - INTERVAL is the keyword when a string or an expression and an interval kind follow it. INTERVAL before a string that
 *   holds the kinds becomes INTERVAL_TEXT.
 * - CASE is the keyword when a WHEN follows at the same level of brackets.
 * - DATE and TIMESTAMP are keywords only before a string, EXISTS, COLUMNS and the names of the calls with keywords in
 *   their arguments only before `(`, and ARRAY only before JOIN and before brackets that hold a comma.
 * - LOCAL is the keyword after AT and before the words of a join.
 * - ANY, ALL and SOME after a comparison are quantifiers only before a subquery, and SOME and ALL also before brackets.
 * - DISTINCT and ALL directly after `(` and before `,` or `)` are names.
 * - IF, PRIMARY, FOREIGN, UNIQUE and ID are keywords only before the rest of their phrase, such as IF EXISTS.
 * - With implicit_select, a statement that does not start with the word of a statement gets IMPLICIT_SELECT before it.
 * - IN before PARTITION and FROM before INFILE become one token, IN_PARTITION and FROM_INFILE, and SETTINGS before `(`
 *   becomes SETTINGS_BRACKET.
 *
 * Everywhere else such a word becomes a name.
 */
export function filterTokens(
	source: string,
	tokens: readonly LexToken[],
	options: { readonly implicitSelect?: boolean } = {},
): FilterResult {
	const result: GrammarToken[] = [];
	/** True from EXPLAIN to the statement that it explains, where the words before `=` are the names of settings. */
	let isInExplainSettings = false;
	const text = (
		token: LexToken | undefined,
	) => (token === undefined ? '' : source.slice(token.start, token.end).toUpperCase());
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		const next = tokens[index + 1];
		const previous = tokens[index - 1];
		let kind = token.kind;
		switch (kind) {
			case 'NOT':
				if (
					startsOperand(previous)
					&& !(previous !== undefined && operandStarts.has(previous.kind) && startsOperand(tokens[index - 2]))
				) break;
				if (next?.kind === 'BETWEEN') kind = 'NOT_BETWEEN';
				else if (next?.kind === 'IN' || next?.kind === 'LIKE' || next?.kind === 'ILIKE' || next?.kind === 'SIMILAR') {
					kind = 'NOT_LA';
				}
				break;
			case 'GLOBAL':
				if (next?.kind === 'IN' || (next?.kind === 'NOT' && tokens[index + 2]?.kind === 'IN')) kind = 'GLOBAL_LA';
				break;
			case 'INTERVAL':
				kind = intervalKind(source, tokens, index);
				break;
			case 'CASE':
				if (!hasWhenAhead(tokens, index + 1)) kind = nameKind(kind);
				break;
			case 'DATE':
			case 'TIMESTAMP':
				if (next?.kind !== 'STRING') kind = nameKind(kind);
				break;
			case 'EXISTS':
				if (next?.kind !== '(' && previous !== undefined && previous.kind !== 'IF' && previous.kind !== 'NOT') {
					kind = nameKind(kind);
				}
				break;
			case 'CODEC':
				if (
					next?.kind !== '(' && !(isName(next) && (tokens[index + 2]?.kind === '(' || tokens[index + 2]?.kind === '.'))
				) kind = nameKind(kind);
				// `CODEC name (codecs)` declares the codecs of a column only when each item in the brackets is a codec or the name
				// has a dot, as `codec Nullable(String)` is a column named codec.
				else if (next?.kind !== '(' && !isCodecList(source, tokens, index + 2)) kind = nameKind(kind);
				break;
			case 'COLUMNS':
			case 'LATERAL':
				if (next?.kind !== '(') kind = nameKind(kind);
				break;
			case 'ARRAY':
				if (next?.kind !== 'JOIN' && !(next?.kind === '[' && isArrayConstructor(tokens, index + 1))) {
					kind = nameKind(kind);
				}
				break;
			case 'LOCAL':
				if (previous?.kind !== 'AT' && !(joinWords.has(next?.kind ?? '') && !startsArrayJoin(tokens, index + 1))) {
					kind = nameKind(kind);
				}
				break;
			case 'ANY':
			case 'ALL':
			case 'SOME':
				if (comparisonKinds.has(previous?.kind ?? '')) {
					const isSubquery = next?.kind === '('
						&& (tokens[index + 2]?.kind === 'SELECT' || tokens[index + 2]?.kind === 'WITH'
							|| tokens[index + 2]?.kind === '(');
					if (!isSubquery && !(kind !== 'ANY' && next?.kind === '(')) kind = nameKind(kind);
				} else if (kind === 'ALL' && previous?.kind === '(' && (next?.kind === ',' || next?.kind === ')')) {
					kind = nameKind(kind);
				}
				break;
			case 'DISTINCT':
				if (previous?.kind === '(' && (next?.kind === ',' || next?.kind === ')')) kind = nameKind(kind);
				break;
		}
		if (kind === 'EXPLAIN' && !startsExplained(tokens, index + 1)) kind = 'IDENT';
		if (kind === 'EXPLAIN' && (previous === undefined || previous.kind === '(')) isInExplainSettings = true;
		else if (isInExplainSettings && keywordKinds.has(kind) && !explainKinds.has(kind)) {
			if (next?.kind === '=') kind = nameKind(kind);
			else if (previous?.kind !== '=') isInExplainSettings = false;
		}
		if (next?.kind === '[' && kind === 'SETTINGS') kind = nameKind(kind);
		else if ((next?.kind === ',' || next?.kind === ')') && clauseWords.has(kind)) kind = nameKind(kind);
		else if (
			kind === 'SETTINGS'
			&& (next?.kind === 'FROM' || previous?.kind === 'CHANGED' || previous?.kind === 'FULL'
				|| previous?.kind === 'SHOW')
		) kind = nameKind(kind);
		else if (kind === 'ALL' && next?.kind === ',') kind = nameKind(kind);
		else if (kind === 'FORMAT' && next?.kind === '(') kind = nameKind(kind);
		else if (kind === 'FROM' && previous?.kind === '(' && operatorKinds.has(next?.kind ?? '')) kind = nameKind(kind);
		else if (kind === 'FROM' && previous?.kind === ',' && next?.kind === 'FROM') kind = nameKind(kind);
		else if (
			kind === 'COMMENT' && next?.kind !== 'STRING' && next?.kind !== 'HEREDOC' && next?.kind !== 'COLUMN'
			&& previous?.kind !== 'MODIFY'
		) kind = nameKind(kind);
		else if (kind === 'FORMAT' && next?.kind === 'IDENT' && /^schema$/i.test(text(next))) kind = nameKind(kind);
		else if (
			(kind === 'AFTER' || kind === 'UNTIL') && previous?.kind === 'LIMIT'
			&& (next === undefined || countFollowers.has(next.kind))
		) kind = nameKind(kind);
		const isSettingName = kind === 'SETTINGS' && tokens[index + 2]?.kind === '=';
		const isInfileName = kind === 'FROM' && tokens[index + 2]?.kind !== 'STRING';
		const merged = isSettingName || isInfileName ? undefined : mergedPairs.get(kind)?.get(next?.kind ?? '');
		if (merged !== undefined) {
			result.push({ kind: merged, start: token.start, end: next!.end, tokenIndex: index, tokenCount: 2 });
			index++;
			continue;
		}
		const phrases = phraseStarts.get(kind);
		if (
			phrases !== undefined
			&& !phrases.some((phrase) => phrase.every((word, offset) => tokens[index + 1 + offset]?.kind === word))
		) kind = nameKind(kind);
		if (kind === 'SETTINGS' && next?.kind === '(') kind = 'SETTINGS_BRACKET';
		if (next?.kind === '(' && isName(token) && token.kind !== 'QUOTED_IDENT') {
			const special = specialFunctions.get(text(token));
			if (special !== undefined && previous?.kind !== '.') kind = special;
		}
		result.push({ kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1 });
	}
	const first = result[0];
	if (options.implicitSelect === true && first !== undefined && !statementStarts.has(first.kind)) {
		result.unshift({ kind: 'IMPLICIT_SELECT', start: first.start, end: first.start, tokenIndex: 0, tokenCount: 0 });
	}
	return { tokens: result };
}

/** The codecs of system.codecs of the pinned server, in upper case. */
const codecs: ReadonlySet<string> = new Set([
	'PCO',
	'GDEFLATE',
	'SZ3',
	'ALP',
	'GCD',
	'ZXC',
	'AES_128_GCM_SIV',
	'FPC',
	'LZ4',
	'AES_256_GCM_SIV',
	'DOUBLEDELTA',
	'GORILLA',
	'NONE',
	'MULTIPLE',
	'LZ4HC',
	'T64',
	'QUANTIZED',
	'DELTA',
	'ZSTD',
]);

/**
 * True when the brackets after the name at the index hold codecs only, or when the name is `name.sub`, which no type can
 * be, so that the declaration is no column.
 */
function isCodecList(source: string, tokens: readonly LexToken[], index: number): boolean {
	if (tokens[index]?.kind === '.') return true;
	let open = index;
	while (tokens[open]?.kind === '.' && tokens[open + 1] !== undefined) open += 2;
	if (tokens[open]?.kind !== '(') return false;
	let depth = 0;
	let isItemStart = true;
	for (let position = open; position < tokens.length; position++) {
		const token = tokens[position];
		if (token.kind === '(') depth++;
		else if (token.kind === ')' && --depth === 0) return true;
		else if (depth === 1 && token.kind === ',') isItemStart = true;
		else if (depth === 1 && isItemStart) {
			if (!codecs.has(source.slice(token.start, token.end).toUpperCase())) return false;
			isItemStart = false;
		}
		if (token.kind === '(' && depth === 1) isItemStart = true;
	}
	return false;
}

/** The first words of the statements. With implicit_select, a statement that starts with another token is an expression. */
const statementStarts: ReadonlySet<string> = new Set([
	'SELECT',
	'WITH',
	'FROM',
	'INSERT',
	'CREATE',
	'ATTACH',
	'REPLACE',
	'ALTER',
	'DROP',
	'DETACH',
	'TRUNCATE',
	'UNDROP',
	'RENAME',
	'EXCHANGE',
	'SHOW',
	'DESCRIBE',
	'DESC',
	'EXISTS',
	'CHECK',
	'OPTIMIZE',
	'KILL',
	'EXPLAIN',
	'SYSTEM',
	'BACKUP',
	'RESTORE',
	'SET',
	'USE',
	'GRANT',
	'REVOKE',
	'BEGIN',
	'START',
	'COMMIT',
	'ROLLBACK',
	'DELETE',
	'UPDATE',
	'MOVE',
	'EXECUTE',
	'(',
	';',
]);

/**
 * INTERVAL, INTERVAL_TEXT or the name. Before a string, INTERVAL takes the string and an interval kind, or the string
 * alone when it holds the kinds. Otherwise INTERVAL is the keyword when an interval kind follows the first token
 * before the end of the expression at the same level: a comma, a closing bracket, AS, a keyword that cannot be an
 * alias, or the end.
 */
function intervalKind(source: string, tokens: readonly LexToken[], index: number): string {
	const word = (
		token: LexToken | undefined,
	) => (token !== undefined && isName(token) ? source.slice(token.start, token.end).toUpperCase() : '');
	const next = tokens[index + 1];
	if (next === undefined) return 'IDENT';
	if (next.kind === 'STRING') {
		if (!intervalUnits.has(word(tokens[index + 2]))) return 'INTERVAL_TEXT';
		return tokens[index + 3]?.kind === 'TO' ? 'INTERVAL_RANGE' : 'INTERVAL';
	}
	let depth = 0;
	for (let position = index + 1; position < tokens.length; position++) {
		const token = tokens[position];
		if (openKinds.has(token.kind)) depth++;
		else if (closeKinds.has(token.kind)) {
			if (depth === 0) return 'IDENT';
			depth--;
		} else if (depth === 0) {
			if (token.kind === ',' || token.kind === ';' || token.kind === 'AS' || restrictedKeywords.has(token.kind)) {
				return 'IDENT';
			}
			if (position > index + 1 && intervalUnits.has(word(token)) && tokens[position - 1].kind !== '.') {
				return 'INTERVAL';
			}
		}
	}
	return 'IDENT';
}

/** The words that can follow the count of LIMIT, before which AFTER and UNTIL are names, as `parseLimitRange` reads them. */
const countFollowers: ReadonlySet<string> = new Set([
	'AS',
	'BY',
	'OFFSET',
	'WITH',
	'AFTER',
	'UNTIL',
	'FETCH',
	'SETTINGS',
	'FORMAT',
	'INTO',
	'UNION',
	'EXCEPT',
	'INTERSECT',
	'PARALLEL',
	',',
	')',
	';',
]);

/** The words that start a clause or a set operation. Before `,` or `)`, such a word is a name. */
const clauseWords: ReadonlySet<string> = new Set([
	'FROM',
	'WHERE',
	'PREWHERE',
	'HAVING',
	'QUALIFY',
	'WINDOW',
	'LIMIT',
	'OFFSET',
	'FETCH',
	'SETTINGS',
	'FORMAT',
	'UNION',
	'EXCEPT',
	'INTERSECT',
	'INTO',
	'SELECT',
	'EXPLAIN',
]);

/** The operators after an operand. FROM after `(` and before one of them is a column, as `(from IS NOT NULL)`. */
const operatorKinds: ReadonlySet<string> = new Set([
	'IS',
	'=',
	'NOT_EQUALS',
	'<',
	'>',
	'LESS_OR_EQUALS',
	'GREATER_OR_EQUALS',
	'+',
	'-',
	'*',
	'/',
	'%',
	'AND',
	'OR',
	'IN',
	'LIKE',
	'ILIKE',
	'NOT',
	'BETWEEN',
	'CONCAT',
	'.',
	'[',
	'DOUBLE_COLON',
	'QUESTION',
]);

/** The keywords after which an operand starts. */
const operandStarts: ReadonlySet<string> = new Set([
	'SELECT',
	'WHERE',
	'PREWHERE',
	'HAVING',
	'QUALIFY',
	'AND',
	'OR',
	'NOT',
	'ON',
	'BY',
	'WHEN',
	'THEN',
	'ELSE',
	'CASE',
	'USING',
	'IS',
	'BETWEEN',
	'LIKE',
	'ILIKE',
	'IN',
	'ARROW',
	'QUESTION',
	':',
]);

/** True when an operand starts after this token, so that NOT after it is the prefix operator. */
function startsOperand(previous: LexToken | undefined): boolean {
	if (previous === undefined) return true;
	return previous.kind === ',' || previous.kind === '(' || previous.kind === '[' || operandStarts.has(previous.kind)
		|| (operatorKinds.has(previous.kind) && previous.kind !== '.' && previous.kind !== '[');
}

/** The tokens that can follow EXPLAIN: a kind, a setting, or the start of a statement. */
function startsExplained(tokens: readonly LexToken[], index: number): boolean {
	const token = tokens[index];
	if (token === undefined) return false;
	if (tokens[index + 1]?.kind === '=') return true;
	return token.kind === '(' || (keywordKinds.has(token.kind) && !restrictedKeywords.has(token.kind))
		|| token.kind === 'WITH' || token.kind === 'FROM';
}

/** True when a WHEN follows at the same level of brackets before a comma, a closing bracket or the end. */
function hasWhenAhead(tokens: readonly LexToken[], start: number): boolean {
	let depth = 0;
	for (let position = start; position < tokens.length; position++) {
		const kind = tokens[position].kind;
		if (openKinds.has(kind)) depth++;
		else if (closeKinds.has(kind)) {
			if (depth === 0) return false;
			depth--;
		} else if (depth === 0) {
			if (kind === 'WHEN') return true;
			if (kind === ',' || kind === ';') return false;
		}
	}
	return false;
}

/** `isArrayConstructorWithKeyword`: `[` at `open` is followed by `]` or holds a comma outside of inner brackets. */
function isArrayConstructor(tokens: readonly LexToken[], open: number): boolean {
	if (tokens[open + 1]?.kind === ']') return true;
	let depth = 0;
	for (let position = open + 1; position < tokens.length; position++) {
		const kind = tokens[position].kind;
		if (openKinds.has(kind)) depth++;
		else if (closeKinds.has(kind)) {
			if (depth === 0) return false;
			depth--;
		} else if (kind === ',' && depth === 0) return true;
	}
	return false;
}

/** True for `LEFT ARRAY JOIN`, `INNER ARRAY JOIN` and `ARRAY JOIN` at `start`. */
function startsArrayJoin(tokens: readonly LexToken[], start: number): boolean {
	const first = tokens[start]?.kind;
	const offset = first === 'LEFT' || first === 'INNER' ? 1 : 0;
	return tokens[start + offset]?.kind === 'ARRAY' && tokens[start + offset + 1]?.kind === 'JOIN';
}

/** A name and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
export const recoveryCosts: RecoveryCosts = {
	insertion(kind) {
		if (kind === 'IDENT' || kind === ')') return 1;
		if (kind === 'INSERT_DATA' || kind === 'KEYWORD_NAME') return Infinity;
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

/** The message of a syntax error. The code is the ClickHouse error code SYNTAX_ERROR. */
export function describeSyntaxError(
	source: string,
	token: GrammarToken | null,
): { readonly message: string; readonly code: string } {
	if (token === null || token.kind === ';') return { message: 'syntax error at the end of the statement', code: '62' };
	return { message: `syntax error near "${source.slice(token.start, token.end)}"`, code: '62' };
}
