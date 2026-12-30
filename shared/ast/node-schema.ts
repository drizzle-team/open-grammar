import type { NodeBase, QualifiedName } from './node.ts';
import type { ChildFields } from './walk.ts';

interface PlainTypes {
	readonly string: string;
	readonly number: number;
	readonly boolean: boolean;
	readonly qualifiedName: QualifiedName;
}

/** `?` allows null and `[]` makes a list. The marks apply from left to right: `number?[]` is a list whose items can be null, and `number[]?` is a list or null. */
type Mark = '' | '?' | '[]' | '[]?' | '?[]' | '?[]?' | '[][]';

/** A set of words, with null if the field can be null. */
type Words = readonly (string | null)[];

type Reference<Name extends string> = `${Name | keyof PlainTypes}${Mark}`;

/** What a field holds: a plain type, a node kind or a group by its name, a set of words, a list of words, words next to a named type, or one of several named types. */
export type FieldSchema<Name extends string = string> =
	| Reference<Name>
	| Words
	| { readonly listOf: Words }
	| { readonly words: Words; readonly or: Reference<Name> }
	| { readonly anyOf: readonly Reference<Name>[] };

/** The node kinds of a dialect with their fields, and the named groups of kinds. A group can hold other groups. */
export interface NodeSchema {
	readonly groups: { readonly [Name in string]: readonly string[] };
	readonly nodes: { readonly [Kind in string]: { readonly [Field in string]: FieldSchema } };
}

type NameOf<Schema> = Schema extends { readonly groups: infer Groups; readonly nodes: infer Nodes }
	? Extract<keyof Groups | keyof Nodes, string>
	: never;

/**
 * The keys of a schema with the values that they can have. It has no index signatures, so the compiler reports a wrong name at its
 * field. `Field` is a parameter because the compiler would build its union again for each field otherwise.
 */
type Allowed<Schema, Name = NameOf<Schema>, Field = FieldSchema<NameOf<Schema>>> = Schema extends
	{ readonly groups: infer Groups; readonly nodes: infer Nodes } ? {
		readonly groups: { readonly [Group in keyof Groups]: readonly Name[] };
		readonly nodes: { readonly [Kind in keyof Nodes]: { readonly [Key in keyof Nodes[Kind]]: Field } };
	}
	: NodeSchema;

/** Checks each name in the schema and keeps the literal types, from which `NodeFrom` derives the node types. */
export function defineNodes<const Schema>(schema: Schema extends Allowed<Schema> ? Schema : Allowed<Schema>): Schema {
	return schema as Schema;
}

function canHoldNodes(field: FieldSchema): boolean {
	if (typeof field === 'string') return !/^(string|number|boolean|qualifiedName)\b/.test(field);
	if ('or' in field) return canHoldNodes(field.or);
	return 'anyOf' in field && field.anyOf.some(canHoldNodes);
}

/** The fields of each node kind that can hold nodes, in the order of the schema. */
export function childFieldsOf(schema: NodeSchema): ChildFields {
	return new Map(
		Object.entries(schema.nodes).map(([kind, fields]) => [
			kind,
			Object.keys(fields).filter((field) => canHoldNodes(fields[field])),
		]),
	);
}

/** `Types` is the map from each kind and group to its named type, so that the fields show these names. */
type FieldType<Types, Field> = Field extends `${infer Item}?` ? FieldType<Types, Item> | null
	: Field extends `${infer Item}[]` ? readonly FieldType<Types, Item>[]
	: Field extends keyof PlainTypes ? PlainTypes[Field]
	: Field extends keyof Types ? Types[Field]
	: Field extends Words ? Field[number]
	: Field extends { readonly listOf: infer Items extends Words } ? readonly Items[number][]
	: Field extends { readonly words: infer Items extends Words; readonly or: infer Other }
		? Items[number] | FieldType<Types, Other>
	: Field extends { readonly anyOf: infer Items extends readonly string[] } ? FieldType<Types, Items[number]>
	: never;

interface NodeHeader extends NodeBase {
	readonly kind: string;
}

/**
 * The node of a kind with the given fields. The mapped type takes its keys from `keyof` of an object type, because only then the
 * fields keep their doc comments.
 */
export type NodeFrom<Kind extends string, Fields, Types = unknown> = {
	readonly [Field in keyof (NodeHeader & Fields)]: Field extends 'kind' ? Kind
		: Field extends keyof NodeBase ? NodeBase[Field]
		: Field extends keyof Fields ? FieldType<Types, Fields[Field]>
		: never;
};

/** The types of a set of fields that several nodes have. */
export type FieldsFrom<Fields, Types = unknown> = { readonly [Field in keyof Fields]: FieldType<Types, Fields[Field]> };

/** The map that a dialect writes: the named type of each kind and each group of its schema. */
export type NodeTypesOf<Schema extends NodeSchema> =
	& { readonly [Kind in keyof Schema['nodes']]: { readonly kind: Kind } }
	& { readonly [Group in keyof Schema['groups']]: { readonly kind: string } };
