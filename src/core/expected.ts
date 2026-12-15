import { resolveFallback } from './parser.ts';
import { actionFor, errorAction, gotoFor, type Tables } from './tables.ts';

let allTerminals: { readonly tables: Tables; readonly list: number[] } | null = null;

function terminalsOf(tables: Tables): number[] {
	if (allTerminals === null || allTerminals.tables !== tables) {
		const list: number[] = [];
		for (let terminal = 0; terminal < tables.terminalCount; terminal++) list.push(terminal);
		allTerminals = { tables, list };
	}
	return allTerminals.list;
}

/**
 * The exact set of terminals that can be shifted from the top `depth` entries of the state stack,
 * in ascending order. `$end` is in the set when the input can end here.
 *
 * The result equals one trial per terminal with all reductions. The terminals that take the same
 * reduction share one copy of the stack, so the cost grows with the number of distinct reductions.
 */
export function expectedTerminals(tables: Tables, states: readonly number[], depth: number): number[] {
	const result: number[] = [];
	collect(tables, states.slice(0, depth), depth, terminalsOf(tables), result, null);
	if (tables.fallback !== undefined) addFallbackTerminals(tables.fallback, result);
	return result.sort((left, right) => left - right);
}

/** Adds each terminal that is not in the set but has a terminal of the set in its fallback chain. */
function addFallbackTerminals(fallback: ArrayLike<number>, result: number[]): void {
	const expected = new Set(result);
	for (let terminal = 0; terminal < fallback.length; terminal++) {
		if (expected.has(terminal)) continue;
		for (let candidate = fallback[terminal]; candidate >= 0 && candidate !== terminal; candidate = fallback[candidate]) {
			if (expected.has(candidate)) {
				result.push(terminal);
				break;
			}
		}
	}
}

/** The expected terminals in no fixed order, each with the state that its shift enters. */
export function expectedShifts(tables: Tables, states: readonly number[], depth: number): { terminals: number[]; targets: number[] } {
	const terminals: number[] = [];
	const targets: number[] = [];
	collect(tables, states.slice(0, depth), depth, terminalsOf(tables), terminals, targets);
	return { terminals, targets };
}

function collect(tables: Tables, states: number[], depth: number, candidates: readonly number[], result: number[], targets: number[] | null): void {
	let state = states[depth - 1];
	// A state with only a default reduction sends every terminal the same way.
	while (tables.pact[state] === tables.pactNinf) {
		const rule = tables.defact[state];
		if (rule === 0) return;
		depth -= tables.r2[rule];
		states[depth] = gotoFor(tables, states[depth - 1], tables.r1[rule]);
		depth++;
		state = states[depth - 1];
	}
	let groups: Map<number, number[]> | null = null;
	for (const terminal of candidates) {
		const action = actionFor(tables, state, terminal);
		if (action === errorAction) continue;
		if (action > 0) {
			result.push(terminal);
			targets?.push(action);
			continue;
		}
		groups ??= new Map();
		let group = groups.get(-action);
		if (group === undefined) {
			group = [];
			groups.set(-action, group);
		}
		group.push(terminal);
	}
	if (groups === null) return;
	for (const [rule, group] of groups) {
		const copy = states.slice(0, depth);
		const base = depth - tables.r2[rule];
		copy[base] = gotoFor(tables, copy[base - 1], tables.r1[rule]);
		collect(tables, copy, base + 1, group, result, targets);
	}
}

/**
 * Runs the reductions that the terminal causes, and stops before its shift. The stack changes in place.
 * Returns the new depth, or -1 if the terminal has no action.
 */
export function reduceBeforeShift(tables: Tables, states: number[], depth: number, terminal: number): number {
	if (tables.fallback !== undefined) terminal = resolveFallback(tables, states, depth, terminal);
	for (;;) {
		const action = actionFor(tables, states[depth - 1], terminal);
		if (action === errorAction) return -1;
		if (action > 0) return depth;
		const rule = -action;
		depth -= tables.r2[rule];
		states[depth] = gotoFor(tables, states[depth - 1], tables.r1[rule]);
		depth++;
	}
}
