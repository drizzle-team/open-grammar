import {
	childOf,
	createNode,
	findChild,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstElement } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, nodeAt, wordOf } from '../cst.ts';
import type { AllColumns, StringLiteral } from '../types/expressions.ts';
import type { UtilityOption, UtilityOptionList, UtilityOptionValue } from '../types/utility.ts';
import { buildStringLiteral } from './expressions.ts';
import { buildNumericOnly } from './options.ts';
import { buildBooleanOrString } from './settings.ts';

/** An option without a value, such as `VERBOSE` of the old syntax `EXPLAIN VERBOSE`. */
export function flagOption(cst: CstElement, name: string): UtilityOption {
	return createNode<UtilityOption>(cst, { kind: 'utilityOption', name, value: null });
}

/** An option with a string value, such as `FORMAT csv` of the old COPY syntax `CSV`. */
export function stringOption(cst: CstElement, name: string, value: StringLiteral): UtilityOption {
	return createNode<UtilityOption>(cst, { kind: 'utilityOption', name, value });
}

/** Builds a utility_option_list. */
export function buildUtilityOptionList(ctx: BuildContext, list: CstNodes['utility_option_list']): UtilityOption[] {
	return childrenOfKind(list, 'utility_option_elem').map((item) => {
		const name = childOf(item, 'utility_option_name');
		const argument = childOf(item, 'utility_option_arg');
		return createNode<UtilityOption>(item, {
			kind: 'utilityOption',
			name: productionOf(ctx, name) === 'NonReservedWord'
				? wordOf(ctx.source, name)
				: productionOf(ctx, name) === 'analyze_keyword'
				? 'analyze'
				: 'format',
			value: argument.children.length === 0 ? null : buildOptionArgument(ctx, argument),
		});
	});
}

/** Builds an opt_utility_option_list: `(options)` or nothing. */
export function buildOptionalUtilityOptions(
	ctx: BuildContext,
	node: CstNodes['opt_utility_option_list'],
): UtilityOption[] {
	const list = findChild(node, 'utility_option_list');
	return list === null ? [] : buildUtilityOptionList(ctx, list);
}

/** Builds a utility_option_arg or copy_generic_opt_arg that is not empty. */
function buildOptionArgument(
	ctx: BuildContext,
	node: CstNodes['utility_option_arg' | 'copy_generic_opt_arg'],
): UtilityOptionValue {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'opt_boolean_or_string':
			return buildBooleanOrString(ctx, nodeAt(matched, 0));
		case 'NumericOnly':
			return buildNumericOnly(ctx, nodeAt(matched, 0));
		case '*':
			return createNode<AllColumns>(node, { kind: 'allColumns', qualifier: [] });
		case 'DEFAULT':
			return createNode<StringLiteral>(node, { kind: 'stringLiteral', value: 'default' });
		case '( copy_generic_opt_arg_list )':
			return createNode<UtilityOptionList>(node, {
				kind: 'utilityOptionList',
				values: childrenOfKind(childOf(matched, 'copy_generic_opt_arg_list'), 'copy_generic_opt_arg_list_item').map((
					item,
				) => buildBooleanOrString(ctx, nodeAt(item, 0))),
			});
	}
	throw unexpectedNode(node);
}

/** Builds a copy_generic_opt_list: the options of `COPY ... (FORMAT csv, HEADER)`. */
export function buildCopyGenericOptions(ctx: BuildContext, list: CstNodes['copy_generic_opt_list']): UtilityOption[] {
	return childrenOfKind(list, 'copy_generic_opt_elem').map((item) => {
		const label = findChild(item, 'ColLabel');
		const argument = childOf(item, 'copy_generic_opt_arg');
		return createNode<UtilityOption>(item, {
			kind: 'utilityOption',
			name: label === null ? 'format' : wordOf(ctx.source, label),
			value: argument.children.length === 0 ? null : buildOptionArgument(ctx, argument),
		});
	});
}

/** Builds a copy_opt_item of the old COPY syntax as the option of the list syntax that means the same. */
export function buildCopyOldOption(ctx: BuildContext, node: CstNodes['copy_opt_item']): UtilityOption {
	const production = productionOf(ctx, node);
	const text = (name: string, value: string): UtilityOption =>
		stringOption(node, name, createNode<StringLiteral>(node.children[0], { kind: 'stringLiteral', value }));
	const withString = (name: string): UtilityOption =>
		stringOption(node, name, buildStringLiteral(ctx, childOf(node, 'Sconst')));
	const withColumns = (name: string): UtilityOption => {
		const columns = findChild(node, 'columnList');
		const value: UtilityOptionValue = columns === null
			? createNode<AllColumns>(node.children[node.children.length - 1], { kind: 'allColumns', qualifier: [] })
			: createNode<UtilityOptionList>(columns, {
				kind: 'utilityOptionList',
				values: childrenOfKind(columns, 'columnElem').map((item) =>
					createNode<StringLiteral>(item, { kind: 'stringLiteral', value: wordOf(ctx.source, item) })
				),
			});
		return createNode<UtilityOption>(node, { kind: 'utilityOption', name, value });
	};
	switch (production) {
		case 'BINARY':
			return text('format', 'binary');
		case 'CSV':
			return text('format', 'csv');
		case 'JSON':
			return text('format', 'json');
		case 'FREEZE':
			return flagOption(node, 'freeze');
		case 'HEADER_P':
			return flagOption(node, 'header');
		case 'DELIMITER opt_as Sconst':
			return withString('delimiter');
		case 'NULL_P opt_as Sconst':
			return withString('null');
		case 'QUOTE opt_as Sconst':
			return withString('quote');
		case 'ESCAPE opt_as Sconst':
			return withString('escape');
		case 'ENCODING Sconst':
			return withString('encoding');
		case 'FORCE QUOTE columnList':
		case 'FORCE QUOTE *':
			return withColumns('force_quote');
		case 'FORCE NOT NULL_P columnList':
		case 'FORCE NOT NULL_P *':
			return withColumns('force_not_null');
		case 'FORCE NULL_P columnList':
		case 'FORCE NULL_P *':
			return withColumns('force_null');
	}
	throw unexpectedNode(node);
}
