import assert from 'node:assert/strict';
import { buildAst, type Expression, type Select, type Statement, type TypeName } from '../../../dialects/postgres/src/ast/index.ts';
import { parse } from '../../../dialects/postgres/src/dialect.ts';

/** Builds the AST of a source with one statement. */
export function ast(sql: string): Statement {
	const result = parse(sql);
	assert.equal(result.statements.length, 1, `Expected one statement in ${sql}`);
	return buildAst(sql, result.statements[0]);
}

/** The AST as plain data without the offsets, for `deepStrictEqual`. */
export function data(value: unknown): unknown {
	return JSON.parse(JSON.stringify(value, (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item)));
}

/** The AST of a statement as plain data without offsets. */
export function statementData(sql: string): unknown {
	return data(ast(sql));
}

/** The expression of `SELECT <text>`. */
export function expression(text: string): Expression {
	const statement = ast(`SELECT ${text}`) as Select;
	return statement.targets[0].expression;
}

/** The expression of `SELECT <text>` as plain data without offsets. */
export function expressionData(text: string): unknown {
	return data(expression(text));
}

/** The type of `SELECT CAST(x AS <text>)` as plain data without offsets. */
export function typeData(text: string): unknown {
	const cast = expression(`CAST(x AS ${text})`);
	assert.equal(cast.kind, 'cast');
	return data((cast as { type: TypeName }).type);
}

export const column = (...name: string[]) => ({ kind: 'columnReference', name });
export const integer = (value: number) => ({ kind: 'integerLiteral', value });
export const string = (value: string) => ({ kind: 'stringLiteral', value });
export const binary = (operator: string, left: unknown, right: unknown) => ({ kind: 'binaryExpression', operator: [operator], left, right });

export function type(name: string[], fields: Record<string, unknown> = {}) {
	return { kind: 'typeName', name, modifiers: [], arrayBounds: [], isSetOf: false, intervalFields: null, isColumnTypeReference: false, ...fields };
}

export function call(name: string[], argumentList: unknown[], fields: Record<string, unknown> = {}) {
	return {
		kind: 'functionCall',
		name,
		arguments: argumentList,
		hasStar: false,
		isDistinct: false,
		isVariadic: false,
		orderBy: [],
		withinGroup: [],
		filter: null,
		nullTreatment: null,
		over: null,
		...fields,
	};
}

export function sortItem(expression: unknown, fields: Record<string, unknown> = {}) {
	return { kind: 'sortItem', expression, direction: 'asc', usingOperator: null, nulls: null, ...fields };
}

export const target = (expression: unknown, alias: string | null = null) => ({ kind: 'target', expression, alias });

export function relation(name: string[], fields: Record<string, unknown> = {}) {
	return { kind: 'relation', name, isOnly: false, alias: null, tableSample: null, ...fields };
}

export const alias = (name: string, columns: string[] = []) => ({ kind: 'alias', name, columns });

export const tail = { with: null, orderBy: [], limit: null, offset: null, hasTies: false, locking: [] };

export function select(fields: Record<string, unknown> = {}) {
	return {
		kind: 'select',
		distinct: null,
		targets: [],
		into: null,
		from: [],
		where: null,
		groupBy: [],
		isGroupByDistinct: false,
		having: null,
		windows: [],
		...tail,
		...fields,
	};
}

/** Checks that each source gives the same AST data as the first. */
export function assertSameAst(sources: string[], build: (sql: string) => unknown = statementData): void {
	const expected = build(sources[0]);
	for (const source of sources.slice(1)) assert.deepStrictEqual(build(source), expected, `${source} differs from ${sources[0]}`);
}
