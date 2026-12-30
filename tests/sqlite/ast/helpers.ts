import { createDocument, type Expression, type Statement } from '../../../dialects/sqlite/src/index.ts';
import { astHelpers } from '../../kit/ast-helpers.ts';

export const { ast, data, statementData, expression, expressionData, assertSameAst } = astHelpers<
	Statement,
	Expression
>(createDocument);

export const column = (...name: string[]) => ({ kind: 'columnReference', name, withoutColumn: null });
export const integer = (value: number) => ({ kind: 'integerLiteral', value });
export const string = (value: string) => ({ kind: 'stringLiteral', value });
export const binary = (operator: string, left: unknown, right: unknown) => ({
	kind: 'binaryExpression',
	operator: [operator],
	left,
	right,
});
export const target = (expression: unknown, alias: string | null = null) => ({ kind: 'target', expression, alias });
export const alias = (name: string) => ({ kind: 'alias', name });
export const tail = { with: null, orderBy: [], limit: null, offset: null };

export function relation(name: string[], fields: Record<string, unknown> = {}) {
	return { kind: 'relation', name, alias: null, indexedBy: null, canUseIndex: true, ...fields };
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
		filter: null,
		over: null,
		...fields,
	};
}

export function sortItem(expression: unknown, fields: Record<string, unknown> = {}) {
	return { kind: 'sortItem', expression, nulls: null, direction: 'asc', ...fields };
}
