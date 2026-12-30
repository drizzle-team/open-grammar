import type { TextRange } from '../ast/node.ts';
import type { NameRules, SchemaRelation } from '../names/index.ts';
import type { DialectParser } from '../parser/parse.ts';
import { type Category, type ColumnSource, type Operation, readStatement, type Reference } from './read.ts';
import type {
	DocumentKnowledge,
	KnowledgeDialect,
	KnowledgeOrigin,
	KnownColumn,
	KnownFunction,
	KnownRelation,
	KnownSchema,
	KnownType,
	SessionNameKind,
} from './types.ts';

/** An identifier that stands for the word at the cursor. A fact with this name is never kept. */
export const placeholder = 'completion_cursor_placeholder';

interface ColumnState {
	readonly name: string;
	type?: string;
	readonly origin: KnowledgeOrigin;
}

interface RelationState {
	name: string;
	schema?: string;
	kind?: SchemaRelation['kind'];
	isDefined: boolean;
	isComplete: boolean;
	/** The columns of the definition. */
	defined: Map<string, ColumnState>;
	/** The columns of the uses, and the added columns of a relation without a definition. */
	used: Map<string, ColumnState>;
}

interface ObjectState {
	name: string;
	schema?: string;
	origin: KnowledgeOrigin;
	signature?: string;
	isProcedure?: boolean;
	attributes?: ColumnSource[];
}

/** The key of a reference. `nameKey` is the name key of the dialect. */
function keyOf(reference: Reference, nameKey: NameRules['nameKey']): string {
	return `${reference.schema === undefined ? '' : nameKey(reference.schema)}\u0000${nameKey(reference.name)}`;
}

function hasPlaceholder(reference: Reference): boolean {
	return reference.name === placeholder || reference.schema === placeholder;
}

/** The facts of the text so far. The maps of relations, functions, types and columns have name keys of the dialect. */
class Knowledge {
	readonly nameKey: NameRules['nameKey'];
	readonly relations = new Map<string, RelationState>();
	readonly types = new Map<string, ObjectState>();
	readonly functions = new Map<string, ObjectState>();
	readonly schemas = new Map<string, KnowledgeOrigin>();
	readonly sessionNames: Readonly<Record<SessionNameKind, Map<string, KnowledgeOrigin>>> = {
		preparedStatement: new Map(),
		cursor: new Map(),
		savepoint: new Map(),
		channel: new Map(),
	};

	constructor(nameKey: NameRules['nameKey']) {
		this.nameKey = nameKey;
	}

	keyOf(reference: Reference): string {
		return keyOf(reference, this.nameKey);
	}

	relationOf(target: Reference): RelationState {
		const key = this.keyOf(target);
		let state = this.relations.get(key);
		if (state === undefined) {
			state = {
				name: target.name,
				...(target.schema !== undefined ? { schema: target.schema } : {}),
				isDefined: false,
				isComplete: false,
				defined: new Map(),
				used: new Map(),
			};
			this.relations.set(key, state);
		}
		return state;
	}

	columnsOf(state: RelationState): ColumnState[] {
		if (!state.isDefined) return [...state.used.values()];
		const columns = [...state.defined.values()];
		if (!state.isComplete) {
			for (const [key, column] of state.used) {
				if (!state.defined.has(key)) columns.push(column);
			}
		}
		return columns;
	}

	/** The columns of a copy source at this point of the text, and whether the text holds all of them. */
	copy(
		source: { readonly copy: Reference; readonly from: 'relation' | 'type' },
	): { columns: ColumnState[]; isComplete: boolean } {
		if (source.from === 'type') {
			const type = this.types.get(this.keyOf(source.copy));
			if (type?.attributes === undefined) return { columns: [], isComplete: false };
			const columns: ColumnState[] = [];
			for (const attribute of type.attributes) {
				if ('name' in attribute) columns.push({ ...attribute, origin: 'definition' });
			}
			return { columns, isComplete: type.attributes.length > 0 };
		}
		const state = this.relations.get(this.keyOf(source.copy));
		if (state === undefined) return { columns: [], isComplete: false };
		return {
			columns: this.columnsOf(state).map((column) => ({ ...column, origin: 'definition' })),
			isComplete: state.isDefined && state.isComplete,
		};
	}

	objectsOf(category: Category): Map<string, ObjectState> | Map<string, RelationState> {
		return category === 'relation' ? this.relations : category === 'type' ? this.types : this.functions;
	}

