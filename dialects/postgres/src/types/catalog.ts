import type { QualifiedName } from '../../../../shared/ast/node.ts';
import { searchPathOf } from '../../../../shared/names/index.ts';
import type { TypeName } from '../ast/types/expressions.ts';
import { castText, functionText, operatorText, rangeText, typeText } from '../generated/catalog.ts';
import { nameRules, needsQuotes } from '../names.ts';
import type { TypedFunction, TypedNamespace, TypedRelation, TypedSchema } from './schema.ts';
import { baseOf, CatalogType, type PostgresType } from './type.ts';

const systemSchema = 'pg_catalog';

/** `f` function, `p` procedure, `w` window function, `a` aggregate, `o` ordered-set aggregate, `h` hypothetical-set aggregate. */
export type FunctionLetter = 'f' | 'p' | 'w' | 'a' | 'o' | 'h';

/** One form of a function or an operator. The left argument of a prefix operator is not in `parameters`. */
export interface CallForm {
	readonly kind: FunctionLetter;
	readonly isSystem: boolean;
	readonly returnsSet: boolean;
	readonly isVariadic: boolean;
	/** The number of the last arguments that have a default. */
	readonly defaultCount: number;
	readonly result: CatalogType;
	readonly parameters: readonly CatalogType[];
	/** The names of the arguments, or an empty list. */
	readonly names: readonly string[];
	/** The OUT arguments and the columns of RETURNS TABLE. */
	readonly columns: readonly { readonly name: string; readonly type: CatalogType | null }[];
}

/** The forms of a name. `isComplete` is false when the database can have forms that the description does not give. */
export interface CallForms {
	readonly forms: readonly CallForm[];
	readonly isComplete: boolean;
}

/** The result of the search for a type: a type, a type of which nothing is known, or no type of the database. */
export type TypeLookup = CatalogType | 'unknown' | 'missing';

/** How a value changes its type: `i` in every expression, `a` also in the assignment to a column, `e` only in a written cast. */
export type CastContext = 'i' | 'a' | 'e';

const kindOfLetter: Readonly<Record<string, CatalogType['kind']>> = {
	b: 'base',
	c: 'composite',
	m: 'multirange',
	p: 'pseudo',
	r: 'range',
};

/** The names that SQL and `format_type` write for a type in place of its name in `pg_type`. */
const writtenNames: ReadonlyMap<string, string> = new Map([
	['bit', 'bit'],
	['bit varying', 'varbit'],
	['bool', 'bool'],
	['boolean', 'bool'],
	['char', 'bpchar'],
	['char varying', 'varchar'],
	['character', 'bpchar'],
	['character varying', 'varchar'],
	['dec', 'numeric'],
	['decimal', 'numeric'],
	['double precision', 'float8'],
	['float', 'float8'],
	['int', 'int4'],
	['integer', 'int4'],
	['national char', 'bpchar'],
	['national character', 'bpchar'],
	['national character varying', 'varchar'],
	['nchar', 'bpchar'],
	['bigint', 'int8'],
	['bigserial', 'int8'],
	['real', 'float4'],
	['serial', 'int4'],
	['serial2', 'int2'],
	['serial4', 'int4'],
	['serial8', 'int8'],
	['smallint', 'int2'],
	['smallserial', 'int2'],
	['time with time zone', 'timetz'],
	['time without time zone', 'time'],
	['timestamp with time zone', 'timestamptz'],
	['timestamp without time zone', 'timestamp'],
]);

/** The names of `format_type` for the types of the grammar. */
const formattedNames: Readonly<Record<string, string>> = {
	bit: 'bit',
	bool: 'boolean',
	bpchar: 'character',
	char: '"char"',
	float4: 'real',
	float8: 'double precision',
	int2: 'smallint',
	int4: 'integer',
	int8: 'bigint',
	interval: 'interval',
	numeric: 'numeric',
	time: 'time without time zone',
	timestamp: 'timestamp without time zone',
	timestamptz: 'timestamp with time zone',
	timetz: 'time with time zone',
	varbit: 'bit varying',
	varchar: 'character varying',
};

interface SystemCatalog {
	readonly types: ReadonlyMap<string, CatalogType>;
	/** The context of the cast by `source target`. */
	readonly casts: ReadonlyMap<string, CastContext>;
	readonly functions: ReadonlyMap<string, string>;
	readonly operators: ReadonlyMap<string, string>;
	/** The forms that a lookup has read. The text of the catalog is read by name, because a query uses few names. */
	readonly readFunctions: Map<string, readonly CallForm[]>;
	readonly readOperators: Map<string, readonly CallForm[]>;
}

