import type { Tables } from '../shared/parser/tables.ts';
import { symbolNameOf } from './bison/bison.ts';
import { type Automaton, explicitError } from './lalr.ts';

interface Vector {
	readonly froms: Int32Array;
	readonly tos: Int32Array;
	readonly width: number;
}

function makeVector(froms: number[], tos: number[]): Vector {
	return {
		froms: Int32Array.from(froms),
		tos: Int32Array.from(tos),
		width: froms.length === 0 ? 0 : froms[froms.length - 1] - froms[0] + 1,
	};
}

/** The negative value that is below every other negative value, as Bison's table_ninf_remap chooses it. */
function chooseNegativeInfinity(values: Int32Array, sentinel: number): number {
	let result = 0;
	for (const value of values) {
		if (value < result && value !== sentinel) {
			result = value;
		}
	}
	result--;
	values.forEach((value, index) => {
		if (value === sentinel) {
			values[index] = result;
		}
	});
	return result;
}

/**
 * Packs the automaton into the arrays of the `Tables` format with the comb packing of Bison's tables.c:
 * the widest rows first, each at the first base where it fits, and every base used at most once.
 */
export function packTables(automaton: Automaton): Tables {
	const { grammar, states } = automaton;
	const { terminalCount, nonterminalCount, ruleCount } = grammar;
	const stateCount = states.length;

	const vectors: Vector[] = [];
	for (const state of states) {
		const froms: number[] = [];
		const tos: number[] = [];
		state.actionRow.forEach((action, terminal) => {
			if (action !== 0) {
				froms.push(terminal);
				tos.push(action);
			}
		});
		vectors.push(makeVector(froms, tos));
	}

	const gotoSources: number[][] = Array.from({ length: nonterminalCount }, () => []);
	const gotoTargets: number[][] = Array.from({ length: nonterminalCount }, () => []);
	states.forEach((state, stateNumber) => {
		state.transitionSymbols.forEach((symbol, index) => {
			if (symbol >= terminalCount) {
				gotoSources[symbol - terminalCount].push(stateNumber);
				gotoTargets[symbol - terminalCount].push(state.transitionTargets[index]);
			}
		});
	});
	const defgoto = new Int32Array(nonterminalCount);
	const targetCounts = new Int32Array(stateCount);
	for (let nonterminal = 0; nonterminal < nonterminalCount; nonterminal++) {
		const targets = gotoTargets[nonterminal];
		targetCounts.fill(0);
		let maxCount = 0;
		for (const target of targets) {
			targetCounts[target]++;
		}
		for (let target = 0; target < stateCount; target++) {
			if (targetCounts[target] > maxCount) {
				maxCount = targetCounts[target];
				defgoto[nonterminal] = target;
			}
		}
		const froms: number[] = [];
		const tos: number[] = [];
		targets.forEach((target, index) => {
			if (target !== defgoto[nonterminal]) {
				froms.push(gotoSources[nonterminal][index]);
				tos.push(target);
			}
		});
		vectors.push(makeVector(froms, tos));
	}

	const order = vectors
		.map((vector, index) => index)
		.filter((index) => vectors[index].froms.length > 0)
		.sort((a, b) => vectors[b].width - vectors[a].width || vectors[b].froms.length - vectors[a].froms.length || a - b);

	const unplaced = -0x7fffffff;
	const bases = new Int32Array(vectors.length).fill(unplaced);
	let capacity = 1 << 16;
	let table = new Int32Array(capacity);
	let check = new Int32Array(capacity).fill(-1);
	const usedBases = new Set<number>();
	let lowestFree = 0;
	let high = 0;
	const grow = (size: number): void => {
		while (capacity <= size) {
			capacity *= 2;
		}
		const nextTable = new Int32Array(capacity);
		nextTable.set(table);
		const nextCheck = new Int32Array(capacity).fill(-1);
		nextCheck.set(check);
		table = nextTable;
		check = nextCheck;
	};

	for (let position = 0; position < order.length; position++) {
		const vectorIndex = order[position];
		const { froms, tos } = vectors[vectorIndex];
		// Two states with the same row share one base. Bison checks the rows just before in the sort order.
		if (vectorIndex < stateCount) {
			let match = -1;
			for (let previous = position - 1; previous >= 0; previous--) {
				const other = vectors[order[previous]];
				if (other.width !== vectors[vectorIndex].width || other.froms.length !== froms.length) {
					break;
				}
				if (
					order[previous] < stateCount
					&& other.froms.every((from, index) => from === froms[index] && other.tos[index] === tos[index])
				) {
					match = order[previous];
					break;
				}
			}
			if (match >= 0) {
				bases[vectorIndex] = bases[match];
				continue;
			}
		}
		for (let base = lowestFree - froms[0];; base++) {
			if (base + froms[froms.length - 1] >= capacity) {
				grow(base + froms[froms.length - 1] + 1);
			}
			if (usedBases.has(base) || froms.some((from) => check[base + from] !== -1)) {
				continue;
			}
			froms.forEach((from, index) => {
				table[base + from] = tos[index];
				check[base + from] = from;
			});
			high = Math.max(high, base + froms[froms.length - 1]);
			while (check[lowestFree] !== -1) {
				lowestFree++;
			}
			usedBases.add(base);
			bases[vectorIndex] = base;
			break;
		}
	}

	const pactNinf = chooseNegativeInfinity(bases, unplaced);
	table = table.slice(0, high + 1);
	check = check.slice(0, high + 1);
	const tableNinf = chooseNegativeInfinity(table, explicitError);

	const r1 = new Int32Array(ruleCount + 1);
	const r2 = new Int32Array(ruleCount + 1);
	const ruleRightSideOffsets = new Int32Array(ruleCount + 2);
	for (let rule = 1; rule <= ruleCount; rule++) {
		r1[rule] = grammar.ruleLeftSides[rule];
		r2[rule] = grammar.ruleRightSides[rule].length;
		ruleRightSideOffsets[rule + 1] = ruleRightSideOffsets[rule] + r2[rule];
	}
	const ruleRightSides = new Int32Array(ruleRightSideOffsets[ruleCount + 1]);
	for (let rule = 1; rule <= ruleCount; rule++) {
		ruleRightSides.set(grammar.ruleRightSides[rule], ruleRightSideOffsets[rule]);
	}

	const gotoOffsets = new Int32Array(stateCount + 1);
	const gotoNonterminals: number[] = [];
	states.forEach((state, stateNumber) => {
		for (const symbol of state.transitionSymbols) {
			if (symbol >= terminalCount) {
				gotoNonterminals.push(symbol);
			}
		}
		gotoOffsets[stateNumber + 1] = gotoNonterminals.length;
	});

	const fallback = grammar.fallbackTerminals === undefined
		? {}
		: { fallback: Int32Array.from(grammar.fallbackTerminals) };
	const wildcard = grammar.wildcardTerminal < 0 ? {} : { wildcard: grammar.wildcardTerminal };
	return {
		...fallback,
		...wildcard,
		pact: bases.slice(0, stateCount),
		defact: Int32Array.from(states, (state) => state.defaultReduction),
		pgoto: bases.slice(stateCount),
		defgoto,
		table,
		check,
		r1,
		r2,
		pactNinf,
		tableNinf,
		last: high,
		finalState: automaton.finalState,
		stateCount,
		terminalCount,
		nonterminalCount,
		ruleCount,
		symbolNames: grammar.symbolNames.map(symbolNameOf),
		ruleRightSides,
		ruleRightSideOffsets,
		gotoNonterminals: Int32Array.from(gotoNonterminals),
		gotoOffsets,
	};
}
