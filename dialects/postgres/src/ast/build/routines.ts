import { setOnce } from '../../../../../shared/ast/clauses.ts';
import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildStatementNode } from '../builder.ts';
import { type BuildContext, childrenOfKind, nodeAt, wordOf } from '../cst.ts';
import type { NodeBase } from '../types/node.ts';
import type {
	AlterFunction,
	AtomicBlock,
	CreateFunction,
	DropAggregate,
	DropFunction,
	FunctionDefinition,
	FunctionReturn,
	ReturnsTable,
} from '../types/routines.ts';
import type { Statement } from '../types/statement.ts';
import type { SettingChange, SettingReset } from '../types/utility.ts';
import { buildExpression, buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildNumericOnly } from './options.ts';
import { buildSetResetClause } from './settings.ts';
import {
	buildAggregateSignatureList,
	buildFunctionParameter,
	buildFunctionParameters,
	buildFunctionSignature,
	buildFunctionSignatureList,
} from './signatures.ts';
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
	return createNode<CreateFunction>(node, {
		kind: 'createFunction',
		isProcedure: production.includes('PROCEDURE'),
		hasOrReplace: findFilledChild(node, 'opt_or_replace') !== null,
		name: buildQualifiedName(ctx, childOf(node, 'func_name')),
		parameters: buildFunctionParameters(ctx, childOf(node, 'func_args_with_defaults')),
		returns,
		...buildCreateOptions(ctx, childOf(node, 'opt_createfunc_opt_list')),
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
	return createNode<FunctionReturn>(node, {
		kind: 'functionReturn',
		value: buildExpression(ctx, childOf(node, 'a_expr')),
	});
}

/** The string of NonReservedWord_or_Sconst. */
export function buildWordOrString(ctx: BuildContext, node: CstNodes['NonReservedWord_or_Sconst']): string {
	const constant = findChild(node, 'Sconst');
	return constant === null ? wordOf(ctx.source, node) : buildStringLiteral(ctx, constant).value;
}

type FunctionOptions = Omit<AlterFunction, keyof NodeBase | 'kind' | 'objectType' | 'function'>;
type CreateOptions = Pick<
	CreateFunction,
	keyof FunctionOptions | 'language' | 'transforms' | 'isWindow' | 'definition'
>;
type OptionFields<Options> = { -readonly [Name in keyof Options]: Options[Name] | null } & {
	settings: (SettingChange | SettingReset)[];
};

function createOptionFields(): OptionFields<FunctionOptions> {
	return {
		isStrict: null,
		volatility: null,
		security: null,
		isLeakproof: null,
		cost: null,
		rows: null,
		support: null,
		parallel: null,
		settings: [],
	};
}

function buildCreateOptions(ctx: BuildContext, node: CstNodes['opt_createfunc_opt_list']): CreateOptions {
	const fields: OptionFields<CreateOptions> = {
		language: null,
		transforms: null,
		isWindow: null,
		definition: null,
		...createOptionFields(),
	};
	const list = findChild(node, 'createfunc_opt_list');
	for (const item of list === null ? [] : childrenOfKind(list, 'createfunc_opt_item')) {
		const { text, matched } = matchProduction(ctx, item);
		switch (text) {
			case 'AS func_as': {
				const strings = childrenOfKind(childOf(matched, 'func_as'), 'Sconst').map((string) =>
					buildStringLiteral(ctx, string).value
				);
				setOnce(
					fields,
					'definition',
					createNode<FunctionDefinition>(item, {
						kind: 'functionDefinition',
						definition: strings[0],
						linkSymbol: strings[1] ?? null,
					}),
					'AS',
				);
				break;
			}
			case 'LANGUAGE NonReservedWord_or_Sconst':
				setOnce(fields, 'language', buildWordOrString(ctx, childOf(matched, 'NonReservedWord_or_Sconst')), 'LANGUAGE');
				break;
			case 'TRANSFORM transform_type_list':
				setOnce(
					fields,
					'transforms',
					childrenOfKind(childOf(matched, 'transform_type_list'), 'Typename').map((type) => buildTypeName(ctx, type)),
					'TRANSFORM',
				);
				break;
			case 'WINDOW':
				setOnce(fields, 'isWindow', true, 'WINDOW');
				break;
			case 'common_func_opt_item':
				readFunctionOption(ctx, nodeAt(matched, 0), fields);
				break;
			default:
				throw unexpectedNode(item);
		}
	}
	return { ...fields, transforms: fields.transforms ?? [], isWindow: fields.isWindow ?? false };
}

function buildAlterOptions(ctx: BuildContext, node: CstNodes['alterfunc_opt_list']): FunctionOptions {
	const fields = createOptionFields();
	for (const item of childrenOfKind(node, 'common_func_opt_item')) readFunctionOption(ctx, item, fields);
	return fields;
}

/** Puts a common_func_opt_item into its field. Postgres rejects each repeated option apart from `SET` and `RESET`. */
function readFunctionOption(
	ctx: BuildContext,
	node: CstNodes['common_func_opt_item'],
	fields: OptionFields<FunctionOptions>,
): void {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'CALLED ON NULL_P INPUT_P':
		case 'RETURNS NULL_P ON NULL_P INPUT_P':
		case 'STRICT_P':
			return setOnce(fields, 'isStrict', text !== 'CALLED ON NULL_P INPUT_P', 'STRICT');
		case 'IMMUTABLE':
			return setOnce(fields, 'volatility', 'immutable', 'the volatility');
		case 'STABLE':
			return setOnce(fields, 'volatility', 'stable', 'the volatility');
		case 'VOLATILE':
			return setOnce(fields, 'volatility', 'volatile', 'the volatility');
		case 'EXTERNAL SECURITY DEFINER':
		case 'SECURITY DEFINER':
			return setOnce(fields, 'security', 'definer', 'SECURITY');
		case 'EXTERNAL SECURITY INVOKER':
		case 'SECURITY INVOKER':
			return setOnce(fields, 'security', 'invoker', 'SECURITY');
		case 'LEAKPROOF':
		case 'NOT LEAKPROOF':
			return setOnce(fields, 'isLeakproof', text === 'LEAKPROOF', 'LEAKPROOF');
		case 'COST NumericOnly':
			return setOnce(fields, 'cost', buildNumericOnly(ctx, childOf(matched, 'NumericOnly')), 'COST');
		case 'ROWS NumericOnly':
			return setOnce(fields, 'rows', buildNumericOnly(ctx, childOf(matched, 'NumericOnly')), 'ROWS');
		case 'SUPPORT any_name':
			return setOnce(fields, 'support', buildQualifiedName(ctx, childOf(matched, 'any_name')), 'SUPPORT');
		case 'FunctionSetResetClause':
			fields.settings.push(buildSetResetClause(ctx, nodeAt(matched, 0)));
			return;
		case 'PARALLEL ColId':
			return setOnce(fields, 'parallel', wordOf(ctx.source, childOf(matched, 'ColId')), 'PARALLEL');
	}
	throw unexpectedNode(node);
}

/** Builds an AlterFunctionStmt. `RESTRICT` at the end adds nothing. */
export function buildAlterFunction(ctx: BuildContext, node: CstNodes['AlterFunctionStmt']): AlterFunction {
	return createNode<AlterFunction>(node, {
		kind: 'alterFunction',
		objectType: routineObjectType(node),
		function: buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes')),
		...buildAlterOptions(ctx, childOf(node, 'alterfunc_opt_list')),
	});
}

/** The object type of a statement with the keyword FUNCTION, PROCEDURE or ROUTINE. */
export function routineObjectType(
	node: CstNodes['RemoveFuncStmt' | 'AlterFunctionStmt'],
): 'function' | 'procedure' | 'routine' {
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