/** Makes the array type of a type. */
function addArray(type: CatalogType, name = `_${type.name}`): CatalogType {
	const array = new CatalogType(type.schema, name, 'array', 'A');
	array.element = type;
	array.subscriptType = type;
	type.array = array;
	return array;
}

function linesOf(text: string): Map<string, string> {
	return new Map(
		text.split('\n').map((line) => {
			const tab = line.indexOf('\t');
			return [line.slice(0, tab), line.slice(tab + 1)];
		}),
	);
}

function readSystemCatalog(): SystemCatalog {
	const types = new Map<string, CatalogType>();
	const rows = typeText.split('\n').map((line) => line.split(' '));
	for (const [name, category, preferred, letter, array] of rows) {
		const kind = name === '_record' ? 'array' : kindOfLetter[letter];
		const type = new CatalogType(systemSchema, name, kind, category, preferred === 'p');
		types.set(name, type);
		if (array === 'a') types.set(`_${name}`, addArray(type));
	}
	const typeOf = (name: string): CatalogType => types.get(name) as CatalogType;
	for (const [name, , , , , element, subscript] of rows) {
		if (element === '-' || subscript === '-') continue;
		typeOf(name).subscriptType = typeOf(element);
		// `oidvector` and `int2vector` are arrays too, next to `_oid` and `_int2`.
		if (subscript === 'a') typeOf(name).element = typeOf(element);
	}
	typeOf('record').array = typeOf('_record');
	for (const line of rangeText.split('\n')) {
		const [range, subtype, multirange] = line.split(' ').map(typeOf);
		range.subtype = subtype;
		range.multirange = multirange;
		multirange.range = range;
		multirange.subtype = subtype;
	}
	const casts = new Map(
		castText.split('\n').map((line): [string, CastContext] => {
			const [source, target, context] = line.split(' ');
			return [`${source} ${target}`, context as CastContext];
		}),
	);
	return {
		types,
		casts,
		functions: linesOf(functionText),
		operators: linesOf(operatorText),
		readFunctions: new Map(),
		readOperators: new Map(),
	};
}

let loadedCatalog: SystemCatalog | undefined;

/** The system catalog, which the first use reads. */
function systemCatalog(): SystemCatalog {
	return (loadedCatalog ??= readSystemCatalog());
}

/** A type of the system catalog that the rules name. */
export function systemType(name: string): CatalogType {
	const type = systemCatalog().types.get(name);
	if (type === undefined) throw new Error(`The catalog has no type ${name}.`);
	return type;
}

function readFunctionForm(text: string): CallForm {
	const [letters, defaults, result, parameters, names = '-', columns = ''] = text.split(' ');
	return {
		kind: letters[0] as FunctionLetter,
		isSystem: true,
		returnsSet: letters[1] === 's',
		isVariadic: letters[2] === 'v',
		defaultCount: Number(defaults),
		result: systemType(result),
		parameters: parameters === '-' ? [] : parameters.split(',').map(systemType),
		names: names === '-' ? [] : names.split(','),
		columns: columns === '' ? [] : columns.split(',').map((column) => {
			const colon = column.lastIndexOf(':');
			return { name: column.slice(0, colon), type: systemType(column.slice(colon + 1)) };
		}),
	};
}

function operatorForm(parameters: readonly CatalogType[], result: CatalogType, isSystem: boolean): CallForm {
	return {
		kind: 'f',
		isSystem,
		returnsSet: false,
		isVariadic: false,
		defaultCount: 0,
		result,
		parameters,
		names: [],
		columns: [],
	};
}

function readOperatorForm(text: string): CallForm {
	const [left, right, result] = text.split(' ');
	return operatorForm((left === '-' ? [right] : [left, right]).map(systemType), systemType(result), true);
}

function systemForms(
	name: string,
	lines: ReadonlyMap<string, string>,
	read: Map<string, readonly CallForm[]>,
	readForm: (text: string) => CallForm,
): readonly CallForm[] {
	let forms = read.get(name);
	if (forms === undefined) {
		const line = lines.get(name);
		forms = line === undefined ? [] : line.split(';').map(readForm);
		read.set(name, forms);
	}
	return forms;
}

