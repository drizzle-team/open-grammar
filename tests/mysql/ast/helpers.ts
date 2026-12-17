import assert from 'node:assert/strict';
import { createDocument, type DocumentOptions, type Expression, type Select, type Statement } from '../../../dialects/mysql/src/index.ts';

/** The AST of a source with one statement. */
export function ast(sql: string, options: DocumentOptions = {}): Statement {
	const document = createDocument(sql, options);
	assert.equal(document.statements.length, 1, `Expected one statement in ${sql}`);
	assert.deepEqual(document.errors, [], sql);
	return document.ast(0);
}

/** The AST as plain data without the offsets, for `deepStrictEqual`. */
export function data(value: unknown): unknown {
	return JSON.parse(JSON.stringify(value, (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item)));
}

/** The AST of a statement as plain data without offsets. */
export function statementData(sql: string, options: DocumentOptions = {}): unknown {
	return data(ast(sql, options));
}

/** The expression of `SELECT <text>`. */
export function expression(text: string, options: DocumentOptions = {}): Expression {
	const statement = ast(`SELECT ${text}`, options) as Select;
	return statement.targets[0].expression;
}

/** The expression of `SELECT <text>` as plain data without offsets. */
export function expressionData(text: string, options: DocumentOptions = {}): unknown {
	return data(expression(text, options));
}

/** Checks that each source gives the same AST data as the first. */
export function assertSameAst(sources: string[], build: (sql: string) => unknown = statementData): void {
	const expected = build(sources[0]);
	for (const source of sources.slice(1)) assert.deepStrictEqual(build(source), expected, `${source} differs from ${sources[0]}`);
}

export const column = (...name: string[]) => ({ kind: 'columnReference', name });
export const integer = (value: number) => ({ kind: 'integerLiteral', value });
export const string = (value: string, characterSet: string | null = null) => ({ kind: 'stringLiteral', value, characterSet });
export const binary = (operator: string, left: unknown, right: unknown) => ({ kind: 'binaryExpression', operator: [operator], left, right });
export const target = (expression: unknown, alias: string | null = null) => ({ kind: 'target', expression, alias });
export const alias = (name: string, columns: string[] = []) => ({ kind: 'alias', name, columns });
export const tail = { with: null, orderBy: [], limit: null, offset: null, into: null, locking: [] };

export function relation(name: string[], fields: Record<string, unknown> = {}) {
	return { kind: 'relation', name, alias: null, partitions: [], indexHints: [], tableSample: null, ...fields };
}

export function select(fields: Record<string, unknown> = {}) {
	return {
		kind: 'select',
		targets: [],
		from: [],
		where: null,
		groupBy: [],
		having: null,
		windows: [],
		...tail,
		hint: null,
		isDistinct: false,
		modifiers: [],
		hasRollup: false,
		qualify: null,
		...fields,
	};
}

export function call(name: string[], argumentList: unknown[], fields: Record<string, unknown> = {}) {
	return { kind: 'functionCall', name, arguments: argumentList, hasStar: false, isDistinct: false, orderBy: [], over: null, separator: null, characterSet: null, nullTreatment: null, isAbsentOnNull: false, isFromLast: false, ...fields };
}

export function join(joinType: string, left: unknown, right: unknown, fields: Record<string, unknown> = {}) {
	return { kind: 'join', joinType, isNatural: false, left, right, on: null, using: [], isStraight: false, ...fields };
}
