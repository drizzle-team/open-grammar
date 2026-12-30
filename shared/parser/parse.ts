import { ParseRunner } from './dialect-parser.ts';
import type { Dialect } from './dialect.ts';
import { type Grammar, grammarOf } from './parser.ts';
import { createRepairs } from './recovery.ts';
import type { ParseResult } from './types.ts';

export { type SplitText, type StatementOutcome, trailingTrivia } from './dialect-parser.ts';

/** A parser for one dialect that repairs a statement after a syntax error when the dialect has recovery costs. */
export class DialectParser extends ParseRunner {
	constructor(dialect: Dialect, grammar: Grammar = grammarOf(dialect.tables)) {
		super(dialect, grammar, dialect.recovery === undefined ? null : createRepairs(dialect.tables, dialect.recovery));
	}
}

/**
 * Parses the source with the dialect. Each statement gets a CST and at most one error:
 * the first in the order in which the database would see it.
 */
export function parseWith(dialect: Dialect, source: string): ParseResult {
	return new DialectParser(dialect).parse(source);
}
