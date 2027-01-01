import type { QualifiedName } from '../../../../shared/ast/node.ts';
import { childrenOf } from '../../../../shared/ast/walk.ts';
import { findRelation, isSameName } from '../../../../shared/names/index.ts';
import type { ProblemMessage } from '../../../../shared/problems/name-problems.ts';
import { childFields } from '../ast/schema.ts';
import type {
	Expression,
	FunctionArgument,
	FunctionCall,
	FunctionExpression,
	Indirection,
	JsonBehavior,
	JsonInput,
	JsonReturning,
	JsonTableColumn,
	SortItem,
	SqlValueFunctionName,
	TypeName,
	WindowReference,
	WindowSpecification,
} from '../ast/types/index.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import type {
	AssignmentTarget,
	CommonTableExpression,
	Delete,
	FromItem,
	FunctionColumn,
	FunctionSource,
	GroupingElement,
	Insert,
	Join,
	Merge,
	OnConflict,
	PreparableStatement,
	Relation,
	ReturningClause,
	RowsFrom,
	Select,
	SelectStatement,
	SetItem,
	SetOperation,
	Target,
	Update,
	Values,
	WithClause,
} from '../ast/types/queries.ts';
import { nameRules, problemRules } from '../names.ts';
import { type CallForm, type CastContext, Catalog, systemType } from './catalog.ts';
import { checkLiteral } from './literal.ts';
import {
	collectingAggregates,
	neverNullFunctions,
	partialForms,
	partialOperators,
	strictArithmetic,
	strictComparisons,
	totalAggregates,
	totalForms,
	totalFunctions,
} from './nullability.ts';
import {
	type CallFailure,
	canCoerceAll,
	commonTypeOf,
	isPolymorphic,
	isUnknown,
	type ResolvedCall,
	resolveFunction,
	resolveOperator,
} from './resolve.ts';
import type { TypedColumn, TypedRelation, TypedSchema } from './schema.ts';
import {
	addColumn,
	type Column,
	type CommonTable,
	createSource,
	findColumn,
	findCommonTable,
	findSource,
	firstSelectOf,
	type FoundColumn,
	isColumnNullable,
	type Item,
	Level,
	originOf,
	type OutputColumn,
	type Source,
} from './scope.ts';
import { baseOf, type CatalogType, isComposite, type PostgresType, promotedArrayOf } from './type.ts';

/** A column of the result of a statement. */
export interface ResultColumn {
	readonly name: string;
	/** Null when the description does not give enough to know the type. */
	readonly type: PostgresType | null;
	/** False when the column is never NULL. */
	readonly isNullable: boolean;
}

/** `$1` and the other parameters of a statement. */
export interface StatementParameter {
	readonly number: number;
	/** The type that Postgres gives to the parameter, or null when it is not known. */
	readonly type: PostgresType | null;
	/** True when NULL has a meaning for the statement: it is stored in a column that can hold NULL, or the statement tests it. */
	readonly isNullable: boolean;
}

/** A place where the types of the statement are wrong. The message and the code are those of Postgres. */
export interface TypeProblem {
	readonly message: string;
	/** The SQLSTATE. */
	readonly code: string;
	readonly start: number;
	readonly end: number;
}

export interface TypeAnalysis {
	/** The columns of the result, or of RETURNING. Empty for a statement without a result. */
	readonly columns: readonly ResultColumn[];
	/** False when the result can have columns that `columns` does not list, because the description does not give a table. */
	readonly isComplete: boolean;
	/** The parameters in the order of their numbers. */
	readonly parameters: readonly StatementParameter[];
	readonly problems: readonly TypeProblem[];
	/** The type of an expression of the statement, or null when it is not known or the node is no expression with a type. */
	typeOf(node: AstNode): PostgresType | null;
}

/** One use of a parameter that had no type when the walk read it. */
interface ParameterRead {
	readonly node: AstNode;
	isTyped: boolean;
}

interface ParameterState {
	type: CatalogType | null;
	isNullable: boolean;
	/** True when the parameter is used where the types are not known. */
	isObscured: boolean;
	readonly reads: ParameterRead[];
}

/** The type and the nullability of an expression. A type that is null is not known, so no rule checks it. */
interface Value {
	readonly type: CatalogType | null;
	readonly isNullable: boolean;
	readonly node: AstNode;
	/** The number and the read when the expression is only a parameter. */
	readonly parameter?: { readonly number: number; readonly read: ParameterRead };
	/** True when the expression reads a column. */
	readonly hasColumns: boolean;
}

/** The result of a query. */
interface Rows {
	readonly columns: { readonly name: string; readonly value: Value }[];
	isComplete: boolean;
	/** True when the query always gives exactly one row. */
	isOneRow: boolean;
}

interface Argument {
	readonly value: Value;
	readonly name: string | null;
}

type Problem = { readonly message: string; readonly code: string };

/** A column of the select list: its name, the key of its expression, and the expression or the column of a star. */
interface OutputKey {
	readonly name: string;
	readonly key: string;
	readonly item: Expression | Column;
}

/** The clauses that can have a set-returning function. */
const clausesWithSets: ReadonlySet<string | null> = new Set([
	null,
	'functions in FROM',
	'GROUP BY',
	'window definitions',
]);

/** The columns that every sequence has as a relation. */
const sequenceColumns: readonly TypedColumn[] = [
	{ name: 'last_value', type: 'bigint', isNotNull: true },
	{ name: 'log_cnt', type: 'bigint', isNotNull: true },
	{ name: 'is_called', type: 'boolean', isNotNull: true },
];

const messages = problemRules.messages;
const booleanName = 'bool';

const sqlValueTypes: Readonly<Record<SqlValueFunctionName, string>> = {
	currentDate: 'date',
	currentTime: 'timetz',
	currentTimestamp: 'timestamptz',
	localTime: 'time',
	localTimestamp: 'timestamp',
	currentRole: 'name',
	currentUser: 'name',
	user: 'name',
	sessionUser: 'name',
	systemUser: 'text',
	currentCatalog: 'name',
	currentSchema: 'name',
};

/** The types that GROUP BY, DISTINCT and UNION cannot compare, because no operator class has their `=`. */
const incomparableTypes: ReadonlySet<string> = new Set([
	'box',
	'circle',
	'gtsvector',
	'json',
	'jsonpath',
	'line',
	'lseg',
	'path',
	'point',
	'polygon',
	'xml',
]);

/** The columns of set functions that are never NULL. The other columns of a function with several columns can be NULL. */
const filledColumns: Readonly<Record<string, readonly string[]>> = {
	json_each: ['key', 'value'],
	jsonb_each: ['key', 'value'],
	json_each_text: ['key'],
	jsonb_each_text: ['key'],
	json_array_elements: ['value'],
	jsonb_array_elements: ['value'],
};

function nameOf(name: QualifiedName): string {
	return name.join('.');
}

function lastOf(name: QualifiedName): string {
	return name[name.length - 1];
}

/** The start of the operator of an expression, which is the position that Postgres reports. */
function operatorStart(node: AstNode): number {
	if (node.kind === 'unaryExpression' || node.cst.type !== 'node') return node.start;
	const operator = node.cst.children[1];
	return operator !== undefined && operator.start > node.start && operator.start < node.end
		? operator.start
		: node.start;
}

class Analysis {
	readonly #catalog: Catalog;
	readonly #schema: TypedSchema | undefined;
	/** The parameters that a first walk found to take NULL. */
	readonly #nullableParameters: ReadonlySet<number>;
	readonly parameters = new Map<number, ParameterState>();
	readonly problems = new Map<string, TypeProblem>();
	readonly #values = new Map<AstNode, Value>();
	readonly #found = new Map<AstNode, FoundColumn>();
	/** The form that each function call means. */
	readonly #calls = new Map<AstNode, ResolvedCall>();
	readonly #rows = new Map<AstNode, Rows>();
	/** The levels of the columns that the walk read, in the order of the reads. */
	readonly #columnLevels: Level[] = [];
	/** The aggregates that the walk read, with the level that each belongs to. */
	readonly #aggregates: { readonly node: AstNode; readonly owner: Level }[] = [];
	#setFunctionCount = 0;

	constructor(schema: TypedSchema | undefined, catalog: Catalog, nullableParameters: ReadonlySet<number>) {
		this.#schema = schema;
		this.#catalog = catalog;
		this.#nullableParameters = nullableParameters;
	}

	typeOf(node: AstNode): PostgresType | null {
		const value = this.#values.get(node);
		if (value === undefined) return null;
		const { type } = this.#current(value);
		return type !== null && isUnknown(type) ? systemType('text') : type;
	}

	// Problems.

