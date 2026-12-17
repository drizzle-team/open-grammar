import { acceptAction } from '../shared/parser/tables.ts';
import type { Associativity, ConflictRules, Grammar, Production } from './grammar-reader.ts';

/**
 * The grammar with Bison's symbol and rule numbers. Rule numbers are those of the tables:
 * rule 1 is `$accept: <start> $end`, and index 0 of every rule array is unused.
 */
export interface NumberedGrammar {
	/** Symbol names as the grammar writes them, for example `';'` with quotes. */
	readonly symbolNames: readonly string[];
	readonly terminalCount: number;
	readonly nonterminalCount: number;
	readonly ruleCount: number;
	readonly ruleLeftSides: Int32Array;
	readonly ruleRightSides: readonly Int32Array[];
	/** The precedence level of each rule, 0 for none. */
	readonly rulePrecedences: Int32Array;
	/** The precedence level of each terminal, 0 for none. */
	readonly symbolPrecedences: Int32Array;
	readonly symbolAssociativities: readonly (Associativity | undefined)[];
	/** The production of each rule. Rule 1 has none. */
	readonly productions: readonly (Production | undefined)[];
	/** For each terminal: the terminal of its `%fallback`, or -1. Undefined when the grammar has no `%fallback`. */
	readonly fallbackTerminals: Int32Array | undefined;
	/** The terminal of `%wildcard`, or -1. */
	readonly wildcardTerminal: number;
	readonly conflictRules: ConflictRules;
}

export function numberGrammar(grammar: Grammar): NumberedGrammar {
	const terminalNames = ['$end', 'error', '$undefined', ...grammar.terminals];
	const symbolNames = [...terminalNames, '$accept', ...grammar.nonterminals];
	const terminalCount = terminalNames.length;
	const numbers = new Map(symbolNames.map((name, symbol) => [name, symbol]));
	const numberOf = (name: string, production: Production): number => {
		const symbol = numbers.get(name);
		if (symbol === undefined) {
			throw new Error(`Line ${production.line}: the symbol ${name} is used, but it is not a token and has no rules.`);
		}
		return symbol;
	};
	const startSymbol = numbers.get(grammar.startSymbol);
	if (startSymbol === undefined || startSymbol < terminalCount) {
		throw new Error(`The start symbol ${grammar.startSymbol} has no rules.`);
	}

	const symbolPrecedences = new Int32Array(symbolNames.length);
	const symbolAssociativities: (Associativity | undefined)[] = [];
	for (const [name, precedence] of grammar.precedences) {
		symbolPrecedences[numbers.get(name)!] = precedence.level;
		symbolAssociativities[numbers.get(name)!] = precedence.associativity;
	}

	const ruleCount = grammar.productions.length + 1;
	const ruleLeftSides = new Int32Array(ruleCount + 1);
	const ruleRightSides: Int32Array[] = [new Int32Array(0), new Int32Array([startSymbol, 0])];
	const rulePrecedences = new Int32Array(ruleCount + 1);
	const productions: (Production | undefined)[] = [undefined, undefined];
	ruleLeftSides[1] = terminalCount;
	for (const production of grammar.productions) {
		const rule = ruleRightSides.length;
		const rightSide = Int32Array.from(production.symbols, (name) => numberOf(name, production));
		ruleLeftSides[rule] = numberOf(production.ruleName, production);
		ruleRightSides.push(rightSide);
		productions.push(production);
		if (production.precedenceSymbol !== undefined) {
			rulePrecedences[rule] = symbolPrecedences[numberOf(production.precedenceSymbol, production)];
		} else if (grammar.conflictRules === 'lemon') {
			const terminal = rightSide.find((symbol) => symbol < terminalCount && symbolPrecedences[symbol] > 0);
			if (terminal !== undefined) rulePrecedences[rule] = symbolPrecedences[terminal];
		} else if (grammar.usesDefaultPrecedence) {
			// Bison takes the last terminal of the rule, even when that terminal has no precedence.
			const terminals = rightSide.filter((symbol) => symbol < terminalCount);
			if (terminals.length > 0) {
				rulePrecedences[rule] = symbolPrecedences[terminals[terminals.length - 1]];
			}
		}
	}

	let fallbackTerminals: Int32Array | undefined;
	if (grammar.fallbacks.size > 0) {
		fallbackTerminals = new Int32Array(terminalCount).fill(-1);
		for (const [name, target] of grammar.fallbacks) {
			fallbackTerminals[numbers.get(name)!] = numbers.get(target)!;
		}
		for (const [name] of grammar.fallbacks) {
			const seen = new Set<number>();
			for (let terminal = numbers.get(name)!; terminal >= 0; terminal = fallbackTerminals[terminal]) {
				if (seen.has(terminal)) {
					throw new Error(`The %fallback chain of ${name} is a cycle.`);
				}
				seen.add(terminal);
			}
		}
	}

	const numbered: NumberedGrammar = {
		symbolNames,
		terminalCount,
		nonterminalCount: symbolNames.length - terminalCount,
		ruleCount,
		ruleLeftSides,
		ruleRightSides,
		rulePrecedences,
		symbolPrecedences,
		symbolAssociativities,
		productions,
		fallbackTerminals,
		wildcardTerminal: grammar.wildcard === undefined ? -1 : numbers.get(grammar.wildcard)!,
		conflictRules: grammar.conflictRules ?? 'bison',
	};
	checkUsefulness(numbered);
	return numbered;
}

