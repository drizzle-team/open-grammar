import type { QualifiedName } from '../../../../shared/ast/node.ts';
import type { ColumnDefinition, FunctionParameter, TypeName } from '../ast/types/index.ts';
import type { Statement } from '../ast/types/statement.ts';
import { analyzeTypes } from './analysis.ts';
import { quoted, readTypeText, writeSystemType, writeType } from './catalog.ts';
import type {
	TypedCast,
	TypedColumn,
	TypeDefinition,
	TypedFunction,
	TypedNamespace,
	TypedOperator,
	TypedRelation,
	TypedSchema,
} from './schema.ts';

interface MutableColumn {
	name: string;
	type?: string;
	isNotNull: boolean;
	/** True when the database gives a value for a column that an INSERT leaves out. */
	hasDefault: boolean;
	isGenerated: boolean;
	isPrimaryKey: boolean;
}

interface MutableRelation {
	readonly kind: TypedRelation['kind'];
	columns: MutableColumn[];
	/** True when the statements do not give all columns. */
	isPartial: boolean;
	/** True when a trigger or a rule can change the row of an INSERT. */
	hasInsertHook: boolean;
	/** The constraints that make columns NOT NULL or the primary key, by name. */
	readonly constraints: Map<string, { readonly isPrimaryKey: boolean; readonly columns: readonly string[] }>;
}

type MutableDefinition =
	| { readonly kind: 'enum'; labels: string[] }
	| { readonly kind: 'domain'; type: string; isNotNull: boolean; hasDefault: boolean }
	| { readonly kind: 'composite'; fields: { name: string; type: string }[] };

interface MutableNamespace {
	readonly relations: Map<string, MutableRelation>;
	readonly definitions: Map<string, MutableDefinition>;
	/** The types without a definition, such as a base type or a range type. */
	readonly types: Set<string>;
	functions: TypedFunction[];
	operators: TypedOperator[];
	isPartial: boolean;
	hasUnlistedObjects: boolean;
}

/** The type names that are an integer with a sequence as its default. */
const serialTypes: Readonly<Record<string, string>> = {
	bigserial: 'bigint',
	serial: 'integer',
	serial2: 'smallint',
	serial4: 'integer',
	serial8: 'bigint',
	smallserial: 'smallint',
};

/** The relation kinds of the object types of DROP, ALTER and COMMENT. */
const relationObjects: ReadonlySet<string> = new Set([
	'foreignTable',
	'materializedView',
	'sequence',
	'table',
	'view',
]);

const functionObjects: ReadonlySet<string> = new Set(['aggregate', 'function', 'procedure', 'routine']);

function lastOf(name: QualifiedName): string {
	return name[name.length - 1];
}

class Description {
	readonly #namespaces = new Map<string, MutableNamespace>([['public', this.#emptyNamespace()]]);
	readonly #casts: TypedCast[] = [];
	/** The search path of the statements that come next. */
	#searchPath: readonly string[] = ['public'];
	/** The description of the statements so far, for the queries of views. */
	#snapshot: TypedSchema | null = null;

