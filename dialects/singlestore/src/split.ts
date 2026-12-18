import type { LexToken } from '../../../shared/parser/types.ts';
import { createSplitter, startsStoredProgram } from '../../mysql/src/split.ts';
import { tables } from './generated/tables.ts';
import { singlestoreLexicon } from './lexer.ts';
import { filterTokens } from './token-filter.ts';

/** The words of the programs that have a body of the procedural language of SingleStore. */
const programWords = new Set(['PROCEDURE', 'FUNCTION', 'AGGREGATE']);

/**
 * A program of MySQL, `CREATE [OR REPLACE] [TEMPORARY] PROCEDURE`, FUNCTION or AGGREGATE, and an anonymous block
 * `DO DECLARE ...` or `DO BEGIN ...` (page "Anonymous Code Blocks").
 */
function startsProgram(tokens: readonly LexToken[], first: number): boolean {
	if (startsStoredProgram(tokens, first)) return true;
	const words = tokens.slice(first).filter((token) => !token.isTrivia).slice(0, 5).map((token) => token.kind);
	if (words[0] === 'DO') return words[1] === 'DECLARE' || words[1] === 'BEGIN';
	if (words[0] !== 'CREATE') return false;
	let index = 1;
	if (words[index] === 'OR' && words[index + 1] === 'REPLACE') index += 2;
	if (words[index] === 'TEMPORARY') index++;
	return programWords.has(words[index]);
}

export const splitStatements = createSplitter({
	tables,
	filterTokens,
	isVersionCommentStart: (source, start) => singlestoreLexicon.versionComment(source, start, 0) !== null,
	startsProgram,
});
