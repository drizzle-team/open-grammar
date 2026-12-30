import { repeatedClause, setOnce } from '../../../../../shared/ast/clauses.ts';
import {
	childOf,
	createNode,
	hasToken,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { AlterExtensionMembers, AlterExtensionUpdate, CreateExtension } from '../types/routines.ts';
import type { ObjectReference, ObjectType } from '../types/utility.ts';
import { buildObjectTypeAnyName, buildObjectTypeName } from './object-types.ts';
import { buildStatementOperatorClass } from './operators.ts';
import { buildCastReference, buildTransformReference } from './routine-objects.ts';
import { buildWordOrString } from './routines.ts';
import { buildAggregateSignature, buildFunctionSignature, buildOperatorSignature } from './signatures.ts';
import { buildTypeName } from './type-names.ts';
import { buildObjectName } from './utility-objects.ts';

/** Builds a CreateExtensionStmt. `WITH` adds nothing. */
export function buildCreateExtension(ctx: BuildContext, node: CstNodes['CreateExtensionStmt']): CreateExtension {
	const fields: { schema: string | null; version: string | null; hasCascade: true | null } = {
		schema: null,
		version: null,
		hasCascade: null,
	};
	for (const item of childrenOfKind(childOf(node, 'create_extension_opt_list'), 'create_extension_opt_item')) {
		const { text, matched } = matchProduction(ctx, item);
		switch (text) {
			case 'SCHEMA name':
				setOnce(fields, 'schema', wordOf(ctx.source, childOf(matched, 'name')), 'SCHEMA');
				break;
			case 'VERSION_P NonReservedWord_or_Sconst':
				setOnce(fields, 'version', buildWordOrString(ctx, childOf(matched, 'NonReservedWord_or_Sconst')), 'VERSION');
				break;
			case 'CASCADE':
				setOnce(fields, 'hasCascade', true, 'CASCADE');
				break;
			default:
				throw unexpectedNode(item);
		}
	}
	return createNode<CreateExtension>(node, {
		kind: 'createExtension',
		hasIfNotExists: hasToken(node, 'IF_P'),
		name: wordOf(ctx.source, childOf(node, 'name')),
		...fields,
		hasCascade: fields.hasCascade ?? false,
	});
}

/** Builds an AlterExtensionStmt: `ALTER EXTENSION name UPDATE [TO version]`. */
export function buildAlterExtension(ctx: BuildContext, node: CstNodes['AlterExtensionStmt']): AlterExtensionUpdate {
	const versions = childrenOfKind(childOf(node, 'alter_extension_opt_list'), 'alter_extension_opt_item');
	if (versions.length > 1) throw repeatedClause('TO');
	return createNode<AlterExtensionUpdate>(node, {
		kind: 'alterExtensionUpdate',
		name: wordOf(ctx.source, childOf(node, 'name')),
		version: versions.length === 0 ? null : buildWordOrString(ctx, childOf(versions[0], 'NonReservedWord_or_Sconst')),
	});
}

const routineObjectTypes: Record<string, ObjectType> = {
	FUNCTION: 'function',
	PROCEDURE: 'procedure',
	ROUTINE: 'routine',
};

/** Builds an AlterExtensionContentsStmt: `ALTER EXTENSION name ADD | DROP object`. */
export function buildAlterExtensionMembers(
	ctx: BuildContext,
	node: CstNodes['AlterExtensionContentsStmt'],
): AlterExtensionMembers {
	// The words after `ALTER EXTENSION name add_drop` name the object type and the object.
	const tail = productionOf(ctx, node).slice('ALTER EXTENSION name add_drop '.length);
	let objectType: ObjectType;
	let member: ObjectReference;
	switch (tail) {
		case 'object_type_name name': {
			const name = childrenOfKind(node, 'name')[1];
			objectType = buildObjectTypeName(ctx, childOf(node, 'object_type_name'));
			member = buildObjectName(ctx, name);
			break;
		}
		case 'object_type_any_name any_name': {
			const name = childOf(node, 'any_name');
			objectType = buildObjectTypeAnyName(ctx, childOf(node, 'object_type_any_name'));
			member = buildObjectName(ctx, name);
			break;
		}
		case 'AGGREGATE aggregate_with_argtypes':
			objectType = 'aggregate';
			member = buildAggregateSignature(ctx, childOf(node, 'aggregate_with_argtypes'));
			break;
		case 'CAST ( Typename AS Typename )':
			objectType = 'cast';
			member = buildCastReference(ctx, node);
			break;
		case 'DOMAIN_P Typename':
		case 'TYPE_P Typename':
			objectType = tail.startsWith('DOMAIN_P') ? 'domain' : 'type';
			member = buildTypeName(ctx, childOf(node, 'Typename'));
			break;
		case 'FUNCTION function_with_argtypes':
		case 'PROCEDURE function_with_argtypes':
		case 'ROUTINE function_with_argtypes':
			objectType = routineObjectTypes[tail.split(' ')[0]];
			member = buildFunctionSignature(ctx, childOf(node, 'function_with_argtypes'));
			break;
		case 'OPERATOR operator_with_argtypes':
			objectType = 'operator';
			member = buildOperatorSignature(ctx, childOf(node, 'operator_with_argtypes'));
			break;
		case 'OPERATOR CLASS any_name USING name':
		case 'OPERATOR FAMILY any_name USING name':
			objectType = tail.startsWith('OPERATOR CLASS') ? 'operatorClass' : 'operatorFamily';
			member = buildStatementOperatorClass(ctx, node);
			break;
		case 'TRANSFORM FOR Typename LANGUAGE name':
			objectType = 'transform';
			member = buildTransformReference(ctx, node);
			break;
		default:
			throw unexpectedNode(node);
	}
	return createNode<AlterExtensionMembers>(node, {
		kind: 'alterExtensionMembers',
		name: wordOf(ctx.source, childOf(node, 'name')),
		action: hasToken(childOf(node, 'add_drop'), 'ADD_P') ? 'add' : 'drop',
		objectType,
		member,
	});
}