	#emptyNamespace(): MutableNamespace {
		return {
			relations: new Map(),
			definitions: new Map(),
			types: new Set(),
			functions: [],
			operators: [],
			isPartial: false,
			hasUnlistedObjects: false,
		};
	}

	#namespace(name: string): MutableNamespace {
		let namespace = this.#namespaces.get(name);
		if (namespace === undefined) this.#namespaces.set(name, namespace = this.#emptyNamespace());
		return namespace;
	}

	/** The schema that a new object goes into. */
	#targetOf(name: QualifiedName): string {
		return name.length > 1 ? name[name.length - 2] : (this.#searchPath[0] ?? 'public');
	}

	/** The schema with the object, or null when no statement created it. */
	#find(name: QualifiedName, has: (namespace: MutableNamespace, last: string) => boolean): string | null {
		const schemas = name.length > 1 ? [name[name.length - 2]] : this.#searchPath;
		return schemas.find((schema) => {
			const namespace = this.#namespaces.get(schema);
			return namespace !== undefined && has(namespace, lastOf(name));
		}) ?? null;
	}

	#relation(name: QualifiedName): MutableRelation | null {
		const schema = this.#find(name, (namespace, last) => namespace.relations.has(last));
		return schema === null ? null : (this.#namespace(schema).relations.get(lastOf(name)) as MutableRelation);
	}

	#definition(name: QualifiedName): MutableDefinition | null {
		const schema = this.#find(name, (namespace, last) => namespace.definitions.has(last));
		return schema === null ? null : (this.#namespace(schema).definitions.get(lastOf(name)) as MutableDefinition);
	}

	/** The text of a type. The name has its schema when a search of `public` does not find it. */
	#typeText(type: TypeName): string | undefined {
		if (type.isColumnTypeReference) return undefined;
		const name = lastOf(type.name);
		const schema = this.#find(
			type.name,
			(namespace, last) =>
				namespace.definitions.has(last) || namespace.relations.has(last) || namespace.types.has(last),
		);
		const isSystem = type.name.length > 1 ? type.name[type.name.length - 2] === 'pg_catalog' : schema === null;
		const written = (isSystem ? writeSystemType(name) : null)
			?? [...(schema === null ? type.name.slice(0, -1) : schema === 'public' ? [] : [schema]), name].map(quoted).join(
				'.',
			);
		return type.arrayBounds.length === 0 ? written : `${written}[]`;
	}

	#column(node: ColumnDefinition): MutableColumn {
		const typeName = node.type?.kind === 'typeName' ? node.type : null;
		const last = typeName === null ? '' : lastOf(typeName.name);
		const serial = Object.hasOwn(serialTypes, last) ? serialTypes[last] : undefined;
		const type = serial ?? (typeName === null ? undefined : this.#typeText(typeName));
		const domain = typeName === null ? null : this.#definition(typeName.name);
		const isDefaulted = serial !== undefined || node.default !== null || node.identity !== null
			|| node.generated !== null
			|| (domain?.kind === 'domain' && domain.hasDefault);
		return {
			name: node.name,
			...(type === undefined ? {} : { type }),
			isNotNull: node.notNull !== null || node.primaryKey !== null || node.identity !== null || serial !== undefined,
			hasDefault: isDefaulted,
			isGenerated: node.generated !== null || node.identity?.generation === 'always',
			isPrimaryKey: node.primaryKey !== null,
		};
	}

	/** Adds the sequence that a serial or an identity column makes. */
	#addSequence(schema: string, table: string, column: string): void {
		const { relations } = this.#namespace(schema);
		const name = `${table}_${column}_seq`;
		if (relations.has(name)) return;
		relations.set(name, {
			kind: 'sequence',
			columns: [],
			isPartial: false,
			hasInsertHook: false,
			constraints: new Map(),
		});
	}

	#hasSequence(node: ColumnDefinition): boolean {
		return node.identity !== null
			|| (node.type?.kind === 'typeName' && Object.hasOwn(serialTypes, lastOf(node.type.name)));
	}

	/** Adds a column, or changes the column with the name as INHERITS and PARTITION OF do. */
	#addColumn(relation: MutableRelation, column: MutableColumn): void {
		const existing = relation.columns.find((item) => item.name === column.name);
		if (existing === undefined) {
			relation.columns.push(column);
			return;
		}
		existing.type ??= column.type;
		existing.isNotNull ||= column.isNotNull;
		existing.hasDefault ||= column.hasDefault;
		existing.isGenerated ||= column.isGenerated;
		existing.isPrimaryKey ||= column.isPrimaryKey;
	}

	#addConstraint(
		relation: MutableRelation,
		table: string,
		constraint: Extract<Statement, { kind: 'createTable' }>['constraints'][number],
	): void {
		const isPrimaryKey = constraint.kind === 'primaryKeyConstraint';
		if (!isPrimaryKey && constraint.kind !== 'notNullConstraint') return;
		const columns = isPrimaryKey ? constraint.columns : [constraint.column];
		// The columns of PRIMARY KEY USING INDEX are not in the statement.
		for (const column of relation.columns) {
			if (!columns.includes(column.name)) continue;
			column.isNotNull = true;
			if (isPrimaryKey) column.isPrimaryKey = true;
		}
		const name = constraint.name ?? (isPrimaryKey ? `${table}_pkey` : `${table}_${columns[0]}_not_null`);
		relation.constraints.set(name, { isPrimaryKey, columns });
	}

	#createTable(node: Extract<Statement, { kind: 'createTable' | 'createForeignTable' }>): void {
		const schema = this.#targetOf(node.name);
		const table = lastOf(node.name);
		const { relations } = this.#namespace(schema);
		if (relations.has(table)) return;
		const relation: MutableRelation = {
			kind: node.kind === 'createTable' ? 'table' : 'foreign table',
			columns: [],
			isPartial: false,
			hasInsertHook: false,
			constraints: new Map(),
		};
		for (const parent of [...node.inherits, ...(node.partitionOf === null ? [] : [node.partitionOf])]) {
			const source = this.#relation(parent);
			if (source === null || source.isPartial) relation.isPartial = true;
			const isPartition = node.partitionOf !== null;
			for (const column of source?.columns ?? []) {
				this.#addColumn(relation, { ...column, isPrimaryKey: isPartition && column.isPrimaryKey });
			}
		}
		if (node.kind === 'createTable' && node.ofType !== null) {
			const type = this.#definition(node.ofType);
			if (type?.kind !== 'composite') relation.isPartial = true;
			else {
				for (const field of type.fields) {
					this.#addColumn(relation, {
						...field,
						isNotNull: false,
						hasDefault: false,
						isGenerated: false,
						isPrimaryKey: false,
					});
				}
			}
		}
		// LIKE puts its columns at its place in the list.
		for (const item of [...node.columns, ...node.likes].sort((left, right) => left.start - right.start)) {
			if (item.kind === 'columnDefinition') {
				this.#addColumn(relation, this.#column(item));
				if (this.#hasSequence(item)) this.#addSequence(schema, table, item.name);
				if (item.primaryKey !== null) {
					relation.constraints.set(item.primaryKey.name ?? `${table}_pkey`, {
						isPrimaryKey: true,
						columns: [item.name],
					});
				}
				if (item.notNull !== null) {
					const name = item.notNull.name ?? `${table}_${item.name}_not_null`;
					relation.constraints.set(name, { isPrimaryKey: false, columns: [item.name] });
				}
				continue;
			}
			const source = this.#relation(item.table);
			if (source === null || source.isPartial) relation.isPartial = true;
			const isIncluded = (option: (typeof item.including)[number]): boolean => item.including.includes(option);
			for (const column of source?.columns ?? []) {
				const isGenerated = column.isGenerated && (isIncluded('generated') || isIncluded('identity'));
				this.#addColumn(relation, {
					...column,
					isGenerated,
					hasDefault: isGenerated || (column.hasDefault && (isIncluded('defaults') || isIncluded('identity'))),
					isPrimaryKey: column.isPrimaryKey && isIncluded('indexes'),
				});
			}
		}
		for (const constraint of node.constraints) this.#addConstraint(relation, table, constraint);
		relations.set(table, relation);
	}

	/** A view or a table with the columns of a query. */
	#createFromQuery(node: Statement, name: QualifiedName, kind: TypedRelation['kind'], names: readonly string[]): void {
		const { relations } = this.#namespace(this.#targetOf(name));
		const isReplaced = node.kind === 'createView' && node.hasOrReplace;
		if (relations.has(lastOf(name)) && !isReplaced) return;
		const { columns, isComplete } = analyzeTypes(node, { schema: this.#current() });
		relations.set(lastOf(name), {
			kind,
			columns: columns.map((column, index) => ({
				name: names[index] ?? column.name,
				...(column.type === null ? {} : { type: writeType(column.type) }),
				// Nothing keeps NULL out of a new table.
				isNotNull: kind !== 'table' && !column.isNullable,
				hasDefault: false,
				isGenerated: false,
				isPrimaryKey: false,
			})),
			isPartial: !isComplete,
			hasInsertHook: false,
			constraints: new Map(),
		});
	}

	#alterTable(node: Extract<Statement, { kind: 'alterTable' }>): void {
		const relation = this.#relation(node.name);
		if (relation === null) return;
		const table = lastOf(node.name);
		const schema = this.#find(node.name, (namespace, last) => namespace.relations.has(last)) as string;
		const columnOf = (name: string): MutableColumn | undefined => relation.columns.find((item) => item.name === name);
		const change = (name: string, fields: Partial<MutableColumn>): void => {
			const column = columnOf(name);
			if (column !== undefined) Object.assign(column, fields);
		};
		for (const action of node.actions) {
			switch (action.kind) {
				case 'addColumn':
					if (columnOf(action.column.name) !== undefined) break;
					relation.columns.push(this.#column(action.column));
					if (this.#hasSequence(action.column)) this.#addSequence(schema, table, action.column.name);
					if (action.column.primaryKey !== null) {
						relation.constraints.set(action.column.primaryKey.name ?? `${table}_pkey`, {
							isPrimaryKey: true,
							columns: [action.column.name],
						});
					}
					break;
				case 'dropColumn':
					relation.columns = relation.columns.filter((item) => item.name !== action.column);
					break;
				case 'alterColumnType': {
					const column = columnOf(action.column);
					if (column === undefined) break;
					delete column.type;
					const type = this.#typeText(action.type);
					if (type !== undefined) column.type = type;
					break;
				}
				case 'alterColumnDefault':
					change(action.column, { hasDefault: action.expression !== null });
					break;
				case 'alterColumnNotNull':
					change(action.column, { isNotNull: action.isNotNull });
					break;
				case 'addIdentity':
					change(action.column, { hasDefault: true, isNotNull: true, isGenerated: action.generation === 'always' });
					this.#addSequence(schema, table, action.column);
					break;
				case 'setIdentity':
					if (action.generation !== null) change(action.column, { isGenerated: action.generation === 'always' });
					break;
				case 'dropIdentity':
				case 'dropExpression':
					change(action.column, { hasDefault: false, isGenerated: false });
					break;
				case 'addConstraint':
					this.#addConstraint(relation, table, action.constraint);
					break;
				case 'dropConstraint': {
					const constraint = relation.constraints.get(action.name);
					if (constraint === undefined) break;
					relation.constraints.delete(action.name);
					// The columns of a dropped primary key stay NOT NULL.
					for (const name of constraint.columns) {
						change(name, constraint.isPrimaryKey ? { isPrimaryKey: false } : { isNotNull: false });
					}
					break;
				}
			}
		}
	}

	#createFunction(node: Extract<Statement, { kind: 'createFunction' }>): void {
		const isOutput = (parameter: FunctionParameter): boolean =>
			['out', 'inOut', 'table'].includes(parameter.mode ?? 'in');
		const isInput = (parameter: FunctionParameter): boolean => !['out', 'table'].includes(parameter.mode ?? 'in');
		const returnsTable = node.returns?.kind === 'returnsTable' ? node.returns : null;
		const outputs = [...node.parameters.filter(isOutput), ...(returnsTable?.columns ?? [])];
		const typeOf = (parameter: FunctionParameter): string => this.#typeText(parameter.type) ?? 'unknown';
		const single = node.returns?.kind === 'typeName' ? node.returns : null;
		const returns = outputs.length > 1
			? 'record'
			: outputs.length === 1
			? typeOf(outputs[0])
			: single === null
			? 'void'
			: this.#typeText(single);
		const inputs = node.parameters.filter(isInput);
		this.#addFunction(node.name, {
			name: lastOf(node.name),
			kind: node.isProcedure ? 'procedure' : node.isWindow ? 'window' : 'function',
			...(returns === undefined ? {} : { returns }),
			returnsSet: returnsTable !== null || single?.isSetOf === true,
			arguments: inputs.map((parameter) => ({
				...(parameter.name === null ? {} : { name: parameter.name }),
				type: typeOf(parameter),
				hasDefault: parameter.defaultValue !== null,
				isVariadic: parameter.mode === 'variadic',
			})),
			columns: outputs.map((parameter) => ({ name: parameter.name ?? '', type: typeOf(parameter) })),
		});
	}

	#addFunction(name: QualifiedName, item: TypedFunction): void {
		const namespace = this.#namespace(this.#targetOf(name));
		const signature = JSON.stringify(item.arguments?.map((argument) => argument.type));
		namespace.functions = namespace.functions.filter((other) =>
			other.name !== item.name || JSON.stringify(other.arguments?.map((argument) => argument.type)) !== signature
		);
		namespace.functions.push(item);
	}

	/** The functions of the signature. A signature without parentheses means the function with the name. */
	#matchingFunctions(
		name: QualifiedName,
		parameters: readonly FunctionParameter[] | null,
	): { readonly namespace: MutableNamespace; readonly functions: readonly TypedFunction[] } | null {
		const schema = this.#find(name, (namespace, last) => namespace.functions.some((item) => item.name === last));
		if (schema === null) return null;
		const namespace = this.#namespace(schema);
		const types = parameters === null
			? null
			: parameters.filter((item) => item.mode !== 'out').map((item) => this.#typeText(item.type));
		const functions = namespace.functions.filter((item) =>
			item.name === lastOf(name)
			&& (types === null || item.arguments === undefined
				|| JSON.stringify(item.arguments.map((argument) => argument.type)) === JSON.stringify(types))
		);
		return { namespace, functions };
	}

	#dropFunctions(name: QualifiedName, parameters: readonly FunctionParameter[] | null): void {
		const found = this.#matchingFunctions(name, parameters);
		if (found === null) return;
		found.namespace.functions = found.namespace.functions.filter((item) => !found.functions.includes(item));
	}

	#createOperator(node: Extract<Statement, { kind: 'createOperator' }>): void {
		const option = (...names: string[]): TypeName | null => {
			const value = node.options.find((item) => names.includes(item.name))?.value;
			return value?.kind === 'typeName' ? value : null;
		};
		const [left, right] = [option('leftarg'), option('rightarg')];
		const implementation = option('function', 'procedure');
		const namespace = this.#namespace(this.#targetOf(node.name));
		const types = [left, right].filter((type) => type !== null).map((type) => this.#typeText(type));
		const returns = implementation === null
			? undefined
			: this.#matchingFunctions(implementation.name, null)?.functions.find((item) =>
				JSON.stringify(item.arguments?.map((argument) => argument.type)) === JSON.stringify(types)
			)?.returns;
		const rightType = right === null ? undefined : this.#typeText(right);
		const leftType = left === null ? undefined : this.#typeText(left);
		if (returns === undefined || rightType === undefined || (left !== null && leftType === undefined)) {
			namespace.hasUnlistedObjects = true;
			return;
		}
		namespace.operators.push({
			name: lastOf(node.name),
			...(leftType === undefined ? {} : { left: leftType }),
			right: rightType,
			returns,
		});
	}

	/** Changes the name of a type in the texts that use it. */
	#renameType(schema: string, name: string, newSchema: string, newName: string): void {
		const change = (text: string | undefined): string | undefined => {
			const read = text === undefined ? null : readTypeText(text);
			if (read === null || lastOf(read.name) !== name) return text;
			if ((read.name.length > 1 ? read.name[read.name.length - 2] : 'public') !== schema) return text;
			const written = [...(newSchema === 'public' ? [] : [newSchema]), newName].map(quoted).join('.');
			return read.isArray ? `${written}[]` : written;
		};
		const changeItem = <Item extends { readonly type?: string }>(item: Item): Item =>
			item.type === undefined ? item : { ...item, type: change(item.type) };
		for (const namespace of this.#namespaces.values()) {
			for (const relation of namespace.relations.values()) relation.columns = relation.columns.map(changeItem);
			for (const definition of namespace.definitions.values()) {
				if (definition.kind === 'domain') definition.type = change(definition.type) as string;
				if (definition.kind === 'composite') definition.fields = definition.fields.map(changeItem);
			}
			namespace.functions = namespace.functions.map((item) => {
				const returns = change(item.returns);
				return {
					...item,
					...(returns === undefined ? {} : { returns }),
					...(item.arguments === undefined ? {} : { arguments: item.arguments.map(changeItem) }),
					...(item.columns === undefined ? {} : { columns: item.columns.map(changeItem) }),
				};
			});
		}
	}

	/** Moves a relation or a type to another name. */
	#move(name: QualifiedName, newSchema: string | null, newName: string | null): void {
		const last = lastOf(name);
		const has = (namespace: MutableNamespace, item: string): boolean =>
			namespace.relations.has(item) || namespace.definitions.has(item) || namespace.types.has(item);
		const schema = this.#find(name, has);
		if (schema === null) return;
		const from = this.#namespace(schema);
		const to = this.#namespace(newSchema ?? schema);
		const target = newName ?? last;
		const relation = from.relations.get(last);
		const definition = from.definitions.get(last);
		if (relation !== undefined) {
			from.relations.delete(last);
			to.relations.set(target, relation);
		} else if (definition !== undefined) {
			from.definitions.delete(last);
			to.definitions.set(target, definition);
		} else {
			from.types.delete(last);
			to.types.add(target);
		}
		this.#renameType(schema, last, newSchema ?? schema, target);
	}

	#rename(node: Extract<Statement, { kind: 'rename' }>): void {
		const { object, objectType, newName } = node;
		if (objectType === 'schema' && object.kind === 'objectName') {
			const [name] = object.name;
			const namespace = this.#namespaces.get(name);
			if (namespace === undefined) return;
			for (const item of [...namespace.relations.keys(), ...namespace.definitions.keys(), ...namespace.types]) {
				this.#renameType(name, item, newName, item);
			}
			this.#namespaces.delete(name);
			this.#namespaces.set(newName, namespace);
		} else if ((objectType === 'column' || objectType === 'attribute') && object.kind === 'objectMember') {
			const { name } = object.relation;
			const column = this.#relation(name)?.columns.find((item) => item.name === object.name);
			if (column !== undefined) column.name = newName;
			const definition = this.#definition(name);
			const field = definition?.kind === 'composite'
				? definition.fields.find((item) => item.name === object.name)
				: undefined;
			if (field !== undefined) field.name = newName;
		} else if (functionObjects.has(objectType) && object.kind === 'functionSignature') {
			const found = this.#matchingFunctions(object.name, object.parameters);
			if (found === null) return;
			found.namespace.functions = found.namespace.functions.map((item) =>
				found.functions.includes(item) ? { ...item, name: newName } : item
			);
		} else if (relationObjects.has(objectType) || objectType === 'type' || objectType === 'domain') {
			if ('name' in object && Array.isArray(object.name)) this.#move(object.name, null, newName);
		}
	}

	#drop(node: Extract<Statement, { kind: 'drop' }>): void {
		for (const object of node.objects) {
			if (!('name' in object) || !Array.isArray(object.name)) continue;
			const name: QualifiedName = object.name;
			const last = lastOf(name);
			if (node.objectType === 'schema') this.#namespaces.delete(last);
			else if (relationObjects.has(node.objectType)) {
				const schema = this.#find(name, (namespace) => namespace.relations.has(last));
				if (schema !== null) this.#namespace(schema).relations.delete(last);
			} else if (node.objectType === 'type' || node.objectType === 'domain') {
				const schema = this.#find(name, (namespace) => namespace.definitions.has(last) || namespace.types.has(last));
				if (schema === null) continue;
				this.#namespace(schema).definitions.delete(last);
				this.#namespace(schema).types.delete(last);
			}
		}
	}

	/** A type of which only the name is known. */
	#addPlainType(name: QualifiedName, isRange: boolean): void {
		const { types } = this.#namespace(this.#targetOf(name));
		const last = lastOf(name);
		types.add(last);
		if (isRange) types.add(last.includes('range') ? last.replace('range', 'multirange') : `${last}_multirange`);
	}

	#alterComposite(node: Extract<Statement, { kind: 'alterCompositeType' }>): void {
		const definition = this.#definition(node.name);
		if (definition?.kind !== 'composite') return;
		for (const action of node.actions) {
			if (action.kind === 'addAttribute') {
				const { name, type } = action.attribute;
				definition.fields.push({ name, type: this.#typeText(type) ?? 'unknown' });
			} else if (action.kind === 'dropAttribute') {
				definition.fields = definition.fields.filter((field) => field.name !== action.name);
			} else {
				const field = definition.fields.find((item) => item.name === action.name);
				if (field !== undefined) field.type = this.#typeText(action.type) ?? 'unknown';
			}
		}
	}

	#alterDomain(node: Extract<Statement, { kind: 'alterDomain' }>): void {
		const definition = this.#definition(node.name);
		if (definition?.kind !== 'domain') return;
		const { action } = node;
		if (action.kind === 'domainSetNotNull') definition.isNotNull = true;
		else if (action.kind === 'domainDropNotNull') definition.isNotNull = false;
		else if (action.kind === 'domainSetDefault') definition.hasDefault = true;
		else if (action.kind === 'domainDropDefault') definition.hasDefault = false;
		else if (action.kind === 'domainAddConstraint' && action.constraint.kind === 'columnNotNull') {
			definition.isNotNull = true;
		}
	}

	#createSchema(node: Extract<Statement, { kind: 'createSchema' }>): void {
		const name = node.name ?? node.authorization?.name ?? null;
		if (name === null) return;
		this.#namespace(name);
		const outer = this.#searchPath;
		this.#searchPath = [name, ...outer];
		for (const element of node.elements) this.read(element);
		this.#searchPath = outer;
	}

	/** Reads the effect of one statement. */
	read(node: Statement): void {
		switch (node.kind) {
			case 'createTable':
			case 'createForeignTable':
				this.#createTable(node);
				break;
			case 'createView':
				this.#createFromQuery(node, node.name, 'view', node.columns);
				break;
			case 'createMaterializedView':
				this.#createFromQuery(node, node.name, 'materialized view', node.columns);
				break;
			case 'createTableAs':
				this.#createFromQuery(node, node.name, 'table', node.columns);
				break;
			case 'select':
				if (node.into !== null) this.#createFromQuery(node, node.into.table, 'table', []);
				break;
			case 'createSequence':
				this.#namespace(this.#targetOf(node.name)).relations.set(lastOf(node.name), {
					kind: 'sequence',
					columns: [],
					isPartial: false,
					hasInsertHook: false,
					constraints: new Map(),
				});
				break;
			case 'alterTable':
				this.#alterTable(node);
				break;
			case 'createEnumType':
				this.#namespace(this.#targetOf(node.name)).definitions.set(lastOf(node.name), {
					kind: 'enum',
					labels: [...node.labels],
				});
				break;
			case 'alterEnumAddValue': {
				const definition = this.#definition(node.name);
				if (definition?.kind !== 'enum' || definition.labels.includes(node.label)) break;
				const neighbor = node.neighbor === null ? -1 : definition.labels.indexOf(node.neighbor);
				const place = neighbor < 0 ? definition.labels.length : neighbor + (node.position === 'after' ? 1 : 0);
				definition.labels.splice(place, 0, node.label);
				break;
			}
			case 'alterEnumRenameValue': {
				const definition = this.#definition(node.name);
				if (definition?.kind !== 'enum') break;
				definition.labels = definition.labels.map((label) => (label === node.oldLabel ? node.newLabel : label));
				break;
			}
			case 'createDomain':
				this.#namespace(this.#targetOf(node.name)).definitions.set(lastOf(node.name), {
					kind: 'domain',
					type: this.#typeText(node.type) ?? 'unknown',
					isNotNull: node.notNull !== null,
					hasDefault: node.default !== null,
				});
				break;
			case 'alterDomain':
				this.#alterDomain(node);
				break;
			case 'createCompositeType':
				this.#namespace(this.#targetOf(node.name)).definitions.set(lastOf(node.name), {
					kind: 'composite',
					fields: node.attributes.map(({ name, type }) => ({ name, type: this.#typeText(type) ?? 'unknown' })),
				});
				break;
			case 'alterCompositeType':
				this.#alterComposite(node);
				break;
			case 'createShellType':
			case 'createBaseType':
			case 'createRangeType':
				this.#addPlainType(node.name, node.kind === 'createRangeType');
				break;
			case 'createFunction':
				this.#createFunction(node);
				break;
			case 'createAggregate':
				// The result of an aggregate depends on its final function, so it is not known.
				this.#addFunction(node.name, { name: lastOf(node.name), kind: 'aggregate' });
				break;
			case 'dropFunction':
				for (const { name, parameters } of node.functions) this.#dropFunctions(name, parameters);
				break;
			case 'dropAggregate':
				for (const { name } of node.aggregates) this.#dropFunctions(name, null);
				break;
			case 'createOperator':
				this.#createOperator(node);
				break;
			case 'createCast': {
				const [source, target] = [this.#typeText(node.cast.source), this.#typeText(node.cast.target)];
				if (source !== undefined && target !== undefined) this.#casts.push({ source, target, context: node.context });
				break;
			}
			case 'createTrigger': {
				const relation = this.#relation(node.table);
				if (relation !== null && node.timing !== 'after' && node.events.includes('insert')) {
					relation.hasInsertHook = true;
				}
				break;
			}
			case 'createRule': {
				const relation = this.#relation(node.table);
				if (relation !== null && node.event === 'insert') relation.hasInsertHook = true;
				break;
			}
			case 'createExtension':
				this.#namespace(node.schema ?? this.#searchPath[0] ?? 'public').hasUnlistedObjects = true;
				break;
			case 'do':
				// The block can create any object, and its body is a string.
				for (const namespace of this.#namespaces.values()) {
					namespace.hasUnlistedObjects = true;
					if (/\bexecute\b|\bcreate\b[^;]*\b(?:table|view)\b/i.test(node.bodies.join('\n'))) namespace.isPartial = true;
				}
				break;
			case 'createSchema':
				this.#createSchema(node);
				break;
			case 'rename':
				this.#rename(node);
				break;
			case 'alterObjectSchema':
				if ('name' in node.object && Array.isArray(node.object.name)) {
					if (relationObjects.has(node.objectType) || node.objectType === 'type' || node.objectType === 'domain') {
						this.#move(node.object.name, node.newSchema, null);
					}
				}
				break;
			case 'drop':
				this.#drop(node);
				break;
			case 'set': {
				const { setting } = node;
				if (setting.kind === 'setValue' && lastOf(setting.name) === 'search_path') {
					this.#searchPath = setting.values.flatMap((value) =>
						value.kind === 'stringLiteral' && value.value !== '' && value.value !== '$user' ? [value.value] : []
					);
				} else if (setting.kind === 'setDefault' && lastOf(setting.name) === 'search_path') {
					this.#searchPath = ['public'];
				}
			}
		}
		if (node.kind !== 'select' || node.into !== null) this.#snapshot = null;
	}

	#current(): TypedSchema {
		return (this.#snapshot ??= this.toSchema(this.#searchPath));
	}

	toSchema(searchPath: readonly string[]): TypedSchema {
		return {
			schemas: [...this.#namespaces].map(([name, namespace]): TypedNamespace => ({
				name,
				relations: [...namespace.relations].map(([relationName, relation]) => ({
					name: relationName,
					kind: relation.kind,
					columns: relation.columns.map((column) => describeColumn(column, relation.hasInsertHook)),
					...(relation.isPartial ? { isPartial: true } : {}),
				})),
				functions: namespace.functions,
				operators: namespace.operators,
				types: [...namespace.types],
				typeDefinitions: [...namespace.definitions].map(([typeName, definition]) =>
					describeDefinition(typeName, definition)
				),
				...(namespace.isPartial ? { isPartial: true } : {}),
				...(namespace.hasUnlistedObjects ? { hasUnlistedObjects: true } : {}),
			})),
			...(this.#casts.length === 0 ? {} : { casts: [...this.#casts] }),
			searchPath,
		};
	}
}

