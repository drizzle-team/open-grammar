import type { LexResult } from '../../../shared/parser/types.ts';
import {
	lexicalModeOf,
	type Lexicon,
	mysqlLexicon,
	type Operator,
	tokenize as tokenizeMysql,
} from '../../mysql/src/lexer.ts';
import { keywords as generatedKeywords } from './generated/keywords.ts';

/** The keywords of MySQL and the words that SingleStore adds, in upper case. */
export const keywords: ReadonlySet<string> = new Set([
	...mysqlLexicon.keywords,
	...generatedKeywords.map((keyword) => keyword.token),
]);

/**
 * The operators that SingleStore adds, from the pages "SQL Command Syntax", "CAST or CONVERT", "Vector Type" and
 * "Using JSON". They come before the operators of MySQL, so that `::$` is not read as `:` and `:`.
 */
const singlestoreOperators: readonly Operator[] = [
	['!:>', 'FORCED_CAST_OPERATOR', 'operator'],
	['::$', 'JSON_STRING_OPERATOR', 'operator'],
	['::%', 'JSON_NUMBER_OPERATOR', 'operator'],
	['::?', 'JSON_MATCH_OPERATOR', 'operator'],
	['<*>', 'DOT_PRODUCT_OPERATOR', 'operator'],
	['<->', 'EUCLIDEAN_DISTANCE_OPERATOR', 'operator'],
	['::', 'JSON_EXTRACT_PATH_OPERATOR', 'operator'],
	[':>', 'CAST_OPERATOR', 'operator'],
	['=>', 'NAMED_ARGUMENT_OPERATOR', 'operator'],
	['+=', 'ADD_ASSIGN_OPERATOR', 'operator'],
	['..', 'RANGE_DOTS', 'punctuation'],
	['[', '[', 'punctuation'],
	[']', ']', 'punctuation'],
];

export const singlestoreLexicon: Lexicon = {
	...mysqlLexicon,
	keywords,
	operators: [...singlestoreOperators, ...mysqlLexicon.operators],
};

/**
 * SingleStore reports the MySQL version 5.7.32 by default (engine variable compat_version on the page "List of Engine
 * Variables"), so the lexer reads version comments as that version does. `$` is a character of a name, as the page "SQL
 * Command Syntax" says.
 */
const mode = lexicalModeOf('', '5.7.32', singlestoreLexicon);

/** Splits SingleStore SQL into tokens, including white space and comments. */
export function tokenize(source: string): LexResult {
	return tokenizeMysql(source, mode);
}
