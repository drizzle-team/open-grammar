import { type FormatDialect, type FormatOptions, formatText as formatWith } from '../../../shared/format/format.ts';
import { sqliteFormatRules, SqliteLayout } from '../../sqlite/src/format-layout.ts';
import { highlightRulesOf } from '../../sqlite/src/highlight.ts';
import { parse, tokenize } from './dialect.ts';
import { tables } from './generated/tables.ts';

export type { FormatOptions };

const breakingParts = {
	...sqliteFormatRules.breakingParts,
	cmd: new Set([...sqliteFormatRules.breakingParts.cmd, 'indextype']),
};

const libsqlFormat: FormatDialect = {
	rules: { ...sqliteFormatRules, breakingParts, parse, tokenize, highlight: highlightRulesOf(tables) },
	builder: SqliteLayout,
};

/**
 * Formats a libSQL SQL text. See `formatText` of the shared formatter.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	return formatWith(libsqlFormat, source, options, onKept);
}

/** Formats a libSQL SQL text with the rules of SQLite. See `format` of `open-grammar/sqlite`. */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
