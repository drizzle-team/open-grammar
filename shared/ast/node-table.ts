/** What a field of an AST node can hold: the nodes of `kinds`, the plain values of `values` and `words`, or both. An absent flag is false. */
export interface NodeField {
	readonly kinds?: readonly string[];
	readonly values?: readonly ('boolean' | 'number' | 'string')[];
	/** The strings of a fixed set. */
	readonly words?: readonly string[];
	/** 1 for a list and 2 for a list of lists. */
	readonly listDepth?: 1 | 2;
	readonly canBeNull?: true;
	readonly canItemBeNull?: true;
}

/** The fields of each node kind of a dialect, without `kind`, `start`, `end` and `cst`. */
export type NodeTable = Readonly<Record<string, Readonly<Record<string, NodeField>>>>;
