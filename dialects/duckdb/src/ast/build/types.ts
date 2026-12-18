import type { CstNode } from '../../../../../shared/parser/types.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import { childOf, childrenOfKind, createNode, createNodeAt, findChild, hasToken, nodeAt, productionOf, tokenAt, unexpectedNode, valueOf, wordOf, type BuildContext } from '../cst.ts';
import type { Expression, Type, TypeField, TypeName } from '../types/expressions.ts';
import { buildExpression, buildExpressionList, buildOptionalExpressionList, numberLiteral } from './expressions.ts';
import { attributeNames } from './names.ts';

function iconstModifier(ctx: BuildContext, node: CstNode): Expression[] {
	const number = findChild(node, 'Iconst');
	return number === null ? [] : [numberLiteral(ctx, number, ctx.source.slice(number.start, number.end))];
}

/** The modifiers of `opt_type_modifiers`. */
function typeModifiers(ctx: BuildContext, node: CstNode | null): Expression[] {
	if (node === null || node.children.length === 0) return [];
	return buildOptionalExpressionList(ctx, childOf(node, 'opt_expr_list_opt_comma'));
}

/**
 * A keyword type with the name that DuckDB gives it: `INT` and `INTEGER` are `INTEGER`, `REAL` is `FLOAT`, `DOUBLE
 * PRECISION` is `DOUBLE`, `DEC` and `NUMERIC` are `DECIMAL`, and the character types are `VARCHAR`.
 */
export function keywordTypeName(ctx: BuildContext, node: CstNode): TypeName {
	const type = (name: string, modifiers: readonly Expression[]): TypeName => createNode(node, 'typeName', { name: [name], modifiers });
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
export function buildSimpleType(ctx: BuildContext, node: CstNode): TypeName {
	const inner = nodeAt(node, 0);
	switch (inner.kind) {
		case 'GenericType':
			return createNode(node, 'typeName', { name: [wordOf(ctx, childOf(inner, 'type_name_token'))], modifiers: typeModifiers(ctx, findChild(inner, 'opt_type_modifiers')) });
		case 'ConstInterval':
			return createNode(node, 'typeName', { name: ['INTERVAL'], modifiers: iconstModifier(ctx, node) });
		default: {
			const type = keywordTypeName(ctx, inner);
			return createNodeAt(node, node.start, node.end, 'typeName', { name: type.name, modifiers: type.modifiers });
		}
	}
}

function buildQualifiedTypeName(ctx: BuildContext, node: CstNode, modifiers: readonly Expression[]): TypeName {
	return createNode(node, 'typeName', { name: [valueOf(ctx.source, tokenAt(node, 0)), ...childrenOfKind(node, 'ColLabel').map((label) => wordOf(ctx, label))], modifiers });
}

/** `colid_type_list`, which nests once per item. */
function buildTypeFields(ctx: BuildContext, node: CstNode): TypeField[] {
	const levels: CstNode[] = [];
	for (let current: CstNode | null = node; current !== null; current = findChild(current, 'colid_type_list')) levels.push(current);
	return levels.reverse().map((level) => {
		const name = childOf(level, 'ColId');
		const type = childOf(level, 'Typename');
		return createNodeAt(level, name.start, type.end, 'typeField', { name: wordOf(ctx, name), type: buildType(ctx, type) });
	});
}

/** `type_list`. */
export function buildTypeList(ctx: BuildContext, node: CstNode): Type[] {
	return childrenOfKind(node, 'Typename').map((item) => buildType(ctx, item));
}

/** The bounds of `opt_array_bounds` around a type: `[]` is a list, and `[n]` an array of n items. The first bound is the innermost. */
function withArrayBounds(ctx: BuildContext, element: Type, node: CstNode | null, start: number): Type {
	if (node === null) return element;
	const levels: CstNode[] = [];
	for (let current = node; current.children.length > 0; current = nodeAt(current, 0)) levels.push(current);
	let result = element;
	for (let index = levels.length - 1; index >= 0; index--) {
		const level = levels[index];
		const size = findChild(level, 'a_expr');
		if (findChild(level, 'opt_slice_bound') !== null) throw new AstBuildError('A slice cannot follow a type.');
		result =
			size === null
				? createNodeAt(level, start, level.end, 'listType', { elementType: result })
				: createNodeAt(level, start, level.end, 'arrayType', { elementType: result, size: buildExpression(ctx, size) });
	}
	return result;
}

/**
 * `Typename`. `ROW` is a struct, `SETOF` adds nothing, and `t ARRAY` is `t[]`. The name of a type of a name keeps its
 * spelling, such as `int4`.
 */
export function buildType(ctx: BuildContext, node: CstNode): Type {
	const text = productionOf(ctx, node);
	const bounds = findChild(node, 'opt_array_bounds');
	const simple = findChild(node, 'SimpleTypename');
	const qualified = findChild(node, 'qualified_typename');
	let element: Type;
	if (text.includes('RowOrStruct') || text.startsWith('UNION')) {
		const list = findChild(node, 'colid_type_list');
		const fields = list === null ? [] : buildTypeFields(ctx, list);
		const end = list === null ? node.children[0].end : node.children[3].end;
		element = text.startsWith('UNION') ? createNodeAt(node, node.start, end, 'unionType', { fields }) : createNodeAt(node, node.start, end, 'structType', { fields });
	} else if (text.startsWith('MAP') || text.startsWith('TUPLE')) {
		const list = findChild(node, 'type_list');
		const types = list === null ? [] : buildTypeList(ctx, list);
		const end = list === null ? node.children[0].end : node.children[3].end;
		element = text.startsWith('MAP') ? createNodeAt(node, node.start, end, 'mapType', { types }) : createNodeAt(node, node.start, end, 'tupleType', { types });
	} else if (simple !== null) {
		element = buildSimpleType(ctx, simple);
	} else if (qualified !== null) {
		const modifiers = findChild(node, 'opt_type_modifiers');
		element = buildQualifiedTypeName(ctx, qualified, typeModifiers(ctx, modifiers));
	} else {
		throw unexpectedNode(node);
	}
	if (hasToken(node, 'ARRAY')) {
		const size = findChild(node, 'Iconst');
		return size === null
			? createNodeAt(node, element.start, node.end, 'listType', { elementType: element })
			: createNodeAt(node, element.start, node.end, 'arrayType', { elementType: element, size: numberLiteral(ctx, size, ctx.source.slice(size.start, size.end)) });
	}
	return withArrayBounds(ctx, element, bounds, element.start);
}

/** `func_type`: a type, or `t.c%TYPE`. */
export function buildFunctionType(ctx: BuildContext, node: CstNode): Type {
	const type = findChild(node, 'Typename');
	if (type !== null) return buildType(ctx, type);
	const name = childOf(node, 'type_function_name');
	return createNode(node, 'columnTypeReference', { name: [wordOf(ctx, name), ...attributeNames(ctx, childOf(node, 'attrs'))] });
}

/** `opt_Typename`, or null for an empty node. */
export function buildOptionalType(ctx: BuildContext, node: CstNode | null): Type | null {
	if (node === null || node.children.length === 0) return null;
	return buildType(ctx, childOf(node, 'Typename'));
}
