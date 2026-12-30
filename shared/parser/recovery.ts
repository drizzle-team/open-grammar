import type { StatementRepairs } from './dialect-parser.ts';
import type { RecoveryCosts } from './dialect.ts';
import { expectedShifts } from './expected.ts';
import { advanceStates } from './parser.ts';
import { actionFor, endSymbol, errorAction, type Tables } from './tables.ts';
import type { CstElement, CstNode, CstToken } from './types.ts';

/**
 * The recovery is a simplified form of the CPCT+ algorithm. At a token without an action, it deletes
 * up to `maxDeletions` tokens and then inserts up to `maxInsertions` terminals from the expected set.
 * A repair is accepted when the parse can then shift `acceptedShiftCount` more tokens or reach the end.
 * The search tries the repairs in the order of rising cost, so the first accepted repair is the cheapest.
 */
export const maxDeletions = 3;
export const maxInsertions = 2;
export const acceptedShiftCount = 3;
/** A repair that costs more is not tried. */
const maxCost = 7;
/** The search stops after this many trials of a repair, so that it stays fast on input that it cannot repair. */
const maxTrials = 2000;
/** The search computes the expected set after at most this many insertions. */
const maxExpansions = 24;

/** The costs of one dialect, indexed by terminal number. */
export interface RepairCosts {
	readonly insertion: Float64Array;
	readonly deletion: Float64Array;
	readonly recovery: RecoveryCosts;
}

export interface Repair {
	/** The number of tokens to delete at the failing token. */
	readonly deleteCount: number;
	/** The terminals to insert after the deleted tokens. */
	readonly insertions: readonly number[];
	readonly cost: number;
}

export function repairCostsOf(tables: Tables, recovery: RecoveryCosts): RepairCosts {
	const insertion = new Float64Array(tables.terminalCount);
	const deletion = new Float64Array(tables.terminalCount);
	for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
		const kind = tables.symbolNames[terminal];
		// The end, the error token and the undefined token are never inserted.
		insertion[terminal] = terminal <= 2 ? Infinity : recovery.insertion(kind);
		deletion[terminal] = recovery.deletion(kind);
	}
	return { insertion, deletion, recovery };
}

interface Stack {
	readonly states: number[];
	readonly depth: number;
}

interface Candidate {
	readonly cost: number;
	readonly edits: number;
	readonly sequence: number;
	readonly deleteCount: number;
	readonly insertions: readonly number[];
}

function isBefore(left: Candidate, right: Candidate): boolean {
	if (left.cost !== right.cost) return left.cost < right.cost;
	if (left.edits !== right.edits) return left.edits < right.edits;
	return left.sequence < right.sequence;
}

class CandidateHeap {
	private readonly items: Candidate[] = [];

	get size(): number {
		return this.items.length;
	}

	push(candidate: Candidate): void {
		const items = this.items;
		items.push(candidate);
		let index = items.length - 1;
		while (index > 0) {
			const parent = (index - 1) >> 1;
			if (!isBefore(items[index], items[parent])) break;
			[items[index], items[parent]] = [items[parent], items[index]];
			index = parent;
		}
	}

	pop(): Candidate {
		const items = this.items;
		const top = items[0];
		const last = items.pop() as Candidate;
		if (items.length > 0) {
			items[0] = last;
			let index = 0;
			for (;;) {
				const left = index * 2 + 1;
				const right = left + 1;
				let best = index;
				if (left < items.length && isBefore(items[left], items[best])) best = left;
				if (right < items.length && isBefore(items[right], items[best])) best = right;
				if (best === index) break;
				[items[index], items[best]] = [items[best], items[index]];
				index = best;
			}
		}
		return top;
	}
}

/**
 * Searches the cheapest repair for the terminal at `position`, which has no action on the stack.
 * The stack does not change. When `isEndOpen` is true, the end of `terminals` is no end of the input:
 * a repair that reaches it is accepted without the shift of `$end`.
 */
