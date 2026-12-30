import type { FieldSchema, NodeSchema } from '../../shared/ast/node-schema.ts';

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

const plainTypes: ReadonlySet<string> = new Set(['boolean', 'number', 'string']);

/** The table that the shape check reads, with the kinds of each group written out. */
export function nodeTableOf(schema: NodeSchema): NodeTable {
	const kindsOf = (
		name: string,
	): readonly string[] => (Object.hasOwn(schema.nodes, name)
		? [name]
		: [...new Set(schema.groups[name].flatMap(kindsOf))].sort());
	const wordsOf = (words: readonly (string | null)[]): NodeField => ({
		words: words.filter((word) => word !== null).sort(),
		...(words.includes(null) && { canBeNull: true }),
	});
	const readReference = (reference: string): NodeField => {
		const [, name, itemMark, lists, mark] = /^(\w+)(\??)((?:\[\])*)(\??)$/.exec(reference)!;
		const listDepth = lists.length / 2 + (name === 'qualifiedName' ? 1 : 0);
		return {
			...(name === 'qualifiedName'
				? { values: ['string'] }
				: plainTypes.has(name)
				? { values: [name as 'boolean' | 'number' | 'string'] }
				: { kinds: kindsOf(name) }),
			...(listDepth > 0 && { listDepth: listDepth as 1 | 2 }),
			...((mark !== '' || (lists === '' && itemMark !== '')) && { canBeNull: true }),
			...(lists !== '' && itemMark !== '' && { canItemBeNull: true }),
		};
	};
	const readField = (field: FieldSchema): NodeField => {
		if (typeof field === 'string') return readReference(field);
		if ('listOf' in field) return { ...wordsOf(field.listOf), listDepth: 1 };
		if ('words' in field) return { ...readReference(field.or), ...wordsOf(field.words) };
		if ('anyOf' in field) {
			const parts = field.anyOf.map(readReference);
			return {
				...Object.assign({}, ...parts),
				kinds: [...new Set(parts.flatMap(({ kinds }) => kinds ?? []))].sort(),
				values: parts.flatMap(({ values }) => values ?? []).sort(),
			};
		}
		return wordsOf(field);
	};
	return Object.fromEntries(
		Object.entries(schema.nodes).map((
			[kind, fields],
		) => [kind, Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, readField(field)]))]),
	);
}
