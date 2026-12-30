import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	childOf,
	childrenOfKind,
	createNode,
	createNodeAt,
	findChild,
	hasToken,
	matchProduction,
	nodeAt,
	tokenAt,
	unexpectedNode,
	valueOf,
	wordOf,
} from '../cst.ts';
import type { Expression, Type, TypeField, TypeName } from '../types/expressions.ts';
import { buildExpression, buildExpressionList, buildOptionalExpressionList, numberLiteral } from './expressions.ts';

function iconstModifier(
	ctx: BuildContext,
	node: CstNodes['CharacterWithoutLength' | 'ConstDatetime' | 'opt_float' | 'CharacterWithLength' | 'SimpleTypename'],
): Expression[] {
	const number = findChild(node, 'Iconst');
	return number === null ? [] : [numberLiteral(ctx, number, ctx.source.slice(number.start, number.end))];
}

/** The modifiers of `opt_type_modifiers`. */
function typeModifiers(ctx: BuildContext, node: CstNodes['opt_type_modifiers'] | null): Expression[] {
	if (node === null || node.children.length === 0) return [];
	return buildOptionalExpressionList(ctx, childOf(node, 'opt_expr_list_opt_comma'));
}

/**
 * A keyword type with the name that DuckDB gives it: `INT` and `INTEGER` are `INTEGER`, `REAL` is `FLOAT`, `DOUBLE
 * PRECISION` is `DOUBLE`, `DEC` and `NUMERIC` are `DECIMAL`, and the character types are `VARCHAR`.
 */
export function keywordTypeName(
	ctx: BuildContext,
	node: CstNodes['Character' | 'Numeric' | 'ConstDatetime' | 'Bit' | 'ConstBit' | 'ConstCharacter'],
): TypeName {
	const type = (name: string, modifiers: readonly Expression[]): TypeName =>
		createNode(node, 'typeName', { name: [name], modifiers });
	switch (node.kind) {
		case 'Numeric': {
			const first = node.children[0];
			const word = first.type === 'token' ? first.kind : '';
			switch (word) {
				case 'INT_P':
				case 'INTEGER':
					return type('INTEGER', []);
				case 'SMALLINT':
				case 'BIGINT':
				case 'BOOLEAN_P':
					return type(word.replace('_P', ''), []);
				case 'REAL':
					return type('FLOAT', []);
				case 'FLOAT_P':
					return type('FLOAT', iconstModifier(ctx, childOf(node, 'opt_float')));
				case 'DOUBLE_P':
					return type('DOUBLE', []);
				default:
					return type('DECIMAL', typeModifiers(ctx, findChild(node, 'opt_type_modifiers')));
			}
		}
		case 'Bit':
		case 'ConstBit': {
			const list = findChild(nodeAt(node, 0), 'expr_list_opt_comma');
			return type('BIT', list === null ? [] : buildExpressionList(ctx, list));
		}
		case 'Character':
		case 'ConstCharacter':
			return type('VARCHAR', iconstModifier(ctx, nodeAt(node, 0)));
		case 'ConstDatetime': {
			const isTimestamp = hasToken(node, 'TIMESTAMP');
			const zone = childOf(node, 'opt_timezone');
			const base = isTimestamp ? 'TIMESTAMP' : 'TIME';
			return type(hasToken(zone, 'WITH_LA') ? `${base} WITH TIME ZONE` : base, iconstModifier(ctx, node));
		}
		default:
			throw unexpectedNode(node);
	}
}

/** `SimpleTypename`. `INTERVAL` with a unit is `INTERVAL`. */
export function buildSimpleType(ctx: BuildContext, node: CstNodes['SimpleTypename']): TypeName {
	const inner = nodeAt(node, 0);
	switch (inner.kind) {
		case 'GenericType':
			return createNode(node, 'typeName', {
				name: [wordOf(ctx, childOf(inner, 'type_name_token'))],
				modifiers: typeModifiers(ctx, findChild(inner, 'opt_type_modifiers')),
			});
		case 'ConstInterval':
			return createNode(node, 'typeName', { name: ['INTERVAL'], modifiers: iconstModifier(ctx, node) });
		default: {
			const type = keywordTypeName(ctx, inner);
			return createNodeAt(node, node.start, node.end, 'typeName', { name: type.name, modifiers: type.modifiers });
		}
	}
}

function buildQualifiedTypeName(
	ctx: BuildContext,
	node: CstNodes['qualified_typename'],
	modifiers: readonly Expression[],
): TypeName {
	return createNode(node, 'typeName', {
		name: [
			valueOf(ctx.source, tokenAt(node, 0)),
			...childrenOfKind(node, 'ColLabel').map((label) => wordOf(ctx, label)),
		],
		modifiers,
	});
}

