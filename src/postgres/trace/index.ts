import { formatTrace as formatTraceWith, traceWith, type TraceStep } from '../../core/trace.ts';
import type { Tables } from '../../core/tables.ts';
import { postgresDialect } from '../dialect.ts';

export {
	productionText,
	rulesInProgress,
	stackSymbols,
	traceIntroduction,
	traceWith,
	type AcceptStep,
	type ErrorStep,
	type ReduceStep,
	type RepairStep,
	type ShiftStep,
	type StopStep,
	type TraceStackEntry,
	type TraceStep,
	type TraceToken,
} from '../../core/trace.ts';

/** Every step of the parse of Postgres SQL, as `traceWith` describes it. */
export function trace(source: string): TraceStep[] {
	return traceWith(postgresDialect, source);
}

/** The steps as text for a terminal. The rules in progress come from the Postgres tables unless other tables are given. */
export function formatTrace(steps: readonly TraceStep[], tables: Tables = postgresDialect.tables, ruleLimit?: number): string {
	return formatTraceWith(steps, tables, ruleLimit);
}