const functionLetters: Readonly<Record<NonNullable<TypedFunction['kind']>, FunctionLetter>> = {
	function: 'f',
	aggregate: 'a',
	window: 'w',
	procedure: 'p',
};

/** One part of a written type name: an identifier with or without quotes. */
const namePart = /"((?:[^"]|"")*)"|([^\s".[\]()]+)/y;

/** Reads a type as SQL writes it into its name and whether it is an array, or null for a text that is no type name. */
export function readTypeText(text: string): { readonly name: QualifiedName; readonly isArray: boolean } | null {
	let rest = text.trim();
	const array = /(?:\s*\[\d*\])+$|\s+array(?:\s*\[\d*\])?$/i.exec(rest);
	if (array !== null) rest = rest.slice(0, array.index);
	// The modifiers can be inside the name: `timestamp(3) with time zone`.
	if (!rest.includes('"')) {
		rest = rest.replace(/\s*\([^)]*\)/, '').replace(/\s+/g, ' ').trim();
		const words = rest.toLowerCase();
		const interval = /^interval\b/.test(words) ? 'interval' : undefined;
		const written = writtenNames.get(words) ?? interval;
		if (written !== undefined) return { name: [systemSchema, written], isArray: array !== null };
	} else {
		rest = rest.replace(/\s*\([^)"]*\)$/, '');
	}
	const name: string[] = [];
	namePart.lastIndex = 0;
	for (let position = 0;;) {
		namePart.lastIndex = position;
		const match = namePart.exec(rest);
		if (match === null) return null;
		name.push(match[1] === undefined ? match[2].toLowerCase() : match[1].replaceAll('""', '"'));
		position = namePart.lastIndex;
		if (position === rest.length) return { name, isArray: array !== null };
		if (rest[position] !== '.') return null;
		position++;
	}
}

/** The types, functions, operators and casts that the statements of one description can use. */
export class Catalog {
	readonly schema: TypedSchema | undefined;
	readonly #namespaces: ReadonlyMap<string, TypedNamespace>;
	/** The schemas that a name without a schema searches, with `pg_catalog` first. */
	readonly #searched: readonly string[];
	/** The types of the description by schema and name. `unknown` is a type that the description only names. */
	readonly #types = new Map<string, CatalogType | 'unknown'>();
	readonly #rowTypes = new Map<TypedRelation, CatalogType>();
	/** The casts of the description by source and target. */
	readonly #casts = new Map<CatalogType, Map<CatalogType, CastContext>>();

	constructor(schema: TypedSchema | undefined) {
		this.schema = schema;
		this.#namespaces = new Map((schema?.schemas ?? []).map((namespace) => [namespace.name, namespace]));
		const path = searchPathOf(nameRules, schema);
		this.#searched = path.includes(systemSchema) ? path : [systemSchema, ...path];
		this.#readTypes();
		for (const { source, target, context } of schema?.casts ?? []) {
			const [from, to] = [this.typeOfText(source), this.typeOfText(target)];
			if (from === null || to === null) continue;
			const targets = this.#casts.get(from) ?? new Map<CatalogType, CastContext>();
			targets.set(to, context === 'implicit' ? 'i' : context === 'assignment' ? 'a' : 'e');
			this.#casts.set(from, targets);
		}
	}

	#key(schema: string, name: string): string {
		return JSON.stringify([schema, name]);
	}

	#addType(type: CatalogType): void {
		this.#types.set(this.#key(type.schema, type.name), type);
		const array = addArray(type);
		this.#types.set(this.#key(array.schema, array.name), array);
	}

	/** Two passes, because a domain or a field can have a type that comes later. */
	#readTypes(): void {
		for (const namespace of this.#namespaces.values()) {
			for (const name of namespace.types ?? []) this.#types.set(this.#key(namespace.name, name), 'unknown');
			for (const relation of namespace.relations) {
				if (relation.kind === 'sequence') continue;
				const type = new CatalogType(namespace.name, relation.name, 'composite', 'C');
				type.isRowType = true;
				this.#rowTypes.set(relation, type);
				this.#addType(type);
			}
			for (const definition of namespace.typeDefinitions ?? []) {
				const { kind, name } = definition;
				const type = new CatalogType(
					namespace.name,
					name,
					kind,
					kind === 'enum' ? 'E' : kind === 'composite' ? 'C' : 'U',
				);
				if (kind === 'enum') type.labels = definition.labels;
				if (kind === 'domain') type.isNotNull = definition.isNotNull === true;
				this.#addType(type);
			}
		}
		for (const [relation, type] of this.#rowTypes) {
			type.fields = relation.isPartial === true || relation.isColumnOrderKnown === false
				? null
				: relation.columns.map((column) => ({ name: column.name, type: this.typeOfText(column.type) }));
		}
		for (const namespace of this.#namespaces.values()) {
			for (const definition of namespace.typeDefinitions ?? []) {
				const key = this.#key(namespace.name, definition.name);
				const type = this.#types.get(key) as CatalogType;
				if (definition.kind === 'composite') {
					type.fields = definition.fields.map((field) => ({ name: field.name, type: this.typeOfText(field.type) }));
				} else if (definition.kind === 'domain') {
					const base = this.typeOfText(definition.type);
					// Nothing can be checked for a domain over a type that is not known, or over itself.
					if (base === null || baseOf(base) === type) this.#types.set(key, 'unknown');
					else type.baseType = base;
				}
			}
		}
	}

	/** The row type of a relation of the description. */
	rowTypeOf(relation: TypedRelation): CatalogType | null {
		return this.#rowTypes.get(relation) ?? null;
	}

	#typeIn(schema: string, name: string): CatalogType | 'unknown' | undefined {
		return this.#types.get(this.#key(schema, name))
			?? (schema === systemSchema ? systemCatalog().types.get(name) : undefined);
	}

	/** True when the description proves that no schema of the search has more items of the list than it gives. */
	#isCovered(name: QualifiedName, list: 'functions' | 'operators' | 'typeDefinitions'): boolean {
		if (this.schema === undefined || this.schema.isSearchPathKnown === false) return false;
		const schemas = name.length > 1 ? [name[name.length - 2]] : this.#searched;
		return schemas.every((schema) => {
			const namespace = this.#namespaces.get(schema);
			if (namespace === undefined) return schema === systemSchema;
			return namespace[list] !== undefined && namespace.hasUnlistedObjects !== true;
		});
	}

	#schemasOf(name: QualifiedName): readonly string[] {
		return name.length > 1 ? [name[name.length - 2]] : this.#searched;
	}

	typeNamed(name: QualifiedName): TypeLookup {
		if (name.length > 2) return 'unknown';
		for (const schema of this.#schemasOf(name)) {
			const type = this.#typeIn(schema, name[name.length - 1]);
			if (type !== undefined) return type;
		}
		return this.#isCovered(name, 'typeDefinitions') ? 'missing' : 'unknown';
	}

	/** The type of a type name of the AST. */
	typeOfName(node: TypeName): TypeLookup {
		if (node.isColumnTypeReference) return 'unknown';
		const type = this.typeNamed(node.name);
		if (typeof type === 'string' || node.arrayBounds.length === 0) return type;
		return type.array ?? 'missing';
	}

	/** The type of a text of the description, or null when it is not known. */
	typeOfText(text: string | undefined): CatalogType | null {
		const read = text === undefined ? null : readTypeText(text);
		if (read === null) return null;
		const type = this.typeNamed(read.name);
		// `unknown` is the type of a literal and not of a column, so in a description it says that the type is not known.
		if (typeof type === 'string' || type.name === 'unknown') return null;
		return read.isArray ? type.array : type;
	}

	/** The name of a type in a message, as `format_type` gives it. */
	format(type: PostgresType): string {
		if (type.kind === 'array' && type.element !== null) return `${this.format(type.element)}[]`;
		if (type.schema === systemSchema) return formattedNames[type.name] ?? quoted(type.name);
		const found = this.typeNamed([type.name]);
		return found === type ? quoted(type.name) : `${quoted(type.schema)}.${quoted(type.name)}`;
	}

	/** The forms of a function in the order of the search path. */
	functionsNamed(name: QualifiedName): CallForms {
		return this.#formsNamed(name, 'functions', (schema, last) => {
			const system = systemCatalog();
			const forms = schema === systemSchema
				? [...systemForms(last, system.functions, system.readFunctions, readFunctionForm)]
				: [];
			let isComplete = true;
			for (const item of this.#namespaces.get(schema)?.functions ?? []) {
				if (item.name !== last) continue;
				const form = this.#functionForm(item);
				if (form === null) isComplete = false;
				else forms.push(form);
			}
			return { forms, isComplete };
		});
	}

	operatorsNamed(name: QualifiedName): CallForms {
		return this.#formsNamed(name, 'operators', (schema, last) => {
			const system = systemCatalog();
			const forms = schema === systemSchema
				? [...systemForms(last, system.operators, system.readOperators, readOperatorForm)]
				: [];
			let isComplete = true;
			for (const item of this.#namespaces.get(schema)?.operators ?? []) {
				if (item.name !== last) continue;
				const types = [...(item.left === undefined ? [] : [item.left]), item.right, item.returns].map((text) =>
					this.typeOfText(text)
				);
				if (types.includes(null)) isComplete = false;
				else {
					const known = types as CatalogType[];
					forms.push(operatorForm(known.slice(0, -1), known[known.length - 1], false));
				}
			}
			return { forms, isComplete };
		});
	}

	#formsNamed(
		name: QualifiedName,
		list: 'functions' | 'operators',
		read: (schema: string, last: string) => CallForms,
	): CallForms {
		if (name.length > 2) return { forms: [], isComplete: false };
		const found = this.#schemasOf(name).map((schema) => read(schema, name[name.length - 1]));
		const forms: CallForm[] = [];
		const seen = new Set<string>();
		for (const form of found.flatMap((item) => item.forms)) {
			// A form hides the forms with the same arguments in the later schemas.
			const key = form.parameters.map((type) => this.#key(type.schema, type.name)).join();
			if (!form.isSystem && seen.has(key)) continue;
			seen.add(key);
			forms.push(form);
		}
		return { forms, isComplete: found.every((item) => item.isComplete) && this.#isCovered(name, list) };
	}

	#functionForm(item: TypedFunction): CallForm | null {
		if (item.arguments === undefined || item.returns === undefined) return null;
		const parameters = item.arguments.map((argument) => this.typeOfText(argument.type));
		const result = this.typeOfText(item.returns);
		if (result === null || parameters.includes(null)) return null;
		return {
			kind: functionLetters[item.kind ?? 'function'],
			isSystem: false,
			returnsSet: item.returnsSet === true,
			isVariadic: item.arguments.at(-1)?.isVariadic === true,
			defaultCount: item.arguments.filter((argument) => argument.hasDefault === true).length,
			result,
			parameters: parameters as CatalogType[],
			names: item.arguments.map((argument) => argument.name ?? ''),
			columns: (item.columns ?? []).map((column, index) => ({
				name: column.name === '' ? `column${index + 1}` : column.name,
				type: this.typeOfText(column.type),
			})),
		};
	}

	/**
	 * True when Postgres converts `source` to `target` in the context, a port of `find_coercion_pathway`. Neither type is a
	 * pseudo type.
	 */
	canCast(source: CatalogType, target: CatalogType, context: CastContext): boolean {
		const from = baseOf(source);
		const to = baseOf(target);
		if (from === to) return true;
		const cast = from.schema === systemSchema && to.schema === systemSchema
			? systemCatalog().casts.get(`${from.name} ${to.name}`)
			: this.#casts.get(from)?.get(to);
		if (cast !== undefined) return cast === 'i' || context === 'e' || cast === context;
		// No array converts to `oidvector` or `int2vector`, which have elements too, because they would take the calls of others.
		if (from.element !== null && to.element !== null && to.kind === 'array') {
			return this.canCast(from.element, to.element, context);
		}
		// The row of a table converts to the row of the table that it inherits from, or to the type that it is of. The
		// description does not say which these are.
		if (from.isRowType && to.kind === 'composite') return true;
		return (context !== 'i' && to.category === 'S') || (context === 'e' && from.category === 'S');
	}
}

/** A name as SQL writes it, with quotes where it needs them. */
export function quoted(name: string): string {
	return needsQuotes(name) ? `"${name.replaceAll('"', '""')}"` : name;
}

/** The text of a type of `pg_catalog`, or null when Postgres has no such type. */
export function writeSystemType(name: string): string | null {
	return systemCatalog().types.has(name) ? formattedNames[name] ?? quoted(name) : null;
}

/** The text of a type for a description. The name has its schema when a search of `public` does not find it. */
export function writeType(type: PostgresType): string {
	if (type.kind === 'array' && type.element !== null) return `${writeType(type.element)}[]`;
	if (type.schema === systemSchema) return formattedNames[type.name] ?? quoted(type.name);
	return type.schema === 'public' ? quoted(type.name) : `${quoted(type.schema)}.${quoted(type.name)}`;
}