function describeColumn(column: MutableColumn, hasInsertHook: boolean): TypedColumn {
	const { hasDefault, ...rest } = column;
	// A trigger can give the value of a column without a default.
	return hasDefault || !hasInsertHook ? { ...rest, hasDefault } : rest;
}

function describeDefinition(name: string, definition: MutableDefinition): TypeDefinition {
	switch (definition.kind) {
		case 'enum':
			return { kind: 'enum', name, labels: [...definition.labels] };
		case 'domain':
			return { kind: 'domain', name, type: definition.type, isNotNull: definition.isNotNull };
		case 'composite':
			return { kind: 'composite', name, fields: definition.fields.map((field) => ({ ...field })) };
	}
}

export interface DescribeSchemaOptions {
	/** The search path of the queries that read the description. The default is `["public"]`. */
	readonly searchPath?: readonly string[];
}

/**
 * Reads the statements that build a database, such as a schema file or migrations in their order, into the description that
 * `analyzeTypes` takes. It knows tables, views, types, functions, operators, casts and schemas with their changes. Another
 * statement has no effect. The columns of a view have the types of its query.
 *
 * @example
 * const schema = describeSchema([document.ast(0), document.ast(1)]);
 * analyzeTypes(query, { schema });
 */
export function describeSchema(statements: Iterable<Statement>, options: DescribeSchemaOptions = {}): TypedSchema {
	const description = new Description();
	for (const statement of statements) description.read(statement);
	return description.toSchema(options.searchPath ?? ['public']);
}
