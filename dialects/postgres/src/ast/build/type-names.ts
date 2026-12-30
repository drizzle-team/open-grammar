import {
	childOf,
	createImpliedNode,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, integerOf, nodeAt } from '../cst.ts';
import type { Expression, IntegerLiteral, IntervalFields, TypeName } from '../types/expressions.ts';
import type { QualifiedName } from '../types/node.ts';
import { buildExpressionList } from './expressions.ts';
import { buildQualifiedName } from './names.ts';

interface TypeParts {
	name: QualifiedName;
	modifiers: Expression[];
	intervalFields: IntervalFields | null;
}

/** Builds a `Typename` node. */
export function buildTypeName(ctx: BuildContext, node: CstNodes['Typename']): TypeName {
	if (node.kind !== 'Typename') throw unexpectedNode(node);
	const simple = childOf(node, 'SimpleTypename');
	const parts = buildSimpleTypeParts(ctx, simple, false);
	const arrayBounds: (number | null)[] = [];
	const bounds = findChild(node, 'opt_array_bounds');
	if (bounds !== null) {
		// opt_array_bounds nests once per dimension, with the innermost node first.
		const chain: CstNodes['opt_array_bounds'][] = [];
		for (
			let current: CstNodes['opt_array_bounds'] | null = bounds;
			current !== null && current.children.length > 0;
			current = findChild(current, 'opt_array_bounds')
		) {
			chain.push(current);
		}
		for (let index = chain.length - 1; index >= 0; index--) {
			const size = findChild(chain[index], 'Iconst');
			arrayBounds.push(size === null ? null : integerOf(ctx.source, size));
		}
	} else if (hasToken(node, 'ARRAY')) {
		const size = findChild(node, 'Iconst');
		arrayBounds.push(size === null ? null : integerOf(ctx.source, size));
	}
	return createNode<TypeName>(node, {
		kind: 'typeName',
		...parts,
		arrayBounds,
		isSetOf: hasToken(node, 'SETOF'),
		isColumnTypeReference: false,
	});
}

/** Builds a SimpleTypename node, as in XMLSERIALIZE. */
export function buildSimpleTypeName(ctx: BuildContext, node: CstNodes['SimpleTypename']): TypeName {
	return createNode<TypeName>(node, {
		kind: 'typeName',
		...buildSimpleTypeParts(ctx, node, false),
		arrayBounds: [],
		isSetOf: false,
		isColumnTypeReference: false,
	});
}

/** Builds a `func_type` node: a Typename or `name%TYPE`. */
export function buildFunctionType(ctx: BuildContext, node: CstNodes['func_type']): TypeName {
	const typeName = findChild(node, 'Typename');
	if (typeName !== null) return buildTypeName(ctx, typeName);
	const name = [
		...buildQualifiedName(ctx, childOf(node, 'type_function_name')),
		...buildQualifiedName(ctx, childOf(node, 'attrs')),
	];
	return createNode<TypeName>(node, {
		kind: 'typeName',
		name,
		modifiers: [],
		arrayBounds: [],
		intervalFields: null,
		isSetOf: hasToken(node, 'SETOF'),
		isColumnTypeReference: true,
	});
}

/**
 * Builds a type of a typed literal (ConstTypename or ConstInterval), such as `date` in `date '2020-01-01'`.
 * The interval fields and precision can follow the string, so an interval type takes the range of the whole literal.
 */
export function buildConstantTypeName(
	ctx: BuildContext,
	node: CstNodes['ConstTypename' | 'ConstInterval'],
	cst: CstNodes['ConstTypename' | 'AexprConst' | 'zone_value'],
	modifiers: Expression[],
	intervalFields: IntervalFields | null,
): TypeName {
	const parts = node.kind === 'ConstInterval'
		? { name: ['interval'], modifiers, intervalFields }
		: buildSimpleTypeParts(ctx, node, true);
	return createNode<TypeName>(cst, {
		kind: 'typeName',
		...parts,
		arrayBounds: [],
		isSetOf: false,
		isColumnTypeReference: false,
	});
}

/** Builds a type name from a function name, as in the typed literal `myschema.mytype 'x'`. */
export function buildTypeNameFromParts(
	cst: CstNodes['func_name' | 'AexprConst' | 'zone_value'],
	start: number,
	end: number,
	name: QualifiedName,
	modifiers: Expression[],
): TypeName {
	return createNodeAt<TypeName>(cst, start, end, {
		kind: 'typeName',
		name,
		modifiers,
		arrayBounds: [],
		intervalFields: null,
		isSetOf: false,
		isColumnTypeReference: false,
	});
}

function impliedLength(cst: CstNodes['BitWithoutLength' | 'CharacterWithoutLength']): IntegerLiteral {
	return createImpliedNode<IntegerLiteral>(cst, { kind: 'integerLiteral', value: 1 });
}

function optionalModifiers(ctx: BuildContext, node: CstNodes['opt_type_modifiers'] | null): Expression[] {
	if (node === null) return [];
	const list = findChild(node, 'expr_list');
	return list === null ? [] : buildExpressionList(ctx, list);
}

/**
 * The name and modifiers of SimpleTypename or ConstTypename. Outside a typed literal, `char` and `bit`
 * without a length have the implied length 1, as in Postgres. In a typed literal they have no length.
 */
