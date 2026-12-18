import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import type { Grammar } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { batchErrors } from './checks/batches.ts';
import { checks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { tokenize as tokenizeMssql, type LexicalMode } from './lexer.ts';
import { mssqlGrammar as grammar, splitStatements } from './split.ts';
import { describeSyntaxError, filterTokens, recoveryCosts } from './token-filter.ts';

/** The settings of the session that change how the server reads the text. */
export interface MssqlOptions {
	/** SET QUOTED_IDENTIFIER at the start of the text: text in double quotes is a name when it is on. The default is on, as in the drivers and Management Studio. */
	readonly quotedIdentifier?: boolean;
}

function lexicalModeOf(options: MssqlOptions): LexicalMode {
	return { quotedIdentifier: options.quotedIdentifier !== false };
}

/** The SQL Server dialect for the settings of the session. */
export function createMssqlDialect(options: MssqlOptions = {}): Dialect {
	const mode = lexicalModeOf(options);
	return {
		tables,
		tokenize: (source) => tokenizeMssql(source, mode),
		splitStatements,
		filterTokens,
		checks,
		syntaxError: describeSyntaxError,
		recovery: recoveryCosts,
	};
}

/** The SQL Server dialect with QUOTED_IDENTIFIER on. */
export const mssqlDialect: Dialect = createMssqlDialect();

export const mssqlGrammar: Grammar = grammar;

const quotedIdentifierOffDialect = createMssqlDialect({ quotedIdentifier: false });

/**
 * Parses SQL Server text into one CST per statement, with the first error of each statement. GO is a statement of its
 * own. The rules of a batch, such as a `;` before THROW or CREATE VIEW alone in its batch, give the error of the
 * statement that breaks them, unless the statement has an error before it.
 */
export function parse(source: string, options: MssqlOptions = {}): ParseResult {
	const dialect = options.quotedIdentifier === false ? quotedIdentifierOffDialect : mssqlDialect;
	const result = new DialectParser(dialect, mssqlGrammar).parse(source);
	const errors = batchErrors(source, result.statements);
	if (errors.size === 0) return result;
	const statements = result.statements.map((statement) => {
		const error = errors.get(statement.index);
		const own = statement.errors[0];
		return error === undefined || (own !== undefined && own.start <= error.start) ? statement : { ...statement, errors: [error] };
	});
	return { ...result, statements, errors: statements.flatMap((statement) => statement.errors) };
}

/** Splits SQL Server text into tokens, including white space and comments. */
export function tokenize(source: string, options: MssqlOptions = {}): LexResult {
	return tokenizeMssql(source, lexicalModeOf(options));
}
