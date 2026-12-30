import { type Lexicon, mysqlLexicon, type VersionComment } from '../../mysql/src/lexer.ts';
import { keywords } from './keywords.ts';

function isDigit(code: number): boolean {
	return code >= 48 && code <= 57;
}

/**
 * `/*!` and `/*M!`, then five or six digits, from the MariaDB manual page "Comment Syntax" and the answers of the
 * servers. With fewer than five digits, the digits are SQL. The content is SQL for the versions from the one of the
 * digits on. MariaDB skips `/*!` with five digits from 50700 to 99999, which are versions of MySQL.
 */
function mariadbVersionComment(source: string, position: number, version: number): VersionComment | null {
	const isMariadbOnly = source.startsWith('M!', position + 2);
	if (source[position + 2] !== '!' && !isMariadbOnly) return null;
	const start = position + (isMariadbOnly ? 4 : 3);
	let digits = 0;
	while (digits < 6 && isDigit(source.charCodeAt(start + digits))) digits++;
	const length = digits >= 5 ? digits : 0;
	const commentVersion = length === 0 ? 0 : Number(source.slice(start, start + length));
	const isMysqlOnly = !isMariadbOnly && length === 5 && commentVersion >= 50700;
	return { length: start - position + length, isRead: !isMysqlOnly && commentVersion <= version };
}

/** The words of MariaDB, and its version comments. The functions and the character sets are those of MySQL. */
export const mariadbLexicon: Lexicon = {
	...mysqlLexicon,
	keywords,
	dollarQuotesSince: Infinity,
	versionComment: mariadbVersionComment,
};
