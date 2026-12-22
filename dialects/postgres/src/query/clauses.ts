import { readProductionTexts } from '../../../../shared/ast/cst.ts';
import { ParseRunner } from '../../../../shared/parser/dialect-parser.ts';
import { grammarOf } from '../../../../shared/parser/parser.ts';
import type { CstNode, ParseError } from '../../../../shared/parser/types.ts';
import { buildTableConstraint } from '../ast/build/columns.ts';
import { buildIndexElement } from '../ast/build/dml.ts';
import { buildExpression } from '../ast/build/expressions.ts';
import { buildTypeName } from '../ast/build/type-names.ts';
import { nodeAt, type BuildContext } from '../ast/cst.ts';
import type { Expression, TypeName } from '../ast/types/expressions.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import type { IndexElement } from '../ast/types/queries.ts';
import type { TableConstraint } from '../ast/types/tables.ts';
import { queryDialect } from './dialect.ts';
import { momentOf } from './resolve.ts';

/** The node that each clause gives. A clause has the name of its rule in `gram.y`. */
export interface ClauseNodes {
	/** An expression, as `pg_get_expr` gives a column default, the condition of a check or the predicate of an index. */
	readonly a_expr: Expression;
	/** A type name, such as `numeric(10, 2)[]`. */
	readonly Typename: TypeName;
	/** A column of an index with its options, such as `lower(email) DESC NULLS LAST`. */
	readonly index_elem: IndexElement;
	/** A constraint of a table as `pg_get_constraintdef` gives it, such as `CHECK ((a > 0)) NOT VALID`. */
	readonly TableConstraint: TableConstraint;
}

export type ClauseName = keyof ClauseNodes;

export interface ParsedClause<C extends ClauseName = ClauseName> {
	/** The AST of the clause, or null if the text has an error. */
	readonly ast: ClauseNodes[C] | null;
	/** The root node. Its kind is `error` if the text has a syntax error. */
	readonly cst: CstNode;
	/** The first error as Postgres reports it, or no error. */
	readonly errors: readonly ParseError[];
}

const clauses: { readonly [C in ClauseName]: { readonly mode: string; readonly build: (ctx: BuildContext, node: CstNode) => ClauseNodes[C] } } = {
	a_expr: { mode: 'MODE_EXPRESSION', build: buildExpression },
	Typename: { mode: 'MODE_TYPE_NAME', build: buildTypeName },
	index_elem: { mode: 'MODE_INDEX_ELEMENT', build: buildIndexElement },
	TableConstraint: { mode: 'MODE_TABLE_CONSTRAINT', build: buildTableConstraint },
};

const runner = new ParseRunner(queryDialect, grammarOf(queryDialect.tables));
const productionTexts = readProductionTexts(queryDialect.tables);

/**
 * Parses a text that holds one clause and nothing else, for example a column default.
 *
 * @example
 * parseClause('a_expr', "lower(email) <> 'x'").ast?.kind; // 'binaryExpression'
 */
export function parseClause<C extends ClauseName>(clause: C, source: string): ParsedClause<C> {
	const { mode, build } = clauses[clause];
	const { cst, errors } = runner.parseClause(source, mode);
	const ast = errors.length > 0 ? null : build({ source, productionTexts, builders: {} }, nodeAt(cst, 1));
	return { ast, cst, errors };
}

export interface SameClauseOptions {
	/** The type of the column that owns the expression. A cast of the whole expression to this type makes no difference. */
	readonly type?: string;
	/** The types of the columns that the expression can name, by column name. A cast of a column to its own type makes no difference. */
	readonly columnTypes?: Readonly<Record<string, string>>;
	/** The table that owns the expression. A column with this table before its name is the column without it. */
	readonly table?: string;
	/** The new names of renamed columns of the table, by old name. Postgres renames a column in the expressions that use it. */
	readonly renamedColumns?: Readonly<Record<string, string>>;
}

export interface NormalizeContext {
	readonly columnTypes: Readonly<Record<string, Plain | null>>;
	readonly table: string | undefined;
	readonly renamedColumns: Readonly<Record<string, string>>;
	/** The tables by the aliases that Postgres made for them, filled during the walk. */
	readonly tablesByAlias: Map<string, string>;
}

const literalKinds = new Set(['stringLiteral', 'integerLiteral', 'numericLiteral', 'booleanLiteral', 'nullLiteral']);

const intervalUnits: Readonly<Record<string, readonly [part: 0 | 1 | 2, factor: number]>> = {
	year: [0, 12], yr: [0, 12], y: [0, 12], month: [0, 1], mon: [0, 1], week: [1, 7], w: [1, 7], day: [1, 1], d: [1, 1],
	hour: [2, 3_600_000_000], hr: [2, 3_600_000_000], h: [2, 3_600_000_000], minute: [2, 60_000_000], min: [2, 60_000_000], m: [2, 60_000_000],
	second: [2, 1_000_000], sec: [2, 1_000_000], s: [2, 1_000_000], millisecond: [2, 1000], ms: [2, 1000], microsecond: [2, 1], us: [2, 1],
};

