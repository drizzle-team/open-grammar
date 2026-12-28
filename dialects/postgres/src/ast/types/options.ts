import type { KindsOf, NodeOf } from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/**
 * An item of an option list such as `WITH (fillfactor = 70)`, `(sfunc = f, stype = int4)` or
 * `toast.autovacuum_enabled = false`. The name is in lower case unless it was quoted.
 */
export interface DefinitionElement extends NodeOf<'definitionElement'> {}

/** A reserved keyword or `NONE` as an option value, in lower case. */
export interface KeywordArgument extends NodeOf<'keywordArgument'> {}

/** An operator as an option value, such as `commutator = >`. */
export interface OperatorArgument extends NodeOf<'operatorArgument'> {}

/**
 * The value of an option (`def_arg`). A word that is no reserved keyword is a type name, as in Postgres:
 * `x = abc` gives the type name `['abc']`, and `x = on` gives the keyword argument `on`.
 */
export type DefinitionArgument = PostgresNodes[KindsOf<'definitionArgument'>];
