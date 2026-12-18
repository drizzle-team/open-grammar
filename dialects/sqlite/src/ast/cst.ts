import type { CstElement, CstNode } from '../../../../shared/parser/types.ts';
import { createNode, createNodeAt, type SourceContext } from '../../../../shared/ast/cst.ts';
import type { AstNode } from './types/nodes.ts';
import type { Statement } from './types/statement.ts';

/** The nodes by their kind. A lookup in this map costs the compiler much less than a search of the union at each call. */
type NodesByKind = { [N in AstNode as N['kind']]: N };

type NodeOfKind<K extends AstNode['kind']> = NodesByKind[K];

type FieldsOf<K extends AstNode['kind']> = Omit<NodeOfKind<K>, 'start' | 'end' | 'cst'> & { readonly kind: K };

/** Creates the SQLite node of the kind of the fields, with the offsets of the CST element. */
export function createNodeOf<K extends AstNode['kind']>(cst: CstElement, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNode<NodeOfKind<K>>(cst, fields);
}

/** Creates the SQLite node of the kind of the fields, with explicit offsets. */
export function createNodeOfAt<K extends AstNode['kind']>(cst: CstElement, start: number, end: number, fields: FieldsOf<K>): NodeOfKind<K> {
	return createNodeAt<NodeOfKind<K>>(cst, start, end, fields);
}

/** Builds the AST of one statement from its `cmd` node. */
export type StatementBuilder = (ctx: BuildContext, node: CstNode) => Statement;

/** The builders of the statement kinds, keyed by the production of `cmd`, such as `create_table create_table_args`. */
export type BuildersByKind = Readonly<Record<string, StatementBuilder>>;

/** The number and the name that SQLite gives a parameter. */
export interface ParameterNumber {
	readonly number: number;
	readonly name: string | null;
}

/** The data that every SQLite builder needs. */
export interface BuildContext extends SourceContext {
	readonly builders: BuildersByKind;
	/** The parameters of the statement, keyed by the start of their token. */
	readonly parameters: ReadonlyMap<number, ParameterNumber>;
}