/** An interval as months, days and microseconds, or the text if it has another form than `1 day 2 hours 00:00:03`. */
function canonicalInterval(text: string): string {
	const parts = [0, 0, 0];
	const pattern = /\s*(?:([+-]?)(\d+):(\d+)(?::(\d+(?:\.\d+)?))?|([+-]?\d+(?:\.\d+)?)\s*([a-z]+))/giy;
	let end = 0;
	for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
		end = pattern.lastIndex;
		if (match[6] === undefined) {
			const sign = match[1] === '-' ? -1 : 1;
			parts[2] += sign * (Number(match[2]) * 3_600_000_000 + Number(match[3]) * 60_000_000 + Math.round(Number(match[4] ?? 0) * 1_000_000));
			continue;
		}
		const word = match[6].toLowerCase();
		const unit = intervalUnits[word] ?? intervalUnits[word.replace(/s$/, '')];
		if (unit === undefined) return text;
		parts[unit[0]] += Math.round(Number(match[5]) * unit[1]);
	}
	return end > 0 && text.slice(end).trim() === '' ? `interval ${parts.join(' ')}` : text;
}

/** The elements of an array text such as `{"1 day",2 hours}`, each changed by `change`. */
const mapArrayText = (text: string, change: (element: string) => string): string =>
	text.replace(/"((?:[^"\\]|\\.)*)"|[^{},"\s][^{},"]*/g, (element, quoted: string | undefined) => (quoted === undefined ? change(element.trim()) : change(quoted.replace(/\\(.)/g, '$1'))));

const numberTypes = new Set(['int2', 'int4', 'int8', 'numeric', 'float4', 'float8']);

/** A string of the type in one spelling, for the types of which Postgres stores the value and not its text. */
function canonicalLiteral(literal: Plain, type: Plain): Plain {
	const name = (type.name as readonly string[]).at(-1);
	const isArray = (type.arrayBounds as readonly unknown[]).length > 0;
	const value = literal.value as string;
	const change = name === 'jsonb' || name === 'json' ? canonicalJson : name === 'timestamptz' ? canonicalMoment : name === 'timetz' ? canonicalTime : name === 'interval' ? canonicalInterval : null;
	if (change !== null) return { ...literal, value: isArray ? mapArrayText(value, change) : change(value) };
	if (name !== undefined && numberTypes.has(name) && !isArray) {
		// Postgres stores an integer outside the range of int4, and a negative number, as a string with a cast.
		const number = parseClause('a_expr', literal.value as string).ast as Plain | null;
		return number !== null && (number.kind === 'integerLiteral' || number.kind === 'numericLiteral') ? { ...literal, kind: number.kind, value: number.value } : literal;
	}
	return literal;
}

/** A point in time in one spelling: the time in UTC if the text has a time zone, else its fields. */
function canonicalMoment(text: string): string {
	const moment = momentOf(text);
	return moment === null ? text : (moment.instant ?? moment.fields);
}

/** A time of day in one spelling. */
const canonicalTime = (text: string): string => (momentOf(`2000-01-01 ${text}`) === null ? text : canonicalMoment(`2000-01-01 ${text}`));

/**
 * A `json` or `jsonb` value in one spelling, because a difference in white space or in the order of keys does not change the value: without white space, with the
 * keys of each object in order, and with each number as its text, so a large number keeps all its digits.
 */
function canonicalJson(text: string): string {
	const ordered = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(ordered);
		if (typeof value !== 'object' || value === null) return value;
		return Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)).map(([key, item]) => [key, ordered(item)]));
	};
	try {
		const numbers = (_key: string, value: unknown, context?: { source?: string }) => (typeof value === 'number' && context?.source !== undefined ? { '\u0000number': context.source } : value);
		return JSON.stringify(ordered(JSON.parse(text, numbers as (key: string, value: unknown) => unknown)));
	} catch {
		return text;
	}
}

type Plain = { readonly kind: string; readonly [field: string]: unknown };

/** The types between which Postgres casts a string without a change of the value. */
const stringTypes = new Set(['text', 'varchar', 'bpchar']);

