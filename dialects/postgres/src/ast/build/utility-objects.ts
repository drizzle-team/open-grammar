import { createNode, createNodeAt, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstElement } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, wordOf } from '../cst.ts';
import type { Relation } from '../types/queries.ts';
import type {
	LargeObjectReference,
	ObjectMember,
	ObjectName,
	ObjectReference,
	ObjectType,
	OperatorClassReference,
} from '../types/utility.ts';
import { buildQualifiedName } from './names.ts';
import { buildNumericOnly } from './options.ts';
import { buildRelationExpression } from './queries.ts';
import { buildAggregateSignature, buildFunctionSignature, buildOperatorSignature } from './signatures.ts';

/** Builds a name rule such as any_name, name or RoleId as an object name. */
export function buildObjectName(ctx: BuildContext, node: CstNodes['any_name' | 'name' | 'RoleId']): ObjectName {
	return createNode<ObjectName>(node, {
		kind: 'objectName',
		name: node.kind === 'RoleId' ? [wordOf(ctx.source, node)] : buildQualifiedName(ctx, node),
	});
}

/** Builds a relation_expr, qualified_name or any_name as a relation. Only relation_expr can say `ONLY`. */
export function buildRelationReference(
	ctx: BuildContext,
	node: CstNodes['qualified_name' | 'relation_expr' | 'any_name'],
): Relation {
	if (node.kind === 'relation_expr') return buildRelationExpression(ctx, node, null, null);
	return createNode<Relation>(node, {
		kind: 'relation',
		name: buildQualifiedName(ctx, node),
		isOnly: false,
		alias: null,
		tableSample: null,
	});
}

/**
 * Builds `name ON table` of a trigger, policy, rule or table constraint, or the column, constraint or attribute
 * of a RENAME, which comes after its table. The node covers both names.
 */
export function buildObjectMember(
	ctx: BuildContext,
	name: CstNodes['name'],
	relation: CstNodes['relation_expr' | 'any_name' | 'qualified_name'],
): ObjectMember {
	const start = Math.min(name.start, relation.start);
	const end = Math.max(name.end, relation.end);
	return createNodeAt<ObjectMember>(name, start, end, {
		kind: 'objectMember',
		name: wordOf(ctx.source, name),
		relation: buildRelationReference(ctx, relation),
	});
}

/** Builds `name USING method` of an operator class or family. */
export function buildOperatorClassReference(
	ctx: BuildContext,
	name: CstNodes['any_name'],
	method: CstNodes['name'],
): OperatorClassReference {
	return createNodeAt<OperatorClassReference>(name, name.start, method.end, {
		kind: 'operatorClassReference',
		name: buildQualifiedName(ctx, name),
		accessMethod: wordOf(ctx.source, method),
	});
}

export function buildLargeObjectReference(ctx: BuildContext, node: CstNodes['NumericOnly']): LargeObjectReference {
	return createNode<LargeObjectReference>(node, { kind: 'largeObjectReference', id: buildNumericOnly(ctx, node) });
}

/** The object types of the keywords after ALTER in RENAME, SET SCHEMA, OWNER TO and DEPENDS ON. */
const alterObjectTypes: Record<string, ObjectType> = {
	AGGREGATE: 'aggregate',
	COLLATION: 'collation',
	CONVERSION_P: 'conversion',
	DATABASE: 'database',
	DOMAIN_P: 'domain',
	'EVENT TRIGGER': 'eventTrigger',
	EXTENSION: 'extension',
	'FOREIGN DATA_P WRAPPER': 'foreignDataWrapper',
	'FOREIGN TABLE': 'foreignTable',
	FUNCTION: 'function',
	GROUP_P: 'role',
	INDEX: 'index',
	'LARGE_P OBJECT_P': 'largeObject',
	'MATERIALIZED VIEW': 'materializedView',
	OPERATOR: 'operator',
	'OPERATOR CLASS': 'operatorClass',
	'OPERATOR FAMILY': 'operatorFamily',
	'opt_procedural LANGUAGE': 'language',
	POLICY: 'policy',
	PROCEDURE: 'procedure',
	PUBLICATION: 'publication',
	ROLE: 'role',
	ROUTINE: 'routine',
	RULE: 'rule',
	SCHEMA: 'schema',
	SEQUENCE: 'sequence',
	SERVER: 'foreignServer',
	STATISTICS: 'statistics',
	SUBSCRIPTION: 'subscription',
	TABLE: 'table',
	TABLESPACE: 'tablespace',
	'TEXT_P SEARCH CONFIGURATION': 'textSearchConfiguration',
	'TEXT_P SEARCH DICTIONARY': 'textSearchDictionary',
	'TEXT_P SEARCH PARSER': 'textSearchParser',
	'TEXT_P SEARCH TEMPLATE': 'textSearchTemplate',
	TRIGGER: 'trigger',
	TYPE_P: 'type',
	USER: 'role',
	VIEW: 'view',
};

