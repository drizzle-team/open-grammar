import assert from 'node:assert/strict';
import type { Expression, Statement, TypeName } from '../../../dialects/postgres/src/ast/index.ts';
import { createDocument } from '../../../dialects/postgres/src/document.ts';
import { astHelpers } from '../../kit/ast-helpers.ts';

export const { ast, data, statementData, expression, expressionData, assertSameAst } = astHelpers<
	Statement,
	Expression
>(createDocument);

/** The type of `SELECT CAST(x AS <text>)` as plain data without offsets. */
export function typeData(text: string): unknown {
	const cast = expression(`CAST(x AS ${text})`);
	assert.equal(cast.kind, 'cast');
	return data((cast as { type: TypeName }).type);
}

export const column = (...name: string[]) => ({ kind: 'columnReference', name });
export const integer = (value: number) => ({ kind: 'integerLiteral', value });
export const string = (value: string) => ({ kind: 'stringLiteral', value });
export const binary = (operator: string, left: unknown, right: unknown) => ({
	kind: 'binaryExpression',
	operator: [operator],
	left,
	right,
});

export function type(name: string[], fields: Record<string, unknown> = {}) {
	return {
		kind: 'typeName',
		name,
		modifiers: [],
		arrayBounds: [],
		isSetOf: false,
		intervalFields: null,
		isColumnTypeReference: false,
		...fields,
	};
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

/** The options of a sequence. The fields that the caller does not give are null. */
export function sequenceOptions(fields: Record<string, unknown> = {}) {
	return {
		kind: 'sequenceOptions',
		dataType: null,
		startValue: null,
		restart: null,
		increment: null,
		minValue: null,
		maxValue: null,
		cache: null,
		isCyclic: null,
		ownedBy: null,
		sequenceName: null,
		persistence: null,
		...fields,
	};
}