	apply(operation: Operation): void {
		switch (operation.kind) {
			case 'defineRelation': {
				if (hasPlaceholder(operation.target)) return;
				const state = this.relationOf(operation.target);
				state.kind = operation.relationKind;
				state.isDefined = true;
				state.isComplete = operation.isComplete;
				state.defined = new Map();
				for (const source of operation.columns) {
					if ('name' in source) {
						if (source.name === placeholder) continue;
						const existing = state.defined.get(this.nameKey(source.name));
						if (existing !== undefined && source.type === undefined) continue;
						state.defined.set(this.nameKey(source.name), { ...source, origin: 'definition' });
						continue;
					}
					const copied = this.copy(source);
					if (!copied.isComplete) state.isComplete = false;
					for (const column of copied.columns) {
						if (!state.defined.has(this.nameKey(column.name))) state.defined.set(this.nameKey(column.name), column);
					}
				}
				return;
			}
			case 'useRelation': {
				if (hasPlaceholder(operation.target)) return;
				const state = this.relationOf(operation.target);
				for (const name of operation.columns) {
					if (name !== placeholder && !state.used.has(this.nameKey(name))) {
						state.used.set(this.nameKey(name), { name, origin: 'usage' });
					}
				}
				return;
			}
			case 'addColumn': {
				if (hasPlaceholder(operation.target) || operation.name === placeholder) return;
				const state = this.relationOf(operation.target);
				const column: ColumnState = {
					name: operation.name,
					...(operation.type !== undefined ? { type: operation.type } : {}),
					origin: 'definition',
				};
				(state.isDefined ? state.defined : state.used).set(this.nameKey(operation.name), column);
				return;
			}
			case 'dropColumn': {
				const state = this.relations.get(this.keyOf(operation.target));
				state?.defined.delete(this.nameKey(operation.name));
				state?.used.delete(this.nameKey(operation.name));
				return;
			}
			case 'renameColumn': {
				if (operation.newName === placeholder) return;
				const state = this.relations.get(this.keyOf(operation.target));
				if (state === undefined) return;
				const renamed = (columns: Map<string, ColumnState>): Map<string, ColumnState> =>
					new Map(
						[...columns].map(([key, column]) => (key === this.nameKey(operation.name)
							? [this.nameKey(operation.newName), { ...column, name: operation.newName }]
							: [key, column])
						),
					);
				state.defined = renamed(state.defined);
				state.used = renamed(state.used);
				return;
			}
			case 'setColumnType': {
				const state = this.relations.get(this.keyOf(operation.target));
				const column = state?.defined.get(this.nameKey(operation.name))
					?? state?.used.get(this.nameKey(operation.name));
				if (column !== undefined && column.origin === 'definition') column.type = operation.type;
				return;
			}
			case 'defineType':
			case 'defineFunction':
			case 'useFunction': {
				if (hasPlaceholder(operation.target)) return;
				const objects = operation.kind === 'defineType' ? this.types : this.functions;
				const key = this.keyOf(operation.target);
				if (operation.kind === 'useFunction') {
					if (!objects.has(key)) objects.set(key, { ...operation.target, origin: 'usage' });
					return;
				}
				objects.set(key, {
					...operation.target,
					origin: 'definition',
					...(operation.kind === 'defineType'
						? { attributes: [...operation.attributes] }
						: { signature: operation.signature, ...(operation.isProcedure === true ? { isProcedure: true } : {}) }),
				});
				return;
			}
			case 'rename':
			case 'move': {
				const objects = this.objectsOf(operation.category) as Map<string, ObjectState | RelationState>;
				const state = objects.get(this.keyOf(operation.target));
				const target: Reference = operation.kind === 'rename'
					? {
						...(operation.target.schema !== undefined ? { schema: operation.target.schema } : {}),
						name: operation.newName,
					}
					: { schema: operation.newSchema, name: operation.target.name };
				if (state === undefined) {
					// The object is not in the text before, so the statement only shows that the object exists.
					if (operation.category === 'relation' && !hasPlaceholder(target)) this.relationOf(target);
					return;
				}
				if (hasPlaceholder(target)) return;
				objects.delete(this.keyOf(operation.target));
				state.name = target.name;
				state.schema = target.schema;
				if (state.schema === undefined) delete state.schema;
				objects.set(this.keyOf(target), state);
				return;
			}
			case 'drop':
				this.objectsOf(operation.category).delete(this.keyOf(operation.target));
				return;
			case 'defineSchema':
				if (operation.name !== placeholder) this.schemas.set(operation.name, 'definition');
				return;
			case 'renameSchema': {
				if (operation.newName === placeholder) return;
				const origin = this.schemas.get(operation.name);
				this.schemas.delete(operation.name);
				this.schemas.set(operation.newName, origin ?? 'usage');
				for (
					const objects of [this.relations, this.types, this.functions] as Map<string, ObjectState | RelationState>[]
				) {
					// The loop adds entries to the map, so it runs over a copy.
					for (const [key, state] of Array.from(objects)) {
						if (state.schema !== operation.name) continue;
						objects.delete(key);
						state.schema = operation.newName;
						objects.set(this.keyOf(state as Reference), state);
					}
				}
				return;
			}
			case 'addSessionName': {
				const names = this.sessionNames[operation.category];
				if (operation.name !== placeholder && names.get(operation.name) !== 'definition') {
					names.set(operation.name, operation.origin);
				}
				return;
			}
			case 'removeSessionName':
				if (operation.name === null) this.sessionNames[operation.category].clear();
				else this.sessionNames[operation.category].delete(operation.name);
				return;
			case 'dropSchema':
				this.schemas.delete(operation.name);
				for (
					const objects of [this.relations, this.types, this.functions] as Map<string, ObjectState | RelationState>[]
				) {
					for (const [key, state] of objects) if (state.schema === operation.name) objects.delete(key);
				}
				return;
		}
	}