type AlterStatement = CstNodes['RenameStmt' | 'AlterOwnerStmt' | 'AlterObjectSchemaStmt' | 'AlterObjectDependsStmt'];

/** The child nodes that name the object of an ALTER statement. */
type TargetNode = CstNodes[
	| 'aggregate_with_argtypes'
	| 'function_with_argtypes'
	| 'operator_with_argtypes'
	| 'relation_expr'
	| 'qualified_name'
	| 'NumericOnly'
	| 'any_name'
	| 'name'
	| 'RoleId'
];

export interface AlterTarget {
	readonly objectType: ObjectType;
	readonly object: ObjectReference;
	readonly hasIfExists: boolean;
	/** The CST nodes of the object part, for the forms that name a member of the object. */
	readonly nodes: readonly TargetNode[];
}

/**
 * Builds the part `ALTER type [IF EXISTS] object` of RENAME, SET SCHEMA, OWNER TO and DEPENDS ON
 * from the children before the action. The object type comes from the keywords, the object from the child kinds.
 */
export function buildAlterTarget(
	ctx: BuildContext,
	statement: AlterStatement,
	children: readonly CstElement[],
): AlterTarget {
	const keywords: string[] = [];
	const nodes: TargetNode[] = [];
	let hasIfExists = false;
	for (const child of children.slice(1)) {
		if (child.type === 'token') {
			if (child.kind === 'IF_P') hasIfExists = true;
			else if (child.kind !== 'EXISTS' && child.kind !== 'ON' && child.kind !== 'USING') keywords.push(child.kind);
		} else if (child.kind === 'opt_procedural') {
			keywords.push('opt_procedural');
		} else {
			// The other child nodes come after the start of the action.
			nodes.push(child as TargetNode);
		}
	}
	const objectType = alterObjectTypes[keywords.join(' ')];
	if (objectType === undefined) throw unexpectedNode(statement);
	return { objectType, object: buildTargetObject(ctx, statement, objectType, nodes), hasIfExists, nodes };
}

function buildTargetObject(
	ctx: BuildContext,
	statement: AlterStatement,
	objectType: ObjectType,
	nodes: readonly TargetNode[],
): ObjectReference {
	const [first, second] = nodes;
	if (first === undefined) throw unexpectedNode(statement);
	switch (first.kind) {
		case 'aggregate_with_argtypes':
			return buildAggregateSignature(ctx, first);
		case 'function_with_argtypes':
			return buildFunctionSignature(ctx, first);
		case 'operator_with_argtypes':
			return buildOperatorSignature(ctx, first);
		case 'relation_expr':
		case 'qualified_name':
			return buildRelationReference(ctx, first);
		case 'NumericOnly':
			return buildLargeObjectReference(ctx, first);
	}
	if (second !== undefined) {
		if (objectType === 'operatorClass' || objectType === 'operatorFamily') {
			return buildOperatorClassReference(ctx, first as CstNodes['any_name'], second as CstNodes['name']);
		}
		return buildObjectMember(
			ctx,
			first as CstNodes['name'],
			second as CstNodes['any_name' | 'qualified_name' | 'relation_expr'],
		);
	}
	return buildObjectName(ctx, first);
}