/** `colid_type_list`, which nests once per item. */
function buildTypeFields(ctx: BuildContext, node: CstNodes['colid_type_list']): TypeField[] {
	const levels: CstNodes['colid_type_list'][] = [];
	for (
		let current: CstNodes['colid_type_list'] | null = node;
		current !== null;
		current = findChild(current, 'colid_type_list')
	) levels.push(current);
	return levels.reverse().map((level) => {
		const name = childOf(level, 'ColId');
		const type = childOf(level, 'Typename');
		return createNodeAt(level, name.start, type.end, 'typeField', {
			name: wordOf(ctx, name),
			type: buildType(ctx, type),
		});
	});
}

/** `type_list`. */
export function buildTypeList(ctx: BuildContext, node: CstNodes['type_list']): Type[] {
	return childrenOfKind(node, 'Typename').map((item) => buildType(ctx, item));
}

/** The bounds of `opt_array_bounds` around a type: `[]` is a list, and `[n]` an array of n items. The first bound is the innermost. */
function withArrayBounds(
	ctx: BuildContext,
	element: Type,
	node: CstNodes['opt_array_bounds'] | null,
	start: number,
): Type {
	if (node === null) return element;
	const levels: CstNodes['opt_array_bounds'][] = [];
	for (
		let current: CstNodes['opt_array_bounds'] | null = node;
		current !== null && current.children.length > 0;
		current = findChild(current, 'opt_array_bounds')
	) levels.push(current);
	let result = element;
	for (let index = levels.length - 1; index >= 0; index--) {
		const level = levels[index];
		const size = findChild(level, 'a_expr');
		if (findChild(level, 'opt_slice_bound') !== null) throw new AstBuildError('A slice cannot follow a type.');
		result = size === null
			? createNodeAt(level, start, level.end, 'listType', { elementType: result })
			: createNodeAt(level, start, level.end, 'arrayType', { elementType: result, size: buildExpression(ctx, size) });
	}
	return result;
}

/**
 * `Typename`. `ROW` is a struct, `SETOF` adds nothing, and `t ARRAY` is `t[]`. The name of a type of a name keeps its
 * spelling, such as `int4`.
 */
export function buildType(ctx: BuildContext, node: CstNodes['Typename']): Type {
	const { text, matched } = matchProduction(ctx, node);
	let element: Type;
	switch (text) {
		case 'RowOrStruct opt_array_bounds':
			element = createNodeAt(node, node.start, matched.children[0].end, 'structType', { fields: [] });
			break;
		case 'RowOrStruct ( colid_type_list ) opt_array_bounds':
			element = createNodeAt(node, node.start, matched.children[3].end, 'structType', {
				fields: buildTypeFields(ctx, matched.children[2]),
			});
			break;
		case 'UNION ( colid_type_list ) opt_array_bounds':
			element = createNodeAt(node, node.start, matched.children[3].end, 'unionType', {
				fields: buildTypeFields(ctx, matched.children[2]),
			});
			break;
		case 'MAP opt_array_bounds':
			element = createNodeAt(node, node.start, matched.children[0].end, 'mapType', { types: [] });
			break;
		case 'MAP ( type_list ) opt_array_bounds':
			element = createNodeAt(node, node.start, matched.children[3].end, 'mapType', {
				types: buildTypeList(ctx, matched.children[2]),
			});
			break;
		case 'TUPLE ( type_list ) opt_array_bounds':
			element = createNodeAt(node, node.start, matched.children[3].end, 'tupleType', {
				types: buildTypeList(ctx, matched.children[2]),
			});
			break;
		default: {
			const simple = findChild(matched, 'SimpleTypename');
			element = simple !== null
				? buildSimpleType(ctx, simple)
				: buildQualifiedTypeName(
					ctx,
					childOf(matched, 'qualified_typename'),
					typeModifiers(ctx, findChild(matched, 'opt_type_modifiers')),
				);
		}
	}
	if (hasToken(node, 'ARRAY')) {
		const size = findChild(node, 'Iconst');
		return size === null
			? createNodeAt(node, element.start, node.end, 'listType', { elementType: element })
			: createNodeAt(node, element.start, node.end, 'arrayType', {
				elementType: element,
				size: numberLiteral(ctx, size, ctx.source.slice(size.start, size.end)),
			});
	}
	return withArrayBounds(ctx, element, findChild(node, 'opt_array_bounds'), element.start);
}

/** `opt_Typename`, or null for an empty node. */
export function buildOptionalType(ctx: BuildContext, node: CstNodes['opt_Typename'] | null): Type | null {
	if (node === null || node.children.length === 0) return null;
	return buildType(ctx, childOf(node, 'Typename'));
}