/** Bison removes useless rules and renumbers the rest. This builder does not, so it rejects such grammars. */
function checkUsefulness(grammar: NumberedGrammar): void {
	const { terminalCount, ruleCount, ruleLeftSides, ruleRightSides, symbolNames } = grammar;
	const isProductive = new Uint8Array(symbolNames.length).fill(1, 0, terminalCount);
	for (let isChanged = true; isChanged; ) {
		isChanged = false;
		for (let rule = 1; rule <= ruleCount; rule++) {
			if (!isProductive[ruleLeftSides[rule]] && ruleRightSides[rule].every((symbol) => isProductive[symbol])) {
				isProductive[ruleLeftSides[rule]] = 1;
				isChanged = true;
			}
		}
	}
	const isReachable = new Uint8Array(symbolNames.length);
	isReachable[terminalCount] = 1;
	for (let isChanged = true; isChanged; ) {
		isChanged = false;
		for (let rule = 1; rule <= ruleCount; rule++) {
			if (isReachable[ruleLeftSides[rule]]) {
				for (const symbol of ruleRightSides[rule]) {
					if (!isReachable[symbol]) {
						isReachable[symbol] = 1;
						isChanged = true;
					}
				}
			}
		}
	}
	const useless = symbolNames.filter((_, symbol) => symbol >= terminalCount && !(isProductive[symbol] && isReachable[symbol]));
	if (useless.length > 0) {
		throw new Error(`The grammar has useless nonterminals, which are not supported: ${useless.join(', ')}.`);
	}
}

export interface Conflict {
	readonly state: number;
	readonly terminal: number;
	readonly kind: 'shift/reduce' | 'reduce/reduce';
	/** The rules that reduce on the terminal. */
	readonly rules: readonly number[];
}

export interface AutomatonState {
	/** The kernel items in ascending order. */
	readonly kernel: Int32Array;
	/** All shifts and gotos, in ascending symbol order. Shifts that precedence removed are absent. */
	readonly transitionSymbols: Int32Array;
	readonly transitionTargets: Int32Array;
	/** The rules that the state can reduce, in ascending order. */
	readonly reductionRules: Int32Array;
	/** The terminals that are an explicit error because of `%nonassoc`, in the order of resolution. */
	readonly errors: Int32Array;
	/** True for a state that needs no lookahead: it has no reduction, or one reduction and no shift. */
	readonly isConsistent: boolean;
	/** The rule of the default reduction, or 0. */
	readonly defaultReduction: number;
	/**
	 * Bison's action row: per terminal, a positive state for a shift, a negative rule for a reduction,
	 * `explicitError` for a `%nonassoc` error, or 0 for the default action.
	 */
	readonly actionRow: Int32Array;
}

