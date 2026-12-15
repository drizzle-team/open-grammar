import { formatTrace as formatTraceWith, traceWith, type TerminalTexts, type TraceStep } from '../../core/trace.ts';
import type { Tables } from '../../core/tables.ts';
import { postgresDialect } from '../dialect.ts';
import type { Keyword } from '../generated/keywords.ts';

export {
	itemsInProgress,
	productionText,
	rulesInProgress,
	stackDepth,
	stackSymbols,
	stepText,
	terminalListText,
	traceIntroduction,
	traceWith,
	type AcceptStep,
	type ErrorStep,
	type ReduceStep,
	type RepairStep,
	type RuleInProgress,
	type ShiftStep,
	type StopStep,
	type TerminalTexts,
	type TraceStackEntry,
	type TraceStep,
	type TraceToken,
} from '../../core/trace.ts';

/** Every step of the parse of Postgres SQL, as `traceWith` describes it. */
export function trace(source: string): TraceStep[] {
	return traceWith(postgresDialect, source);
}

/** The text of each keyword terminal as a person writes it, for example `ABORT` for `ABORT_P`, as in the grammar reference. */
export function terminalTexts(keywords: readonly Keyword[] = postgresDialect.keywords): TerminalTexts {
	return new Map(keywords.map((keyword) => [keyword.token, keyword.name.toUpperCase()]));
}

/**
 * The steps as text for a terminal. The rules in progress come from the Postgres tables unless other tables are given,
 * and the keywords show as a person writes them.
 */
export function formatTrace(steps: readonly TraceStep[], tables: Tables = postgresDialect.tables, ruleLimit?: number, texts: TerminalTexts = terminalTexts()): string {
	return formatTraceWith(steps, tables, ruleLimit, texts);
}
