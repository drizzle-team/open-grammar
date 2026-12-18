import { readProductionTexts } from '../../../../shared/ast/cst.ts';
import { ParseRunner } from '../../../../shared/parser/dialect-parser.ts';
import { grammarOf } from '../../../../shared/parser/parser.ts';
import type { CstNode, ParseError } from '../../../../shared/parser/types.ts';
import { buildIndexElement } from '../ast/build/dml.ts';
import { buildExpression } from '../ast/build/expressions.ts';
import { buildTypeName } from '../ast/build/type-names.ts';
import { nodeAt, type BuildContext } from '../ast/cst.ts';
import type { Expression, TypeName } from '../ast/types/expressions.ts';
import type { IndexElement } from '../ast/types/queries.ts';
import { queryDialect } from './dialect.ts';

/** The node that each clause gives. A clause has the name of its rule in `gram.y`. */
export interface ClauseNodes {
	/** An expression, as `pg_get_expr` gives a column default, the condition of a check or the predicate of an index. */
	readonly a_expr: Expression;
	/** A type name, such as `numeric(10, 2)[]`. */
	readonly Typename: TypeName;
	/** A column of an index with its options, such as `lower(email) DESC NULLS LAST`. */
	readonly index_elem: IndexElement;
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

interface NormalizeContext {
	readonly columnTypes: Readonly<Record<string, Plain | null>>;
	readonly table: string | undefined;
	readonly renamedColumns: Readonly<Record<string, string>>;
	/** The tables by the aliases that Postgres made for them, filled during the walk. */
	readonly tablesByAlias: Map<string, string>;
}

const literalKinds = new Set(['stringLiteral', 'integerLiteral', 'numericLiteral', 'booleanLiteral', 'nullLiteral']);

/** A `jsonb` value in one spelling, because Postgres stores the value and not its text. */
function canonicalJson(literal: Plain): Plain {
	try {
		return { ...literal, value: JSON.stringify(JSON.parse(literal.value as string)) };
	} catch {
		return literal;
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
function normalize(value: unknown, context: NormalizeContext): unknown {
	if (Array.isArray(value)) return value.map((item) => normalize(item, context));
	if (typeof value !== 'object' || value === null) return value;
	const node: Record<string, unknown> = {};
	for (const [field, child] of Object.entries(value)) {
		if (field !== 'start' && field !== 'end' && field !== 'cst') node[field] = normalize(child, context);
	}
	if (!isPlain(node)) return node;
	switch (node.kind) {
		case 'typeName':
		case 'functionCall': {
			const name = node.name as readonly string[];
			return name.length === 2 && name[0] === 'pg_catalog' ? { ...node, name: [name[1]] } : node;
		}
		case 'and':
		case 'or':
			return { ...node, operands: (node.operands as Plain[]).flatMap((operand) => (operand.kind === node.kind ? (operand.operands as Plain[]) : [operand])) };
		case 'inList':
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
		case 'target':
			return node.alias !== null && node.alias === targetName(node.expression as Plain) ? { ...node, alias: null } : node;
		case 'cast': {
			const inner = node.expression as Plain;
			// Postgres gives a literal the type that its place needs and stores the literal with a cast to that type.
			if (literalKinds.has(inner.kind)) return inner.kind === 'stringLiteral' && plainTypeName(node.type as Plain) === 'jsonb' ? canonicalJson(inner) : inner;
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
	const type = parseType(options.type);
	const columnTypes = Object.fromEntries(Object.entries(options.columnTypes ?? {}).map(([name, text]) => [name, parseType(text)]));
	const keyOf = (source: string): string | null => {
		let ast: ClauseNodes[ClauseName] | null;
		try {
			ast = parseClause(clause, source).ast;
		} catch {
			return null;
		}
		if (ast === null) return null;
		const context: NormalizeContext = { columnTypes, table: options.table, renamedColumns: options.renamedColumns ?? {}, tablesByAlias: new Map() };
		let tree = normalize(ast, context) as Plain;
		// A subquery can use a column before the FROM clause that gives the alias, so the aliases need a second walk.
		if (context.tablesByAlias.size > 0) tree = normalize(tree, context) as Plain;
		if (type !== null && tree.kind === 'cast' && isSameType(tree.type as Plain, type)) tree = tree.expression as Plain;
		if (type !== null && tree.kind === 'stringLiteral' && plainTypeName(type) === 'jsonb') tree = canonicalJson(tree);
		return JSON.stringify(tree);
	};
	const leftKey = keyOf(left);
	const rightKey = keyOf(right);
	return leftKey === null || rightKey === null ? left.trim() === right.trim() : leftKey === rightKey;
}
