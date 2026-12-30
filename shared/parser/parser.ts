import {
	acceptAction,
	actionFor,
	actionWithWildcard,
	endSymbol,
	errorAction,
	gotoFor,
	rightSideOfRule,
	type Tables,
	undefinedSymbol,
} from './tables.ts';
import type { CstElement, CstNode, CstToken } from './types.ts';

const spliceFirst = 1;
const spliceLast = 2;

/** Data derived from the tables once, for the parse loop. */
export interface Grammar {
	readonly tables: Tables;
	/** The rule name of each rule number. */
	readonly ruleNames: readonly string[];
	/** For each rule: 0, or 1 when the first child is spliced into the new node, or 2 for the last child. */
	readonly splicePositions: Uint8Array;
	readonly terminalNumbers: ReadonlyMap<string, number>;
}

/** Builds the grammar of the tables. It takes about half a millisecond, so a caller keeps the result. */
export function grammarOf(tables: Tables): Grammar {
	return buildGrammar(tables);
}

/**
 * A nonterminal X is a list when every production of X that contains X has it exactly once,
 * always first or always last, and has 2 or 3 symbols, with a terminal in the middle when it has 3.
 * Its recursive productions are `X item`, `X sep item`, `item X` and `item sep X`.
 * A node of a recursive production takes the children of its X child in place of that child,
 * so a list gives one flat node. The test looks at all productions of X, so `a_expr: a_expr '+' a_expr`
 * and `a_expr: a_expr TYPECAST Typename` keep their nesting.
 */
function buildGrammar(tables: Tables): Grammar {
	const ruleNames: string[] = [''];
	const splicePositions = new Uint8Array(tables.ruleCount + 1);
	const sideOfSymbol = new Map<number, number>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		ruleNames.push(tables.symbolNames[left]);
		const right = rightSideOfRule(tables, rule);
		let count = 0;
		for (const symbol of right) {
			if (symbol === left) count++;
		}
		if (count === 0) continue;
		let side = -1;
		if (count === 1 && (right.length === 2 || (right.length === 3 && right[1] < tables.terminalCount))) {
			side = right[0] === left ? spliceFirst : right[right.length - 1] === left ? spliceLast : -1;
		}
		const previous = sideOfSymbol.get(left);
		sideOfSymbol.set(left, previous === undefined || previous === side ? side : -1);
	}
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		const side = sideOfSymbol.get(left);
		if (side === undefined || side < 0) continue;
		const right = rightSideOfRule(tables, rule);
		const position = side === spliceFirst ? 0 : right.length - 1;
		if (right.length > 0 && right[position] === left) splicePositions[rule] = side;
	}
	const terminalNumbers = new Map<string, number>();
	for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
		if (!terminalNumbers.has(tables.symbolNames[terminal])) terminalNumbers.set(tables.symbolNames[terminal], terminal);
	}
	return { tables, ruleNames, splicePositions, terminalNumbers };
}

/** The terminal number of a terminal name, or the `$undefined` terminal for an unknown name. */
export function terminalOf(grammar: Grammar, kind: string): number {
	return grammar.terminalNumbers.get(kind) ?? undefinedSymbol;
}

/**
 * The terminal that the parser uses for a token of this terminal. It is the terminal itself if the terminal
 * would be shifted from the stack or has no fallback. Otherwise it is the first terminal of the fallback chain
 * that would be shifted, or the terminal itself if none would be. The stack does not change.
 */
export function resolveFallback(tables: Tables, states: readonly number[], depth: number, terminal: number): number {
	const fallback = tables.fallback;
	if (fallback === undefined || fallback[terminal] < 0 || actionFor(tables, states[depth - 1], terminal) > 0) {
		return terminal;
	}
	if (shiftsWithoutFallback(tables, states, depth, terminal)) return terminal;
	for (let candidate = fallback[terminal]; candidate >= 0 && candidate !== terminal; candidate = fallback[candidate]) {
		if (shiftsWithoutFallback(tables, states, depth, candidate)) return candidate;
	}
	return terminal;
}

