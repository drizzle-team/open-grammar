import { childOf, createNode, findChild, hasToken, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { IntegerLiteral, NumericLiteral } from '../types/expressions.ts';
import type { DefinitionArgument, DefinitionElement, KeywordArgument, OperatorArgument } from '../types/options.ts';
import { buildIntegerLiteral, buildNumericLiteral, buildStringLiteral } from './expressions.ts';
import { buildOperatorName } from './names.ts';
import { buildFunctionType } from './type-names.ts';

/** Builds `reloptions`: `( reloption_list )`. */
export function buildRelationOptions(ctx: BuildContext, node: CstNodes['reloptions']): DefinitionElement[] {
	return childrenOfKind(childOf(node, 'reloption_list'), 'reloption_elem').map((item) =>
		buildDefinitionElement(ctx, item)
	);
}

/** Builds `definition`: `( def_list )`. */
export function buildDefinition(ctx: BuildContext, node: CstNodes['definition']): DefinitionElement[] {
	return childrenOfKind(childOf(node, 'def_list'), 'def_elem').map((item) => buildDefinitionElement(ctx, item));
}

/** Builds a def_elem or reloption_elem: `name [= value]` or `namespace.name [= value]`. */
export function buildDefinitionElement(
	ctx: BuildContext,
	node: CstNodes['reloption_elem' | 'def_elem'],
): DefinitionElement {
	const labels = childrenOfKind(node, 'ColLabel');
	const value = findChild(node, 'def_arg');
	return createNode<DefinitionElement>(node, {
		kind: 'definitionElement',
		namespace: labels.length > 1 ? wordOf(ctx.source, labels[0]) : null,
		name: wordOf(ctx.source, labels[labels.length - 1]),
		value: value === null ? null : buildDefinitionArgument(ctx, value),
	});
}

/** Builds a def_arg. */
export function buildDefinitionArgument(
	ctx: BuildContext,
	node: CstNodes['def_arg' | 'operator_def_arg'],
): DefinitionArgument {
	const child = node.children[0];
	if (child.type === 'token') {
		if (child.kind !== 'NONE') throw unexpectedNode(node);
		return createNode<KeywordArgument>(node, { kind: 'keywordArgument', keyword: 'none' });
	}
	switch (child.kind) {
		case 'func_type':
			return buildFunctionType(ctx, child);
		case 'reserved_keyword':
			return createNode<KeywordArgument>(node, { kind: 'keywordArgument', keyword: wordOf(ctx.source, child) });
		case 'qual_all_Op':
			return createNode<OperatorArgument>(node, { kind: 'operatorArgument', operator: buildOperatorName(ctx, child) });
		case 'Sconst':
			return buildStringLiteral(ctx, child);
		case 'NumericOnly':
			return buildNumericOnly(ctx, child);
	}
	throw unexpectedNode(node);
}

/** Builds a NumericOnly: an integer or a numeric constant with an optional sign. */
export function buildNumericOnly(ctx: BuildContext, node: CstNodes['NumericOnly']): IntegerLiteral | NumericLiteral {
	const first = node.children[0];
	if (first.type === 'node') {
		// SignedIconst: Iconst, + Iconst or - Iconst.
		const constant = childOf(first, 'Iconst');
		const literal = buildIntegerLiteral(ctx, constant);
		return createNode<IntegerLiteral>(node, {
			kind: 'integerLiteral',
			value: hasToken(first, '-') ? -literal.value : literal.value,
		});
	}
	const token = node.children[node.children.length - 1];
	const literal = buildNumericLiteral(ctx, token);
	return createNode<NumericLiteral>(node, {
		kind: 'numericLiteral',
		value: hasToken(node, '-') ? `-${literal.value}` : literal.value,
	});
}