	result(): DocumentKnowledge {
		const withSchema = <T extends { name: string }>(
			schema: string | undefined,
			value: T,
		): T => (schema !== undefined ? Object.assign({ name: value.name, schema }, value) : value);
		const relations: KnownRelation[] = [];
		for (const state of this.relations.values()) {
			const columns: KnownColumn[] = this.columnsOf(state).map((column) => ({
				name: column.name,
				...(column.type !== undefined ? { type: column.type } : {}),
				origin: column.origin,
			}));
			relations.push(
				withSchema(state.schema, {
					name: state.name,
					...(state.kind !== undefined ? { kind: state.kind } : {}),
					origin: state.isDefined ? 'definition' : 'usage',
					columns,
					isComplete: state.isDefined && state.isComplete,
				} as KnownRelation),
			);
		}
		const functions: KnownFunction[] = [...this.functions.values()].map((state) =>
			withSchema(
				state.schema,
				{
					name: state.name,
					...(state.signature !== undefined ? { signature: state.signature } : {}),
					...(state.isProcedure === true ? { isProcedure: true } : {}),
					origin: state.origin,
				} as KnownFunction,
			)
		);
		const types: KnownType[] = [...this.types.values()].map((state) =>
			withSchema(state.schema, { name: state.name, origin: state.origin } as KnownType)
		);
		const schemas = new Map(this.schemas);
		for (const object of [...relations, ...functions, ...types]) {
			if (object.schema !== undefined && !schemas.has(object.schema)) schemas.set(object.schema, 'usage');
		}
		const knownSchemas: KnownSchema[] = [...schemas].map(([name, origin]) => ({ name, origin }));
		const sessionNamesOf = (category: SessionNameKind) =>
			[...this.sessionNames[category]].map(([name, origin]) => ({ name, origin }));
		return {
			relations,
			functions,
			types,
			schemas: knownSchemas,
			preparedStatements: sessionNamesOf('preparedStatement'),
			cursors: sessionNamesOf('cursor'),
			savepoints: sessionNamesOf('savepoint'),
			channels: sessionNamesOf('channel'),
		};
	}
}

/** Applies the facts of the statements in text order. */
export function foldKnowledge(
	operationLists: Iterable<readonly Operation[]>,
	nameKey: NameRules['nameKey'],
): DocumentKnowledge {
	const knowledge = new Knowledge(nameKey);
	for (const operations of operationLists) for (const operation of operations) knowledge.apply(operation);
	return knowledge.result();
}

/**
 * True when the word at the cursor gets the placeholder. An empty range directly after a dot also gets it,
 * because `alias.` alone breaks the statement. Before a word, the placeholder would make that word an alias,
 * so the range stays empty there.
 */
export function isPlaceholderPlaced(source: string, ignore: TextRange | undefined): ignore is TextRange {
	return (
		ignore !== undefined
		&& (ignore.end > ignore.start
			|| (ignore.start > 0 && source[ignore.start - 1] === '.'
				&& !/^[\p{L}_"]/u.test(source.slice(ignore.start, ignore.start + 1))))
	);
}

/** True when the statement text from `start` to `end` gets the placeholder of the range. */
export function isPlaceholderIn(ignore: TextRange, start: number, end: number): boolean {
	return ignore.start <= end && ignore.end >= start;
}

/** The statement text that starts at `start`, with the placeholder in place of the range. */
export function placeholderText(text: string, start: number, ignore: TextRange): string {
	// The spaces keep the placeholder apart from a number or a word next to it.
	return `${text.slice(0, Math.max(0, ignore.start - start))} ${placeholder} ${
		text.slice(Math.min(text.length, ignore.end - start))
	}`;
}

/**
 * Reads what all statements of the text show about the database: the relations with their columns,
 * the functions, the types and the schemas, each with its origin. The definitions and changes are applied in text order.
 * The optional range is the word at the cursor. A name in this range is not read, so that the word being typed
 * does not suggest itself.
 */
export function readDocument(
	dialect: KnowledgeDialect,
	parser: DialectParser,
	source: string,
	ignore?: TextRange,
): DocumentKnowledge {
	const isPlaced = isPlaceholderPlaced(source, ignore);
	const tokens = dialect.tokenize(source).tokens;
	const operationLists: (readonly Operation[])[] = [];
	let isPlaceholderUsed = false;
	for (const range of dialect.splitStatements(tokens, source)) {
		if (range.end <= range.start) continue;
		const start = tokens[range.start].start;
		const end = tokens[range.end - 1].end;
		let text = source.slice(start, end);
		if (isPlaced && !isPlaceholderUsed && isPlaceholderIn(ignore, start, end)) {
			isPlaceholderUsed = true;
			text = placeholderText(text, start, ignore);
		}
		operationLists.push(readStatement(dialect, parser, text));
	}
	return foldKnowledge(operationLists, dialect.names.nameKey);
}
