import type { Dialect } from '../../../shared/parser/dialect.ts';
import { DialectParser } from '../../../shared/parser/parse.ts';
import { type Grammar, grammarOf } from '../../../shared/parser/parser.ts';
import type { LexResult, ParseResult } from '../../../shared/parser/types.ts';
import { checks } from './checks/index.ts';
import { tables } from './generated/tables.ts';
import { type LexicalMode, tokenize as tokenizeClickhouse } from './lexer.ts';
import { splitStatements } from './split.ts';
import { describeSyntaxError, filterTokens, recoveryCosts } from './token-filter.ts';

/** The parse settings of the server that change the syntax. */
export interface ClickhouseOptions {
	/** `allow_settings_after_format_in_insert`: SETTINGS after the format of an INSERT are settings and not data. The default is false. */
	readonly settingsAfterFormatInInsert?: boolean;
	/** `implicit_select`: a statement can be an expression without SELECT, such as `1 + 2`. The default is false. */
	readonly implicitSelect?: boolean;
}

function lexicalModeOf(options: ClickhouseOptions): LexicalMode {
	return { hasSettingsAfterFormat: options.settingsAfterFormatInInsert === true };
}

/** The ClickHouse dialect for the parse settings. */
export function createClickhouseDialect(options: ClickhouseOptions = {}): Dialect {
	const mode = lexicalModeOf(options);
	return {
		tables,
		tokenize: (source) => tokenizeClickhouse(source, mode),
		splitStatements,
		filterTokens: (source, tokens) => filterTokens(source, tokens, options),
		checks,
		syntaxError: describeSyntaxError,
		recovery: recoveryCosts,
	};
}

/** The ClickHouse dialect with the default parse settings of the server. */
export const clickhouseDialect: Dialect = createClickhouseDialect();

export const clickhouseGrammar: Grammar = grammarOf(tables);

/** Parses ClickHouse SQL into one CST per statement, with the first error of each statement. */
export function parse(source: string, options: ClickhouseOptions = {}): ParseResult {
	const dialect = options.settingsAfterFormatInInsert === undefined && options.implicitSelect === undefined
		? clickhouseDialect
		: createClickhouseDialect(options);
	return new DialectParser(dialect, clickhouseGrammar).parse(source);
}

/** Splits ClickHouse SQL into tokens, including white space and comments. The inline data of an INSERT is one token. */
export function tokenize(source: string, options: ClickhouseOptions = {}): LexResult {
	return tokenizeClickhouse(source, lexicalModeOf(options));
}