export interface Automaton {
	readonly grammar: NumberedGrammar;
	readonly states: readonly AutomatonState[];
	/** The state after the shift of `$end`. */
	readonly finalState: number;
	/** The first item of each rule. The item `ruleItemStarts[r] + d` has the dot after `d` symbols of rule `r`. */
	readonly ruleItemStarts: Int32Array;
	/** The rule of each item. */
	readonly itemRules: Int32Array;
	/** The conflicts that precedence does not resolve. */
	readonly conflicts: readonly Conflict[];
	readonly shiftReduceConflictCount: number;
	readonly reduceReduceConflictCount: number;
}

export const explicitError = -0x7fffffff;

interface MutableState {
	kernel: Int32Array;
	transitionSymbols: Int32Array;
	transitionTargets: Int32Array;
	reductionRules: Int32Array;
}

function findTransition(state: MutableState, symbol: number): number {
	const symbols = state.transitionSymbols;
	let low = 0;
	let high = symbols.length - 1;
	while (low <= high) {
		const middle = (low + high) >> 1;
		if (symbols[middle] < symbol) {
			low = middle + 1;
		} else if (symbols[middle] > symbol) {
			high = middle - 1;
		} else {
			return middle;
		}
	}
	throw new Error(`The automaton has no transition on symbol ${symbol}.`);
}

function buildLr0States(grammar: NumberedGrammar, ruleItemStarts: Int32Array, items: Int32Array): MutableState[] {
	const { terminalCount, nonterminalCount, ruleCount, ruleLeftSides, ruleRightSides } = grammar;
	const symbolCount = terminalCount + nonterminalCount;
	const rulesOf: number[][] = Array.from({ length: nonterminalCount }, () => []);
	for (let rule = 1; rule <= ruleCount; rule++) {
		rulesOf[ruleLeftSides[rule] - terminalCount].push(rule);
	}

	// The rules whose first item enters the closure when the dot is before each nonterminal.
	const firstDerives: Int32Array[] = [];
	for (let nonterminal = 0; nonterminal < nonterminalCount; nonterminal++) {
		const isSeen = new Uint8Array(nonterminalCount);
		const queue = [nonterminal];
		isSeen[nonterminal] = 1;
		const rules: number[] = [];
		for (let index = 0; index < queue.length; index++) {
			for (const rule of rulesOf[queue[index]]) {
				rules.push(rule);
				const first = ruleRightSides[rule][0];
				if (first !== undefined && first >= terminalCount && !isSeen[first - terminalCount]) {
					isSeen[first - terminalCount] = 1;
					queue.push(first - terminalCount);
				}
			}
		}
		firstDerives.push(Int32Array.from(rules).sort());
	}

	const states: MutableState[] = [];
	const stateByKernel = new Map<string, number>();
	const addState = (kernel: Int32Array): number => {
		const key = kernel.join(',');
		let state = stateByKernel.get(key);
		if (state === undefined) {
			state = states.length;
			stateByKernel.set(key, state);
			states.push({ kernel, transitionSymbols: new Int32Array(0), transitionTargets: new Int32Array(0), reductionRules: new Int32Array(0) });
		}
		return state;
	};
	addState(new Int32Array([ruleItemStarts[1]]));

	const ruleMarks = new Int32Array(ruleCount + 1).fill(-1);
	const groups: number[][] = Array.from({ length: symbolCount }, () => []);
	for (let current = 0; current < states.length; current++) {
		const state = states[current];
		const closure: number[] = [...state.kernel];
		for (const item of state.kernel) {
			const symbol = items[item];
			if (symbol >= terminalCount) {
				for (const rule of firstDerives[symbol - terminalCount]) {
					if (ruleMarks[rule] !== current) {
						ruleMarks[rule] = current;
						closure.push(ruleItemStarts[rule]);
					}
				}
			}
		}
		closure.sort((a, b) => a - b);
		const touched: number[] = [];
		const reductions: number[] = [];
		for (const item of closure) {
			const symbol = items[item];
			if (symbol < 0) {
				reductions.push(-symbol);
				continue;
			}
			if (groups[symbol].length === 0) {
				touched.push(symbol);
			}
			groups[symbol].push(item + 1);
		}
		// Bison creates the successors in ascending symbol order, which fixes its state numbers.
		touched.sort((a, b) => a - b);
		state.transitionSymbols = Int32Array.from(touched);
		state.transitionTargets = Int32Array.from(touched, (symbol) => {
			const target = addState(Int32Array.from(groups[symbol]));
			groups[symbol] = [];
			return target;
		});
		state.reductionRules = Int32Array.from(reductions).sort();
	}
	return states;
}

