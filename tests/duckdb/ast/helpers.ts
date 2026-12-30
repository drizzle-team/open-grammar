import { createDocument, type Expression, type Statement } from '../../../dialects/duckdb/src/index.ts';
import { astHelpers } from '../../kit/ast-helpers.ts';

export const { ast, data, statementData, expression, expressionData, assertSameAst } = astHelpers<
	Statement,
	Expression
>(createDocument);

export const column = (...name: string[]) => ({ kind: 'columnReference', name });
export const integer = (value: number) => ({ kind: 'integerLiteral', value });
export const string = (value: string) => ({ kind: 'stringLiteral', value });
export const binary = (operator: string, left: unknown, right: unknown) => ({
	kind: 'binaryExpression',
	operator: [operator],
	left,
	right,
});
export const star = (fields: Record<string, unknown> = {}) => ({
	kind: 'allColumns',
	qualifier: [],
	exclude: [],
	replace: [],
	rename: [],
	...fields,
});
export const target = (expression: unknown, alias: string | null = null) => ({ kind: 'target', expression, alias });
export const tail = { with: null, orderBy: [], limit: null, isLimitPercent: false, offset: null, locking: [] };

export function relation(name: string[], fields: Record<string, unknown> = {}) {
	return { kind: 'relation', name, alias: null, at: null, sample: null, ...fields };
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
		isDistinct: false,
		distinctOn: [],
		into: null,
		isGroupByAll: false,
		qualify: null,
		sample: null,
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
		orderBy: [],
		over: null,
		filter: null,
		withinGroup: [],
		nullTreatment: null,
		isExportState: false,
		variadic: null,
		...fields,
	};
}
