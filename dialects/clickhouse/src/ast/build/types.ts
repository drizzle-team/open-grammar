import { matchProduction } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	createNodeOf,
	findNode,
	hasPart,
	isNodePart,
	isTokenPart,
	itemsOf,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type { TypeArgument, TypeName } from '../types/expressions.ts';
import { buildExpression } from './expressions.ts';
import { buildNumber, columnNameOf, nameOf, stringOfToken } from './names.ts';

/**
 * A data type: the name with its spelling, the words of a name of several words with one space between them, and the
 * arguments in brackets.
 */
export function buildDataType(ctx: BuildContext, node: CstNodes['data_type']): TypeName {
	const parts = partsOf(node);
	const words = [nameOf(ctx, parts[0])];
	for (const part of parts.slice(1)) {
		if (isTokenPart(part, 'CHAR', 'CHARACTER')) words.push(ctx.source.slice(part.start, part.end));
		else if (isNodePart(part, 'type_name_suffix')) {
			words.push(...tokenPartsOf(part).map((token) => ctx.source.slice(token.start, token.end)));
		}
	}
	const list = findNode(node, 'type_argument_list');
	return createNodeOf(node, {
		kind: 'typeName',
		name: words.join(' '),
		arguments: itemsOf(list, 'type_argument').map((item) => buildTypeArgument(ctx, item)),
	});
}

function buildTypeArgument(ctx: BuildContext, node: CstNodes['type_argument']): TypeArgument {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'constant':
			return buildExpression(ctx, matched.children[0]);
		case 'constant DOUBLE_COLON data_type':
			return createNodeOf(node, {
				kind: 'cast',
				expression: buildExpression(ctx, matched.children[0]),
				type: buildDataType(ctx, matched.children[2]),
				isTry: false,
			});
		case '- NUMBER':
			return buildNumber(ctx, matched.children[1], true, matched.children[0].start);
		case 'STRING = type_argument_optional_minus NUMBER': {
			const number = matched.children[3];
			const value = Number(ctx.source.slice(number.start, number.end).replaceAll('_', ''));
			return createNodeOf(node, {
				kind: 'enumElement',
				name: stringOfToken(ctx, matched.children[0]),
				value: hasPart(matched, '-') ? -value : value,
			});
		}
		case 'data_type':
			return buildDataType(ctx, matched.children[0]);
		case 'name data_type':
			return createNodeOf(node, {
				kind: 'namedTypeElement',
				name: nameOf(ctx, matched.children[0]),
				type: buildDataType(ctx, matched.children[1]),
				isShared: false,
			});
		case 'dotted_path data_type':
			return createNodeOf(node, {
				kind: 'namedTypeElement',
				name: columnNameOf(ctx, matched.children[0]),
				type: buildDataType(ctx, matched.children[1]),
				isShared: false,
			});
		case 'name = expression':
			return createNodeOf(node, {
				kind: 'typeParameter',
				name: nameOf(ctx, matched.children[0]),
				value: buildExpression(ctx, matched.children[2]),
			});
		case 'SKIP name':
			return createNodeOf(node, { kind: 'typePathSkip', path: nameOf(ctx, matched.children[1]), pattern: null });
		case 'SKIP dotted_path':
			return createNodeOf(node, { kind: 'typePathSkip', path: columnNameOf(ctx, matched.children[1]), pattern: null });
		case 'SKIP REGEXP STRING':
			return createNodeOf(node, { kind: 'typePathSkip', path: null, pattern: stringOfToken(ctx, matched.children[2]) });
		case 'SHARED name data_type':
			return createNodeOf(node, {
				kind: 'namedTypeElement',
				name: nameOf(ctx, matched.children[1]),
				type: buildDataType(ctx, matched.children[2]),
				isShared: true,
			});
		case 'SHARED dotted_path data_type':
			return createNodeOf(node, {
				kind: 'namedTypeElement',
				name: columnNameOf(ctx, matched.children[1]),
				type: buildDataType(ctx, matched.children[2]),
				isShared: true,
			});
	}
}
