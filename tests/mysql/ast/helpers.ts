import {
	createDocument,
	type DocumentOptions,
	type Expression,
	type Statement,
} from '../../../dialects/mysql/src/index.ts';
import { astHelpers } from '../../kit/ast-helpers.ts';

export const { ast, data, statementData, expression, expressionData, assertSameAst } = astHelpers<
	Statement,
	Expression,
	DocumentOptions
>(createDocument);

export const column = (...name: string[]) => ({ kind: 'columnReference', name });
export const integer = (value: number) => ({ kind: 'integerLiteral', value });
export const string = (value: string, characterSet: string | null = null) => ({
	kind: 'stringLiteral',
	value,
	characterSet,
});
export const binary = (operator: string, left: unknown, right: unknown) => ({
	kind: 'binaryExpression',
	operator: [operator],
	left,
	right,
});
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
	return {
		kind: 'functionCall',
		name,
		arguments: argumentList,
		hasStar: false,
		isDistinct: false,
		orderBy: [],
		over: null,
		separator: null,
		characterSet: null,
		nullTreatment: null,
		isAbsentOnNull: false,
		isFromLast: false,
		...fields,
	};
}

export function join(joinType: string, left: unknown, right: unknown, fields: Record<string, unknown> = {}) {
	return { kind: 'join', joinType, isNatural: false, left, right, on: null, using: [], isStraight: false, ...fields };
}
