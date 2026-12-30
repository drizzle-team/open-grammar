import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { type Grammar, grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, LexToken, ParseResult } from '../../../shared/parser/types.ts';
import { type LexicalMode, lexicalModeOf, tokenize as tokenizeMysql } from '../../mysql/src/lexer.ts';
import { createSplitter, nextToken, programKinds, startsStoredProgram } from '../../mysql/src/split.ts';
import { describeSyntaxError, recoveryCostsOf } from '../../mysql/src/token-filter.ts';
import { checks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { keywords } from './keywords.ts';
import { mariadbLexicon } from './lexer.ts';
import { filterTokens } from './token-filter.ts';

export interface MariadbOptions {
	/** The sql_mode of the session. Only ANSI_QUOTES, NO_BACKSLASH_ESCAPES, PIPES_AS_CONCAT, HIGH_NOT_PRECEDENCE, IGNORE_SPACE and ANSI change the parse. The default is the default of the servers, which changes nothing. */
	readonly sqlMode?: string;
	/** The server version that decides which version comments `/*!NNNNN ... *\/` and `/*M!NNNNNN ... *\/` hold SQL. The default is 13.1.2. */
	readonly version?: string;
}

export const defaultVersion = '13.1.2';

function lexicalModeOfOptions(options: MariadbOptions): LexicalMode {
	return lexicalModeOf(options.sqlMode ?? '', options.version ?? defaultVersion, mariadbLexicon);
}

/** The kinds of the stored programs of MariaDB, which have a body. */
const mariadbProgramKinds: ReadonlySet<string> = new Set([...programKinds, 'PACKAGE']);
/** The words that start a compound statement outside of a stored program. */
const compoundStarts: ReadonlySet<string> = new Set(['IF', 'CASE', 'LOOP', 'WHILE', 'REPEAT']);

/** A stored program, with OR REPLACE after CREATE, or a compound statement: BEGIN NOT ATOMIC, IF, CASE, LOOP, WHILE or REPEAT. */
function startsProgram(tokens: readonly LexToken[], first: number): boolean {
	const kind = tokens[first].kind;
	if (compoundStarts.has(kind)) return true;
	if (kind === 'BEGIN') return tokens[nextToken(tokens, first)]?.kind === 'NOT';
	return startsStoredProgram(tokens, first, mariadbProgramKinds, true);
}

const splitStatements = createSplitter({
	tables,
	filterTokens,
	isVersionCommentStart: (source, start) => mariadbLexicon.versionComment(source, start, 0) !== null,
	startsProgram,
});

const recovery = recoveryCostsOf(keywords);

/** The MariaDB dialect for a sql_mode and a server version. */
export function createMariadbDialect(options: MariadbOptions = {}): Dialect {
	const mode = lexicalModeOfOptions(options);
	return {
		tables,
		tokenize: (source) => tokenizeMysql(source, mode),
		splitStatements,
		filterTokens,
		checks,
		syntaxError: describeSyntaxError,
		recovery,
	};
}

/** The MariaDB dialect with the default sql_mode of the servers and the version 13.1.2. */
export const mariadbDialect: Dialect = createMariadbDialect();

export const mariadbGrammar: Grammar = grammarOf(tables);

/** Parses MariaDB SQL into one CST per statement, with the first error of each statement that the server would report. */
export function parse(source: string, options: MariadbOptions = {}): ParseResult {
	const dialect = options.sqlMode === undefined && options.version === undefined
		? mariadbDialect
		: createMariadbDialect(options);
	return new DialectParser(dialect, mariadbGrammar).parse(source);
}

/** Splits MariaDB SQL into tokens, including white space and comments. */
export function tokenize(source: string, options: MariadbOptions = {}): LexResult {
	return tokenizeMysql(source, lexicalModeOfOptions(options));
}
