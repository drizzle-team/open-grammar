import type { AstNode, FromItem } from '../ast/dialects.ts';
import type { NameAnalysis, NameRules, QueryScope, SchemaRelation, VisibleRelation } from '../names/index.ts';

/** No name is close after this distance. */
const maxFuzzyDistance = 3;

function levenshtein(left: readonly string[], right: readonly string[]): number {
	let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
	for (let row = 1; row <= left.length; row++) {
		const current = [row];
		for (let column = 1; column <= right.length; column++) {
			current[column] = Math.min(
				previous[column] + 1,
				current[column - 1] + 1,
				previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
			);
		}
		previous = current;
	}
	return previous[right.length];
}

function distance(left: string, right: string): number {
	return levenshtein([...left], [...right]);
}

/** The length in UTF-8 bytes. */
function byteLength(text: string): number {
	let length = 0;
	for (const character of text) {
		const code = character.codePointAt(0) as number;
		length += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
	}
	return length;
}

/** The name that the dialect gives to a range table entry in a hint, or null when it is not known. */
function entryNameOf(relation: VisibleRelation, unnamedSubquery: string): string | null {
	switch (relation.kind) {
		case 'subquery':
			return relation.alias ?? unnamedSubquery;
		case 'excluded':
			return 'excluded';
		case 'join':
		case 'old':
		case 'new':
			return null;
		default:
			return relation.alias ?? relation.name;
	}
}

export interface Candidate {
	readonly relation: VisibleRelation;
	/** The entry name of a hint, or null when it is not known. */
	readonly name: string | null;
	/** True when the node is in a subquery of FROM without LATERAL, and LATERAL would make the relation visible. */
	readonly needsLateral: boolean;
}

/** True when the node is inside a subquery of the FROM items that has no LATERAL. */
function isInPlainSubquery(items: readonly FromItem[], node: AstNode): boolean {
	const pending = [...items];
	while (pending.length > 0) {
		const item = pending.pop() as FromItem;
		if (item.start > node.start || item.end < node.end) continue;
		if (item.kind === 'join') pending.push(item.left, item.right);
		else if (item.kind === 'subquerySource') return !('isLateral' in item && item.isLateral);
	}
	return false;
}

/**
 * The relations that a close name can come from: the relations of the query level of the node and of the levels around it.
 * Inside a FROM list, only the items before the node count. `isComplete` is false when an entry has columns that are not
 * all known, or a level has entries that the analysis does not list, because a closer name could then exist.
 */
export function rangeTableOf(
	analysis: NameAnalysis,
	node: AstNode,
	unnamedSubquery: string,
): { readonly candidates: readonly Candidate[]; readonly isComplete: boolean } {
	const candidates: Candidate[] = [];
	let isComplete = true;
	for (let scope: QueryScope | null = analysis.scopeOf(node); scope !== null; scope = scope.parent) {
		if (scope.node.kind === 'setOperation' || scope.node.kind === 'values') isComplete = false;
		const from = scope.node.kind === 'select' ? scope.node.from : [];
		const isInFrom = from.length > 0 && node.start >= from[0].start && node.end <= from[from.length - 1].end;
		const needsLateral = isInFrom && isInPlainSubquery(from, node);
		for (const relation of scope.relations) {
			if (isInFrom && relation.node.end > node.start) continue;
			if (relation.kind === 'join' || relation.kind === 'old' || relation.kind === 'new') continue;
			const name = entryNameOf(relation, unnamedSubquery);
			if (name === null || !relation.isComplete) isComplete = false;
			candidates.push({ relation, name, needsLateral });
		}
	}
	return { candidates, isComplete };
}

export interface FuzzyMatch {
	readonly candidate: Candidate;
	readonly column: string;
}

/**
 * The closest columns, by our rule for every dialect: the Levenshtein distance with all costs 1, at most 3, at most half the
 * length of the written name in UTF-8 bytes, plus the distance of the qualifier to the entry name. Two matches at the best
 * distance give two names, and three give none. The rule is the one of the hints of Postgres, so a dialect whose database
 * gives such hints, such as Postgres, gets the same hint. `exact` holds the entries that have the name itself.
 */
export function closestColumns(
	rules: NameRules,
	candidates: readonly Candidate[],
	qualifier: string | null,
	written: string,
	hasSystemColumns: (relation: VisibleRelation) => boolean = () => false,
): { readonly matches: FuzzyMatch[]; readonly exact: Candidate[] } {
	let best = maxFuzzyDistance + 1;
	let first: FuzzyMatch | null = null;
	let second: FuzzyMatch | null = null;
	const exact: Candidate[] = [];
	const half = Math.floor(byteLength(written) / 2);
	const writtenKey = rules.columnKey(written);
	for (const candidate of candidates) {
		const name = candidate.name ?? '';
		const penalty = qualifier === null
			? 0
			: Math.min(distance(rules.nameKey(qualifier), rules.nameKey(name)), maxFuzzyDistance + 1);
		if (penalty === 0 && rules.systemColumns.has(writtenKey) && hasSystemColumns(candidate.relation)) {
			exact.push(candidate);
		}
		for (const column of candidate.relation.columns) {
			const columnKey = rules.columnKey(column);
			if (columnKey === writtenKey && penalty === 0) exact.push(candidate);
			if (penalty > best) continue;
			const columnDistance = distance(columnKey, writtenKey);
			if (columnDistance > half) continue;
			const total = columnDistance + penalty;
			if (total < best) {
				best = total;
				first = { candidate, column };
				second = null;
			} else if (total === best) {
				if (second !== null) {
					first = null;
					second = null;
				} else if (first !== null) {
					second = { candidate, column };
				}
			}
		}
	}
	return { matches: first === null ? [] : second === null ? [first] : [first, second], exact };
}

/** The one relation whose name is closest to the written name, by the rule of the column hints, or null. */
export function closestRelationName(
	rules: NameRules,
	relations: readonly SchemaRelation[],
	written: string,
): string | null {
	const half = Math.floor(byteLength(written) / 2);
	let best = maxFuzzyDistance + 1;
	let found: string[] = [];
	for (const relation of relations) {
		const relationDistance = distance(rules.nameKey(relation.name), rules.nameKey(written));
		if (relationDistance > half || relationDistance > best) continue;
		if (relationDistance < best) found = [];
		best = relationDistance;
		if (!found.includes(relation.name)) found.push(relation.name);
	}
	return found.length === 1 ? found[0] : null;
}
