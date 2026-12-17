import type { Dialect, GrammarCheck, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import { mysqlChecks } from './checks.ts';
import { definitionChecks } from './definition-checks.ts';
import { programChecks } from './program-checks.ts';
import { statementChecks } from './statement-checks.ts';
import { tables } from './generated/tables.ts';
import { keywords } from './keywords.ts';
import { filterTokens, lexicalModeOf, tokenize, type LexicalMode } from './lexer.ts';
import { splitStatements } from './split.ts';

export interface MysqlOptions {
	/** The sql_mode of the session. Only ANSI_QUOTES, NO_BACKSLASH_ESCAPES, PIPES_AS_CONCAT, HIGH_NOT_PRECEDENCE, IGNORE_SPACE and ANSI change the parse. The default is the default of the servers, which changes nothing. */
	readonly sqlMode?: string;
	/** The server version that decides which version comments `/*!NNNNN ... *\/` hold SQL. The default is 9.7.4. */
	readonly version?: string;
}

export const defaultVersion = '9.7.4';

/** The lexical mode of the options. An option that is not given has the value of the servers by default. */
export function lexicalModeOfOptions(options: MysqlOptions): LexicalMode {
	return lexicalModeOf(options.sqlMode ?? '', options.version ?? defaultVersion);
}

/** An identifier and a closing parenthesis are the cheapest insertions, and a keyword is the most expensive one. */
const recoveryCosts: RecoveryCosts = {
	insertion(kind) {
		if (kind === 'IDENT' || kind === ')') return 1;
		if (keywords.has(kind)) return 3;
		return 2;
	},
	deletion() {
		return 2;
	},
	tokenClass(kind) {
		if (kind === 'IDENT') return 'identifier';
		if (keywords.has(kind)) return 'keyword';
		return '(),.;'.includes(kind) ? 'punctuation' : 'operator';
	},
};

/**
 * The servers quote the rest of the statement after the failing token. This message names the token only. The code is
 * the SQLSTATE of the syntax error 1064.
 */
function describeSyntaxError(source: string, token: GrammarToken | null): { readonly message: string; readonly code: string } {
	if (token === null || token.kind === ';' || token.kind === 'CLIENT_DELIMITER') return { message: 'syntax error at the end of the statement', code: '42000' };
	return { message: `syntax error near "${source.slice(token.start, token.end)}"`, code: '42000' };
}

/**
 * The checks of all files. The program checks replace the checks of the queries for LIMIT, INTO and the counts of window
 * functions, because a program body can name its local variables there. Two checks of one rule both run.
 */
const checks: Readonly<Record<string, GrammarCheck>> = { ...mysqlChecks, ...programChecks };
const combinedChecks: Record<string, GrammarCheck> = { ...checks };
for (const [rule, check] of [...Object.entries(statementChecks), ...Object.entries(definitionChecks)]) {
	const first = combinedChecks[rule];
	combinedChecks[rule] = first === undefined ? check : (node, source, context) => first(node, source, context) ?? check(node, source, context);
}

/** The MySQL dialect for a sql_mode and a server version. */
export function createMysqlDialect(options: MysqlOptions = {}): Dialect {
	const mode = lexicalModeOfOptions(options);
	return {
		tables,
		tokenize: (source) => tokenize(source, mode),
		splitStatements,
		filterTokens,
		checks: combinedChecks,
		syntaxError: describeSyntaxError,
		recovery: recoveryCosts,
	};
}

/** The MySQL dialect with the default sql_mode of the servers and the version 9.7.4. */
export const mysqlDialect: Dialect = createMysqlDialect();
