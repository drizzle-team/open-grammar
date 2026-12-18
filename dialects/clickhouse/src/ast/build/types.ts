import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, findNode, isNodePart, isTokenPart, itemsOf, nodeOf, partsOf, tokenPartsOf, type BuildContext } from '../cst.ts';
import type { TypeArgument, TypeName } from '../types/expressions.ts';
import { buildExpression } from './expressions.ts';
import { buildNumber, columnNameOf, nameOf, stringOfToken } from './names.ts';

/**
 * A data type: the name with its spelling, the words of a name of several words with one space between them, and the
 * arguments in brackets.
 */
export function buildDataType(ctx: BuildContext, node: CstNode): TypeName {
	const parts = partsOf(node);
	const words = [nameOf(ctx, parts[0])];
	for (const part of parts.slice(1)) {
		if (isTokenPart(part, 'CHAR', 'CHARACTER')) words.push(ctx.source.slice(part.start, part.end));
		else if (isNodePart(part, 'type_name_suffix')) words.push(...tokenPartsOf(part).map((token) => ctx.source.slice(token.start, token.end)));
	}
	const list = findNode(node, 'type_argument_list');
	return createNodeOf(node, { kind: 'typeName', name: words.join(' '), arguments: itemsOf(list, 'type_argument').map((item) => buildTypeArgument(ctx, item)) });
}

function buildTypeArgument(ctx: BuildContext, node: CstNode): TypeArgument {
	const parts = partsOf(node);
	const [first, second] = parts;
	const last = parts[parts.length - 1];
	if (isTokenPart(first, 'SKIP')) {
		if (isTokenPart(second, 'REGEXP')) return createNodeOf(node, { kind: 'typePathSkip', path: null, pattern: stringOfToken(ctx, last as CstToken) });
		return createNodeOf(node, { kind: 'typePathSkip', path: isNodePart(second, 'dotted_path') ? columnNameOf(ctx, second) : nameOf(ctx, second), pattern: null });
	}
	if (isTokenPart(first, 'SHARED')) {
		const name = isNodePart(second, 'dotted_path') ? columnNameOf(ctx, second) : nameOf(ctx, second);
		return createNodeOf(node, { kind: 'namedTypeElement', name, type: buildDataType(ctx, last as CstNode), isShared: true });
	}
	if (isTokenPart(first, '-')) return buildNumber(ctx, second as CstToken, true, first.start);
	if (isTokenPart(first, 'STRING')) {
		const number = last as CstToken;
		const isNegative = parts.some((part) => isTokenPart(part, '-'));
		const value = Number(ctx.source.slice(number.start, number.end).replaceAll('_', ''));
		return createNodeOf(node, { kind: 'enumElement', name: stringOfToken(ctx, first), value: isNegative ? -value : value });
	}
	if (isNodePart(first, 'constant')) {
		const value = buildExpression(ctx, first);
		if (parts.length === 1) return value;
		return createNodeOf(node, { kind: 'cast', expression: value, type: buildDataType(ctx, last as CstNode), isTry: false });
	}
	if (isNodePart(first, 'data_type')) return buildDataType(ctx, first);
	if (isNodePart(first, 'dotted_path')) return createNodeOf(node, { kind: 'namedTypeElement', name: columnNameOf(ctx, first), type: buildDataType(ctx, nodeOf(node, 'data_type')), isShared: false });
	if (isNodePart(first, 'name')) {
		if (isTokenPart(second, '=')) return createNodeOf(node, { kind: 'typeParameter', name: nameOf(ctx, first), value: buildExpression(ctx, last as CstNode) });
		return createNodeOf(node, { kind: 'namedTypeElement', name: nameOf(ctx, first), type: buildDataType(ctx, nodeOf(node, 'data_type')), isShared: false });
	}
	throw unexpectedNode(node);
}
