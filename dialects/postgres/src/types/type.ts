/** `pseudo` is a type that no column can have, such as `record`, `void` or `unknown`. */
export type TypeKind = 'base' | 'array' | 'enum' | 'domain' | 'composite' | 'range' | 'multirange' | 'pseudo';

export interface TypeField {
	readonly name: string;
	/** Null when the type is not known. */
	readonly type: PostgresType | null;
}

/** A type of the database. Two equal types of one analysis are the same object. */
export interface PostgresType {
	readonly schema: string;
	/** The name as `pg_type` has it: `int4` and not `integer`. An array of `int4` is `_int4`. */
	readonly name: string;
	readonly kind: TypeKind;
	/** The type of the elements of an array, otherwise null. */
	readonly element: PostgresType | null;
	/** The type under a domain, otherwise null. */
	readonly baseType: PostgresType | null;
	/** The labels of an enum in their order. Empty for the other kinds. */
	readonly labels: readonly string[];
	/** The fields of a composite type, or null when they are not known and for the other kinds. */
	readonly fields: readonly TypeField[] | null;
}

/** A type with what the rules of the type conversion read. The catalog creates each type one time, so `===` compares types. */
export class CatalogType implements PostgresType {
	readonly schema: string;
	readonly name: string;
	readonly kind: TypeKind;
	/** The letter of `typcategory`. */
	readonly category: string;
	readonly isPreferred: boolean;
	element: CatalogType | null = null;
	/** The array type with this type as its element. */
	array: CatalogType | null = null;
	baseType: CatalogType | null = null;
	/** The type of a subscript, such as `float8` for `point`, or null for a type without subscripts. */
	subscriptType: CatalogType | null = null;
	/** The type of the bounds of a range or a multirange. */
	subtype: CatalogType | null = null;
	/** The multirange type of a range type. */
	multirange: CatalogType | null = null;
	/** The range type of a multirange type. */
	range: CatalogType | null = null;
	labels: readonly string[] = [];
	fields: readonly { readonly name: string; readonly type: CatalogType | null }[] | null = null;
	/** True for the row type of a relation. */
	isRowType = false;
	/** True for a domain with NOT NULL. */
	isNotNull = false;

	constructor(schema: string, name: string, kind: TypeKind, category: string, isPreferred = false) {
		this.schema = schema;
		this.name = name;
		this.kind = kind;
		this.category = category;
		this.isPreferred = isPreferred;
	}
}

/** The type under all domains. */
export function baseOf(type: CatalogType): CatalogType {
	let current = type;
	while (current.baseType !== null) current = current.baseType;
	return current;
}

/** The array type of `type`. An array of arrays is an array with one more dimension, so its type is the same. */
export function promotedArrayOf(type: CatalogType): CatalogType | null {
	// A domain over an array has an array type of its own.
	return type.kind === 'array' ? type : type.array;
}

export function isComposite(type: CatalogType): boolean {
	return baseOf(type).kind === 'composite';
}
