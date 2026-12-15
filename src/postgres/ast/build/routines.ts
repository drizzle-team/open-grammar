import type { CstNode } from '../../../core/types.ts';
import { childrenOfKind, nodeAt, wordOf } from '../../cst-helpers.ts';
import { type BuildContext, childOf, createNode, findChild, findFilledChild, hasToken, productionOf, unexpectedNode } from '../cst.ts';
import { buildStatementNode } from '../registry.ts';
import type {
	AlterFunction,
	AtomicBlock,
	CreateFunction,
	DropAggregate,
	DropFunction,
	FunctionCost,
	FunctionCreateOption,
	FunctionDefinition,
	FunctionLanguage,
	FunctionLeakproof,
	FunctionOption,
	FunctionParallel,
	FunctionReturn,
	FunctionRows,
	FunctionSecurity,
	FunctionSetting,
	FunctionStrictness,
	FunctionSupport,
	FunctionTransforms,
	FunctionVolatility,
	FunctionWindow,
	ReturnsTable,
} from '../types/routines.ts';
import type { Statement } from '../types/statement.ts';
import { buildExpression, buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildNumericOnly } from './options.ts';
import { buildSetResetClause } from './settings.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildAggregateSignatureList, buildFunctionParameter, buildFunctionParameters, buildFunctionSignature, buildFunctionSignatureList } from './signatures.ts';
import { buildFunctionType, buildTypeName } from './type-names.ts';

/** Builds a CreateFunctionStmt: CREATE FUNCTION or CREATE PROCEDURE. */
export function buildCreateFunction(ctx: BuildContext, node: CstNode): CreateFunction {
	const production = productionOf(node);
	const tableColumns = findChild(node, 'table_func_column_list');
	const returnType = findChild(node, 'func_return');
	let returns: CreateFunction['returns'] = null;
	if (tableColumns !== null) {
		returns = createNode<ReturnsTable>(tableColumns, {
			kind: 'returnsTable',
			columns: childrenOfKind(tableColumns, 'table_func_column').map((item) => buildFunctionParameter(ctx, item)),
		});
	} else if (returnType !== null) {
		returns = buildFunctionType(ctx, childOf(returnType, 'func_type'));
	}
	const options = findFilledChild(node, 'opt_createfunc_opt_list');
	return createNode<CreateFunction>(node, {
		kind: 'createFunction',
		isProcedure: production.includes('PROCEDURE'),
		hasOrReplace: findFilledChild(node, 'opt_or_replace') !== null,
		name: buildQualifiedName(ctx, childOf(node, 'func_name')),
		parameters: buildFunctionParameters(ctx, childOf(node, 'func_args_with_defaults')),
		returns,
		options: options === null ? [] : childrenOfKind(childOf(options, 'createfunc_opt_list'), 'createfunc_opt_item').map((item) => buildCreateOption(ctx, item)),
		body: buildRoutineBody(ctx, childOf(node, 'opt_routine_body')),
	});
}

function buildRoutineBody(ctx: BuildContext, node: CstNode): FunctionReturn | AtomicBlock | null {
	switch (productionOf(node)) {
		case '':
			return null;
		case 'ReturnStmt':
			return buildReturn(ctx, nodeAt(node, 0));
		case 'BEGIN_P ATOMIC routine_body_stmt_list END_P': {
			const statements: (Statement | FunctionReturn)[] = [];
			for (const item of routineBodyItems(childOf(node, 'routine_body_stmt_list'))) {
				const inner = nodeAt(item, 0);
				if (inner.kind === 'ReturnStmt') statements.push(buildReturn(ctx, inner));
				// An empty `stmt` is the empty statement between two semicolons.
				else if (inner.children.length > 0) statements.push(buildStatementNode(ctx, nodeAt(inner, 0)));
			}
			return createNode<AtomicBlock>(node, { kind: 'atomicBlock', statements });
		}
	}
	throw unexpectedNode(node);
}

/** The items of a routine_body_stmt_list. The list nests once per item, because each item ends with a semicolon. */
function routineBodyItems(list: CstNode): CstNode[] {
	const items: CstNode[] = [];
	for (let current: CstNode | null = list; current !== null && current.children.length > 0; current = findChild(current, 'routine_body_stmt_list')) {
		items.push(childOf(current, 'routine_body_stmt'));
	}
	return items.reverse();
}

/** The types of a transform_type_list, which nests once per item. */
function transformTypes(list: CstNode): CstNode[] {
	const types: CstNode[] = [];
	for (let current: CstNode | null = list; current !== null; current = findChild(current, 'transform_type_list')) types.push(childOf(current, 'Typename'));
	return types.reverse();
}

function buildReturn(ctx: BuildContext, node: CstNode): FunctionReturn {
	return createNode<FunctionReturn>(node, { kind: 'functionReturn', value: buildExpression(ctx, childOf(node, 'a_expr')) });
}

/** The string of NonReservedWord_or_Sconst. */
export function buildWordOrString(ctx: BuildContext, node: CstNode): string {
	const constant = findChild(node, 'Sconst');
	return constant === null ? wordOf(ctx.source, node) : buildStringLiteral(ctx, constant).value;
}

