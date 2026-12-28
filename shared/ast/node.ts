import type { CstElement } from '../parser/types.ts';

/** The fields that every AST node has besides its `kind`. */
export interface NodeBase {
	/** The UTF-16 offset of the first character of the node in the source. */
	readonly start: number;
	/** The UTF-16 offset after the last character of the node. */
	readonly end: number;
	/** The CST element that the node comes from. The property is not enumerable. */
	readonly cst: CstElement;
}

/**
 * A dotted name, with one entry per part and the object name last, for example `['public', 'users']`.
 * Each part is the identifier as the dialect gives it: Postgres downcases it unless it was quoted.
 */
export type QualifiedName = readonly string[];

/** A range of the source text, as offsets. */
export interface TextRange {
	readonly start: number;
	readonly end: number;
}