/** The digraph algorithm of DeRemer and Pennello: each set becomes the union of the sets that it reaches. */
function digraph(relation: readonly (readonly number[])[], sets: Uint32Array, words: number): void {
	const count = relation.length;
	const marks = new Int32Array(count);
	const entryDepths = new Int32Array(count);
	const infinity = count + 2;
	const stack: number[] = [];
	const frameNodes: number[] = [];
	const frameEdges: number[] = [];
	const unite = (target: number, source: number): void => {
		for (let word = 0; word < words; word++) {
			sets[target * words + word] |= sets[source * words + word];
		}
	};
	const enter = (node: number): void => {
		stack.push(node);
		marks[node] = entryDepths[node] = stack.length;
		frameNodes.push(node);
		frameEdges.push(0);
	};
	for (let start = 0; start < count; start++) {
		if (marks[start] !== 0 || relation[start].length === 0) {
			continue;
		}
		enter(start);
		while (frameNodes.length > 0) {
			const top = frameNodes.length - 1;
			const node = frameNodes[top];
			const edges = relation[node];
			if (frameEdges[top] < edges.length) {
				const next = edges[frameEdges[top]++];
				if (marks[next] === 0) {
					enter(next);
				} else {
					marks[node] = Math.min(marks[node], marks[next]);
					unite(node, next);
				}
				continue;
			}
			frameNodes.pop();
			frameEdges.pop();
			if (marks[node] === entryDepths[node]) {
				for (;;) {
					const member = stack.pop()!;
					marks[member] = infinity;
					if (member === node) {
						break;
					}
					sets.copyWithin(member * words, node * words, node * words + words);
				}
			}
			if (frameNodes.length > 0) {
				const parent = frameNodes[frameNodes.length - 1];
				marks[parent] = Math.min(marks[parent], marks[node]);
				unite(parent, node);
			}
		}
	}
}

/**
 * Resolves reduce/reduce conflicts as `resolve_conflict` in lemon.c: the rules are compared in pairs in rule order,
 * and the rule with the lower precedence loses the terminal. A pair without two different precedences stays a conflict.
 */
function resolveByRulePrecedence(lookaheads: Uint32Array, base: number, words: number, reductions: Int32Array, rulePrecedences: Int32Array, terminalCount: number): void {
	const has = (reduction: number, terminal: number): boolean => (lookaheads[base + reduction * words + (terminal >>> 5)] & (1 << (terminal & 31))) !== 0;
	const clear = (reduction: number, terminal: number): void => {
		lookaheads[base + reduction * words + (terminal >>> 5)] &= ~(1 << (terminal & 31));
	};
	for (let terminal = 0; terminal < terminalCount; terminal++) {
		for (let first = 0; first < reductions.length; first++) {
			if (!has(first, terminal)) continue;
			for (let second = first + 1; second < reductions.length; second++) {
				if (!has(second, terminal)) continue;
				const firstPrecedence = rulePrecedences[reductions[first]];
				const secondPrecedence = rulePrecedences[reductions[second]];
				if (firstPrecedence === 0 || secondPrecedence === 0 || firstPrecedence === secondPrecedence) continue;
				if (firstPrecedence > secondPrecedence) {
					clear(second, terminal);
				} else {
					clear(first, terminal);
					break;
				}
			}
		}
	}
}