/**
 * True when the terminal would be shifted, without a fallback. The states that the reductions write are kept apart from the stack,
 * so the test does not copy a deep stack: a copy for each token gives quadratic time on a list that nests on the right.
 * Every entry below `depth` is either one of the stack or one that a reduction wrote.
 */
function shiftsWithoutFallback(tables: Tables, states: readonly number[], depth: number, terminal: number): boolean {
	const written = new Map<number, number>();
	for (;;) {
		const action = actionWithWildcard(tables, written.get(depth - 1) ?? states[depth - 1], terminal);
		if (action === errorAction) return false;
		if (action === acceptAction || action > 0) return true;
		const rule = -action;
		depth -= tables.r2[rule];
		written.set(depth, gotoFor(tables, written.get(depth - 1) ?? states[depth - 1], tables.r1[rule]));
		depth++;
	}
}

/**
 * Runs the actions for one terminal on a state stack, without nodes. The stack changes in place:
 * pass a copy to keep the original. Returns the new depth after the shift of the terminal,
 * or -1 if the terminal has no action. The shift of `$end` that accepts counts as a shift.
 * A terminal with a fallback acts as `resolveFallback` says.
 */
export function advanceStates(tables: Tables, states: number[], depth: number, terminal: number): number {
	if (tables.fallback !== undefined) terminal = resolveFallback(tables, states, depth, terminal);
	return advanceWithoutFallback(tables, states, depth, terminal);
}

function advanceWithoutFallback(tables: Tables, states: number[], depth: number, terminal: number): number {
	for (;;) {
		const action = actionWithWildcard(tables, states[depth - 1], terminal);
		if (action === errorAction) return -1;
		if (action === acceptAction) {
			states[depth] = tables.finalState;
			return depth + 1;
		}
		if (action > 0) {
			states[depth] = action;
			return depth + 1;
		}
		const rule = -action;
		depth -= tables.r2[rule];
		states[depth] = gotoFor(tables, states[depth - 1], tables.r1[rule]);
		depth++;
	}
}

/** True when the terminal would be shifted from the top `depth` entries of the state stack. The stack does not change. */
export function wouldShift(tables: Tables, states: readonly number[], depth: number, terminal: number): boolean {
	return advanceStates(tables, states.slice(0, depth), depth, terminal) >= 0;
}

export interface ParserSnapshot {
	readonly states: readonly number[];
	readonly elements: readonly CstElement[];
	readonly depth: number;
}

const bottomElement: CstNode = { type: 'node', kind: '', production: 0, start: 0, end: 0, children: [] };

/** Called with each node right after the parser builds it. */
export type NodeCallback = (node: CstNode) => void;

/**
 * A push parser over the tables. Feed it grammar tokens with `push`, then call `pushEnd`.
 *
 * `states[i]` and `elements[i]` are parallel stacks of `depth` entries. `states[0]` is the start state,
 * and `elements[0]` is unused. `elements[i]` is the token or node whose shift or goto entered `states[i]`.
 */
export class Parser {
	readonly grammar: Grammar;
	/** Callbacks indexed by the symbol number of a nonterminal, or null. */
	readonly nodeCallbacks: readonly (NodeCallback | undefined)[] | null;
	states: number[] = [0];
	elements: CstElement[] = [bottomElement];
	depth = 1;
	/** The root node after the input was accepted. */
	root: CstNode | null = null;
	/**
	 * The stack entries below this index can be shared with a snapshot. A list node may append
	 * to the children of its child node only if the child is at or above this index.
	 */
	private sharedDepth = 0;
	/**
	 * False while the parser does the default reductions of states that have no other action.
	 * Bison does those reductions before it reads the token, so a node callback can tell whether
	 * the token was read when the node was built.
	 */
	hasReadLookahead = false;

	constructor(grammar: Grammar, nodeCallbacks: readonly (NodeCallback | undefined)[] | null = null) {
		this.grammar = grammar;
		this.nodeCallbacks = nodeCallbacks;
	}