const isPlain = (value: unknown): value is Plain => typeof value === 'object' && value !== null && typeof (value as Plain).kind === 'string';
const binary = (operator: string, left: unknown, right: unknown): Plain => ({ kind: 'binaryExpression', operator: [operator], left, right });
const typeKey = (type: unknown): string => JSON.stringify(type);
/** The name of a type without modifiers, or null for an array type and a type of a schema. */
const plainTypeName = (type: Plain): string | null => {
	const name = type.name as readonly string[];
	return name.length === 1 && (type.arrayBounds as readonly unknown[]).length === 0 ? name[0] : null;
};
/** Postgres writes the schema of a type only if the search path does not have it, so a type without a schema matches the type of any schema. */
const withoutSchema = (type: Plain): Plain => ({ ...type, name: (type.name as readonly string[]).slice(-1) });
const isSameType = (left: Plain, right: Plain): boolean => {
	const leftName = plainTypeName(left);
	const rightName = plainTypeName(right);
	if (leftName !== null && rightName !== null && stringTypes.has(leftName) && stringTypes.has(rightName)) return true;
	const hasBothSchemas = (left.name as readonly string[]).length > 1 && (right.name as readonly string[]).length > 1;
	return hasBothSchemas ? typeKey(left) === typeKey(right) : typeKey(withoutSchema(left)) === typeKey(withoutSchema(right));
};

/** The name that Postgres gives a target without an alias, for the expressions for which it writes this name as the alias. */
const targetName = (expression: Plain): string | null => {
	if (expression.kind === 'columnReference' || expression.kind === 'functionCall') return (expression.name as readonly string[]).at(-1) ?? null;
	return null;
};

function parseType(text: string | undefined): Plain | null {
	if (text === undefined) return null;
	const { ast } = parseClause('Typename', text);
	return ast === null ? null : (normalize(ast, { columnTypes: {}, table: undefined, renamedColumns: {}, tablesByAlias: new Map() }) as Plain);
}

/**
 * The tree without positions, in the form that Postgres stores: `IN` as `= ANY (ARRAY[...])`, `BETWEEN` as two
 * comparisons, `LIKE` as its operator, and without the casts, table names and aliases that Postgres adds or removes.
 */
export function normalize(value: unknown, context: NormalizeContext): unknown {
	if (Array.isArray(value)) return value.map((item) => normalize(item, context));
	if (typeof value !== 'object' || value === null) return value;
	const node: Record<string, unknown> = {};
	for (const [field, child] of Object.entries(value)) {
		if (field !== 'start' && field !== 'end' && field !== 'cst') node[field] = normalize(child, context);
	}
	if (!isPlain(node)) return node;
	switch (node.kind) {
		case 'typeName': {
			// `numeric(6)` is `numeric(6, 0)`.
			const modifiers = node.modifiers as readonly Plain[];
			const name = node.name as readonly string[];
			const withScale = name.at(-1) === 'numeric' && modifiers.length === 2 && modifiers[1].value === 0 ? { ...node, modifiers: [modifiers[0]] } : node;
			return name.length === 2 && name[0] === 'pg_catalog' ? { ...withScale, name: [name[1]] } : withScale;
		}
		case 'functionCall': {
			const name = node.name as readonly string[];
			return name.length === 2 && name[0] === 'pg_catalog' ? { ...node, name: [name[1]] } : node;
		}
		case 'and':
		case 'or':
			return { ...node, operands: (node.operands as Plain[]).flatMap((operand) => (operand.kind === node.kind ? (operand.operands as Plain[]) : [operand])) };
		case 'binaryExpression': {
			// Postgres stores a comparison of two rows as a comparison of each pair of items.
			const [operator] = node.operator as readonly string[];
			const [left, right] = [node.left, node.right] as Plain[];
			const isRowPair = isPlain(left) && isPlain(right) && left.kind === 'row' && right.kind === 'row' && (left.items as unknown[]).length === (right.items as unknown[]).length;
			if (!isRowPair || (node.operator as readonly string[]).length !== 1 || (operator !== '=' && operator !== '<>')) return node;
			return { kind: operator === '=' ? 'and' : 'or', operands: (left.items as unknown[]).map((item, index) => binary(operator, item, (right.items as unknown[])[index])) };
		}
		case 'inList':
			if ((node.values as unknown[]).length === 1) return binary(node.isNegated ? '<>' : '=', node.expression, (node.values as unknown[])[0]);
			return {
				kind: 'arrayComparison',
				expression: node.expression,
				operator: [node.isNegated ? '<>' : '='],
				quantifier: node.isNegated ? 'all' : 'any',
				array: { kind: 'arrayConstructor', elements: node.values },
			};
		case 'between':
			if (node.isSymmetric) return node;
			return node.isNegated
				? { kind: 'or', operands: [binary('<', node.expression, node.lower), binary('>', node.expression, node.upper)] }
				: { kind: 'and', operands: [binary('>=', node.expression, node.lower), binary('<=', node.expression, node.upper)] };
		case 'like':
			if (node.escape !== null) return node;
			return binary(`${node.isNegated ? '!' : ''}~~${node.isCaseInsensitive ? '*' : ''}`, node.expression, node.pattern);
		case 'columnReference': {
			let name = node.name as readonly string[];
			const table = name.length > 1 ? context.tablesByAlias.get(name[name.length - 2]) : undefined;
			if (table !== undefined) name = [...name.slice(0, -2), table, name[name.length - 1]];
			if (name.length > 1 && name[name.length - 2] === context.table) name = name.slice(-1);
			if (name.length === 1 && Object.hasOwn(context.renamedColumns, name[0])) name = [context.renamedColumns[name[0]]];
			return { ...node, name };
		}
		case 'indexElement': {
			const column = node.column as string | null;
			const direction = node.direction ?? 'asc';
			return {
				...node,
				column: column !== null && Object.hasOwn(context.renamedColumns, column) ? context.renamedColumns[column] : column,
				direction,
				nulls: node.nulls ?? (direction === 'desc' ? 'first' : 'last'),
			};
		}
		case 'relation': {
			// Postgres gives a table of a subquery the alias `name_1` if the name is already in use.
			const alias = node.alias as Plain | null;
			const name = (node.name as readonly string[]).at(-1);
			if (alias === null || !new RegExp(`^${name}_\\d+$`).test(alias.name as string) || (alias.columns as readonly unknown[]).length > 0) return node;
			context.tablesByAlias.set(alias.name as string, name as string);
			return { ...node, alias: null };
		}
		case 'case':
			// Postgres stores a CASE without ELSE with `ELSE NULL`.
			return isPlain(node.defaultResult) && node.defaultResult.kind === 'nullLiteral' ? { ...node, defaultResult: null } : node;
		case 'target':
			return node.alias !== null && node.alias === targetName(node.expression as Plain) ? { ...node, alias: null } : node;
		case 'cast': {
			const inner = node.expression as Plain;
			// Postgres gives a literal the type that its place needs and stores the literal with a cast to that type.
			if (literalKinds.has(inner.kind)) return inner.kind === 'stringLiteral' ? canonicalLiteral(inner, node.type as Plain) : inner;
			if (inner.kind === 'columnReference') {
				const name = inner.name as readonly string[];
				const columnType = context.columnTypes[name[name.length - 1]];
				if (columnType != null && isSameType(node.type as Plain, columnType)) return inner;
			}
			return node;
		}
		default:
			return node;
	}
}

