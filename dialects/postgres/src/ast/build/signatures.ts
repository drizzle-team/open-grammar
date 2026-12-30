import {
	childOf,
	createNode,
	findChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { TypeName } from '../types/expressions.ts';
import type {
	AggregateSignature,
	FunctionParameter,
	FunctionParameterMode,
	FunctionSignature,
	OperatorSignature,
} from '../types/routines.ts';
import { buildExpression } from './expressions.ts';
import { buildOperatorName, buildQualifiedName } from './names.ts';
import { buildFunctionType, buildTypeName } from './type-names.ts';

/** Builds `function_with_argtypes`: `name (arguments)` or a name without parentheses. */
export function buildFunctionSignature(ctx: BuildContext, node: CstNodes['function_with_argtypes']): FunctionSignature {
	const name = findChild(node, 'func_name');
	if (name === null) {
		// `ColId`, `ColId indirection` or `type_func_name_keyword`: the name without an argument list.
		const parts = node.children.flatMap((child) =>
			buildQualifiedName(ctx, child as CstNodes['ColId' | 'type_func_name_keyword' | 'indirection'])
		);
		return createNode<FunctionSignature>(node, { kind: 'functionSignature', name: parts, parameters: null });
	}
	return createNode<FunctionSignature>(node, {
		kind: 'functionSignature',
		name: buildQualifiedName(ctx, name),
		parameters: buildFunctionParameters(ctx, childOf(node, 'func_args')),
	});
}

/** Builds `function_with_argtypes_list`. */
export function buildFunctionSignatureList(
	ctx: BuildContext,
	node: CstNodes['function_with_argtypes_list'],
): FunctionSignature[] {
	return childrenOfKind(node, 'function_with_argtypes').map((item) => buildFunctionSignature(ctx, item));
}

/** Builds `aggregate_with_argtypes`: `name (arguments)`. */
export function buildAggregateSignature(
	ctx: BuildContext,
	node: CstNodes['aggregate_with_argtypes'],
): AggregateSignature {
	return createNode<AggregateSignature>(node, {
		kind: 'aggregateSignature',
		name: buildQualifiedName(ctx, childOf(node, 'func_name')),
		...buildAggregateArguments(ctx, childOf(node, 'aggr_args')),
	});
}

/** Builds `aggregate_with_argtypes_list`. */
export function buildAggregateSignatureList(
	ctx: BuildContext,
	node: CstNodes['aggregate_with_argtypes_list'],
): AggregateSignature[] {
	return childrenOfKind(node, 'aggregate_with_argtypes').map((item) => buildAggregateSignature(ctx, item));
}

/** Builds `aggr_args`: `(*)`, `(arguments)`, `(ORDER BY arguments)` or `(arguments ORDER BY arguments)`. */
export function buildAggregateArguments(
	ctx: BuildContext,
	node: CstNodes['aggr_args'],
): { parameters: FunctionParameter[]; orderedParameters: FunctionParameter[] } {
	const lists = childrenOfKind(node, 'aggr_args_list').map((list) =>
		childrenOfKind(list, 'aggr_arg').map((item) => buildFunctionParameter(ctx, childOf(item, 'func_arg')))
	);
	switch (productionOf(ctx, node)) {
		case '( * )':
			return { parameters: [], orderedParameters: [] };
		case '( aggr_args_list )':
			return { parameters: lists[0], orderedParameters: [] };
		case '( ORDER BY aggr_args_list )':
			return { parameters: [], orderedParameters: lists[0] };
		case '( aggr_args_list ORDER BY aggr_args_list )':
			return { parameters: lists[0], orderedParameters: lists[1] };
	}
	throw unexpectedNode(node);
}

/** Builds `operator_with_argtypes`: `operator (left type, right type)`, where `NONE` stands for a missing operand. */
export function buildOperatorSignature(ctx: BuildContext, node: CstNodes['operator_with_argtypes']): OperatorSignature {
	const operands = buildOperatorArgumentTypes(ctx, childOf(node, 'oper_argtypes'));
	return createNode<OperatorSignature>(node, {
		kind: 'operatorSignature',
		name: buildOperatorName(ctx, childOf(node, 'any_operator')),
		...operands,
	});
}

/** Builds `operator_with_argtypes_list`. */
export function buildOperatorSignatureList(
	ctx: BuildContext,
	node: CstNodes['operator_with_argtypes_list'],
): OperatorSignature[] {
	return childrenOfKind(node, 'operator_with_argtypes').map((item) => buildOperatorSignature(ctx, item));
}

/** Builds `oper_argtypes`. */
export function buildOperatorArgumentTypes(
	ctx: BuildContext,
	node: CstNodes['oper_argtypes'],
): { leftType: TypeName | null; rightType: TypeName | null } {
	const types = childrenOfKind(node, 'Typename').map((item) => buildTypeName(ctx, item));
	switch (productionOf(ctx, node)) {
		case '( Typename , Typename )':
			return { leftType: types[0], rightType: types[1] };
		case '( NONE , Typename )':
			return { leftType: null, rightType: types[0] };
		case '( Typename , NONE )':
			return { leftType: types[0], rightType: null };
	}
	throw unexpectedNode(node);
}

/** Builds `func_args` or `func_args_with_defaults`: the parameters in parentheses. */
export function buildFunctionParameters(
	ctx: BuildContext,
	node: CstNodes['func_args_with_defaults' | 'func_args'],
): FunctionParameter[] {
	const list = findChild(node, 'func_args_list') ?? findChild(node, 'func_args_with_defaults_list');
	if (list === null) return [];
	if (list.kind === 'func_args_list') {
		return childrenOfKind(list, 'func_arg').map((item) => buildFunctionParameter(ctx, item));
	}
	return childrenOfKind(list, 'func_arg_with_default').map((item) => buildFunctionParameter(ctx, item));
}

/** Builds a `func_arg`, a `func_arg_with_default` or a `table_func_column`. */
export function buildFunctionParameter(
	ctx: BuildContext,
	node: CstNodes['func_arg_with_default' | 'func_arg' | 'table_func_column'],
): FunctionParameter {
	if (node.kind === 'func_arg_with_default') {
		const parameter = buildFunctionParameter(ctx, childOf(node, 'func_arg'));
		const value = findChild(node, 'a_expr');
		return createNode<FunctionParameter>(node, {
			...parameter,
			defaultValue: value === null ? null : buildExpression(ctx, value),
		});
	}
	const name = findChild(node, 'param_name');
	const mode = findChild(node, 'arg_class');
	return createNode<FunctionParameter>(node, {
		kind: 'functionParameter',
		name: name === null ? null : wordOf(ctx.source, name),
		mode: node.kind === 'table_func_column' ? 'table' : mode === null ? null : buildParameterMode(mode),
		type: buildFunctionType(ctx, childOf(node, 'func_type')),
		defaultValue: null,
	});
}

function buildParameterMode(node: CstNodes['arg_class']): FunctionParameterMode {
	if (hasToken(node, 'INOUT') || (hasToken(node, 'IN_P') && hasToken(node, 'OUT_P'))) return 'inOut';
	if (hasToken(node, 'IN_P')) return 'in';
	if (hasToken(node, 'OUT_P')) return 'out';
	if (hasToken(node, 'VARIADIC')) return 'variadic';
	throw unexpectedNode(node);
}