export function findRepair(
	tables: Tables,
	states: readonly number[],
	depth: number,
	terminals: ArrayLike<number>,
	position: number,
	costs: RepairCosts,
	isEndOpen: boolean,
): Repair | null {
	// The stack after an insertion does not depend on the deletions before it, so it is computed once.
	// Only stacks that can get one more insertion are kept.
	const stacks = new Map<string, Stack>();
	stacks.set('', { states: states.slice(0, depth), depth });
	const stackOf = (insertions: readonly number[], shouldKeep: boolean): Stack => {
		const key = insertions.join(',');
		let stack = stacks.get(key);
		if (stack === undefined) {
			const parent = stackOf(insertions.slice(0, -1), true);
			const copy = parent.states.slice(0, parent.depth);
			stack = { states: copy, depth: advanceStates(tables, copy, parent.depth, insertions[insertions.length - 1]) };
			if (shouldKeep) stacks.set(key, stack);
		}
		return stack;
	};

	const isAccepted = (candidate: Candidate): boolean => {
		const isKept = candidate.insertions.length < maxInsertions;
		const stack = stackOf(candidate.insertions, isKept);
		const copy = isKept ? stack.states.slice(0, stack.depth) : stack.states;
		let current = stack.depth;
		for (let index = 0; index < acceptedShiftCount; index++) {
			const next = position + candidate.deleteCount + index;
			if (next >= terminals.length) return isEndOpen || advanceStates(tables, copy, current, endSymbol) >= 0;
			current = advanceStates(tables, copy, current, terminals[next]);
			if (current < 0) return false;
		}
		return true;
	};

	const heap = new CandidateHeap();
	let sequence = 0;
	heap.push({ cost: 0, edits: 0, sequence: sequence++, deleteCount: 0, insertions: [] });
	let trials = 0;
	let expansions = 0;
	while (heap.size > 0) {
		const candidate = heap.pop();
		if (candidate.edits > 0) {
			if (isAccepted(candidate)) {
				return { deleteCount: candidate.deleteCount, insertions: candidate.insertions, cost: candidate.cost };
			}
			if (++trials >= maxTrials) return null;
		}
		if (
			candidate.insertions.length === 0 && candidate.deleteCount < maxDeletions
			&& position + candidate.deleteCount < terminals.length
		) {
			const cost = candidate.cost + costs.deletion[terminals[position + candidate.deleteCount]];
			if (cost <= maxCost) {
				heap.push({
					cost,
					edits: candidate.edits + 1,
					sequence: sequence++,
					deleteCount: candidate.deleteCount + 1,
					insertions: [],
				});
			}
		}
		if (candidate.insertions.length < maxInsertions && expansions < maxExpansions) {
			expansions++;
			const stack = stackOf(candidate.insertions, true);
			const shifts = expectedShifts(tables, stack.states, stack.depth);
			const next = position + candidate.deleteCount;
			const nextTerminal = next < terminals.length ? terminals[next] : isEndOpen ? -1 : endSymbol;
			const isLast = candidate.insertions.length === maxInsertions - 1;
			for (let index = 0; index < shifts.terminals.length; index++) {
				const terminal = shifts.terminals[index];
				const cost = candidate.cost + costs.insertion[terminal];
				if (cost > maxCost) continue;
				// After the last insertion the next token must have an action. This test is cheap and drops most candidates early.
				if (isLast && nextTerminal >= 0 && actionFor(tables, shifts.targets[index], nextTerminal) === errorAction) {
					continue;
				}
				heap.push({
					cost,
					edits: candidate.edits + 1,
					sequence: sequence++,
					deleteCount: candidate.deleteCount,
					insertions: [...candidate.insertions, terminal],
				});
			}
		}
	}
	return null;
}

/**
 * Feeds the terminals to a copy of the state stack, and repairs the stack at each terminal without an action.
 * The end of the terminals is open: the input can continue after them. A terminal that no repair
 * can fix is skipped.
 */
