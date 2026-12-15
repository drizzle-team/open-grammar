import type { IntegerLiteral, NumericLiteral, StringLiteral, TypeName } from './expressions.ts';
import type { NodeBase, QualifiedName } from './node.ts';

/**
 * An item of an option list such as `WITH (fillfactor = 70)`, `(sfunc = f, stype = int4)` or
 * `toast.autovacuum_enabled = false`. The name is in lower case unless it was quoted.
 */
export interface DefinitionElement extends NodeBase {
	readonly kind: 'definitionElement';
	/** The prefix of `namespace.name = value`, or null. */
	readonly namespace: string | null;
	readonly name: string;
	/** Null when the item has no `= value`. */
	readonly value: DefinitionArgument | null;
}

/** A reserved keyword or `NONE` as an option value, in lower case. */
export interface KeywordArgument extends NodeBase {
	readonly kind: 'keywordArgument';
	readonly keyword: string;
}

/** An operator as an option value, such as `commutator = >`. */
export interface OperatorArgument extends NodeBase {
	readonly kind: 'operatorArgument';
	readonly operator: QualifiedName;
}

/**
 * The value of an option (`def_arg`). A word that is no reserved keyword is a type name, as in Postgres:
 * `x = abc` gives the type name `['abc']`, and `x = on` gives the keyword argument `on`.
 */
export type DefinitionArgument = TypeName | KeywordArgument | OperatorArgument | IntegerLiteral | NumericLiteral | StringLiteral;