export function buildAutomaton(grammar: NumberedGrammar): Automaton {
	const { terminalCount, ruleCount, ruleLeftSides, ruleRightSides, rulePrecedences, symbolPrecedences, symbolAssociativities } = grammar;
	const words = (terminalCount + 31) >>> 5;
	const hasBit = (sets: Uint32Array, base: number, bit: number): boolean => (sets[base + (bit >>> 5)] & (1 << (bit & 31))) !== 0;
	const setBit = (sets: Uint32Array, base: number, bit: number): void => {
		sets[base + (bit >>> 5)] |= 1 << (bit & 31);
	};
	const clearBit = (sets: Uint32Array, base: number, bit: number): void => {
		sets[base + (bit >>> 5)] &= ~(1 << (bit & 31));
	};

	const ruleItemStarts = new Int32Array(ruleCount + 2);
	for (let rule = 1; rule <= ruleCount; rule++) {
		ruleItemStarts[rule + 1] = ruleItemStarts[rule] + ruleRightSides[rule].length + 1;
	}
	const items = new Int32Array(ruleItemStarts[ruleCount + 1]);
	const itemRules = new Int32Array(items.length);
	for (let rule = 1; rule <= ruleCount; rule++) {
		items.set(ruleRightSides[rule], ruleItemStarts[rule]);
		items[ruleItemStarts[rule + 1] - 1] = -rule;
		itemRules.fill(rule, ruleItemStarts[rule], ruleItemStarts[rule + 1]);
	}

	const states = buildLr0States(grammar, ruleItemStarts, items);
	const finalState = states.findIndex((state) => state.reductionRules.includes(1));

	const isNullable = new Uint8Array(grammar.symbolNames.length);
	for (let isChanged = true; isChanged; ) {
		isChanged = false;
		for (let rule = 1; rule <= ruleCount; rule++) {
			if (!isNullable[ruleLeftSides[rule]] && ruleRightSides[rule].every((symbol) => isNullable[symbol])) {
				isNullable[ruleLeftSides[rule]] = 1;
				isChanged = true;
			}
		}
	}

	// Nonterminal transitions, the nodes of the DeRemer and Pennello relations.
	const gotoIndexes: Int32Array[] = [];
	const gotoStates: number[] = [];
	const gotoSymbols: number[] = [];
	const gotoTargets: number[] = [];
	states.forEach((state, stateNumber) => {
		gotoIndexes.push(
			Int32Array.from(state.transitionSymbols, (symbol, index) => {
				if (symbol < terminalCount) {
					return -1;
				}
				gotoStates.push(stateNumber);
				gotoSymbols.push(symbol);
				gotoTargets.push(state.transitionTargets[index]);
				return gotoTargets.length - 1;
			}),
		);
	});
	const gotoCount = gotoTargets.length;
	const gotoOf = (state: number, symbol: number): number => gotoIndexes[state][findTransition(states[state], symbol)];

	const isConsistent = states.map((state) => {
		const hasShift = state.transitionSymbols.length > 0 && state.transitionSymbols[0] < terminalCount;
		return !(state.reductionRules.length > 1 || (state.reductionRules.length === 1 && hasShift));
	});
	const slotStarts = new Int32Array(states.length + 1);
	for (let state = 0; state < states.length; state++) {
		slotStarts[state + 1] = slotStarts[state] + (isConsistent[state] ? 0 : states[state].reductionRules.length);
	}
	const slotCount = slotStarts[states.length];

	const follows = new Uint32Array(gotoCount * words);
	const reads: number[][] = Array.from({ length: gotoCount }, () => []);
	for (let index = 0; index < gotoCount; index++) {
		const target = states[gotoTargets[index]];
		for (let position = 0; position < target.transitionSymbols.length; position++) {
			const symbol = target.transitionSymbols[position];
			if (symbol < terminalCount) {
				setBit(follows, index * words, symbol);
			} else if (isNullable[symbol]) {
				reads[index].push(gotoIndexes[gotoTargets[index]][position]);
			}
		}
	}
	digraph(reads, follows, words);

	const includes: number[][] = Array.from({ length: gotoCount }, () => []);
	const lookbacks: number[][] = Array.from({ length: slotCount }, () => []);
	const rulesOf: number[][] = Array.from({ length: grammar.nonterminalCount }, () => []);
	for (let rule = 1; rule <= ruleCount; rule++) {
		rulesOf[ruleLeftSides[rule] - terminalCount].push(rule);
	}
	const path: number[] = [];
	for (let index = 0; index < gotoCount; index++) {
		for (const rule of rulesOf[gotoSymbols[index] - terminalCount]) {
			const rightSide = ruleRightSides[rule];
			let state = gotoStates[index];
			path.length = 0;
			path.push(state);
			for (const symbol of rightSide) {
				state = states[state].transitionTargets[findTransition(states[state], symbol)];
				path.push(state);
			}
			if (!isConsistent[state]) {
				const slot = slotStarts[state] + states[state].reductionRules.indexOf(rule);
				lookbacks[slot].push(index);
			}
			for (let position = rightSide.length - 1; position >= 0; position--) {
				const symbol = rightSide[position];
				if (symbol < terminalCount) {
					break;
				}
				includes[gotoOf(path[position], symbol)].push(index);
				if (!isNullable[symbol]) {
					break;
				}
			}
		}
	}
	digraph(includes, follows, words);

	const lookaheads = new Uint32Array(slotCount * words);
	for (let slot = 0; slot < slotCount; slot++) {
		for (const index of lookbacks[slot]) {
			for (let word = 0; word < words; word++) {
				lookaheads[slot * words + word] |= follows[index * words + word];
			}
		}
	}

	const conflicts: Conflict[] = [];
	let shiftReduceConflictCount = 0;
	let reduceReduceConflictCount = 0;
	const result: AutomatonState[] = [];
	const shiftSet = new Uint32Array(words);
	for (let stateNumber = 0; stateNumber < states.length; stateNumber++) {
		const state = states[stateNumber];
		const reductions = state.reductionRules;
		const isShiftEnabled = new Uint8Array(state.transitionSymbols.length).fill(1);
		const errors: number[] = [];

		if (!isConsistent[stateNumber]) {
			shiftSet.fill(0);
			for (const symbol of state.transitionSymbols) {
				if (symbol < terminalCount) {
					setBit(shiftSet, 0, symbol);
				}
			}
			// Precedence resolves shift/reduce conflicts as in Bison's conflicts.c. The shift set shrinks
			// while the loop runs, so a later rule does not see a shift that an earlier rule removed.
			for (let reduction = 0; reduction < reductions.length; reduction++) {
				const rulePrecedence = rulePrecedences[reductions[reduction]];
				if (rulePrecedence === 0) {
					continue;
				}
				const base = (slotStarts[stateNumber] + reduction) * words;
				for (let terminal = 0; terminal < terminalCount; terminal++) {
					if (!hasBit(lookaheads, base, terminal) || !hasBit(shiftSet, 0, terminal) || symbolPrecedences[terminal] === 0) {
						continue;
					}
					const removeShift = (): void => {
						clearBit(shiftSet, 0, terminal);
						isShiftEnabled[findTransition(state, terminal)] = 0;
					};
					if (symbolPrecedences[terminal] < rulePrecedence) {
						removeShift();
					} else if (symbolPrecedences[terminal] > rulePrecedence) {
						clearBit(lookaheads, base, terminal);
					} else {
						const associativity = symbolAssociativities[terminal];
						if (associativity === 'right') {
							clearBit(lookaheads, base, terminal);
						} else if (associativity === 'left') {
							removeShift();
						} else if (associativity === 'nonassoc') {
							removeShift();
							clearBit(lookaheads, base, terminal);
							errors.push(terminal);
						}
					}
				}
			}

			if (grammar.conflictRules === 'lemon') resolveByRulePrecedence(lookaheads, (slotStarts[stateNumber]) * words, words, reductions, rulePrecedences, terminalCount);

			for (let terminal = 0; terminal < terminalCount; terminal++) {
				const rules: number[] = [];
				for (let reduction = 0; reduction < reductions.length; reduction++) {
					if (hasBit(lookaheads, (slotStarts[stateNumber] + reduction) * words, terminal)) {
						rules.push(reductions[reduction]);
					}
				}
				const isShifted = hasBit(shiftSet, 0, terminal);
				if (rules.length > 0 && isShifted) {
					shiftReduceConflictCount++;
					conflicts.push({ state: stateNumber, terminal, kind: 'shift/reduce', rules });
				}
				if (rules.length > 1) {
					reduceReduceConflictCount++;
					conflicts.push({ state: stateNumber, terminal, kind: 'reduce/reduce', rules });
				}
			}
		}

		const transitionSymbols = state.transitionSymbols.filter((_, index) => isShiftEnabled[index] === 1);
		const transitionTargets = state.transitionTargets.filter((_, index) => isShiftEnabled[index] === 1);

		// The action row and the default reduction follow action_row() in Bison's tables.c.
		const actionRow = new Int32Array(terminalCount);
		let canHaveDefault = true;
		if (!isConsistent[stateNumber]) {
			for (let reduction = reductions.length - 1; reduction >= 0; reduction--) {
				const base = (slotStarts[stateNumber] + reduction) * words;
				for (let terminal = 0; terminal < terminalCount; terminal++) {
					if (hasBit(lookaheads, base, terminal)) {
						actionRow[terminal] = -reductions[reduction];
					}
				}
			}
		}
		for (let index = 0; index < transitionSymbols.length && transitionSymbols[index] < terminalCount; index++) {
			actionRow[transitionSymbols[index]] = transitionTargets[index];
			if (transitionSymbols[index] === 1) {
				canHaveDefault = false;
			}
		}
		for (const terminal of errors) {
			actionRow[terminal] = explicitError;
		}
		// As in Lemon, a state with an action on the wildcard has no default reduction, so that a terminal
		// without an action of its own reaches the action of the wildcard in this state.
		if (grammar.wildcardTerminal >= 0 && actionRow[grammar.wildcardTerminal] !== 0) canHaveDefault = false;
		let defaultReduction = 0;
		if (reductions.length > 0 && canHaveDefault) {
			if (isConsistent[stateNumber]) {
				defaultReduction = reductions[0];
			} else {
				let maxCount = 0;
				for (const rule of reductions) {
					const count = actionRow.reduce((total, action) => total + (action === -rule ? 1 : 0), 0);
					if (count > maxCount) {
						maxCount = count;
						defaultReduction = rule;
					}
				}
				if (maxCount > 0) {
					actionRow.forEach((action, terminal) => {
						if (action === -defaultReduction) {
							actionRow[terminal] = 0;
						}
					});
				}
			}
		}
		if (defaultReduction === 0) {
			actionRow.forEach((action, terminal) => {
				if (action === explicitError) {
					actionRow[terminal] = 0;
				}
			});
		}

		result.push({
			kernel: state.kernel,
			transitionSymbols,
			transitionTargets,
			reductionRules: reductions,
			errors: Int32Array.from(errors),
			isConsistent: isConsistent[stateNumber],
			defaultReduction,
			actionRow,
		});
	}

	const reachable = removeUnreachableStates(result);
	return {
		grammar,
		states: reachable.states,
		finalState: reachable.numbers[finalState],
		ruleItemStarts,
		itemRules,
		conflicts: conflicts.filter((conflict) => reachable.numbers[conflict.state] >= 0).map((conflict) => ({ ...conflict, state: reachable.numbers[conflict.state] })),
		shiftReduceConflictCount: conflicts.filter((conflict) => conflict.kind === 'shift/reduce' && reachable.numbers[conflict.state] >= 0).length,
		reduceReduceConflictCount: conflicts.filter((conflict) => conflict.kind === 'reduce/reduce' && reachable.numbers[conflict.state] >= 0).length,
	};
}