/**
 * True if the two texts of one clause mean the same, for example the default of a column as the schema has it and as
 * `pg_get_expr` gives it. Parentheses, the case of keywords, the spelling of a type and the casts that Postgres adds
 * make no difference. A literal with a cast is equal to the literal without it, so a change of only the type of a
 * literal is not seen. A text with an error is equal only to the same text.
 *
 * @example
 * isSameClause('a_expr', "email <> 'x' and age in (1, 2)", "(((email)::text <> 'x'::text) AND (age = ANY (ARRAY[1, 2])))", { columnTypes: { email: 'varchar(255)' } }); // true
 * isSameClause('Typename', 'int', 'integer'); // true
 */
export function isSameClause(clause: ClauseName, left: string, right: string, options: SameClauseOptions = {}): boolean {
	const astOf = (source: string): ClauseNodes[ClauseName] | null => {
		try {
			return parseClause(clause, source).ast;
		} catch {
			return null;
		}
	};
	const leftAst = astOf(left);
	const rightAst = astOf(right);
	return leftAst === null || rightAst === null ? left.trim() === right.trim() : isSameNode(leftAst, rightAst, options);
}

/**
 * True if the two nodes mean the same, with the rules of `isSameClause`. The nodes can come from `parseClause`, from a
 * statement or from `walk`, for example the `expression` of two columns of an index.
 *
 * @example
 * isSameNode(parseClause('a_expr', 'a in (1, 2)').ast!, parseClause('a_expr', '(a = ANY (ARRAY[1, 2]))').ast!); // true
 */
export function isSameNode(left: AstNode, right: AstNode, options: SameClauseOptions = {}): boolean {
	const type = parseType(options.type);
	const columnTypes = Object.fromEntries(Object.entries(options.columnTypes ?? {}).map(([name, text]) => [name, parseType(text)]));
	const keyOf = (node: AstNode): string => {
		const context: NormalizeContext = { columnTypes, table: options.table, renamedColumns: options.renamedColumns ?? {}, tablesByAlias: new Map() };
		let tree = normalize(node, context) as Plain;
		// A subquery can use a column before the FROM clause that gives the alias, so the aliases need a second walk.
		if (context.tablesByAlias.size > 0) tree = normalize(tree, context) as Plain;
		if (type !== null && tree.kind === 'cast' && isSameType(tree.type as Plain, type)) tree = tree.expression as Plain;
		if (type !== null && tree.kind === 'stringLiteral') tree = canonicalLiteral(tree, type);
		return JSON.stringify(tree);
	};
	return keyOf(left) === keyOf(right);
}