export function advanceWithRepairs(
	tables: Tables,
	states: readonly number[],
	depth: number,
	terminals: ArrayLike<number>,
	costs: RepairCosts,
	maxRepairs: number,
): { states: number[]; depth: number } {
	let current = states.slice(0, depth);
	let repairs = 0;
	let index = 0;
	while (index < terminals.length) {
		const copy = current.slice(0, depth);
		const next = advanceStates(tables, copy, depth, terminals[index]);
		if (next >= 0) {
			current = copy;
			depth = next;
			index++;
			continue;
		}
		const repair = repairs < maxRepairs ? findRepair(tables, current, depth, terminals, index, costs, true) : null;
		repairs++;
		if (repair === null) {
			index++;
			continue;
		}
		for (const terminal of repair.insertions) depth = advanceStates(tables, current, depth, terminal);
		index += repair.deleteCount;
	}
	return { states: current, depth };
}

export function missingToken(kind: string, offset: number, costs: RepairCosts): CstToken {
	return {
		type: 'token',
		kind,
		tokenClass: costs.recovery.tokenClass(kind),
		start: offset,
		end: offset,
		leading: [],
		isMissing: true,
	};
}

/** The node that keeps deleted tokens at their place in the CST. */
export function deletedNode(tokens: readonly CstToken[]): CstNode {
	return {
		type: 'node',
		kind: 'error',
		production: -1,
		start: tokens[0].start,
		end: tokens[tokens.length - 1].end,
		children: tokens.slice(),
	};
}

type MutableRange = { start: number; end: number };

/** The path from the root to its first token that starts at or after the offset. Returns false if it has none. */
function pathToTokenAfter(root: CstElement, offset: number, path: CstElement[]): boolean {
	const positions: number[] = [0];
	path.push(root);
	while (path.length > 0) {
		const element = path[path.length - 1];
		if (element.type === 'token') {
			if (element.start >= offset) return true;
		} else {
			const position = positions[positions.length - 1];
			if (position < element.children.length) {
				positions[positions.length - 1] = position + 1;
				path.push(element.children[position]);
				positions.push(0);
				continue;
			}
		}
		path.pop();
		positions.pop();
	}
	return false;
}

function hasToken(root: CstElement): boolean {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') return true;
		for (const child of element.children) pending.push(child);
	}
	return false;
}

/** True when the first token of the parent is in the child, given that the child has a token. */
function startsWith(parent: CstNode, child: CstElement): boolean {
	for (const sibling of parent.children) {
		if (sibling === child) return true;
		if (hasToken(sibling)) return false;
	}
	return false;
}

/**
 * Puts each node of deleted tokens into the tree before the token that follows it. The node becomes
 * a sibling of the largest subtree that starts with that token, and the ancestors grow to cover it.
 * Deleted tokens at the end go last under the root.
 */
export function placeDeletedNodes(root: CstNode, nodes: readonly CstNode[]): void {
	for (const deleted of nodes) {
		const path: CstElement[] = [];
		let ancestors: CstElement[] = [root];
		let index = root.children.length;
		if (pathToTokenAfter(root, deleted.end, path)) {
			let level = path.length - 1;
			while (level > 1 && startsWith(path[level - 1] as CstNode, path[level])) level--;
			ancestors = path.slice(0, level);
			index = (ancestors[level - 1] as CstNode).children.indexOf(path[level]);
		}
		const parent = ancestors[ancestors.length - 1] as CstNode;
		const wasEmpty = parent.children.length === 0;
		(parent.children as CstElement[]).splice(index, 0, deleted);
		for (const ancestor of ancestors) {
			const range = ancestor as unknown as MutableRange;
			range.start = wasEmpty && ancestor === parent ? deleted.start : Math.min(range.start, deleted.start);
			range.end = wasEmpty && ancestor === parent ? deleted.end : Math.max(range.end, deleted.end);
		}
	}
}

/** The repair step of the parse for the tables and the recovery costs of a dialect. */
export function createRepairs(tables: Tables, recovery: RecoveryCosts): StatementRepairs {
	const costs = repairCostsOf(tables, recovery);
	return {
		find: (states, depth, terminals, index) => findRepair(tables, states, depth, terminals, index, costs, false),
		missingToken: (kind, offset) => missingToken(kind, offset, costs),
		deletedNode,
		placeDeletedNodes,
	};
}
