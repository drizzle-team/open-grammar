import type {
	SchemaColumn,
	SchemaDescription,
	SchemaFunction,
	SchemaNamespace,
	SchemaRelation,
} from '../../../../shared/names/index.ts';

/**
 * A column with what the type analysis reads. `type` is the type as SQL writes it, such as `integer`, `varchar(20)` or
 * `app.mood[]`. The type of a column without `type` is not known.
 */
export interface TypedColumn extends SchemaColumn {
	/** False when the database refuses NULL. A column without `isNotNull` counts as one that can hold NULL. */
	readonly isNotNull?: boolean;
	/** True for a column with a default, an identity or a generation expression. Absent means unknown. */
	readonly hasDefault?: boolean;
	/** True for GENERATED ALWAYS, also AS IDENTITY: an INSERT and an UPDATE cannot give a value. */
	readonly isGenerated?: boolean;
}

export interface TypedRelation extends SchemaRelation {
	readonly columns: readonly TypedColumn[];
}

export interface TypedArgument {
	readonly name?: string;
	readonly type: string;
	readonly hasDefault?: boolean;
	/** True for the last argument of a function with VARIADIC. Its type is the array type. */
	readonly isVariadic?: boolean;
}

/** A function. A call of a function without `arguments` or without `returns` has a type that is not known. */
export interface TypedFunction extends SchemaFunction {
	readonly kind?: 'function' | 'aggregate' | 'window' | 'procedure';
	/** The input arguments. */
	readonly arguments?: readonly TypedArgument[];
	readonly returns?: string;
	readonly returnsSet?: boolean;
	/** The columns of RETURNS TABLE and the OUT arguments. */
	readonly columns?: readonly { readonly name: string; readonly type: string }[];
}

/** An operator that the database adds to those of Postgres. */
export interface TypedOperator {
	readonly name: string;
	/** Absent for a prefix operator. */
	readonly left?: string;
	readonly right: string;
	readonly returns: string;
}

export type TypeDefinition =
	| { readonly kind: 'enum'; readonly name: string; readonly labels: readonly string[] }
	| { readonly kind: 'domain'; readonly name: string; readonly type: string; readonly isNotNull?: boolean }
	| {
		readonly kind: 'composite';
		readonly name: string;
		readonly fields: readonly { readonly name: string; readonly type: string }[];
	};

/** A cast that the database adds to those of Postgres. */
export interface TypedCast {
	readonly source: string;
	readonly target: string;
	readonly context: 'implicit' | 'assignment' | 'explicit';
}

/** A schema. `types` can name more types than `typeDefinitions`. Nothing is known of such a type, so no rule checks it. */
export interface TypedNamespace extends SchemaNamespace {
	readonly relations: readonly TypedRelation[];
	/** The functions. A call of a function that no schema has is a problem only when each searched schema has the list. */
	readonly functions?: readonly TypedFunction[];
	/** The operators. An operator that does not exist is a problem only when each searched schema has the list. */
	readonly operators?: readonly TypedOperator[];
	/** The definitions of the types. A type that does not exist is a problem only when each searched schema has the list. */
	readonly typeDefinitions?: readonly TypeDefinition[];
	/** True when the schema can have functions, operators and types that the lists do not have, such as those of an extension. */
	readonly hasUnlistedObjects?: boolean;
}

/**
 * The description of the database for the type analysis. A `SchemaDescription` without the additional fields works too:
 * then less is known and fewer problems are reported.
 */
export interface TypedSchema extends SchemaDescription {
	readonly schemas: readonly TypedNamespace[];
	readonly casts?: readonly TypedCast[];
}