	#report(problem: Problem | ProblemMessage, node: AstNode, start = node.start): void {
		const key = `${start}:${problem.message}`;
		// A recursive query is read more than once.
		if (!this.problems.has(key)) {
			this.problems.set(key, { message: problem.message, code: problem.code ?? '', start, end: node.end });
		}
	}

	#format(type: CatalogType): string {
		return this.#catalog.format(type);
	}

	#reportMismatch(construct: string, target: CatalogType, value: Value): void {
		this.#report({
			message: `argument of ${construct} must be type ${this.#format(target)}, not type ${
				this.#format(value.type as CatalogType)
			}`,
			code: '42804',
		}, value.node);
	}

	// Values.

	#value(node: AstNode, type: CatalogType | null, isNullable: boolean, hasColumns = false): Value {
		return { node, type, isNullable, hasColumns };
	}

	/** The value with the type that its parameter has now. */
	#current(value: Value): Value {
		if (value.parameter === undefined || value.type === null || !isUnknown(value.type)) return value;
		const { type } = this.parameters.get(value.parameter.number) as ParameterState;
		return type === null ? value : { ...value, type };
	}

	#parameter(node: Extract<Expression, { kind: 'parameter' }>): Value {
		let state = this.parameters.get(node.number);
		if (state === undefined) {
			state = { type: null, isNullable: false, isObscured: false, reads: [] };
			this.parameters.set(node.number, state);
		}
		const read: ParameterRead = { node, isTyped: state.type !== null };
		state.reads.push(read);
		return {
			node,
			type: state.type ?? systemType('unknown'),
			isNullable: this.#nullableParameters.has(node.number),
			parameter: { number: node.number, read },
			hasColumns: false,
		};
	}

	/** A value that goes where the type is not known, so nothing can type its parameter. */
	#obscure(value: Value): void {
		if (value.parameter === undefined) return;
		value.parameter.read.isTyped = true;
		(this.parameters.get(value.parameter.number) as ParameterState).isObscured = true;
	}

	#acceptNull(value: Value): void {
		if (value.parameter !== undefined) {
			(this.parameters.get(value.parameter.number) as ParameterState).isNullable = true;
			return;
		}
		const { node } = value;
		const inner = node.kind === 'cast' ? this.#values.get(node.expression) : undefined;
		if (inner !== undefined) this.#acceptNull(inner);
	}

	/** Converts a value, and gives false when Postgres refuses it. A parameter without a type takes the target type. */
	#coerce(written: Value, target: CatalogType | null, context: CastContext): boolean {
		const value = this.#current(written);
		if (target === null || value.type === null) {
			this.#obscure(value);
			return true;
		}
		if (value.parameter !== undefined) value.parameter.read.isTyped = true;
		if (!isUnknown(value.type)) return canCoerceAll(this.#catalog, [value.type], [target], context);
		if (value.parameter !== undefined) {
			const state = this.parameters.get(value.parameter.number) as ParameterState;
			state.type = target.kind === 'pseudo' && target.name === 'any' ? null : target;
			if (state.type === null) value.parameter.read.isTyped = false;
		} else if (value.node.kind === 'stringLiteral') {
			const failure = checkLiteral(value.node.value, target, this.#format(baseOf(target)));
			if (failure !== null) this.#report(failure, value.node);
		}
		return true;
	}

	/** What `coerce_to_boolean` and `coerce_to_specific_type` do. */
	#require(value: Value, target: CatalogType, construct: string): void {
		if (!this.#coerce(value, target, 'a')) this.#reportMismatch(construct, target, this.#current(value));
	}

	#condition(node: Expression, level: Level, construct: string): Value {
		const value = this.#expression(node, level);
		this.#require(value, systemType(booleanName), construct);
		return value;
	}

	/** The common type of several values, and their conversion to it. The type of a problem is not known. */
	#common(written: readonly Value[], construct: string): CatalogType | null {
		const values = written.map((value) => this.#current(value));
		if (values.some((value) => value.type === null)) {
			for (const value of values) this.#obscure(value);
			return null;
		}
		const types = values.map((value) => value.type as CatalogType);
		const type = commonTypeOf(this.#catalog, types);
		if (type === null) {
			let count = 2;
			while (commonTypeOf(this.#catalog, types.slice(0, count)) !== null) count++;
			const left = commonTypeOf(this.#catalog, types.slice(0, count - 1)) as CatalogType;
			this.#report({
				message: `${construct} types ${this.#format(left)} and ${
					this.#format(baseOf(types[count - 1]))
				} cannot be matched`,
				code: '42804',
			}, values[count - 1].node);
			for (const value of values) this.#obscure(value);
			return null;
		}
		for (const value of values) {
			if (!this.#coerce(value, type, 'i')) {
				this.#report({
					message: `${construct} could not convert type ${this.#format(value.type as CatalogType)} to ${
						this.#format(type)
					}`,
					code: '42846',
				}, value.node);
			}
		}
		return type;
	}

	#typeOfName(node: TypeName): CatalogType | null {
		const type = this.#catalog.typeOfName(node);
		if (type === 'missing') {
			this.#report({ message: `type "${nameOf(node.name)}" does not exist`, code: '42704' }, node);
		}
		return typeof type === 'string' ? null : type;
	}

	// Operators and functions.

	#operator(name: QualifiedName, written: readonly Value[], node: AstNode): Value {
		const operands = written.map((value) => this.#current(value));
		const hasColumns = operands.some((value) => value.hasColumns);
		const operator = lastOf(name);
		const fallback = strictComparisons.has(operator) ? systemType(booleanName) : null;
		if (operands.some((value) => value.type === null)) {
			for (const value of operands) this.#obscure(value);
			return this.#value(node, fallback, true, hasColumns);
		}
		const types = operands.map((value) => value.type as CatalogType);
		const { forms, isComplete } = this.#catalog.operatorsNamed(name);
		const call = resolveOperator(this.#catalog, forms, types);
		if (typeof call === 'string') {
			if (isComplete || call === 'undetermined') this.#reportOperator(call, name, types, node);
			for (const value of operands) this.#obscure(value);
			return this.#value(node, fallback, true, hasColumns);
		}
		operands.forEach((value, index) => this.#coerce(value, call.parameters[index], 'i'));
		const isNullable = operands.some((value) => value.isNullable) || !call.form.isSystem
			|| partialOperators.has(operator)
			|| partialForms.has([operator, ...call.parameters.map((type) => type.name)].join(' '));
		return this.#value(node, call.result, isNullable, hasColumns);
	}

	#reportOperator(failure: CallFailure, name: QualifiedName, types: readonly CatalogType[], node: AstNode): void {
		const [left, right] = types.map((type) => this.#format(type));
		const signature = right === undefined ? `${nameOf(name)} ${left}` : `${left} ${nameOf(name)} ${right}`;
		const problem = failure === 'undetermined'
			? { message: 'could not determine polymorphic type because input has type unknown', code: '42804' }
			: failure === 'missing'
			? { message: `operator does not exist: ${signature}`, code: '42883' }
			: { message: `operator is not unique: ${signature}`, code: '42725' };
		this.#report(problem, node, operatorStart(node));
	}

	/** The result of a function for arguments that the walk has read. */
	#invoke(name: QualifiedName, written: readonly Argument[], node: AstNode, hasVariadicArgument = false): Value {
		const values = written.map(({ value }) => this.#current(value));
		const names = written.map((argument) => argument.name);
		const hasColumns = values.some((value) => value.hasColumns);
		const { forms, isComplete } = this.#catalog.functionsNamed(name);
		if (values.some((value) => value.type === null)) {
			for (const value of values) this.#obscure(value);
			// The result is known when every form of the function gives it.
			const [first] = forms;
			const isSame = isComplete && first !== undefined && first.result.kind !== 'pseudo'
				&& forms.every((form) => form.result === first.result && form.kind === first.kind);
			if (isSame) this.#calls.set(node, { form: first, parameters: [], result: first.result });
			return this.#value(node, isSame ? first.result : null, true, hasColumns);
		}
		const types = values.map((value) => value.type as CatalogType);
		const call = resolveFunction(this.#catalog, forms, types, names, hasVariadicArgument);
		const isExact = typeof call !== 'string' && types.every((type, index) => type === call.parameters[index]);
		if (types.length === 1 && names[0] === null && !isExact) {
			const cast = this.#catalog.typeNamed(name);
			if (typeof cast !== 'string' && cast.kind !== 'pseudo' && this.#isCastCall(types[0], cast)) {
				this.#coerce(values[0], cast, 'e');
				return this.#value(node, cast, values[0].isNullable, hasColumns);
			}
		}
		if (typeof call === 'string') {
			// `name(t)` can mean the column `name` of the row.
			const field = types.length === 1 && names[0] === null && name.length === 1
				? baseOf(types[0]).fields?.find((item) => item.name === name[0])
				: undefined;
			if (field !== undefined) return this.#value(node, field.type, true, hasColumns);
			// The functions of a type that is only a name, such as the constructor of a range, are not known.
			const isKnown = isComplete && this.#catalog.typeNamed(name) !== 'unknown';
			if (isKnown || call === 'undetermined') this.#reportFunction(call, name, types, names, node);
			for (const value of values) this.#obscure(value);
			return this.#value(node, null, true, hasColumns);
		}
		values.forEach((value, index) => this.#coerce(value, call.parameters[index], 'i'));
		this.#calls.set(node, call);
		if (call.form.returnsSet) this.#setFunctionCount++;
		// NULL in place of the array of a VARIADIC argument gives NULL also for the functions that take NULL.
		const isNullable = this.#canCallGiveNull(call, name, values)
			|| (hasVariadicArgument && values.at(-1)?.isNullable === true);
		return this.#value(node, isPolymorphic(call.result) ? null : call.result, isNullable, hasColumns);
	}

	/** The function or the cast that `value.name` calls with the value, or null when there is none. */
	#rowFunction(value: Value, name: string, node: AstNode): Value | null {
		if (value.type === null || isUnknown(value.type)) return null;
		const { forms } = this.#catalog.functionsNamed([name]);
		const call = resolveFunction(this.#catalog, forms, [value.type], [null], false);
		const cast = this.#catalog.typeNamed([name]);
		const isCast = typeof cast !== 'string' && cast.kind !== 'pseudo' && this.#isCastCall(value.type, cast);
		if (!isCast && (typeof call === 'string' || call.form.kind !== 'f')) return null;
		return this.#invoke([name], [{ value, name: null }], node);
	}

	/** True for `type(value)` that means a cast, as `func_get_detail` decides. */
	#isCastCall(source: CatalogType, target: CatalogType): boolean {
		if (isUnknown(source)) return true;
		if (target.category === 'S' && (source.kind === 'pseudo' || isComposite(source))) return false;
		return source.kind !== 'pseudo' && this.#catalog.canCast(source, target, 'e');
	}

	#canCallGiveNull(call: ResolvedCall, name: QualifiedName, values: readonly Value[]): boolean {
		const last = lastOf(name);
		if (!call.form.isSystem) return true;
		if (neverNullFunctions.has(last)) return false;
		const isTotal = totalFunctions.has(last)
			|| totalForms.has([last, ...call.parameters.map((type) => type.name)].join(' '));
		return !isTotal || values.some((value) => value.isNullable);
	}

	#reportFunction(
		failure: CallFailure,
		name: QualifiedName,
		types: readonly CatalogType[],
		names: readonly (string | null)[],
		node: AstNode,
	): void {
		const list = types.map((type, index) =>
			names[index] === null ? this.#format(type) : `${names[index]} => ${this.#format(type)}`
		).join(', ');
		const signature = `${nameOf(name)}(${list})`;
		const problem = failure === 'undetermined'
			? { message: 'could not determine polymorphic type because input has type unknown', code: '42804' }
			: failure === 'missing'
			? { message: `function ${signature} does not exist`, code: '42883' }
			: { message: `function ${signature} is not unique`, code: '42725' };
		this.#report(problem, node);
	}

	/** A special function of the grammar that Postgres reads as the call of a function of `pg_catalog`. */
	#systemCall(name: string, nodes: readonly Expression[], node: AstNode, level: Level): Value {
		const values = nodes.map((argument) => this.#expression(argument, level));
		return this.#systemCallOf(name, values, node);
	}

	#systemCallOf(name: string, values: readonly Value[], node: AstNode): Value {
		return this.#invoke(['pg_catalog', name], values.map((value) => ({ value, name: null })), node);
	}

	#argument(node: FunctionArgument, level: Level): Argument {
		return node.kind === 'namedArgument'
			? { name: node.name, value: this.#expression(node.value, level) }
			: { name: null, value: this.#expression(node, level) };
	}

	#functionCall(node: FunctionCall, level: Level): Value {
		const columnMark = this.#columnLevels.length;
		const aggregateMark = this.#aggregates.length;
		const written = node.arguments.map((argument) => this.#argument(argument, level));
		for (const item of node.withinGroup) {
			written.push({ name: null, value: this.#expression(item.expression, level) });
		}
		if (node.filter !== null) {
			this.#inClause(level, 'FILTER', () => this.#condition(node.filter as Expression, level, 'FILTER'));
		}
		const value = this.#invoke(node.name, written, node, node.isVariadic);
		for (const item of node.orderBy) this.#sortValue(item, level);
		const call = this.#calls.get(node);
		if (call === undefined) {
			if (node.over !== null) this.#readWindow(node.over, level);
			return value;
		}
		const name = nameOf(node.name);
		const { kind } = call.form;
		const isAggregate = kind === 'a' || kind === 'o' || kind === 'h';
		if (!isAggregate) this.#checkPlainCall(node, name, kind, level);
		if (node.over !== null) {
			this.#readWindow(node.over, level);
			if (level.clause !== null && level.clause !== 'FILTER') {
				const words = level.clause.startsWith('window ') ? 'window definitions' : level.clause;
				this.#report({ message: `window functions are not allowed in ${words}`, code: '42P20' }, node);
			}
			return { ...value, isNullable: this.#canWindowGiveNull(node, call, written) };
		}
		if (!isAggregate) return value;
		if (node.arguments.length === 0 && !node.hasStar && node.withinGroup.length === 0) {
			this.#report({
				message: `${name}(*) must be used to call a parameterless aggregate function`,
				code: '42809',
			}, node);
		}
		const aggregateLevel = this.#aggregate(node, level, columnMark, aggregateMark);
		return { ...value, isNullable: this.#canAggregateGiveNull(node, call, written, aggregateLevel) };
	}

	#checkPlainCall(node: FunctionCall, name: string, kind: CallForm['kind'], level: Level): void {
		const refuse = (words: string, rest = 'an aggregate function'): void =>
			this.#report({ message: `${words} specified, but ${name} is not ${rest}`, code: '42809' }, node);
		if (node.hasStar) refuse(`${name}(*)`);
		else if (node.isDistinct) refuse('DISTINCT');
		else if (node.withinGroup.length > 0) refuse('WITHIN GROUP');
		else if (node.orderBy.length > 0) refuse('ORDER BY');
		else if (node.filter !== null) refuse('FILTER');
		else if (node.over !== null && kind === 'f') refuse('OVER', 'a window function nor an aggregate function');
		if (kind === 'w' && node.over === null) {
			this.#report({ message: `window function ${name} requires an OVER clause`, code: '42809' }, node);
		}
		const canHaveSets = clausesWithSets.has(level.clause) || (level.clause === 'VALUES' && level.isSingleRow);
		if (this.#calls.get(node)?.form.returnsSet === true && !canHaveSets) {
			const words = level.clause?.startsWith('window ') ? 'window definitions' : level.clause;
			this.#report({ message: `set-returning functions are not allowed in ${words}`, code: '0A000' }, node);
		}
	}

	/**
	 * Counts an aggregate for the query that its columns belong to: the innermost one of them, or the query that it is in when
	 * it has no columns.
	 */
	#aggregate(node: AstNode, level: Level, columnMark: number, aggregateMark: number): Level {
		const read = new Set(this.#columnLevels.slice(columnMark));
		let owner: Level = level;
		if (read.size > 0) {
			let current: Level | null = level;
			while (current !== null && !read.has(current)) current = current.parent;
			owner = current ?? level;
		}
		const nested = this.#aggregates.slice(aggregateMark).find((item) => item.owner === owner);
		if (nested !== undefined) {
			this.#report({ message: 'aggregate function calls cannot be nested', code: '42803' }, nested.node);
		}
		this.#aggregates.push({ node, owner });
		owner.aggregates.add(node);
		if (owner.clause !== null && owner.clause !== 'window definitions') {
			const clause = owner !== level && owner.clause === 'functions in FROM'
				? 'FROM clause of their own query level'
				: owner.clause;
			this.#report({ message: `aggregate functions are not allowed in ${clause}`, code: '42803' }, node);
		}
		return owner;
	}

	/** An aggregate gives NULL for a group without rows. A query with GROUP BY has no such group, but a grouping set can. */
	#canAggregateGiveNull(node: FunctionCall, call: ResolvedCall, written: readonly Argument[], owner: Level): boolean {
		const name = lastOf(node.name);
		if (!call.form.isSystem) return true;
		if (neverNullFunctions.has(name)) return false;
		if (!owner.isGrouped || owner.hasGroupingSets || node.filter !== null) return true;
		return !totalAggregates.has(name)
			|| (!collectingAggregates.has(name) && written.some(({ value }) => value.isNullable));
	}

	/** The default frame always holds the current row, so an aggregate over it has a row. */
	#canWindowGiveNull(node: FunctionCall, call: ResolvedCall, written: readonly Argument[]): boolean {
		const name = lastOf(node.name);
		if (!call.form.isSystem) return true;
		if (neverNullFunctions.has(name)) return false;
		if (node.filter !== null || node.over?.kind !== 'windowSpecification' || node.over.frame !== null) return true;
		if (node.over.referenceName !== null) return true;
		return !(totalAggregates.has(name) || name === 'first_value' || name === 'last_value')
			|| (!collectingAggregates.has(name) && written.some(({ value }) => value.isNullable));
	}

	#readWindow(over: WindowSpecification | WindowReference, level: Level): void {
		if (over.kind === 'windowSpecification') level.windowReads.push(() => this.#window(over, level));
	}

	#window(window: WindowSpecification, level: Level): void {
		this.#inClause(level, 'window definitions', () => {
			for (const item of window.orderBy) this.#sortValue(item, level);
			for (const node of window.partitionBy) this.#settle(this.#expression(node, level));
		});
		const { frame } = window;
		if (frame === null) return;
		const unit = frame.unit.toUpperCase();
		this.#inClause(level, `window ${unit}`, () => {
			for (const { offset } of [frame.startBound, frame.endBound]) {
				if (offset === null) continue;
				const value = this.#expression(offset, level);
				if (frame.unit === 'range') this.#obscure(value);
				else this.#require(value, systemType('int8'), unit);
			}
		});
	}

	#inClause<Result>(level: Level, clause: string | null, read: () => Result): Result {
		const outer = level.clause;
		level.clause = clause;
		try {
			return read();
		} finally {
			level.clause = outer;
		}
	}

	/** A value that stays without a type is text. */
	#settle(value: Value): Value {
		const { type } = this.#current(value);
		if (type !== null && isUnknown(type)) {
			this.#coerce(value, systemType('text'), 'i');
			return { ...value, type: systemType('text') };
		}
		return this.#current(value);
	}

	#sortValue(item: SortItem, level: Level): void {
		this.#settle(this.#expression(item.expression, level));
	}

	// Columns.

	#row(source: Source, node: AstNode): Value {
		if (source.isScalar) return this.#columnValue(source.entries[0].column, node);
		return this.#value(node, source.rowType ?? systemType('record'), source.isNullable, true);
	}

	#columnValue(column: Column, node: AstNode): Value {
		return this.#value(node, column.type, isColumnNullable(column), true);
	}

	#columnReference(node: AstNode, name: QualifiedName, level: Level): Value {
		const found = findColumn(name, level);
		this.#found.set(node, found);
		if ('level' in found) this.#columnLevels.push(found.level);
		switch (found.kind) {
			case 'column':
				return this.#columnValue(found.column, node);
			case 'row':
				return this.#row(found.source, node);
			case 'system':
				return this.#value(node, found.type, found.source.isNullable, true);
			case 'unknown':
				break;
			case 'ambiguousColumn':
				this.#report(messages.ambiguousColumn(lastOf(name), name, 'other'), node);
				break;
			case 'ambiguousRelation':
				this.#report(messages.ambiguousRelation(name[Math.max(0, name.length - 2)], name, 'other'), node);
				break;
			case 'missingColumn': {
				const row = name.length === 1 ? null : findSource(name.slice(0, -1), level);
				if (row !== null && typeof row !== 'string') {
					const called = this.#rowFunction(this.#row(row.source, node), lastOf(name), node);
					if (called !== null) return called;
				}
				this.#report(
					name.length === 1
						? messages.unknownColumn(name[0], 'other')
						: messages.unknownQualifiedColumn(name[name.length - 2], lastOf(name), name, 'other'),
					node,
				);
				break;
			}
			case 'missingRelation':
				this.#report(messages.missingEntry(name[name.length - 2], name, 'other'), node);
				break;
			case 'hiddenRelation':
				this.#report(messages.invalidEntry(name[name.length - 2], name, 'other'), node);
		}
		return this.#value(node, null, true, true);
	}

	#indirection(node: Indirection, level: Level): Value {
		let value = this.#current(this.#expression(node.base, level));
		let index = 0;
		while (index < node.path.length) {
			const step = node.path[index];
			if (step.kind === 'allFieldsSelection') return this.#value(node, null, true, value.hasColumns);
			if (step.kind === 'fieldSelection') {
				value = this.#field(value, step.name, node);
				index++;
				continue;
			}
			const steps = [];
			while (index < node.path.length && ['subscript', 'slice'].includes(node.path[index].kind)) {
				steps.push(node.path[index++]);
			}
			const base = value.type === null ? null : baseOf(value.type);
			const isSlice = steps.some((item) => item.kind === 'slice');
			const isJson = base?.name === 'jsonb' && base.schema === 'pg_catalog';
			const indexes = steps.flatMap((item) =>
				item.kind === 'subscript' ? [item.index] : item.kind === 'slice' ? [item.lower, item.upper] : []
			).filter((item) => item !== null).map((item) => this.#expression(item, level));
			for (const item of indexes) {
				if (base === null) this.#obscure(item);
				else if (isJson) this.#settle(item);
				else if (base.subscriptType !== null && !this.#coerce(item, systemType('int4'), 'a')) {
					this.#report({ message: 'array subscript must have type integer', code: '42804' }, item.node);
				}
			}
			if (base !== null && !isUnknown(base) && base.subscriptType === null && !isJson && base.schema === 'pg_catalog') {
				this.#report({
					message: `cannot subscript type ${this.#format(base)} because it does not support subscripting`,
					code: '42804',
				}, node.base);
			}
			const type = isJson || isSlice ? base : (base?.subscriptType ?? null);
			const isNullable = !isSlice || value.isNullable || indexes.some((item) => item.isNullable);
			value = this.#value(node, type, isNullable, value.hasColumns);
		}
		return { ...value, node };
	}

	#field(value: Value, name: string, node: Indirection): Value {
		const base = value.type === null ? null : baseOf(value.type);
		const field = base?.fields?.find((item) => item.name === name);
		if (field === undefined && base !== null) {
			const called = this.#rowFunction(value, name, node);
			if (called !== null) return called;
			if (base.kind === 'composite' && base.fields !== null) {
				this.#report(
					{ message: `column "${name}" not found in data type ${this.#format(base)}`, code: '42703' },
					node.base,
				);
			} else if (base.kind !== 'pseudo' && base.kind !== 'composite') {
				this.#report({
					message: `column notation .${name} applied to type ${this.#format(base)}, which is not a composite type`,
					code: '42809',
				}, node.base);
			}
		}
		return this.#value(node, field?.type ?? null, true, value.hasColumns);
	}

	// Expressions.

	#expression(node: Expression | FunctionArgument, level: Level): Value {
		let value = this.#read(node, level);
		if (level.hasGroupingSets && !value.isNullable && level.groupKeys.has(this.#keyOf(node, level))) {
			value = { ...value, isNullable: true };
		}
		this.#values.set(node, value);
		return value;
	}

	#read(node: Expression | FunctionArgument, level: Level): Value {
		const bool = systemType(booleanName);
		const read = (child: Expression): Value => this.#expression(child, level);
		const result = (type: CatalogType | null, values: readonly Value[], isNullable?: boolean): Value =>
			this.#value(
				node,
				type,
				isNullable ?? values.some((value) => value.isNullable),
				values.some((value) => value.hasColumns),
			);
		switch (node.kind) {
			case 'integerLiteral':
				return result(systemType('int4'), []);
			case 'numericLiteral':
				return result(this.#numberType(node.value), []);
			case 'stringLiteral':
				return result(systemType('unknown'), []);
			case 'nullLiteral':
				return result(systemType('unknown'), [], true);
			case 'default':
				return result(null, [], true);
			case 'bitStringLiteral':
				return result(systemType('bit'), []);
			case 'booleanLiteral':
				return result(bool, []);
			case 'parameter':
				return this.#parameter(node);
			case 'namedArgument':
				return read(node.value);
			case 'columnReference':
				return this.#columnReference(node, node.name, level);
			case 'allColumns': {
				const found = findSource(node.qualifier, level);
				if (found === null || typeof found === 'string') return result(null, [], true);
				this.#found.set(node, { kind: 'row', ...found });
				this.#columnLevels.push(found.level);
				return this.#row(found.source, node);
			}
			case 'indirection':
				return this.#indirection(node, level);
			case 'binaryExpression':
				return this.#comparison(node.operator, node.left, node.right, node, level);
			case 'unaryExpression':
				return this.#operator(node.operator, [read(node.operand)], node);
			case 'and':
			case 'or':
				return result(bool, node.operands.map((item) => this.#condition(item, level, node.kind.toUpperCase())));
			case 'not':
				return result(bool, [this.#condition(node.operand, level, 'NOT')]);
			case 'nullTest': {
				const value = read(node.expression);
				this.#acceptNull(value);
				return result(bool, [value], false);
			}
			case 'booleanTest': {
				const words = `IS ${node.isNegated ? 'NOT ' : ''}${node.value.toUpperCase()}`;
				return result(bool, [this.#condition(node.expression, level, words)], false);
			}
			case 'distinctFrom': {
				const value = this.#comparison(['='], node.left, node.right, node, level);
				for (const side of [node.left, node.right]) {
					const operand = this.#values.get(side);
					if (operand !== undefined) this.#acceptNull(operand);
				}
				return { ...value, isNullable: false };
			}
			case 'documentTest':
				return result(bool, [this.#xmlValue(node.expression, level, 'IS DOCUMENT')]);
			case 'normalizedTest':
				return { ...this.#systemCall('is_normalized', [node.expression], node, level), type: bool };
			case 'jsonTest':
				return result(bool, [this.#settle(read(node.expression))]);
			case 'like': {
				const operator = `${node.isNegated ? '!' : ''}~~${node.isCaseInsensitive ? '*' : ''}`;
				const left = read(node.expression);
				const pattern = node.escape === null
					? read(node.pattern)
					: this.#systemCall('like_escape', [node.pattern, node.escape], node, level);
				return this.#operator([operator], [left, pattern], node);
			}
			case 'similarTo': {
				const left = read(node.expression);
				const pattern = this.#systemCall(
					'similar_to_escape',
					node.escape === null ? [node.pattern] : [node.pattern, node.escape],
					node,
					level,
				);
				const value = this.#operator([node.isNegated ? '!~' : '~'], [left, pattern], node);
				const parts = [node.expression, node.pattern, ...(node.escape === null ? [] : [node.escape])];
				return { ...value, isNullable: parts.some((part) => this.#values.get(part)?.isNullable !== false) };
			}
			case 'between': {
				const value = read(node.expression);
				const lower = read(node.lower);
				const [first, second] = node.isNegated ? ['<', '>'] : ['>=', '<='];
				const parts = [this.#operator([first], [value, lower], node)];
				const upper = read(node.upper);
				parts.push(this.#operator([second], [value, upper], node));
				if (node.isSymmetric) {
					parts.push(this.#operator([first], [value, upper], node), this.#operator([second], [value, lower], node));
				}
				return result(bool, parts);
			}
			case 'inList':
				return this.#inList(node, level);
			case 'inSubquery':
				return this.#subqueryComparison(['='], node.expression, node.query, node, level);
			case 'subqueryComparison':
				return this.#subqueryComparison(node.operator, node.expression, node.query, node, level);
			case 'arrayComparison':
				return this.#arrayComparison(node, level);
			case 'exists':
				this.#query(node.query, level);
				return result(bool, [], false);
			case 'scalarSubquery': {
				const rows = this.#query(node.query, level);
				const value = this.#onlyColumn(rows, node);
				return this.#value(node, value?.type ?? null, value === null || value.isNullable || !rows.isOneRow);
			}
			case 'arraySubquery': {
				const value = this.#onlyColumn(this.#query(node.query, level), node);
				return result(value === null || value.type === null ? null : promotedArrayOf(value.type), [], false);
			}
			case 'arrayConstructor':
				return this.#arrayConstructor(node, null, level);
			case 'row':
				return result(
					systemType('record'),
					(this.#rowItems(node.items, level) ?? []).map((value) => this.#settle(value)),
					false,
				);
			case 'overlaps':
				return this.#systemCall('overlaps', [...node.left.items, ...node.right.items], node, level);
			case 'grouping':
				for (const item of node.arguments) read(item);
				return result(systemType('int4'), [], false);
			case 'case':
				return this.#case(node, level);
			case 'collate': {
				const value = read(node.expression);
				const type = value.type === null ? null : baseOf(value.type);
				if (type !== null && type.schema === 'pg_catalog' && !isUnknown(type) && !this.#isCollatable(type)) {
					this.#report(
						{ message: `collations are not supported by type ${this.#format(type)}`, code: '42804' },
						node,
						operatorStart(node),
					);
				}
				return value;
			}
			case 'atTimeZone':
				return this.#systemCall('timezone', [node.zone, node.expression], node, level);
			case 'atLocal':
				return this.#systemCall('timezone', [node.expression], node, level);
			default:
				return this.#functionExpression(node, level);
		}
	}

	#isCollatable(type: CatalogType): boolean {
		const { name } = type.element === null ? type : baseOf(type.element);
		return ['text', 'varchar', 'bpchar', 'name'].includes(name);
	}

	#numberType(text: string): CatalogType {
		if (!/^-?(?:\d+|0[xob][0-9a-f]+)$/i.test(text)) return systemType('numeric');
		const value = text.startsWith('-') ? -BigInt(text.slice(1)) : BigInt(text);
		if (value >= -(1n << 31n) && value < 1n << 31n) return systemType('int4');
		return systemType(value >= -(1n << 63n) && value < 1n << 63n ? 'int8' : 'numeric');
	}

	/** An operator between two expressions. Postgres compares two rows, and a row with a subquery, item by item. */
	#comparison(name: QualifiedName, left: Expression, right: Expression, node: AstNode, level: Level): Value {
		if (left.kind === 'row' && right.kind === 'scalarSubquery') {
			return this.#subqueryComparison(name, left, right.query, node, level);
		}
		if (left.kind === 'row' && right.kind === 'row') {
			const lefts = left.items.map((item) => this.#expression(item, level));
			const rights = right.items.map((item) => this.#expression(item, level));
			return this.#rowComparison(name, lefts, rights, node);
		}
		const leftValue = this.#expression(left, level);
		return this.#operator(name, [leftValue, this.#expression(right, level)], node);
	}

	#rowComparison(name: QualifiedName, lefts: readonly Value[], rights: readonly Value[], node: AstNode): Value {
		if (lefts.length !== rights.length) {
			this.#report(
				{ message: 'unequal number of entries in row expressions', code: '42601' },
				node,
				operatorStart(node),
			);
			for (const value of [...lefts, ...rights]) this.#obscure(value);
			return this.#value(node, systemType(booleanName), true, true);
		}
		const parts = lefts.map((left, index) => this.#operator(name, [left, rights[index]], node));
		return this.#value(
			node,
			systemType(booleanName),
			parts.some((value) => value.isNullable),
			parts.some((value) => value.hasColumns),
		);
	}

	#inList(node: Extract<Expression, { kind: 'inList' }>, level: Level): Value {
		const operator = node.isNegated ? '<>' : '=';
		if (node.expression.kind === 'row') {
			const lefts = node.expression.items.map((item) => this.#expression(item, level));
			const parts = node.values.map((item) =>
				item.kind === 'row'
					? this.#rowComparison([operator], lefts, item.items.map((inner) => this.#expression(inner, level)), node)
					: this.#value(node, null, this.#expression(item, level).isNullable, true)
			);
			return this.#value(node, systemType(booleanName), parts.some((value) => value.isNullable), true);
		}
		const left = this.#expression(node.expression, level);
		const values = node.values.map((item) => this.#expression(item, level));
		const isNullable = left.isNullable || values.some((value) => value.isNullable);
		const hasColumns = left.hasColumns || values.some((value) => value.hasColumns);
		// Several values without columns are one array, so they have one type together.
		const constants = values.filter((value) => !value.hasColumns);
		let rest = values;
		if (constants.length > 1) {
			const types = [left, ...constants].map((value) => this.#current(value).type);
			const type = types.includes(null) ? null : commonTypeOf(this.#catalog, types as CatalogType[]);
			if (
				type !== null && type.kind !== 'pseudo' && type.array !== null
				&& types.every((item) => canCoerceAll(this.#catalog, [item as CatalogType], [type], 'i'))
			) {
				for (const value of constants) this.#coerce(value, type, 'i');
				this.#operator([operator], [left, this.#value(node, type, false)], node);
				rest = values.filter((value) => value.hasColumns);
			}
		}
		for (const value of rest) this.#operator([operator], [left, value], node);
		return this.#value(node, systemType(booleanName), isNullable, hasColumns);
	}

	#arrayComparison(node: Extract<Expression, { kind: 'arrayComparison' }>, level: Level): Value {
		const left = this.#current(this.#expression(node.expression, level));
		const array = this.#current(this.#expression(node.array, level));
		const bool = systemType(booleanName);
		const done = (): Value => this.#value(node, bool, true, true);
		if (left.type === null || array.type === null) {
			this.#obscure(left);
			this.#obscure(array);
			return done();
		}
		const isUntyped = isUnknown(array.type);
		const element = isUntyped ? array.type : baseOf(array.type).element;
		if (element === null) {
			this.#report(
				{ message: 'op ANY/ALL (array) requires array on right side', code: '42809' },
				node,
				operatorStart(node),
			);
			return done();
		}
		const { forms, isComplete } = this.#catalog.operatorsNamed(node.operator);
		const call = resolveOperator(this.#catalog, forms, [left.type, element]);
		if (typeof call === 'string') {
			if (isComplete) this.#reportOperator(call, node.operator, [left.type, element], node);
			this.#obscure(left);
			this.#obscure(array);
			return done();
		}
		this.#coerce(left, call.parameters[0], 'i');
		if (isUntyped) this.#coerce(array, call.parameters[1].array, 'i');
		if (baseOf(call.result) !== bool) {
			this.#report(
				{ message: 'op ANY/ALL (array) requires operator to yield boolean', code: '42809' },
				node,
				operatorStart(node),
			);
		}
		// The elements of an array can be NULL, except those of a constructor or a literal without NULL.
		const { array: inner } = node;
		const canHoldNull = inner.kind === 'arrayConstructor'
			? inner.elements.some((item) => this.#values.get(item)?.isNullable !== false)
			: inner.kind !== 'stringLiteral' || /null/i.test(inner.value);
		return this.#value(node, bool, left.isNullable || array.isNullable || canHoldNull, true);
	}

	#subqueryComparison(
		name: QualifiedName,
		left: Expression,
		query: SelectStatement,
		node: AstNode,
		level: Level,
	): Value {
		const lefts = (left.kind === 'row' ? left.items : [left]).map((item) => this.#expression(item, level));
		const rows = this.#query(query, level);
		if (!rows.isComplete) {
			for (const value of lefts) this.#obscure(value);
			return this.#value(node, systemType(booleanName), true, true);
		}
		if (rows.columns.length !== lefts.length) {
			const words = rows.columns.length > lefts.length ? 'many' : 'few';
			this.#report({ message: `subquery has too ${words} columns`, code: '42601' }, node, operatorStart(node));
			for (const value of lefts) this.#obscure(value);
			return this.#value(node, systemType(booleanName), true, true);
		}
		const value = this.#rowComparison(name, lefts, rows.columns.map((column) => column.value), node);
		return { ...value, isNullable: value.isNullable || node.kind === 'binaryExpression' };
	}

	#onlyColumn(rows: Rows, node: AstNode): Value | null {
		if (!rows.isComplete) return null;
		if (rows.columns.length === 1) return rows.columns[0].value;
		this.#report({ message: 'subquery must return only one column', code: '42601' }, node);
		return null;
	}

	/** `target` is the type of a cast around the constructor. */
	#arrayConstructor(
		node: Extract<Expression, { kind: 'arrayConstructor' }>,
		target: CatalogType | null,
		level: Level,
	): Value {
		const values = node.elements.map((item) => {
			if (item.kind !== 'arrayConstructor') return this.#expression(item, level);
			const value = this.#arrayConstructor(item, target, level);
			this.#values.set(item, value);
			return value;
		});
		const hasColumns = values.some((value) => value.hasColumns);
		if (target !== null) {
			for (const value of values) {
				if (value.node.kind !== 'arrayConstructor') this.#cast(value, target.element, value.node);
			}
			return this.#value(node, target, false, hasColumns);
		}
		if (values.length === 0) {
			this.#report({ message: 'cannot determine type of empty array', code: '42P18' }, node);
			return this.#value(node, null, false);
		}
		const type = this.#common(values, 'ARRAY');
		return this.#value(node, type === null ? null : promotedArrayOf(type), false, hasColumns);
	}

	#cast(written: Value, target: CatalogType | null, node: AstNode, start = node.start): void {
		if (!this.#coerce(written, target, 'e')) {
			const { type } = this.#current(written);
			this.#report(
				{
					message: `cannot cast type ${this.#format(type as CatalogType)} to ${this.#format(target as CatalogType)}`,
					code: '42846',
				},
				node,
				start,
			);
		}
	}

	#case(node: Extract<Expression, { kind: 'case' }>, level: Level): Value {
		let argument = node.argument === null ? null : this.#expression(node.argument, level);
		if (argument !== null) argument = this.#settle(argument);
		const results: Value[] = [];
		let hasColumns = argument?.hasColumns ?? false;
		for (const clause of node.whenClauses) {
			if (argument === null) {
				hasColumns ||= this.#condition(clause.condition, level, 'CASE/WHEN').hasColumns;
			} else {
				const value = this.#expression(clause.condition, level);
				hasColumns ||= this.#operator(['='], [argument, value], clause.condition).hasColumns;
			}
			results.push(this.#expression(clause.result, level));
		}
		// The result of ELSE counts first for the common type. A missing ELSE is NULL.
		const fallback = node.defaultResult === null
			? this.#value(node, systemType('unknown'), true)
			: this.#expression(node.defaultResult, level);
		const all = [fallback, ...results];
		const type = this.#common(all, 'CASE');
		return this.#value(
			node,
			type,
			all.some((value) => value.isNullable),
			hasColumns || all.some((value) => value.hasColumns),
		);
	}

	#xmlValue(node: Expression, level: Level, construct: string): Value {
		const value = this.#expression(node, level);
		this.#require(value, systemType('xml'), construct);
		return value;
	}

	#jsonInput(input: JsonInput, level: Level): Value {
		return this.#settle(this.#expression(input.expression, level));
	}

	#jsonBehavior(behavior: JsonBehavior | null, level: Level): void {
		if (behavior !== null && behavior.expression !== null) this.#settle(this.#expression(behavior.expression, level));
	}

	/** The type of RETURNING. Without it, a constructor gives `jsonb` when an input is `jsonb`, otherwise `json`. */
	#jsonType(returning: JsonReturning | null, inputs: readonly Value[], fallback: string): CatalogType | null {
		if (returning !== null) return this.#typeOfName(returning.type);
		return systemType(fallback === 'json' && inputs.some((value) => value.type?.name === 'jsonb') ? 'jsonb' : fallback);
	}

	#functionExpression(node: FunctionExpression, level: Level): Value {
		const read = (child: Expression): Value => this.#expression(child, level);
		const all = (values: readonly Value[], type: CatalogType | null, isNullable: boolean): Value =>
			this.#value(node, type, isNullable, values.some((value) => value.hasColumns));
		const xml = systemType('xml');
		switch (node.kind) {
			case 'functionCall':
				return this.#functionCall(node, level);
			case 'cast': {
				const target = this.#typeOfName(node.type);
				if (node.expression.kind === 'arrayConstructor' && target !== null && baseOf(target).element !== null) {
					const value = this.#arrayConstructor(node.expression, baseOf(target), level);
					this.#values.set(node.expression, value);
					return all([value], target, false);
				}
				const value = read(node.expression);
				// `CAST(x AS t)` has the position of CAST, and `x::t` the one of `::`.
				const start = operatorStart(node);
				this.#cast(value, target, node, start < node.expression.start ? node.start : start);
				// The JSON value `null` becomes NULL.
				const isJson = value.type?.name === 'jsonb' && target !== null
					&& !['J', 'S'].includes(this.#jsonCategory(target));
				return { ...all([value], target, (value.isNullable && target?.isNotNull !== true) || isJson) };
			}
			case 'treat':
				read(node.expression);
				return this.#value(node, this.#typeOfName(node.type), true, true);
			case 'sqlValueFunction': {
				const { function: name } = node;
				return this.#value(node, systemType(sqlValueTypes[name]), name === 'currentSchema' || name === 'systemUser');
			}
			case 'coalesce': {
				const values = node.arguments.map(read);
				for (const value of values.slice(0, -1)) this.#acceptNull(value);
				return all(values, this.#common(values, 'COALESCE'), values.every((value) => value.isNullable));
			}
			case 'greatest':
			case 'least': {
				const values = node.arguments.map(read);
				return all(values, this.#common(values, node.kind.toUpperCase()), values.every((value) => value.isNullable));
			}
			case 'nullIf': {
				const left = read(node.left);
				const right = read(node.right);
				const operands = [left, right].map((value) => this.#current(value));
				this.#operator(['='], operands, node);
				return all(operands, this.#nullIfType(operands), true);
			}
			case 'extract': {
				const source = read(node.source);
				const field = this.#value(node, systemType('text'), false);
				// `extract` of `infinity` is NULL for the fields that have no value.
				return { ...this.#systemCallOf('extract', [field, source], node), isNullable: source.isNullable };
			}
			case 'normalize':
				return this.#systemCall('normalize', [node.expression], node, level);
			case 'overlay': {
				const { expression, placing, from } = node;
				const parts = [expression, placing, from, ...(node.for === null ? [] : [node.for])];
				return this.#systemCall('overlay', parts, node, level);
			}
			case 'position':
				return this.#systemCall('position', [node.string, node.substring], node, level);
			case 'substring': {
				const values = [read(node.expression)];
				if (node.from !== null) values.push(read(node.from));
				else if (node.for !== null) values.push(this.#value(node, systemType('int4'), false));
				if (node.for !== null) {
					const length = read(node.for);
					// `SUBSTRING(x FOR n)` casts the length.
					if (node.from === null) this.#cast(length, systemType('int4'), node.for);
					values.push(this.#current(length));
				}
				return this.#systemCallOf('substring', values, node);
			}
			case 'substringSimilar':
				return {
					...this.#systemCall('substring', [node.expression, node.pattern, node.escape], node, level),
					isNullable: true,
				};
			case 'trim': {
				const parts = node.characters === null ? node.arguments : [...node.arguments, node.characters];
				const name = node.side === 'both' ? 'btrim' : node.side === 'leading' ? 'ltrim' : 'rtrim';
				return this.#systemCall(name, parts, node, level);
			}
			case 'collationFor':
				return { ...this.#systemCall('pg_collation_for', [node.expression], node, level), isNullable: true };
			case 'mergeAction':
				return this.#value(node, systemType('text'), false);
			case 'xmlConcat': {
				const values = node.arguments.map((item) => this.#xmlValue(item, level, 'XMLCONCAT'));
				return all(values, xml, values.every((value) => value.isNullable));
			}
			case 'xmlElement': {
				const values = [...node.attributes.map((item) => item.value), ...node.content].map((item) =>
					this.#settle(read(item))
				);
				return all(values, xml, false);
			}
			case 'xmlForest':
				return all(node.elements.map((item) => this.#settle(read(item.value))), xml, true);
			case 'xmlParse': {
				const value = read(node.expression);
				this.#require(value, systemType('text'), 'XMLPARSE');
				return all([value], xml, value.isNullable);
			}
			case 'xmlProcessingInstruction': {
				const value = node.content === null ? null : read(node.content);
				if (value !== null) this.#require(value, systemType('text'), 'XMLPI');
				return all(value === null ? [] : [value], xml, value?.isNullable ?? false);
			}
			case 'xmlRoot': {
				const value = this.#xmlValue(node.expression, level, 'XMLROOT');
				if (node.version !== null) this.#require(read(node.version), systemType('text'), 'XMLROOT');
				return all([value], xml, value.isNullable);
			}
			case 'xmlSerialize': {
				const value = this.#xmlValue(node.expression, level, 'XMLSERIALIZE');
				return all([value], this.#typeOfName(node.type), value.isNullable);
			}
			case 'xmlExists':
				return this.#systemCall('xmlexists', [node.query, node.document], node, level);
			case 'jsonObject': {
				const values = node.entries.flatMap((entry) => [
					this.#settle(read(entry.key)),
					this.#jsonInput(entry.value, level),
				]);
				return all(values, this.#jsonType(node.returning, values, 'json'), false);
			}
			case 'jsonArray': {
				const values = node.elements.map((item) => this.#jsonInput(item, level));
				return all(values, this.#jsonType(node.returning, values, 'json'), false);
			}
			case 'jsonArrayQuery': {
				const value = this.#onlyColumn(this.#query(node.query, level), node);
				return this.#value(node, this.#jsonType(node.returning, value === null ? [] : [value], 'json'), true);
			}
			case 'jsonParse': {
				const value = this.#jsonInput(node.input, level);
				return all([value], systemType('json'), value.isNullable);
			}
			case 'jsonScalar': {
				const value = this.#settle(read(node.expression));
				return all([value], systemType('json'), value.isNullable);
			}
			case 'jsonSerialize': {
				const value = this.#jsonInput(node.input, level);
				return all([value], this.#jsonType(node.returning, [], 'text'), value.isNullable);
			}
			case 'jsonQuery':
			case 'jsonValue':
			case 'jsonExists': {
				const context = this.#jsonInput(node.context, level);
				this.#jsonPath(node.path, level);
				for (const argument of node.passing) this.#jsonInput(argument.value, level);
				if (node.kind === 'jsonExists') {
					this.#jsonBehavior(node.onError, level);
					const isNullable = context.isNullable || node.onError?.behavior === 'unknown';
					return all([context], systemType(booleanName), isNullable);
				}
				this.#jsonBehavior(node.onEmpty, level);
				this.#jsonBehavior(node.onError, level);
				return all([context], this.#jsonType(node.returning, [], node.kind === 'jsonQuery' ? 'jsonb' : 'text'), true);
			}
			case 'jsonObjectAggregate':
			case 'jsonArrayAggregate': {
				const columnMark = this.#columnLevels.length;
				const aggregateMark = this.#aggregates.length;
				const values = node.kind === 'jsonObjectAggregate'
					? [this.#settle(read(node.entry.key)), this.#jsonInput(node.entry.value, level)]
					: [this.#jsonInput(node.element, level)];
				if (node.kind === 'jsonArrayAggregate') { for (const item of node.orderBy) this.#sortValue(item, level); }
				const { filter, over } = node;
				if (filter !== null) this.#inClause(level, 'FILTER', () => this.#condition(filter, level, 'FILTER'));
				if (over === null) this.#aggregate(node, level, columnMark, aggregateMark);
				else this.#readWindow(over, level);
				return all(values, this.#jsonType(node.returning, values, 'json'), true);
			}
		}
	}

	/** `J` for the JSON types, otherwise the category. */
	#jsonCategory(type: CatalogType): string {
		const base = baseOf(type);
		return base.name === 'json' || base.name === 'jsonb' ? 'J' : base.category;
	}

	#jsonPath(node: Expression, level: Level): void {
		const value = this.#expression(node, level);
		this.#coerce(value, systemType('jsonpath'), 'e');
	}

	/** NULLIF gives the type that its first operand has for the operator. */
	#nullIfType(operands: readonly Value[]): CatalogType | null {
		if (operands.some((value) => value.type === null)) return null;
		const types = operands.map((value) => value.type as CatalogType);
		const call = resolveOperator(this.#catalog, this.#catalog.operatorsNamed(['=']).forms, types);
		if (typeof call === 'string') return null;
		const [declared] = call.form.parameters;
		// An operator with a polymorphic operand takes the value as it is.
		if (declared.kind === 'pseudo') return isUnknown(types[0]) ? call.parameters[0] : types[0];
		return call.parameters[0];
	}

	// FROM.

	#addTable(relation: TypedRelation, source: Source, names: readonly string[]): void {
		const columns = relation.kind === 'sequence' && relation.columns.length === 0 ? sequenceColumns : relation.columns;
		columns.forEach((column, index) => {
			const written = this.#catalog.typeOfText(column.type);
			// The columns of `pg_statistic` have the type `anyarray`, and only the row says which array it is.
			const type = written !== null && isPolymorphic(written) ? null : written;
			addColumn(source, names[index] ?? column.name, type, column.isNotNull !== true && type?.isNotNull !== true);
		});
		if (relation.isPartial === true || (names.length > 0 && relation.isColumnOrderKnown === false)) {
			source.isComplete = false;
		}
	}

	/** The table with a name, or a source without columns when the description does not give it. */
	#table(name: QualifiedName, alias: string | null, node: AstNode, names: readonly string[] = []): Source {
		const found = findRelation(nameRules, name, this.#schema);
		const relation = found.relation as TypedRelation | null;
		const source = createSource({
			name: alias ?? lastOf(name),
			schema: alias === null ? found.schema : null,
			relation,
			rowType: relation === null ? null : this.#catalog.rowTypeOf(relation),
			isComplete: relation !== null,
		});
		if (relation !== null) this.#addTable(relation, source, names);
		if (found.status === 'missing') this.#report(messages.unknownRelation(nameOf(name), found.schema), node);
		return source;
	}

	#relation(node: Relation, level: Level): Source {
		const commonTable = findCommonTable(node.name, level);
		const names = node.alias?.columns ?? [];
		if (commonTable === null) return this.#table(node.name, node.alias?.name ?? null, node, names);
		const source = createSource({ name: node.alias?.name ?? node.name[0], isComplete: commonTable.isComplete });
		this.#addOutputs(source, commonTable.columns ?? [], names);
		return source;
	}

	#addOutputs(source: Source, columns: readonly OutputColumn[], names: readonly string[]): void {
		columns.forEach((column, index) => {
			addColumn(source, names[index] ?? column.name, column.type, column.isNullable, column.isHidden);
		});
	}

	#outputsOf(rows: Rows): OutputColumn[] {
		return rows.columns.map(({ name, value }) => {
			const { type, isNullable } = this.#settle(value);
			return { name, type, isNullable };
		});
	}

	#fromClause(items: readonly FromItem[], level: Level): void {
		for (const item of items) {
			this.#inClause(level, 'functions in FROM', () => {
				level.items = [...level.items, ...this.#fromItem(item, level)];
			});
		}
		const seen = new Set<string>();
		for (const { source, isNameVisible } of level.items) {
			if (!isNameVisible || source.name === null) continue;
			const key = JSON.stringify([source.schema, source.name]);
			if (seen.has(key)) {
				this.#report({ message: `table name "${source.name}" specified more than once`, code: '42712' }, items[0]);
			}
			seen.add(key);
		}
	}

	#fromItem(item: FromItem, level: Level): Item[] {
		const visible = (source: Source): Item[] => {
			const names = item.alias?.columns.length ?? 0;
			if (source.isComplete && names > source.entries.length) {
				this.#report({
					message:
						`table "${source.name}" has ${source.entries.length} columns available but ${names} columns specified`,
					code: '42P10',
				}, item);
			}
			return [this.#itemOf(source)];
		};
		switch (item.kind) {
			case 'relation':
				if (item.tableSample !== null) {
					for (const node of [...item.tableSample.arguments, item.tableSample.repeatable]) {
						if (node !== null) this.#coerce(this.#expression(node, level), null, 'i');
					}
				}
				return visible(this.#relation(item, level));
			case 'subquerySource': {
				const { items } = level;
				if (!item.isLateral) {
					level.items = [];
					level.hidden = items;
				}
				const rows = this.#query(item.query, level);
				level.items = items;
				level.hidden = [];
				const source = createSource({ name: item.alias?.name ?? null, isComplete: rows.isComplete });
				this.#addOutputs(source, this.#outputsOf(rows), item.alias?.columns ?? []);
				return visible(source);
			}
			case 'functionSource':
			case 'rowsFrom':
				return visible(this.#functionSource(item, level));
			case 'xmlTable': {
				this.#require(this.#expression(item.rowExpression, level), systemType('text'), 'XMLTABLE');
				this.#xmlValue(item.document, level, 'XMLTABLE');
				const source = createSource({ name: item.alias?.name ?? 'xmltable' });
				item.columns.forEach((column, index) => {
					const name = item.alias?.columns[index] ?? column.name;
					if (column.kind === 'ordinalityColumn') addColumn(source, name, systemType('int4'), false);
					else {
						for (const node of [column.path, column.defaultValue]) {
							if (node !== null) this.#settle(this.#expression(node, level));
						}
						addColumn(source, name, this.#typeOfName(column.type), !column.isNotNull);
					}
				});
				return visible(source);
			}
			case 'jsonTable': {
				this.#jsonInput(item.context, level);
				this.#jsonPath(item.path, level);
				for (const argument of item.passing) this.#jsonInput(argument.value, level);
				const source = createSource({ name: item.alias?.name ?? 'json_table' });
				this.#addJsonColumns(source, item.columns, item.alias?.columns ?? [], level);
				return visible(source);
			}
			case 'join':
				return this.#join(item, level);
		}
	}

	#addJsonColumns(source: Source, columns: readonly JsonTableColumn[], names: readonly string[], level: Level): void {
		for (const column of columns) {
			if (column.kind === 'jsonTableNestedColumns') continue;
			const name = names[source.entries.length] ?? column.name;
			if (column.kind === 'ordinalityColumn') {
				addColumn(source, name, systemType('int4'), true);
				continue;
			}
			this.#jsonBehavior(column.onError, level);
			if (column.kind === 'jsonTableValueColumn') this.#jsonBehavior(column.onEmpty, level);
			addColumn(source, name, this.#typeOfName(column.type), true);
		}
		// The nested columns come after the columns around them.
		for (const column of columns) {
			if (column.kind === 'jsonTableNestedColumns') this.#addJsonColumns(source, column.columns, names, level);
		}
	}

	#functionSource(item: FunctionSource | RowsFrom, level: Level): Source {
		const calls = item.kind === 'functionSource'
			? this.#unnested(item)
			: item.functions.flatMap((call) => this.#unnested(call));
		const firstName = item.kind === 'functionSource' ? this.#outputName(item.function) : null;
		const name = item.alias?.name ?? firstName;
		const isAlone = calls.length === 1;
		const columns: OutputColumn[] = [];
		let isComplete = true;
		let isScalar = isAlone && !item.hasOrdinality;
		let rowType: CatalogType | null = null;
		for (const { call, definitions, argument } of calls) {
			if (argument !== null) {
				const value = this.#current(this.#argument(argument, level).value);
				const type = value.type === null ? null : baseOf(value.type).element;
				if (value.type === null) this.#obscure(value);
				else if (type === null) this.#systemCallOf('unnest', [value], call);
				columns.push({ name: 'unnest', type, isNullable: true });
				continue;
			}
			const value = this.#settle(this.#expression(call, level));
			if (definitions.length > 0) {
				isScalar = false;
				columns.push(...definitions.map((column) => this.#definedColumn(column)));
				continue;
			}
			const found = this.#calls.get(call);
			const own = found?.form.columns ?? [];
			const functionName = call.kind === 'functionCall' ? lastOf(call.name) : '';
			const filled = filledColumns[functionName] ?? [];
			const base = value.type === null ? null : baseOf(value.type);
			if (own.length > 1) {
				isScalar = false;
				columns.push(...own.map((column) => ({
					name: column.name,
					type: column.type === null || column.type.kind === 'pseudo' ? null : column.type,
					isNullable: value.isNullable || !filled.includes(column.name),
				})));
			} else if (base !== null && base.kind === 'composite') {
				isScalar = false;
				if (isAlone && !item.hasOrdinality) rowType = base;
				if (base.fields === null) isComplete = false;
				else columns.push(...base.fields.map((field) => ({ ...field, isNullable: true })));
			} else if (base !== null && base.name === 'record' && base.kind === 'pseudo') {
				isScalar = false;
				isComplete = false;
				if (own.length === 0 && found?.form.returnsSet !== undefined) {
					this.#report({
						message: 'a column definition list is required for functions returning "record"',
						code: '42601',
					}, call);
				}
			} else {
				if (base === null) isComplete = false;
				const columnName = own[0]?.name ?? (isAlone ? name : null) ?? this.#outputName(call);
				columns.push({ name: columnName, type: value.type, isNullable: value.isNullable });
			}
		}
		if (item.hasOrdinality) columns.push({ name: 'ordinality', type: systemType('int8'), isNullable: false });
		const source = createSource({
			name,
			isComplete,
			rowType,
			isScalar: isScalar && isComplete && columns.length === 1,
		});
		// The rows of several functions are side by side, so a shorter one gives NULL.
		const outputs = isAlone
			? columns
			: columns.map((column) => ({ ...column, isNullable: column.name !== 'ordinality' || column.isNullable }));
		this.#addOutputs(source, outputs, item.alias?.columns ?? []);
		return source;
	}

	/** `unnest` with several arrays is one function for each. */
	#unnested(item: Pick<FunctionSource, 'function' | 'columnDefinitions'>): {
		readonly call: FunctionExpression;
		readonly definitions: readonly FunctionColumn[];
		readonly argument: FunctionArgument | null;
	}[] {
		const { function: call, columnDefinitions: definitions } = item;
		return call.kind === 'functionCall' && call.name.length === 1 && call.name[0] === 'unnest'
				&& call.arguments.length > 1
			? call.arguments.map((argument) => ({ call, definitions, argument }))
			: [{ call, definitions, argument: null }];
	}

	#definedColumn(column: FunctionColumn): OutputColumn {
		return { name: column.name, type: this.#typeOfName(column.type), isNullable: true };
	}

	#join(join: Join, level: Level): Item[] {
		const outer = level.items;
		const left = this.#fromItem(join.left, level);
		level.items = [...outer, ...left];
		const right = this.#fromItem(join.right, level);
		const joinedOf = (items: readonly Item[]) => items.filter((item) => item.areColumnsVisible);
		const [leftSource] = joinedOf(left).map((item) => item.source);
		const [rightSource] = joinedOf(right).map((item) => item.source);
		const source = createSource({
			name: join.alias?.name ?? null,
			isComplete: leftSource.isComplete && rightSource.isComplete,
		});
		let using = join.using;
		if (join.isNatural) {
			using = leftSource.entries.map((entry) => entry.name).filter((name, index, names) =>
				names.indexOf(name) === index && rightSource.entries.some((entry) => entry.name === name)
			);
		}
		const names = join.alias?.columns ?? [];
		const add = (entryName: string, column: Column): void => {
			source.entries.push({ name: names[source.entries.length] ?? entryName, column });
		};
		const usingSource = createSource({ name: join.usingAlias });
		for (const name of using) {
			const first = this.#usingColumn(name, leftSource, 'left', join);
			const second = this.#usingColumn(name, rightSource, 'right', join);
			if (first === null || second === null) continue;
			const values = [this.#columnValue(first, join), this.#columnValue(second, join)];
			this.#operator(['='], values, join);
			const type = this.#common(values, 'JOIN/USING');
			const main = join.joinType === 'right' ? second : first;
			const canHoldNull = isColumnNullable(first) || isColumnNullable(second);
			const merged = join.joinType !== 'full' && main.type === type
				? main
				: {
					name,
					type,
					source,
					canHoldNull,
					isProven: false,
					isHidden: false,
					follows: join.joinType === 'full' ? null : main,
				};
			add(name, merged);
			usingSource.entries.push({ name, column: merged });
		}
		for (const side of [leftSource, rightSource]) {
			for (const entry of side.entries) if (!using.includes(entry.name)) add(entry.name, entry.column);
		}
		if (join.on !== null) {
			level.items = [...left, ...right];
			const on = join.on;
			this.#inClause(level, 'JOIN conditions', () => this.#condition(on, level, 'JOIN/ON'));
			if (join.joinType === 'inner') this.#prove(on, level);
		}
		level.items = outer;
		const makeNullable = (items: readonly Item[]): void => {
			for (const item of items) item.source.isNullable = true;
		};
		if (join.joinType === 'left' || join.joinType === 'full') makeNullable(right);
		if (join.joinType === 'right' || join.joinType === 'full') makeNullable(left);
		const hasAlias = join.alias !== null;
		return [
			...[...left, ...right].map((item) => ({
				source: item.source,
				isNameVisible: item.isNameVisible && !hasAlias,
				areColumnsVisible: false,
			})),
			{ source, isNameVisible: hasAlias, areColumnsVisible: true },
			...(join.usingAlias === null ? [] : [{ source: usingSource, isNameVisible: true, areColumnsVisible: false }]),
		];
	}

	#usingColumn(name: string, source: Source, side: 'left' | 'right', join: Join): Column | null {
		const matches = source.entries.filter((entry) => entry.name === name);
		if (matches.length > 1) {
			this.#report(
				{ message: `common column name "${name}" appears more than once in ${side} table`, code: '42702' },
				join,
			);
		} else if (matches.length === 0 && source.isComplete) {
			this.#report({
				message: `column "${name}" specified in USING clause does not exist in ${side} table`,
				code: '42703',
			}, join);
		}
		return matches[0]?.column ?? null;
	}

	// What a condition proves.

	/** Marks the columns that are not NULL in each row for which the condition is true. */
	#prove(condition: Expression, level: Level): void {
		for (const column of this.#provenBy(condition, level)) {
			const origin = originOf(column);
			origin.isProven = true;
			// A row of an outer join with a value in a column is no row of NULLs.
			origin.source.isNullable = false;
		}
	}

	#provenBy(node: Expression, level: Level): Column[] {
		switch (node.kind) {
			case 'and':
				return node.operands.flatMap((item) => this.#provenBy(item, level));
			case 'or': {
				const [first, ...rest] = node.operands.map((item) => this.#provenBy(item, level));
				return first.filter((column) => rest.every((list) => list.includes(column)));
			}
			case 'not':
				return this.#isStrict(node.operand) ? this.#provenBy(node.operand, level) : [];
			case 'nullTest':
				return node.isNegated && node.expression.kind !== 'row' ? this.#strictColumns(node.expression, level) : [];
			case 'binaryExpression':
				return this.#isStrict(node) && node.left.kind !== 'row'
					? [...this.#strictColumns(node.left, level), ...this.#strictColumns(node.right, level)]
					: [];
			case 'booleanTest':
				return !node.isNegated && node.value !== 'unknown' ? this.#strictColumns(node.expression, level) : [];
			case 'like':
			case 'similarTo':
				return [...this.#strictColumns(node.expression, level), ...this.#strictColumns(node.pattern, level)];
			case 'between':
				return node.isNegated
					? this.#strictColumns(node.expression, level)
					: [node.expression, node.lower, node.upper].flatMap((item) => this.#strictColumns(item, level));
			case 'inList':
				return this.#strictColumns(node.expression, level);
			case 'arrayComparison':
			case 'subqueryComparison':
				return node.quantifier === 'any' && strictComparisons.has(lastOf(node.operator))
					? this.#strictColumns(node.expression, level)
					: [];
			case 'inSubquery':
				return node.isNegated ? [] : this.#strictColumns(node.expression, level);
			case 'columnReference':
				return this.#strictColumns(node, level);
			default:
				return [];
		}
	}

	/** True for a comparison that is NULL, and not true or false, for a NULL operand. */
	#isStrict(node: Expression): boolean {
		return node.kind === 'binaryExpression' && strictComparisons.has(lastOf(node.operator));
	}

	/** The columns that are not NULL when the expression is not NULL. */
	#strictColumns(node: Expression, level: Level): Column[] {
		switch (node.kind) {
			case 'columnReference': {
				const found = findColumn(node.name, level);
				return found.kind === 'column' && found.level === level ? [found.column] : [];
			}
			case 'cast':
			case 'collate':
				return this.#strictColumns(node.expression, level);
			case 'binaryExpression':
				return strictArithmetic.has(lastOf(node.operator))
					? [...this.#strictColumns(node.left, level), ...this.#strictColumns(node.right, level)]
					: [];
			default:
				return [];
		}
	}

	// Queries.

	#with(clause: WithClause | null, level: Level): void {
		if (clause === null) return;
		if (clause.isRecursive) {
			for (const definition of clause.queries) {
				level.commonTables.set(definition.name, { definition, columns: null, isComplete: false });
			}
		}
		for (const definition of clause.queries) {
			const table: CommonTable = { definition, columns: null, isComplete: false };
			if (clause.isRecursive && definition.query.kind === 'setOperation' && definition.query.operator === 'union') {
				this.#recursiveTable(table, definition.query, level);
			} else {
				const rows = this.#preparable(definition.query, level);
				table.columns = [...this.#commonColumns(definition, rows), ...this.#searchColumns(definition)];
				table.isComplete = rows.isComplete;
			}
			level.commonTables.set(definition.name, table);
		}
	}

	#commonColumns(definition: CommonTableExpression, rows: Rows): OutputColumn[] {
		const columns = this.#outputsOf(rows).map((column, index) => ({
			...column,
			name: definition.columns[index] ?? column.name,
		}));
		if (definition.columns.length > columns.length && rows.isComplete) {
			this.#report({
				message:
					`WITH query "${definition.name}" has ${columns.length} columns available but ${definition.columns.length} columns specified`,
				code: '42P10',
			}, definition);
		}
		return columns;
	}

	/** The columns of SEARCH and CYCLE. */
	#searchColumns(definition: CommonTableExpression): OutputColumn[] {
		const columns: OutputColumn[] = [];
		if (definition.search !== null) {
			const type = systemType(definition.search.isBreadthFirst ? 'record' : '_record');
			columns.push({ name: definition.search.sequenceColumn, type, isNullable: false });
		}
		if (definition.cycle !== null) {
			const { markColumn, markValue, markDefault, pathColumn } = definition.cycle;
			const level = new Level(null);
			const values = [markValue, markDefault].map((node) => this.#expression(node, level));
			columns.push({ name: markColumn, type: this.#common(values, 'CYCLE'), isNullable: false });
			columns.push({ name: pathColumn, type: systemType('_record'), isNullable: false });
		}
		return columns;
	}

	/** A recursive query reads itself with the columns of its first part. */
	#recursiveTable(table: CommonTable, query: SetOperation, level: Level): void {
		const { definition } = table;
		const own = new Level(level);
		this.#with(query.with, own);
		const first = this.#query(query.left, own);
		let columns = this.#commonColumns(definition, first);
		const added = this.#searchColumns(definition);
		const hidden = added.map((column) => ({ ...column, isHidden: true }));
		// Once more when the second part can make a column NULL. Each time makes one more column nullable or is the last.
		for (let count = 0; count <= columns.length; count++) {
			level.commonTables.set(definition.name, {
				definition,
				columns: [...columns, ...hidden],
				isComplete: first.isComplete,
			});
			const second = this.#query(query.right, own, true);
			if (second.isComplete && first.isComplete && second.columns.length !== first.columns.length) {
				this.#reportCount(query);
				break;
			}
			second.columns.forEach(({ value }, index) => this.#checkRecursiveColumn(definition, first, value, index));
			const next = columns.map((column, index) => ({
				...column,
				isNullable: column.isNullable || second.columns[index]?.value.isNullable === true,
			}));
			const isStable = next.every((column, index) => column.isNullable === columns[index].isNullable);
			columns = next;
			if (isStable) break;
		}
		this.#tail(query, own, { columns: [], isComplete: false, isOneRow: false });
		table.columns = [...columns, ...added];
		table.isComplete = first.isComplete;
	}

	#checkRecursiveColumn(definition: CommonTableExpression, first: Rows, value: Value, index: number): void {
		const column = first.columns[index];
		if (column === undefined) return;
		const own = this.#settle(column.value);
		const type = this.#common([own, value], 'UNION');
		if (type === null || own.type === null || type === own.type || type === baseOf(own.type)) return;
		this.#report({
			message: `recursive query "${definition.name}" column ${index + 1} has type ${
				this.#format(own.type)
			} in non-recursive term but type ${this.#format(type)} overall`,
			code: '42804',
		}, column.value.node);
	}

	/** Reads a query. `keepsUnknown` leaves the values without a type to the caller, as INSERT and UNION need. */
	#query(node: SelectStatement, parent: Level | null, keepsUnknown = false): Rows {
		const level = new Level(parent);
		this.#with(node.with, level);
		let rows: Rows;
		switch (node.kind) {
			case 'select':
				rows = this.#select(node, level);
				break;
			case 'values':
				rows = this.#valuesList(node, level);
				break;
			case 'setOperation':
				rows = this.#setOperation(node, level);
		}
		if (!keepsUnknown) {
			rows.columns.forEach((column, index) => {
				rows.columns[index] = { ...column, value: this.#settle(column.value) };
			});
		}
		this.#rows.set(node, rows);
		return rows;
	}

	#outputName(expression: Expression): string {
		return nameRules.outputName(expression, (query) => this.#rows.get(query as SelectStatement)?.columns[0]?.name)
			?? '?column?';
	}

	/** The columns of a select list or of RETURNING. */
	#targets(targets: readonly Target[], level: Level): Rows {
		const rows: Rows = { columns: [], isComplete: true, isOneRow: false };
		const add = (name: string, value: Value): void => {
			rows.columns.push({ name, value });
		};
		const setFunctionMark = this.#setFunctionCount;
		const setColumns: number[] = [];
		for (const target of targets) {
			const { expression } = target;
			if (expression.kind === 'allColumns') {
				this.#star(expression, level, rows);
				continue;
			}
			if (expression.kind === 'indirection' && expression.path.at(-1)?.kind === 'allFieldsSelection') {
				this.#expression(expression, level);
				const { type } = expression.path.length === 1
					? (this.#values.get(expression.base) as Value)
					: this.#value(expression, null, true);
				const fields = type === null ? null : baseOf(type).fields;
				if (fields === null) rows.isComplete = false;
				else for (const field of fields) add(field.name, this.#value(expression, field.type, true, true));
				continue;
			}
			const count = this.#setFunctionCount;
			const value = this.#expression(expression, level);
			if (this.#setFunctionCount > count) setColumns.push(rows.columns.length);
			add(target.alias ?? this.#outputName(expression), value);
		}
		// The sets of a select list are side by side, so a shorter one gives NULL.
		if (this.#setFunctionCount - setFunctionMark > 1) {
			for (const index of setColumns) {
				const { name, value } = rows.columns[index];
				rows.columns[index] = { name, value: { ...value, isNullable: true } };
			}
		}
		return rows;
	}

	#star(node: Extract<Expression, { kind: 'allColumns' }>, level: Level, rows: Rows): void {
		let sources: Source[];
		if (node.qualifier.length === 0) {
			sources = level.items.filter((item) => item.areColumnsVisible).map((item) => item.source);
			if (level.items.length === 0) {
				this.#report({ message: 'SELECT * with no tables specified is not valid', code: '42601' }, node);
			}
		} else {
			const found = findSource(node.qualifier, level);
			if (found === null || typeof found === 'string') {
				const name = lastOf(node.qualifier);
				this.#report(
					found === 'ambiguous'
						? messages.ambiguousRelation(name, node.qualifier, 'select')
						: found === 'hidden'
						? messages.invalidEntry(name, node.qualifier, 'select')
						: messages.missingEntry(name, node.qualifier, 'select'),
					node,
				);
				rows.isComplete = false;
				return;
			}
			sources = [found.source];
		}
		for (const source of sources) {
			if (!source.isComplete) rows.isComplete = false;
			for (const { name, column } of source.entries) {
				if (column.isHidden) continue;
				const value = this.#columnValue(column, node);
				const isGroupedAway = level.hasGroupingSets && level.groupColumns.has(originOf(column));
				rows.columns.push({ name, value: isGroupedAway ? { ...value, isNullable: true } : value });
			}
			if (source.relation?.isColumnOrderKnown === false) rows.isComplete = false;
		}
		this.#columnLevels.push(level);
	}

	#select(node: Select, level: Level): Rows {
		this.#fromClause(node.from, level);
		if (node.where !== null) this.#prove(node.where, level);
		this.#readGroups(node, level);
		const setFunctionMark = this.#setFunctionCount;
		const rows = this.#targets(node.targets, level);
		const hasSetFunction = this.#setFunctionCount > setFunctionMark;
		const { where, having } = node;
		if (where !== null) this.#inClause(level, 'WHERE', () => this.#condition(where, level, 'WHERE'));
		if (having !== null) this.#condition(having, level, 'HAVING');
		this.#orderBy(node.orderBy, level, rows, node);
		for (const item of node.groupBy) this.#group(item, level, rows);
		if (node.distinct !== null) {
			for (const expression of node.distinct.on) this.#sortExpression(expression, level, rows, 'DISTINCT ON');
			if (node.distinct.on.length === 0) { for (const { value } of rows.columns) this.#requireEquality(value); }
			this.#checkDistinctOrder(node, level);
		}
		this.#limit(node, level);
		for (const window of node.windows) this.#window(window.specification, level);
		for (const read of level.windowReads.splice(0)) read();
		this.#checkWindows(node);
		const isAggregated = level.aggregates.size > 0;
		rows.isOneRow = !hasSetFunction && having === null && node.limit === null && node.offset === null
			&& (node.groupBy.length === 0 && isAggregated || (node.from.length === 0 && where === null && !level.isGrouped));
		if (level.isGrouped || isAggregated || having !== null) this.#checkGrouping(node, level);
		return rows;
	}

	#checkWindows(node: Select): void {
		const visit = (current: AstNode): void => {
			if (current.kind === 'windowReference' && !node.windows.some((window) => window.name === current.name)) {
				this.#report({ message: `window "${current.name}" does not exist`, code: '42704' }, current);
			}
			for (const child of childrenOf<AstNode>(childFields, current)) {
				if (!['select', 'values', 'setOperation'].includes(child.kind)) visit(child);
			}
		};
		for (const item of [...node.targets, ...node.orderBy]) visit(item);
	}

	/** The output columns with the keys of their expressions, or null when the columns of a star are not known. */
	#outputKeys(node: Select, level: Level): OutputKey[] | null {
		const outputs: OutputKey[] = [];
		for (const { expression, alias } of node.targets) {
			if (expression.kind === 'allColumns') {
				const found = expression.qualifier.length === 0 ? null : findSource(expression.qualifier, level);
				if (typeof found === 'string') return null;
				const sources = found === null
					? level.items.filter((item) => item.areColumnsVisible).map((item) => item.source)
					: [found.source];
				if (sources.some((source) => !source.isComplete)) return null;
				for (const { name, column } of sources.flatMap((source) => source.entries)) {
					outputs.push({ name, key: this.#columnKey(column), item: column });
				}
			} else if (expression.kind === 'indirection' && expression.path.at(-1)?.kind === 'allFieldsSelection') {
				return null;
			} else {
				outputs.push({
					name: alias ?? this.#outputName(expression),
					key: this.#keyOf(expression, level),
					item: expression,
				});
			}
		}
		return outputs;
	}

	/** Checks that the rows that DISTINCT compares have one place in the order of ORDER BY. */
	#checkDistinctOrder(node: Select, level: Level): void {
		if (node.distinct === null || node.orderBy.length === 0) return;
		const outputs = this.#outputKeys(node, level);
		if (outputs === null) return;
		const keyOf = (expression: Expression): string => {
			if (expression.kind === 'integerLiteral') return outputs[expression.value - 1]?.key ?? '';
			const output = expression.kind === 'columnReference' && expression.name.length === 1
				? outputs.find((item) => item.name === expression.name[0])
				: undefined;
			return output?.key ?? this.#keyOf(expression, level);
		};
		const sorted = node.orderBy.map((item) => keyOf(item.expression));
		if (node.distinct.on.length === 0) {
			const keys = new Set(outputs.map((item) => item.key));
			const index = sorted.findIndex((key) => !keys.has(key));
			if (index >= 0) {
				this.#report({
					message: 'for SELECT DISTINCT, ORDER BY expressions must appear in select list',
					code: '42P10',
				}, node.orderBy[index].expression);
			}
			return;
		}
		const items = node.distinct.on.map((expression) => ({ expression, key: keyOf(expression) }));
		const first = sorted.findIndex((key) => !items.some((item) => item.key === key));
		if (first < 0) return;
		// After an item of ORDER BY that is not in DISTINCT ON, no other item of DISTINCT ON can come.
		const late =
			items.find((item) => sorted.indexOf(item.key, first) >= 0 && !sorted.slice(0, first).includes(item.key))
				?? items.find((item) => !sorted.includes(item.key));
		if (late !== undefined) {
			this.#report({
				message: 'SELECT DISTINCT ON expressions must match initial ORDER BY expressions',
				code: '42P10',
			}, late.expression);
		}
	}

	#tail(node: SetOperation | Values, level: Level, rows: Rows): void {
		this.#orderBy(node.orderBy, level, rows, node);
		this.#limit(node, level);
	}

	#limit(node: SelectStatement, level: Level): void {
		for (const [construct, expression] of [['OFFSET', node.offset], ['LIMIT', node.limit]] as const) {
			if (expression === null) continue;
			this.#inClause(level, construct, () => {
				this.#require(this.#expression(expression, level), systemType('int8'), construct);
			});
		}
	}

	#orderBy(items: readonly SortItem[], level: Level, rows: Rows, node: SelectStatement): void {
		for (const item of items) {
			const isOutput = this.#sortExpression(item.expression, level, rows, 'ORDER BY', node.kind === 'select');
			if (!isOutput) this.#settle(this.#values.get(item.expression) as Value);
		}
	}

	/** An item of ORDER BY, GROUP BY or DISTINCT ON. True when it means an output column. */
	#sortExpression(
		expression: Expression,
		level: Level,
		rows: Rows,
		clause: 'ORDER BY' | 'GROUP BY' | 'DISTINCT ON',
		canReadColumns = true,
	): boolean {
		if (expression.kind === 'columnReference' && expression.name.length === 1) {
			const [name] = expression.name;
			// In GROUP BY, a column of a table counts before an output column.
			const isTableColumn = clause === 'GROUP BY' && findColumn([name], this.#ownLevel(level)).kind === 'column';
			if (!isTableColumn && rows.columns.some((column) => column.name === name)) return true;
			if (!canReadColumns && !rows.isComplete) {
				this.#values.set(expression, this.#value(expression, null, true));
				return true;
			}
		}
		if (expression.kind === 'integerLiteral') {
			if (rows.isComplete && (expression.value < 1 || expression.value > rows.columns.length)) {
				this.#report({
					message: `${clause} position ${expression.value} is not in select list`,
					code: '42P10',
				}, expression);
			}
			return true;
		}
		this.#expression(expression, level);
		return false;
	}

	/** The level without the levels around it. */
	#ownLevel(level: Level): Level {
		const own = new Level(null);
		own.items = level.items;
		return own;
	}

	#requireEquality(value: Value): void {
		const { type } = this.#current(value);
		if (type === null) return;
		let base = baseOf(type);
		while (base.element !== null) base = baseOf(base.element);
		if (base.schema === 'pg_catalog' && incomparableTypes.has(base.name)) {
			this.#report({
				message: `could not identify an equality operator for type ${this.#format(baseOf(type))}`,
				code: '42883',
			}, value.node);
		}
	}

	// GROUP BY.

	/** The expressions and columns of a grouping element, with the output column that a name or a number means. */
	#groupItems(item: GroupingElement, node: Select, level: Level): (Expression | Column)[] {
		switch (item.kind) {
			case 'emptyGroupingSet':
				return [];
			case 'rollup':
			case 'cube':
			case 'groupingSets':
				return item.items.flatMap((inner) => this.#groupItems(inner, node, level));
			case 'row':
				return item.items.flatMap((inner) => this.#groupItems(inner, node, level));
			case 'integerLiteral': {
				const outputs = this.#outputKeys(node, level);
				if (outputs === null) level.areGroupsKnown = false;
				return (outputs ?? []).slice(item.value - 1, item.value).map((output) => output.item);
			}
			case 'columnReference': {
				if (item.name.length > 1 || findColumn(item.name, this.#ownLevel(level)).kind === 'column') return [item];
				const target = node.targets.find((other) =>
					(other.alias ?? this.#outputName(other.expression)) === item.name[0]
				);
				return [target?.expression ?? item];
			}
			default:
				return [item];
		}
	}

	/** Reads what GROUP BY groups before the select list, because ROLLUP can make its values NULL. */
	#readGroups(node: Select, level: Level): void {
		level.isGrouped = node.groupBy.length > 0;
		level.hasGroupingSets = node.groupBy.some((item) =>
			['emptyGroupingSet', 'rollup', 'cube', 'groupingSets'].includes(item.kind)
		);
		for (const item of node.groupBy.flatMap((element) => this.#groupItems(element, node, level))) {
			level.groupKeys.add('kind' in item ? this.#keyOf(item, level) : this.#columnKey(item));
			const column = this.#groupColumn(item, level);
			if (column !== null) level.groupColumns.add(column);
		}
		for (const item of node.groupBy) {
			for (const column of this.#commonGroupColumns(item, node, level)) level.commonGroupColumns.add(column);
		}
	}

	#groupColumn(item: Expression | Column, level: Level): Column | null {
		if (!('kind' in item)) return originOf(item);
		if (item.kind !== 'columnReference') return null;
		const found = findColumn(item.name, level);
		return found.kind === 'column' ? originOf(found.column) : null;
	}

	/** The columns that a grouping element has in each of its grouping sets. */
	#commonGroupColumns(item: GroupingElement, node: Select, level: Level): Column[] {
		switch (item.kind) {
			case 'emptyGroupingSet':
			case 'rollup':
			case 'cube':
				return [];
			case 'groupingSets': {
				const [first, ...rest] = item.items.map((inner) => this.#commonGroupColumns(inner, node, level));
				return first.filter((column) => rest.every((list) => list.includes(column)));
			}
			default:
				return this.#groupItems(item, node, level).flatMap((inner) => this.#groupColumn(inner, level) ?? []);
		}
	}

	#group(item: GroupingElement, level: Level, rows: Rows): void {
		switch (item.kind) {
			case 'emptyGroupingSet':
				return;
			case 'rollup':
			case 'cube':
			case 'groupingSets':
				for (const inner of item.items) this.#group(inner, level, rows);
				return;
			default:
				this.#inClause(level, 'GROUP BY', () => {
					if (!this.#sortExpression(item, level, rows, 'GROUP BY')) {
						const value = this.#settle(this.#values.get(item) as Value);
						if (item.kind !== 'row') this.#requireEquality(value);
					}
				});
		}
	}

	readonly #columnNumbers = new Map<Column, number>();

	/**
	 * A text that two expressions share when Postgres takes them as equal: the tree without positions, with the column that
	 * each name means. In a subquery, only the columns of the level count.
	 */
	#keyOf(node: AstNode, level: Level, isInSubquery = false): string {
		return JSON.stringify(node, (key, value: unknown) => {
			if (key === 'start' || key === 'end') return undefined;
			const child = value as AstNode | null;
			if (typeof child !== 'object' || child === null || child.kind !== 'columnReference') return value;
			const found = isInSubquery ? this.#found.get(child) : findColumn(child.name, level);
			return found?.kind === 'column' && (!isInSubquery || found.level === level)
				? this.#columnNumber(found.column)
				: value;
		});
	}

	#columnNumber(written: Column): number {
		const column = originOf(written);
		let number = this.#columnNumbers.get(column);
		if (number === undefined) this.#columnNumbers.set(column, number = this.#columnNumbers.size);
		return number;
	}

	/** The key of an expression that is only the column. */
	#columnKey(column: Column): string {
		return JSON.stringify(this.#columnNumber(column));
	}

	/** Reads the items of a row. A star such as `t.*` stands for all columns. Null when the columns are not known. */
	#rowItems(items: readonly Expression[], level: Level): Value[] | null {
		const values: Value[] = [];
		let isComplete = true;
		for (const item of items) {
			if (item.kind === 'allColumns') {
				const rows: Rows = { columns: [], isComplete: true, isOneRow: false };
				this.#star(item, level, rows);
				isComplete &&= rows.isComplete;
				values.push(...rows.columns.map((column) => column.value));
			} else {
				if (item.kind === 'indirection' && item.path.at(-1)?.kind === 'allFieldsSelection') isComplete = false;
				values.push(this.#expression(item, level));
			}
		}
		if (isComplete) return values;
		for (const value of values) this.#obscure(value);
		return null;
	}

	/** Reports the columns that a grouped query uses outside its aggregates without grouping by them. */
	#checkGrouping(node: Select, level: Level): void {
		if (!level.areGroupsKnown) return;
		const outputNames = new Set(node.targets.map((target) => target.alias ?? this.#outputName(target.expression)));
		const isOutput = (expression: Expression): boolean =>
			expression.kind === 'integerLiteral'
			|| (expression.kind === 'columnReference' && expression.name.length === 1 && outputNames.has(expression.name[0]));
		const sorted = [...node.orderBy.map((item) => item.expression), ...(node.distinct?.on ?? [])].filter((item) =>
			!isOutput(item)
		);
		const roots: AstNode[] = [...node.targets.map((target) => target.expression), ...sorted];
		if (node.having !== null) roots.push(node.having);
		for (const window of node.windows) roots.push(window.specification);
		for (const root of roots) this.#checkGrouped(root, level, false);
	}

	#checkGrouped(node: AstNode, level: Level, isInSubquery: boolean): void {
		if (level.aggregates.has(node) || node.kind === 'grouping') return;
		if (level.groupKeys.size > 0 && level.groupKeys.has(this.#keyOf(node, level, isInSubquery))) return;
		if (node.kind === 'columnReference' || node.kind === 'allColumns') {
			this.#checkGroupedColumn(node, level, isInSubquery);
			return;
		}
		const isSubquery = isInSubquery || ['select', 'values', 'setOperation'].includes(node.kind);
		for (const child of childrenOf<AstNode>(childFields, node)) this.#checkGrouped(child, level, isSubquery);
	}

	#checkGroupedColumn(
		node: Extract<Expression, { kind: 'columnReference' | 'allColumns' }>,
		level: Level,
		isInSubquery: boolean,
	): void {
		let columns: Column[] = [];
		if (node.kind === 'allColumns' && !isInSubquery) {
			const sources = node.qualifier.length === 0
				? level.items.filter((item) => item.areColumnsVisible).map((item) => item.source)
				: [findSource(node.qualifier, level)].flatMap((found) =>
					found === null || typeof found === 'string' || found.level !== level ? [] : [found.source]
				);
			columns = sources.flatMap((source) => source.entries.map((entry) => entry.column));
		} else {
			const found = this.#found.get(node);
			if (found?.kind === 'column' && found.level === level) columns = [found.column];
		}
		for (const written of columns) {
			const column = originOf(written);
			if (level.groupColumns.has(column) || this.#isDetermined(column, level)) continue;
			const name = `${column.source.name ?? 'unnamed_subquery'}.${column.name}`;
			this.#report({
				message: isInSubquery
					? `subquery uses ungrouped column "${name}" from outer query`
					: `column "${name}" must appear in the GROUP BY clause or be used in an aggregate function`,
				code: '42803',
			}, node);
			// Postgres stops at the first one, and the others of a star have the same place.
			if (node.kind === 'allColumns') return;
		}
	}

	/** True when GROUP BY has the whole primary key of the table of the column, so a group has one row of the table. */
	#isDetermined(column: Column, level: Level): boolean {
		const { source } = column;
		if (source.relation === null) return false;
		const keys = source.relation.columns.map((item, index) => (item.isPrimaryKey === true ? index : -1)).filter((
			index,
		) => index >= 0);
		// A relation without a marked key can have one that the description does not give.
		if (keys.length === 0) return source.relation.columns.every((item) => item.isPrimaryKey === undefined);
		return keys.every((index) => level.commonGroupColumns.has(source.entries[index].column));
	}

	// VALUES and set operations.

	#valuesList(node: Values, level: Level): Rows {
		const lists: Value[][] = [];
		let length: number | null = null;
		let isComplete = true;
		this.#inClause(level, 'VALUES', () => {
			for (const row of node.rows) {
				const values = this.#rowItems(row, level);
				if (values === null) {
					isComplete = false;
					continue;
				}
				length ??= values.length;
				if (values.length !== length) {
					this.#report({ message: 'VALUES lists must all be the same length', code: '42601' }, row[0]);
				} else {
					values.forEach((value, index) => (lists[index] ??= []).push(value));
				}
			}
		});
		const rows: Rows = { columns: [], isComplete, isOneRow: node.rows.length === 1 && node.limit === null };
		lists.forEach((values, index) => {
			const type = this.#common(values, 'VALUES');
			const isNullable = values.some((value) => value.isNullable);
			const value = this.#value(values[0].node, type, isNullable);
			rows.columns.push({ name: nameRules.valuesColumnName(index), value });
		});
		this.#tail(node, level, rows);
		return rows;
	}

	#reportCount(node: SetOperation): void {
		const first = firstSelectOf(node.right);
		const place = first.kind === 'values' ? first.rows[0][0] : first.targets[0]?.expression;
		this.#report({
			message: `each ${node.operator.toUpperCase()} query must have the same number of columns`,
			code: '42601',
		}, place ?? node.right);
	}

	#setOperation(node: SetOperation, level: Level): Rows {
		const left = this.#query(node.left, level, true);
		const right = this.#query(node.right, level, true);
		const rows: Rows = { columns: [], isComplete: left.isComplete && right.isComplete, isOneRow: false };
		if (rows.isComplete && left.columns.length !== right.columns.length) {
			this.#reportCount(node);
			rows.isComplete = false;
		}
		const construct = node.operator.toUpperCase();
		left.columns.forEach(({ name, value: first }, index) => {
			const second = right.columns[index]?.value;
			if (!rows.isComplete || second === undefined) {
				this.#obscure(first);
				rows.columns.push({ name, value: this.#value(node, null, true) });
				return;
			}
			const type = this.#common([first, second], construct);
			// The rows of EXCEPT come from the left query, and a row of INTERSECT is in both.
			const isNullable = node.operator === 'except'
				? first.isNullable
				: node.operator === 'intersect'
				? first.isNullable && second.isNullable
				: first.isNullable || second.isNullable;
			const value = this.#value(first.node, type, isNullable);
			if (!node.isAll) this.#requireEquality(value);
			rows.columns.push({ name, value });
		});
		this.#tail(node, level, rows);
		return rows;
	}

	// Statements that write.

	#preparable(node: PreparableStatement, parent: Level | null): Rows {
		switch (node.kind) {
			case 'insert':
				return this.#insert(node, parent);
			case 'update':
				return this.#update(node, parent);
			case 'delete':
				return this.#delete(node, parent);
			case 'merge':
				return this.#merge(node, parent);
			default:
				return this.#query(node, parent);
		}
	}

	#itemOf(source: Source, areColumnsVisible = true): Item {
		return { source, isNameVisible: true, areColumnsVisible };
	}

	/** A row of the table of a write under another name, such as `excluded`. */
	#rowOf(target: Source, name: string, isNullable: boolean): Source {
		const source = createSource({ ...target, name, schema: null, isNullable });
		for (const { name: columnName, column } of target.entries) {
			addColumn(source, columnName, column.type, column.canHoldNull);
		}
		return source;
	}

	#returning(
		clause: ReturningClause | null,
		level: Level,
		items: readonly Item[],
		target: Source,
		nullable: { readonly old: boolean; readonly new: boolean },
	): Rows {
		if (clause === null) return { columns: [], isComplete: true, isOneRow: false };
		const rows = (['old', 'new'] as const).flatMap((row) => {
			const alias = clause.aliases.find((item) => item.row === row)?.name ?? row;
			const isTaken = alias === row && items.some((item) => item.isNameVisible && item.source.name === row);
			return isTaken ? [] : [this.#itemOf(this.#rowOf(target, alias, nullable[row]), false)];
		});
		level.items = [...items, ...rows];
		// The write can store NULL where WHERE proved a value.
		for (const { column } of target.entries) column.isProven = false;
		return this.#inClause(level, 'RETURNING', () => this.#targets(clause.targets, level));
	}

	/**
	 * Stores a value in a column, as `transformAssignedExpr`. `hasOverriding` is true for an INSERT with OVERRIDING, which can
	 * give a value to an identity column.
	 */
	#assign(
		value: Value,
		column: TypedColumn | null,
		target: AssignmentTarget | null,
		relation: Source,
		write: 'insert' | 'update',
		hasOverriding = false,
	): void {
		if (value.node.kind === 'default') return;
		let type = column === null ? null : this.#catalog.typeOfText(column.type);
		const isPart = target !== null && target.indirection.length > 0;
		if (isPart && type !== null) {
			let current: CatalogType | null = baseOf(type);
			let index = 0;
			while (index < target.indirection.length && current !== null) {
				const step = target.indirection[index++];
				if (step.kind === 'fieldSelection') {
					current = baseOf(current).fields?.find((field) => field.name === step.name)?.type ?? null;
					continue;
				}
				// `a[1][2] = x` has several subscripts and one element. With a slice, the value is an array.
				let isSlice = step.kind === 'slice';
				while (index < target.indirection.length && target.indirection[index].kind !== 'fieldSelection') {
					isSlice ||= target.indirection[index++].kind === 'slice';
				}
				const container: CatalogType = baseOf(current);
				current = isSlice || container.name === 'jsonb' ? container : container.subscriptType;
			}
			type = current;
		}
		const isNotNull = column?.isNotNull === true || (type !== null && type.isNotNull);
		if (value.parameter !== undefined && !isNotNull && !isPart) this.#acceptNull(value);
		if (column === null) {
			this.#obscure(value);
			return;
		}
		if (column.isGenerated === true && !hasOverriding) {
			this.#report({
				message: write === 'insert'
					? `cannot insert a non-DEFAULT value into column "${column.name}"`
					: `column "${column.name}" can only be updated to DEFAULT`,
				code: '428C9',
			}, value.node);
		}
		if (value.node.kind === 'nullLiteral' && column.isNotNull === true && !isPart) {
			this.#report({
				message:
					`null value in column "${column.name}" of relation "${relation.relation?.name}" violates not-null constraint`,
				code: '23502',
			}, value.node);
		}
		if (!this.#coerce(value, type, 'a')) {
			this.#report({
				message: `column "${column.name}" is of type ${this.#format(type as CatalogType)} but expression is of type ${
					this.#format(this.#current(value).type as CatalogType)
				}`,
				code: '42804',
			}, value.node);
		}
	}

	/** The column of the table of a write, or null when it is not known. */
	#targetColumn(
		target: AssignmentTarget,
		source: Source,
		statement: 'insert' | 'update' | 'merge',
	): TypedColumn | null {
		const column = source.relation?.columns.find((item) => isSameName(nameRules, item.name, target.name));
		if (column === undefined && source.isComplete) {
			this.#report(
				messages.unknownTargetColumn(target.name, source.relation?.name ?? '', statement, [target.name]),
				target,
			);
		}
		return column ?? null;
	}

	/** The targets whose whole column an earlier target has. The parts of a column, such as `a[1]`, can come more than once. */
	#repeatedTargets(targets: readonly AssignmentTarget[]): AssignmentTarget[] {
		const whole = targets.filter((target) => target.indirection.length === 0);
		return whole.filter((target, index) => whole.findIndex((other) => other.name === target.name) < index);
	}

	#insert(node: Insert, parent: Level | null): Rows {
		const level = new Level(parent);
		this.#with(node.with, level);
		const target = this.#table(node.table.name, node.alias, node.table);
		const { query } = node;
		const targets = node.columns.length > 0 || target.relation === null || !target.isComplete
				|| target.relation.isColumnOrderKnown === false
			? null
			: target.relation.columns;
		const columns = targets ?? node.columns.map((column) => this.#targetColumn(column, target, 'insert'));
		const isKnown = targets !== null || node.columns.length > 0;
		for (const column of this.#repeatedTargets(node.columns)) {
			this.#report({ message: `column "${column.name}" specified more than once`, code: '42701' }, column);
		}
		const store = (values: readonly Value[], place: AstNode): void => {
			if (isKnown && values.length > columns.length) {
				this.#report(
					{ message: 'INSERT has more expressions than target columns', code: '42601' },
					values[columns.length].node,
				);
			} else if (node.columns.length > values.length) {
				this.#report(
					{ message: 'INSERT has more target columns than expressions', code: '42601' },
					node.columns[values.length] ?? place,
				);
			}
			values.forEach((value, index) =>
				this.#assign(
					value,
					columns[index] ?? null,
					node.columns[index] ?? null,
					target,
					'insert',
					node.overriding !== null,
				)
			);
		};
		let stored = columns.length;
		if (query !== null && query.kind === 'values' && this.#isPlain(query)) {
			// The rows of a plain VALUES go into the columns one by one, and an item can be DEFAULT.
			const inner = new Level(level);
			inner.isSingleRow = query.rows.length === 1;
			this.#inClause(inner, 'VALUES', () => {
				let length: number | null = null;
				for (const row of query.rows) {
					const values = this.#rowItems(row, inner);
					if (values === null) continue;
					length ??= values.length;
					if (values.length !== length) {
						this.#report({ message: 'VALUES lists must all be the same length', code: '42601' }, row[0]);
						continue;
					}
					store(values, query);
				}
				stored = Math.min(stored, length ?? stored);
			});
		} else if (query !== null) {
			const rows = this.#query(query, level, true);
			if (rows.isComplete) store(rows.columns.map((column) => column.value), query);
			else for (const { value } of rows.columns) this.#obscure(value);
			stored = rows.isComplete ? Math.min(stored, rows.columns.length) : stored;
		}
		this.#checkRequired(target, query === null ? [] : columns.slice(0, stored), isKnown || query === null, node.table);
		if (node.onConflict !== null) this.#onConflict(node.onConflict, target, level);
		const isUpsert = node.onConflict !== null && node.onConflict.action !== 'nothing';
		return this.#returning(node.returning, level, [this.#itemOf(target)], target, { old: true, new: isUpsert });
	}

	/** True for a VALUES that is the rows of the INSERT and no query of its own. */
	#isPlain(query: Values): boolean {
		return query.with === null && query.orderBy.length === 0 && query.limit === null && query.offset === null
			&& query.locking.length === 0;
	}

	/** Reports the columns without a value that refuse NULL and have no default. */
	#checkRequired(target: Source, columns: readonly (TypedColumn | null)[], isKnown: boolean, node: AstNode): void {
		if (!isKnown || target.relation === null || target.relation.kind !== 'table') return;
		for (const column of target.relation.columns) {
			if (column.isNotNull !== true || column.hasDefault !== false || columns.includes(column)) continue;
			this.#report({
				message:
					`null value in column "${column.name}" of relation "${target.relation.name}" violates not-null constraint`,
				code: '23502',
			}, node);
		}
	}

	#onConflict(clause: OnConflict, target: Source, parent: Level): void {
		const level = new Level(parent);
		level.items = [this.#itemOf(target)];
		if (clause.target?.kind === 'conflictTarget') {
			for (const element of clause.target.elements) {
				if (element.expression !== null) this.#settle(this.#expression(element.expression, level));
				else if (element.column !== null) this.#columnReference(element, [element.column], level);
			}
			if (clause.target.where !== null) this.#condition(clause.target.where, level, 'WHERE');
		}
		const excluded = this.#itemOf(this.#rowOf(target, 'excluded', false));
		level.items.push(excluded);
		parent.unreachable.push(excluded);
		this.#set(clause.assignments, target, level, 'insert');
		const { where } = clause;
		if (where !== null) this.#inClause(level, 'WHERE', () => this.#condition(where, level, 'WHERE'));
	}

	#set(items: readonly SetItem[], target: Source, level: Level, statement: 'insert' | 'update' | 'merge'): void {
		const targets = items.flatMap((item) => (item.kind === 'assignment' ? [item.target] : item.targets));
		for (const { name } of this.#repeatedTargets(targets)) {
			this.#report({ message: `multiple assignments to same column "${name}"`, code: '42601' }, targets[0]);
		}
		this.#inClause(level, 'UPDATE', () => {
			for (const item of items) {
				if (item.kind === 'assignment') {
					const value = this.#expression(item.value, level);
					this.#assign(value, this.#targetColumn(item.target, target, statement), item.target, target, 'update');
					continue;
				}
				const { value: source } = item;
				let values: Value[] | null;
				if (source.kind === 'row') values = this.#rowItems(source.items, level);
				else if (source.kind === 'scalarSubquery') {
					const rows = this.#query(source.query, level, true);
					values = rows.isComplete ? rows.columns.map((column) => column.value) : null;
				} else {
					this.#report({
						message: 'source for a multiple-column UPDATE item must be a sub-SELECT or ROW() expression',
						code: '0A000',
					}, source);
					values = null;
				}
				if (values !== null && values.length !== item.targets.length) {
					this.#report({ message: 'number of columns does not match number of values', code: '42601' }, source);
					values = null;
				}
				item.targets.forEach((inner, index) => {
					const column = this.#targetColumn(inner, target, statement);
					if (values !== null) this.#assign(values[index], column, inner, target, 'update');
				});
			}
		});
	}

	#writeCondition(where: Update['where'], level: Level): void {
		if (where === null || where.kind === 'currentOf') return;
		this.#prove(where, level);
		this.#inClause(level, 'WHERE', () => this.#condition(where, level, 'WHERE'));
	}

	#update(node: Update, parent: Level | null): Rows {
		const level = new Level(parent);
		this.#with(node.with, level);
		const target = this.#table(node.table.name, node.table.alias?.name ?? null, node.table);
		level.unreachable = [this.#itemOf(target)];
		this.#fromClause(node.from, level);
		const items = [this.#itemOf(target), ...level.items];
		level.items = items;
		this.#writeCondition(node.where, level);
		const proven = target.entries.map((entry) => entry.column).filter((column) => column.isProven);
		const rows = this.#returning(node.returning, level, items, target, { old: false, new: false });
		for (const column of proven) column.isProven = true;
		level.items = items;
		this.#set(node.assignments, target, level, 'update');
		return rows;
	}

	#delete(node: Delete, parent: Level | null): Rows {
		const level = new Level(parent);
		this.#with(node.with, level);
		const target = this.#table(node.table.name, node.table.alias?.name ?? null, node.table);
		level.unreachable = [this.#itemOf(target)];
		this.#fromClause(node.using, level);
		const items = [this.#itemOf(target), ...level.items];
		level.items = items;
		this.#writeCondition(node.where, level);
		return this.#returning(node.returning, level, items, target, { old: false, new: true });
	}

	#merge(node: Merge, parent: Level | null): Rows {
		const level = new Level(parent);
		this.#with(node.with, level);
		const target = this.#table(node.target.name, node.target.alias?.name ?? null, node.target);
		const targetItem = this.#itemOf(target);
		level.unreachable = [targetItem];
		this.#fromClause([node.source], level);
		const sources = level.items;
		// `RETURNING *` gives the columns of the source first.
		const all = [...sources, targetItem];
		level.items = all;
		level.unreachable = all;
		this.#inClause(level, 'JOIN conditions', () => this.#condition(node.condition, level, 'JOIN/ON'));
		for (const clause of node.whenClauses) {
			const visible = clause.match === 'matched' ? all : clause.match === 'notMatchedByTarget' ? sources : [targetItem];
			level.items = visible;
			const { condition, action } = clause;
			if (condition !== null) {
				this.#inClause(level, 'MERGE WHEN conditions', () => this.#condition(condition, level, 'WHEN'));
			}
			if (action.kind === 'mergeUpdate') this.#set(action.assignments, target, level, 'merge');
			if (action.kind === 'mergeInsert') this.#mergeInsert(action, target, level);
		}
		if (node.whenClauses.some((clause) => clause.match === 'notMatchedBySource')) {
			for (const item of sources) item.source.isNullable = true;
		}
		return this.#returning(node.returning, level, all, target, { old: true, new: true });
	}

	#mergeInsert(
		action: Extract<Merge['whenClauses'][number]['action'], { kind: 'mergeInsert' }>,
		target: Source,
		level: Level,
	): void {
		const columns = action.columns.length > 0
			? action.columns.map((column) => this.#targetColumn(column, target, 'merge'))
			: (target.relation?.columns ?? []);
		const isKnown = action.columns.length > 0 || (target.relation !== null && target.isComplete);
		const nodes = action.values ?? [];
		this.#inClause(level, 'VALUES', () => {
			const values = nodes.map((item) => this.#expression(item, level));
			if (isKnown && values.length > columns.length) {
				this.#report(
					{ message: 'INSERT has more expressions than target columns', code: '42601' },
					values[columns.length].node,
				);
			} else if (action.columns.length > values.length && action.values !== null) {
				this.#report(
					{ message: 'INSERT has more target columns than expressions', code: '42601' },
					action.columns[values.length],
				);
			}
			values.forEach((value, index) =>
				this.#assign(
					value,
					columns[index] ?? null,
					action.columns[index] ?? null,
					target,
					'insert',
					action.overriding !== null,
				)
			);
		});
		this.#checkRequired(target, action.values === null ? [] : columns.slice(0, nodes.length), isKnown, action);
	}

	/** Reads a statement and gives its result. */
	statement(node: PreparableStatement): Rows {
		const rows = this.#preparable(node, null);
		rows.columns.forEach((column, index) => {
			rows.columns[index] = { ...column, value: this.#settle(column.value) };
		});
		for (const [number, state] of this.parameters) {
			const open = state.reads.find((read) => !read.isTyped);
			if (open === undefined || state.isObscured) continue;
			// A use that nothing types is an error also when another use gives the parameter a type.
			this.#report({
				message: `could not determine data type of parameter $${number}`,
				code: state.type === null ? '42P18' : '42P08',
			}, open.node);
		}
		return rows;
	}
}

