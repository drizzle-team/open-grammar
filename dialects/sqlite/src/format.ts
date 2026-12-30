import { type FormatDialect, type FormatOptions, formatText as formatWith } from '../../../shared/format/format.ts';
import { parse, tokenize } from './dialect.ts';
import { sqliteFormatRules, SqliteLayout } from './format-layout.ts';
import { tables } from './generated/tables.ts';
import { highlightRulesOf } from './highlight.ts';

export type { FormatOptions };

const sqliteFormat: FormatDialect = {
	rules: { ...sqliteFormatRules, parse, tokenize, highlight: highlightRulesOf(tables) },
	builder: SqliteLayout,
};

/**
 * Formats a SQLite SQL text. See `formatText` of the shared formatter.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	return formatWith(sqliteFormat, source, options, onKept);
}

/**
 * Formats a SQLite SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments stay. A statement with a syntax error keeps its text, and the statements around it are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
