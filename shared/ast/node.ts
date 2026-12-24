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

/**
 * The node types of one dialect. A shared node takes this map as its parameter, so that its children
 * have the exact types of the dialect: `SharedSelect<PostgresNodes>` has Postgres expressions.
 */
export interface DialectNodes {
	/** The union of all nodes of the dialect. */
	readonly node: unknown;
	readonly statement: unknown;
	readonly expression: unknown;
	readonly selectStatement: unknown;
	/** The statements that can be inside a WITH query. */
	readonly preparableStatement: unknown;
	/** The statements that EXPLAIN can hold. */
	readonly explainableStatement: unknown;
	readonly fromItem: unknown;
	readonly alias: unknown;
	readonly relation: unknown;
	readonly target: unknown;
	readonly withClause: unknown;
	readonly commonTableExpression: unknown;
	readonly groupingElement: unknown;
	readonly sortItem: unknown;
	readonly typeName: unknown;
	readonly functionArgument: unknown;
	/** A function call as it can be in FROM. */
	readonly functionExpression: unknown;
	readonly whenClause: unknown;
	readonly windowDefinition: unknown;
	readonly windowSpecification: unknown;
	readonly windowFrame: unknown;
	readonly frameBound: unknown;
	readonly assignmentTarget: unknown;
	readonly setItem: unknown;
	readonly returning: unknown;
	readonly indexElement: unknown;
	readonly columnDefinition: unknown;
	readonly tableConstraint: unknown;
}


/** A range of the source text, as offsets. */
export interface TextRange {
	readonly start: number;
	readonly end: number;
}