function buildCreateOption(ctx: BuildContext, node: CstNode): FunctionCreateOption {
	switch (productionOf(node)) {
		case 'AS func_as': {
			const strings = childrenOfKind(childOf(node, 'func_as'), 'Sconst').map((item) => buildStringLiteral(ctx, item).value);
			return createNode<FunctionDefinition>(node, { kind: 'functionDefinition', definition: strings[0], linkSymbol: strings[1] ?? null });
		}
		case 'LANGUAGE NonReservedWord_or_Sconst':
			return createNode<FunctionLanguage>(node, { kind: 'functionLanguage', language: buildWordOrString(ctx, childOf(node, 'NonReservedWord_or_Sconst')) });
		case 'TRANSFORM transform_type_list':
			return createNode<FunctionTransforms>(node, {
				kind: 'functionTransforms',
				types: transformTypes(childOf(node, 'transform_type_list')).map((item) => buildTypeName(ctx, item)),
			});
		case 'WINDOW':
			return createNode<FunctionWindow>(node, { kind: 'functionWindow' });
		case 'common_func_opt_item':
			return buildFunctionOption(ctx, nodeAt(node, 0));
	}
	throw unexpectedNode(node);
}

/** Builds a common_func_opt_item: an option of both CREATE FUNCTION and ALTER FUNCTION. */
export function buildFunctionOption(ctx: BuildContext, node: CstNode): FunctionOption {
	const production = productionOf(node);
	switch (production) {
		case 'CALLED ON NULL_P INPUT_P':
			return createNode<FunctionStrictness>(node, { kind: 'functionStrictness', isStrict: false });
		case 'RETURNS NULL_P ON NULL_P INPUT_P':
		case 'STRICT_P':
			return createNode<FunctionStrictness>(node, { kind: 'functionStrictness', isStrict: true });
		case 'IMMUTABLE':
			return createNode<FunctionVolatility>(node, { kind: 'functionVolatility', volatility: 'immutable' });
		case 'STABLE':
			return createNode<FunctionVolatility>(node, { kind: 'functionVolatility', volatility: 'stable' });
		case 'VOLATILE':
			return createNode<FunctionVolatility>(node, { kind: 'functionVolatility', volatility: 'volatile' });
		case 'EXTERNAL SECURITY DEFINER':
		case 'SECURITY DEFINER':
			return createNode<FunctionSecurity>(node, { kind: 'functionSecurity', isDefiner: true });
		case 'EXTERNAL SECURITY INVOKER':
		case 'SECURITY INVOKER':
			return createNode<FunctionSecurity>(node, { kind: 'functionSecurity', isDefiner: false });
		case 'LEAKPROOF':
			return createNode<FunctionLeakproof>(node, { kind: 'functionLeakproof', isLeakproof: true });
		case 'NOT LEAKPROOF':
			return createNode<FunctionLeakproof>(node, { kind: 'functionLeakproof', isLeakproof: false });
		case 'COST NumericOnly':
			return createNode<FunctionCost>(node, { kind: 'functionCost', cost: buildNumericOnly(ctx, childOf(node, 'NumericOnly')) });
		case 'ROWS NumericOnly':
			return createNode<FunctionRows>(node, { kind: 'functionRows', rows: buildNumericOnly(ctx, childOf(node, 'NumericOnly')) });
		case 'SUPPORT any_name':
			return createNode<FunctionSupport>(node, { kind: 'functionSupport', function: buildQualifiedName(ctx, childOf(node, 'any_name')) });
		case 'FunctionSetResetClause':
			return createNode<FunctionSetting>(node, { kind: 'functionSetting', setting: buildSetResetClause(ctx, nodeAt(node, 0)) });
		case 'PARALLEL ColId':
			return createNode<FunctionParallel>(node, { kind: 'functionParallel', mode: wordOf(ctx.source, childOf(node, 'ColId')) });
	}
	throw unexpectedNode(node);
}

/** Builds an AlterFunctionStmt. `RESTRICT` at the end adds nothing. */
export function buildAlterFunction(ctx: BuildContext, node: CstNode): AlterFunction {
	return createNode<AlterFunction>(node, {
		kind: 'alterFunction',
		objectType: routineObjectType(node),
		function: buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes')),
		options: childrenOfKind(childOf(node, 'alterfunc_opt_list'), 'common_func_opt_item').map((item) => buildFunctionOption(ctx, item)),
	});
}

/** The object type of a statement with the keyword FUNCTION, PROCEDURE or ROUTINE. */
export function routineObjectType(node: CstNode): 'function' | 'procedure' | 'routine' {
	const keyword = node.children[1];
	if (keyword.type === 'token') {
		if (keyword.kind === 'FUNCTION') return 'function';
		if (keyword.kind === 'PROCEDURE') return 'procedure';
		if (keyword.kind === 'ROUTINE') return 'routine';
	}
	throw unexpectedNode(node);
}

/** Builds a RemoveFuncStmt: `DROP FUNCTION | PROCEDURE | ROUTINE [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export function buildDropFunction(ctx: BuildContext, node: CstNode): DropFunction {
	return createNode<DropFunction>(node, {
		kind: 'dropFunction',
		objectType: routineObjectType(node),
		hasIfExists: hasToken(node, 'IF_P'),
		functions: buildFunctionSignatureList(ctx, childOf(node, 'function_with_argtypes_list')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/** Builds a RemoveAggrStmt: `DROP AGGREGATE [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export function buildDropAggregate(ctx: BuildContext, node: CstNode): DropAggregate {
	return createNode<DropAggregate>(node, {
		kind: 'dropAggregate',
		hasIfExists: hasToken(node, 'IF_P'),
		aggregates: buildAggregateSignatureList(ctx, childOf(node, 'aggregate_with_argtypes_list')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}
