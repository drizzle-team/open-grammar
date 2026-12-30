import {
	childOf,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { QualifiedName } from '../types/node.ts';
import type {
	CreateAccessMethod,
	CreateCast,
	CreateConversion,
	CreateExtension,
	CreateLanguage,
	CreateTransform,
	DropCast,
	DropTransform,
} from '../types/routines.ts';
import type { CastReference, TransformReference } from '../types/utility.ts';
import { buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildFunctionSignature } from './signatures.ts';
import { buildTypeName } from './type-names.ts';

/** Builds `( Typename AS Typename )` from the node that holds it. The node covers the two types, as in COMMENT ON CAST. */
export function buildCastReference(
	ctx: BuildContext,
	node: CstNodes['CreateCastStmt' | 'DropCastStmt' | 'AlterExtensionContentsStmt'],
): CastReference {
	const types = childrenOfKind(node, 'Typename');
	return createNodeAt<CastReference>(node, types[0].start, types[1].end, {
		kind: 'castReference',
		source: buildTypeName(ctx, types[0]),
		target: buildTypeName(ctx, types[1]),
	});
}

/** Builds `FOR Typename LANGUAGE name` from the node that holds it. The language is the last `name` child, and the node starts at the type. */
export function buildTransformReference(
	ctx: BuildContext,
	node: CstNodes['CreateTransformStmt' | 'AlterExtensionContentsStmt' | 'DropTransformStmt'],
): TransformReference {
	const languages = childrenOfKind(node, 'name');
	const language = languages[languages.length - 1];
	const type = childOf(node, 'Typename');
	return createNodeAt<TransformReference>(node, type.start, language.end, {
		kind: 'transformReference',
		type: buildTypeName(ctx, type),
		language: wordOf(ctx.source, language),
	});
}

/** Builds a handler_name: `name` or `name.attrs`. */
function buildHandlerName(ctx: BuildContext, node: CstNodes['handler_name']): QualifiedName {
	return node.children.flatMap((child) => buildQualifiedName(ctx, child));
}

/** Builds a CreateCastStmt. */
export function buildCreateCast(ctx: BuildContext, node: CstNodes['CreateCastStmt']): CreateCast {
	const production = productionOf(ctx, node);
	const method = production.includes('WITHOUT FUNCTION')
		? 'binary'
		: production.includes('INOUT')
		? 'inOut'
		: 'function';
	const signature = findChild(node, 'function_with_argtypes');
	const context = childOf(node, 'cast_context');
	return createNode<CreateCast>(node, {
		kind: 'createCast',
		cast: buildCastReference(ctx, node),
		method,
		function: signature === null ? null : buildFunctionSignature(ctx, signature),
		context: hasToken(context, 'IMPLICIT_P') ? 'implicit' : hasToken(context, 'ASSIGNMENT') ? 'assignment' : 'explicit',
	});
}

/** Builds a DropCastStmt. */
export function buildDropCast(ctx: BuildContext, node: CstNodes['DropCastStmt']): DropCast {
	return createNode<DropCast>(node, {
		kind: 'dropCast',
		hasIfExists: findFilledChild(node, 'opt_if_exists') !== null,
		cast: buildCastReference(ctx, node),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/** Builds a CreateTransformStmt. The two functions can be written in either order. */
export function buildCreateTransform(ctx: BuildContext, node: CstNodes['CreateTransformStmt']): CreateTransform {
	const elements = childOf(node, 'transform_element_list');
	const functions = childrenOfKind(elements, 'function_with_argtypes').map((item) => buildFunctionSignature(ctx, item));
	let fromSql = null;
	let toSql = null;
	switch (productionOf(ctx, elements)) {
		case 'FROM SQL_P WITH FUNCTION function_with_argtypes , TO SQL_P WITH FUNCTION function_with_argtypes':
			[fromSql, toSql] = functions;
			break;
		case 'TO SQL_P WITH FUNCTION function_with_argtypes , FROM SQL_P WITH FUNCTION function_with_argtypes':
			[toSql, fromSql] = functions;
			break;
		case 'FROM SQL_P WITH FUNCTION function_with_argtypes':
			fromSql = functions[0];
			break;
		case 'TO SQL_P WITH FUNCTION function_with_argtypes':
			toSql = functions[0];
			break;
		default:
			throw unexpectedNode(elements);
	}
	return createNode<CreateTransform>(node, {
		kind: 'createTransform',
		hasOrReplace: findFilledChild(node, 'opt_or_replace') !== null,
		transform: buildTransformReference(ctx, node),
		fromSql,
		toSql,
	});
}

/** Builds a DropTransformStmt. */
export function buildDropTransform(ctx: BuildContext, node: CstNodes['DropTransformStmt']): DropTransform {
	return createNode<DropTransform>(node, {
		kind: 'dropTransform',
		hasIfExists: findFilledChild(node, 'opt_if_exists') !== null,
		transform: buildTransformReference(ctx, node),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}

/**
 * Builds a CreatePLangStmt. Without `HANDLER`, Postgres runs it as CREATE EXTENSION, with `OR REPLACE` as `IF NOT EXISTS`.
 * `TRUSTED` then has no effect, and `PROCEDURAL` never has one.
 */
export function buildCreateLanguage(
	ctx: BuildContext,
	node: CstNodes['CreatePLangStmt'],
): CreateLanguage | CreateExtension {
	const hasOrReplace = findFilledChild(node, 'opt_or_replace') !== null;
	const name = wordOf(ctx.source, childOf(node, 'name'));
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'CREATE opt_or_replace opt_trusted opt_procedural LANGUAGE name':
			return createNode<CreateExtension>(node, {
				kind: 'createExtension',
				hasIfNotExists: hasOrReplace,
				name,
				schema: null,
				version: null,
				hasCascade: false,
			});
		case 'CREATE opt_or_replace opt_trusted opt_procedural LANGUAGE name HANDLER handler_name opt_inline_handler opt_validator': {
			const inline = findFilledChild(matched, 'opt_inline_handler');
			const validator = findFilledChild(matched, 'opt_validator');
			const validatorName = validator === null
				? null
				: findChild(childOf(validator, 'validator_clause'), 'handler_name');
			return createNode<CreateLanguage>(node, {
				kind: 'createLanguage',
				hasOrReplace,
				isTrusted: findFilledChild(matched, 'opt_trusted') !== null,
				name,
				handler: buildHandlerName(ctx, childOf(matched, 'handler_name')),
				inlineHandler: inline === null ? null : buildHandlerName(ctx, childOf(inline, 'handler_name')),
				validator: validatorName === null ? null : buildHandlerName(ctx, validatorName),
			});
		}
	}
	throw unexpectedNode(node);
}

/** Builds a CreateConversionStmt. */
export function buildCreateConversion(ctx: BuildContext, node: CstNodes['CreateConversionStmt']): CreateConversion {
	const names = childrenOfKind(node, 'any_name');
	const encodings = childrenOfKind(node, 'Sconst').map((item) => buildStringLiteral(ctx, item).value);
	return createNode<CreateConversion>(node, {
		kind: 'createConversion',
		isDefault: findFilledChild(node, 'opt_default') !== null,
		name: buildQualifiedName(ctx, names[0]),
		sourceEncoding: encodings[0],
		targetEncoding: encodings[1],
		function: buildQualifiedName(ctx, names[1]),
	});
}

/** Builds a CreateAmStmt. */
export function buildCreateAccessMethod(ctx: BuildContext, node: CstNodes['CreateAmStmt']): CreateAccessMethod {
	return createNode<CreateAccessMethod>(node, {
		kind: 'createAccessMethod',
		name: wordOf(ctx.source, childOf(node, 'name')),
		accessMethodType: hasToken(childOf(node, 'am_type'), 'INDEX') ? 'index' : 'table',
		handler: buildHandlerName(ctx, childOf(node, 'handler_name')),
	});
}