function buildSimpleTypeParts(
	ctx: BuildContext,
	node: CstNodes['SimpleTypename' | 'ConstTypename'],
	isConstant: boolean,
): TypeParts {
	const child = nodeAt(node, 0);
	switch (child.kind) {
		case 'GenericType': {
			const name = [...buildQualifiedName(ctx, childOf(child, 'type_function_name'))];
			const qualifier = findChild(child, 'attrs');
			if (qualifier !== null) name.push(...buildQualifiedName(ctx, qualifier));
			return { name, modifiers: optionalModifiers(ctx, findChild(child, 'opt_type_modifiers')), intervalFields: null };
		}
		case 'Numeric':
			return buildNumericParts(ctx, child);
		case 'Bit':
		case 'ConstBit': {
			const inner = nodeAt(child, 0);
			const isVarying = findFilledChild(inner, 'opt_varying') !== null;
			const name = [isVarying ? 'varbit' : 'bit'];
			if (inner.kind === 'BitWithLength') {
				return { name, modifiers: buildExpressionList(ctx, childOf(inner, 'expr_list')), intervalFields: null };
			}
			return { name, modifiers: isVarying || isConstant ? [] : [impliedLength(inner)], intervalFields: null };
		}
		case 'Character':
		case 'ConstCharacter': {
			const inner = nodeAt(child, 0);
			const character = childOf(inner, 'character');
			const isVarying = hasToken(character, 'VARCHAR') || findFilledChild(character, 'opt_varying') !== null;
			const name = [isVarying ? 'varchar' : 'bpchar'];
			if (inner.kind === 'CharacterWithLength') {
				const length = childOf(inner, 'Iconst');
				return {
					name,
					modifiers: [
						createNode<IntegerLiteral>(length, { kind: 'integerLiteral', value: integerOf(ctx.source, length) }),
					],
					intervalFields: null,
				};
			}
			return { name, modifiers: isVarying || isConstant ? [] : [impliedLength(inner)], intervalFields: null };
		}
		case 'ConstDatetime': {
			const hasTimeZone = findChild(child, 'opt_timezone')?.children[0]?.kind === 'WITH_LA';
			const base = hasToken(child, 'TIMESTAMP') ? 'timestamp' : 'time';
			const precision = findChild(child, 'Iconst');
			return {
				name: [hasTimeZone ? (base === 'timestamp' ? 'timestamptz' : 'timetz') : base],
				modifiers: precision === null
					? []
					: [
						createNode<IntegerLiteral>(precision, { kind: 'integerLiteral', value: integerOf(ctx.source, precision) }),
					],
				intervalFields: null,
			};
		}
		case 'ConstInterval': {
			const precision = findChild(node, 'Iconst');
			if (precision !== null) {
				return {
					name: ['interval'],
					modifiers: [
						createNode<IntegerLiteral>(precision, { kind: 'integerLiteral', value: integerOf(ctx.source, precision) }),
					],
					intervalFields: null,
				};
			}
			const interval = buildInterval(ctx, childOf(node, 'opt_interval'));
			return { name: ['interval'], modifiers: interval.modifiers, intervalFields: interval.fields };
		}
		case 'JsonType':
			return { name: ['json'], modifiers: [], intervalFields: null };
	}
	throw unexpectedNode(child);
}

function buildNumericParts(ctx: BuildContext, node: CstNodes['Numeric']): TypeParts {
	const first = node.children[0];
	if (first.type !== 'token') throw unexpectedNode(node);
	switch (first.kind) {
		case 'INT_P':
		case 'INTEGER':
			return { name: ['int4'], modifiers: [], intervalFields: null };
		case 'SMALLINT':
			return { name: ['int2'], modifiers: [], intervalFields: null };
		case 'BIGINT':
			return { name: ['int8'], modifiers: [], intervalFields: null };
		case 'REAL':
			return { name: ['float4'], modifiers: [], intervalFields: null };
		case 'DOUBLE_P':
			return { name: ['float8'], modifiers: [], intervalFields: null };
		case 'BOOLEAN_P':
			return { name: ['bool'], modifiers: [], intervalFields: null };
		case 'FLOAT_P': {
			const precision = findChild(childOf(node, 'opt_float'), 'Iconst');
			return {
				name: [precision !== null && integerOf(ctx.source, precision) <= 24 ? 'float4' : 'float8'],
				modifiers: [],
				intervalFields: null,
			};
		}
		case 'DECIMAL_P':
		case 'DEC':
		case 'NUMERIC':
			return {
				name: ['numeric'],
				modifiers: optionalModifiers(ctx, findChild(node, 'opt_type_modifiers')),
				intervalFields: null,
			};
	}
	throw unexpectedNode(node);
}

const intervalFieldNames: Partial<Record<ProductionText<CstNodes['opt_interval']>, IntervalFields>> = {
	YEAR_P: 'year',
	MONTH_P: 'month',
	DAY_P: 'day',
	HOUR_P: 'hour',
	MINUTE_P: 'minute',
	interval_second: 'second',
	'YEAR_P TO MONTH_P': 'yearToMonth',
	'DAY_P TO HOUR_P': 'dayToHour',
	'DAY_P TO MINUTE_P': 'dayToMinute',
	'DAY_P TO interval_second': 'dayToSecond',
	'HOUR_P TO MINUTE_P': 'hourToMinute',
	'HOUR_P TO interval_second': 'hourToSecond',
	'MINUTE_P TO interval_second': 'minuteToSecond',
};

/** The fields and the precision of `opt_interval`, such as `day to second(3)`. */
export function buildInterval(
	ctx: BuildContext,
	node: CstNodes['opt_interval'],
): { fields: IntervalFields | null; modifiers: Expression[] } {
	if (node.children.length === 0) return { fields: null, modifiers: [] };
	const fields = intervalFieldNames[productionOf(ctx, node)];
	if (fields === undefined) throw unexpectedNode(node);
	const second = findChild(node, 'interval_second');
	const precision = second === null ? null : findChild(second, 'Iconst');
	return {
		fields,
		modifiers: precision === null
			? []
			: [createNode<IntegerLiteral>(precision, { kind: 'integerLiteral', value: integerOf(ctx.source, precision) })],
	};
}