	reset(): void {
		this.states[0] = 0;
		this.depth = 1;
		this.root = null;
		this.sharedDepth = 0;
	}

	/**
	 * Feeds one token. Returns false if the token has no action. The stacks then show the state before the token.
	 * A token whose terminal falls back to another terminal keeps its own kind in the tree.
	 */
	push(terminal: number, token: CstToken): boolean {
		return this.step(terminal, token, token.start);
	}

	/** Feeds the end of the input at `offset`. Returns true if the input is accepted. */
	pushEnd(offset: number): boolean {
		return this.step(endSymbol, null, offset);
	}

	snapshot(): ParserSnapshot {
		this.sharedDepth = this.depth;
		return {
			states: this.states.slice(0, this.depth),
			elements: this.elements.slice(0, this.depth),
			depth: this.depth,
		};
	}

	restore(snapshot: ParserSnapshot): void {
		this.states = snapshot.states.slice();
		this.elements = snapshot.elements.slice();
		this.depth = snapshot.depth;
		this.sharedDepth = snapshot.depth;
		this.root = null;
	}

	/** True if the terminal would be shifted from the current state, after any reductions. Builds no nodes. */
	wouldShift(terminal: number): boolean {
		return wouldShift(this.grammar.tables, this.states, this.depth, terminal);
	}

	private step(terminal: number, token: CstToken | null, offset: number): boolean {
		const tables = this.grammar.tables;
		const states = this.states;
		const elements = this.elements;
		this.hasReadLookahead = false;
		if (tables.fallback !== undefined) terminal = resolveFallback(tables, states, this.depth, terminal);
		for (;;) {
			const state = states[this.depth - 1];
			if (tables.pact[state] !== tables.pactNinf) this.hasReadLookahead = true;
			const action = actionWithWildcard(tables, state, terminal);
			if (action === errorAction) return false;
			if (action === acceptAction) {
				this.root = elements[this.depth - 1] as CstNode;
				return true;
			}
			if (action > 0) {
				states[this.depth] = action;
				elements[this.depth] = token as CstToken;
				this.depth++;
				return true;
			}
			this.reduce(-action, offset);
		}
	}

	private reduce(rule: number, offset: number): void {
		const tables = this.grammar.tables;
		const length = tables.r2[rule];
		const left = tables.r1[rule];
		const base = this.depth - length;
		const elements = this.elements;
		const splice = this.grammar.splicePositions[rule];
		let children: CstElement[];
		if (splice === spliceFirst) {
			const list = elements[base] as CstNode;
			if (base >= this.sharedDepth) {
				children = list.children as CstElement[];
			} else {
				children = list.children.slice();
			}
			for (let index = base + 1; index < this.depth; index++) children.push(elements[index]);
		} else if (splice === spliceLast) {
			children = [];
			for (let index = base; index < this.depth - 1; index++) children.push(elements[index]);
			const list = elements[this.depth - 1] as CstNode;
			for (const child of list.children) children.push(child);
		} else {
			children = new Array<CstElement>(length);
			for (let index = 0; index < length; index++) children[index] = elements[base + index];
		}

		let start = offset;
		let end = offset;
		for (let index = 0; index < children.length; index++) {
			const child = children[index];
			if (child.type === 'token' || child.start !== child.end) {
				start = child.start;
				break;
			}
		}
		for (let index = children.length - 1; index >= 0; index--) {
			const child = children[index];
			if (child.type === 'token' || child.start !== child.end) {
				end = child.end;
				break;
			}
		}
		const node: CstNode = { type: 'node', kind: this.grammar.ruleNames[rule], production: rule, start, end, children };

		if (base < this.sharedDepth) this.sharedDepth = base;
		this.states[base] = gotoFor(tables, this.states[base - 1], left);
		elements[base] = node;
		this.depth = base + 1;
		if (this.nodeCallbacks !== null) {
			const callback = this.nodeCallbacks[left];
			if (callback !== undefined) callback(node);
		}
	}
}
