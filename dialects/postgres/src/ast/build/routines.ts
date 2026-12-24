import type { CstNodes } from '../../generated/cst.ts';
import { childrenOfKind, nodeAt, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createNode, findChild, findFilledChild, hasToken, matchProduction, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { buildStatementNode } from '../builder.ts';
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
export function buildCreateFunction(ctx: BuildContext, node: CstNodes['CreateFunctionStmt']): CreateFunction {
	const production = productionOf(ctx, node);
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

function buildRoutineBody(ctx: BuildContext, node: CstNodes['opt_routine_body']): FunctionReturn | AtomicBlock | null {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case '':
			return null;
		case 'ReturnStmt':
			return buildReturn(ctx, nodeAt(matched, 0));
		case 'BEGIN_P ATOMIC routine_body_stmt_list END_P': {
			const statements: (Statement | FunctionReturn)[] = [];
			for (const item of childrenOfKind(childOf(matched, 'routine_body_stmt_list'), 'routine_body_stmt')) {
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

function buildReturn(ctx: BuildContext, node: CstNodes['ReturnStmt']): FunctionReturn {
	return createNode<FunctionReturn>(node, { kind: 'functionReturn', value: buildExpression(ctx, childOf(node, 'a_expr')) });
}

/** The string of NonReservedWord_or_Sconst. */
export function buildWordOrString(ctx: BuildContext, node: CstNodes['NonReservedWord_or_Sconst']): string {
	const constant = findChild(node, 'Sconst');
	return constant === null ? wordOf(ctx.source, node) : buildStringLiteral(ctx, constant).value;
}

function buildCreateOption(ctx: BuildContext, node: CstNodes['createfunc_opt_item']): FunctionCreateOption {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'AS func_as': {
			const strings = childrenOfKind(childOf(matched, 'func_as'), 'Sconst').map((item) => buildStringLiteral(ctx, item).value);
			return createNode<FunctionDefinition>(node, { kind: 'functionDefinition', definition: strings[0], linkSymbol: strings[1] ?? null });
		}
		case 'LANGUAGE NonReservedWord_or_Sconst':
			return createNode<FunctionLanguage>(node, { kind: 'functionLanguage', language: buildWordOrString(ctx, childOf(matched, 'NonReservedWord_or_Sconst')) });
		case 'TRANSFORM transform_type_list':
			return createNode<FunctionTransforms>(node, {
				kind: 'functionTransforms',
				types: childrenOfKind(childOf(matched, 'transform_type_list'), 'Typename').map((item) => buildTypeName(ctx, item)),
			});
		case 'WINDOW':
			return createNode<FunctionWindow>(node, { kind: 'functionWindow' });
		case 'common_func_opt_item':
			return buildFunctionOption(ctx, nodeAt(matched, 0));
	}
	throw unexpectedNode(node);
}

/** Builds a common_func_opt_item: an option of both CREATE FUNCTION and ALTER FUNCTION. */
export function buildFunctionOption(ctx: BuildContext, node: CstNodes['common_func_opt_item']): FunctionOption {
	const { text: production, matched } = matchProduction(ctx, node);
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
			return createNode<FunctionCost>(node, { kind: 'functionCost', cost: buildNumericOnly(ctx, childOf(matched, 'NumericOnly')) });
		case 'ROWS NumericOnly':
			return createNode<FunctionRows>(node, { kind: 'functionRows', rows: buildNumericOnly(ctx, childOf(matched, 'NumericOnly')) });
		case 'SUPPORT any_name':
			return createNode<FunctionSupport>(node, { kind: 'functionSupport', function: buildQualifiedName(ctx, childOf(matched, 'any_name')) });
		case 'FunctionSetResetClause':
			return createNode<FunctionSetting>(node, { kind: 'functionSetting', setting: buildSetResetClause(ctx, nodeAt(matched, 0)) });
		case 'PARALLEL ColId':
			return createNode<FunctionParallel>(node, { kind: 'functionParallel', mode: wordOf(ctx.source, childOf(matched, 'ColId')) });
	}
	throw unexpectedNode(node);
}

/** Builds an AlterFunctionStmt. `RESTRICT` at the end adds nothing. */
export function buildAlterFunction(ctx: BuildContext, node: CstNodes['AlterFunctionStmt']): AlterFunction {
	return createNode<AlterFunction>(node, {
		kind: 'alterFunction',
		objectType: routineObjectType(node),
		function: buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes')),
		options: childrenOfKind(childOf(node, 'alterfunc_opt_list'), 'common_func_opt_item').map((item) => buildFunctionOption(ctx, item)),
	});
}

/** The object type of a statement with the keyword FUNCTION, PROCEDURE or ROUTINE. */
export function routineObjectType(node: CstNodes['RemoveFuncStmt' | 'AlterFunctionStmt']): 'function' | 'procedure' | 'routine' {
	const keyword = node.children[1];
	if (keyword.type === 'token') {
		if (keyword.kind === 'FUNCTION') return 'function';
		if (keyword.kind === 'PROCEDURE') return 'procedure';
		if (keyword.kind === 'ROUTINE') return 'routine';
	}
	throw unexpectedNode(node);
}

/** Builds a RemoveFuncStmt: `DROP FUNCTION | PROCEDURE | ROUTINE [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export function buildDropFunction(ctx: BuildContext, node: CstNodes['RemoveFuncStmt']): DropFunction {
	return createNode<DropFunction>(node, {
		kind: 'dropFunction',
		objectType: routineObjectType(node),
		hasIfExists: hasToken(node, 'IF_P'),
		functions: buildFunctionSignatureList(ctx, childOf(node, 'function_with_argtypes_list')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/** Builds a RemoveAggrStmt: `DROP AGGREGATE [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export function buildDropAggregate(ctx: BuildContext, node: CstNodes['RemoveAggrStmt']): DropAggregate {
	return createNode<DropAggregate>(node, {
		kind: 'dropAggregate',
		hasIfExists: hasToken(node, 'IF_P'),
		aggregates: buildAggregateSignatureList(ctx, childOf(node, 'aggregate_with_argtypes_list')),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}