/** The query or the write of a statement, or null for a statement without one. */
function preparableOf(statement: AstNode): PreparableStatement | null {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
		case 'insert':
		case 'update':
		case 'delete':
		case 'merge':
			return statement;
		case 'createView':
		case 'createMaterializedView':
		case 'createTableAs':
			return statement.query;
		default:
			return null;
	}
}

const catalogs = new WeakMap<TypedSchema, Catalog>();

/** The catalog of a description, which is built once for each object. */
function catalogOf(schema: TypedSchema | undefined): Catalog {
	if (schema === undefined) return new Catalog(undefined);
	let catalog = catalogs.get(schema);
	if (catalog === undefined) {
		catalog = new Catalog(schema);
		catalogs.set(schema, catalog);
	}
	return catalog;
}

export interface AnalyzeTypesOptions {
	/** The description of the database. Without it, only the expressions over literals and casts have types. */
	readonly schema?: TypedSchema;
}

/**
 * Reads the types of a statement as Postgres does: the columns of its result, its parameters, and the places that Postgres
 * rejects. The statement is a query, an INSERT, an UPDATE, a DELETE or a MERGE, or a view, a materialized view or a table
 * from a query. Another statement gives an empty result.
 *
 * @example
 * const { columns, parameters } = analyzeTypes(ast, { schema });
 * columns[0].type?.name; // 'int8'
 */
export function analyzeTypes(statement: AstNode, options: AnalyzeTypesOptions = {}): TypeAnalysis {
	const { schema } = options;
	const node = preparableOf(statement);
	const catalog = catalogOf(schema);
	const run = (nullableParameters: ReadonlySet<number>) => {
		const analysis = new Analysis(schema, catalog, nullableParameters);
		const rows = node === null ? null : analysis.statement(node);
		return { analysis, rows };
	};
	let { analysis, rows } = run(new Set());
	const nullable = [...analysis.parameters].filter(([, state]) => state.isNullable).map(([number]) => number);
	// The uses of a parameter before the one that lets it be NULL count too.
	if (nullable.length > 0) ({ analysis, rows } = run(new Set(nullable)));
	const { problems } = analysis;
	return {
		columns: (rows?.columns ?? []).map(({ name, value }) => ({ name, type: value.type, isNullable: value.isNullable })),
		isComplete: rows?.isComplete ?? true,
		parameters: [...analysis.parameters].sort(([left], [right]) => left - right).map(([number, state]) => ({
			number,
			type: state.type,
			isNullable: state.isNullable,
		})),
		problems: [...problems.values()].sort((left, right) => left.start - right.start),
		typeOf: (child) => analysis.typeOf(child),
	};
}