/**
 * Removes the states that no transition reaches after precedence removed shifts, and numbers the others in their order,
 * as Bison does without `lr.keep-unreachable-state`. `numbers` maps an old state number to the new one, or -1.
 */
function removeUnreachableStates(states: readonly AutomatonState[]): { states: AutomatonState[]; numbers: Int32Array } {
	const isReachable = new Uint8Array(states.length);
	isReachable[0] = 1;
	const pending = [0];
	while (pending.length > 0) {
		for (const target of states[pending.pop()!].transitionTargets) {
			if (isReachable[target] === 0) {
				isReachable[target] = 1;
				pending.push(target);
			}
		}
	}
	const numbers = new Int32Array(states.length).fill(-1);
	let count = 0;
	for (let state = 0; state < states.length; state++) if (isReachable[state] === 1) numbers[state] = count++;
	if (count === states.length) return { states: [...states], numbers };
	const renumbered = states
		.filter((_, state) => numbers[state] >= 0)
		.map((state) => ({
			...state,
			transitionTargets: state.transitionTargets.map((target) => numbers[target]),
			actionRow: state.actionRow.map((action) => (action > 0 ? numbers[action] : action)),
		}));
	return { states: renumbered, numbers };
}

/** Bison's message for the unresolved conflicts, or undefined when the counts match `%expect` and `%expect-rr`. */
export function describeConflicts(automaton: Automaton, grammar: Grammar): string | undefined {
	const expectedShiftReduce = grammar.expectedConflicts ?? 0;
	const expectedReduceReduce = grammar.expectedReduceConflicts ?? 0;
	if (automaton.shiftReduceConflictCount === expectedShiftReduce && automaton.reduceReduceConflictCount === expectedReduceReduce) {
		return undefined;
	}
	const names = automaton.grammar.symbolNames;
	const lines = [
		`The grammar has ${automaton.shiftReduceConflictCount} shift/reduce and ${automaton.reduceReduceConflictCount} reduce/reduce conflicts, ` +
			`but ${expectedShiftReduce} and ${expectedReduceReduce} are expected.`,
	];
	for (const conflict of automaton.conflicts.slice(0, 50)) {
		const rules = conflict.rules.map((rule) => {
			const production = automaton.grammar.productions[rule];
			if (production === undefined) return `rule ${rule}`;
			const file = production.fileName ?? grammar.sourceName;
			return `${production.text} (${file === undefined ? '' : `${file}, `}line ${production.line})`;
		});
		lines.push(`State ${conflict.state}, ${conflict.kind} on ${names[conflict.terminal]}: ${rules.join('; ')}`);
	}
	return lines.join('\n');
}

/** The action of the automaton, in the encoding of `actionFor` in `shared/parser/tables.ts`. */
export function actionOf(automaton: Automaton, state: number, terminal: number): number {
	const action = automaton.states[state].actionRow[terminal];
	if (action === explicitError) {
		return 0;
	}
	if (action > 0) {
		return action === automaton.finalState ? acceptAction : action;
	}
	if (action < 0) {
		return action;
	}
	const rule = automaton.states[state].defaultReduction;
	return rule === 0 ? 0 : -rule;
}
