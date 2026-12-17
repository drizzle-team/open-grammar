import type { CstNode } from '../../../../../shared/parser/types.ts';
import { nodeAt } from '../cst.ts';
import { hasToken, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { BuildContext } from '../cst.ts';
import type { ObjectType } from '../types/utility.ts';

/** The object types of object_type_any_name, object_type_name, drop_type_name and object_type_name_on_any_name by production. */
const objectTypes: Record<string, ObjectType> = {
	TABLE: 'table',
	SEQUENCE: 'sequence',
	VIEW: 'view',
	'MATERIALIZED VIEW': 'materializedView',
	INDEX: 'index',
	'FOREIGN TABLE': 'foreignTable',
	COLLATION: 'collation',
	CONVERSION_P: 'conversion',
	STATISTICS: 'statistics',
	'TEXT_P SEARCH PARSER': 'textSearchParser',
	'TEXT_P SEARCH DICTIONARY': 'textSearchDictionary',
	'TEXT_P SEARCH TEMPLATE': 'textSearchTemplate',
	'TEXT_P SEARCH CONFIGURATION': 'textSearchConfiguration',
	DATABASE: 'database',
	ROLE: 'role',
	SUBSCRIPTION: 'subscription',
	TABLESPACE: 'tablespace',
	'ACCESS METHOD': 'accessMethod',
	'EVENT TRIGGER': 'eventTrigger',
	EXTENSION: 'extension',
	'FOREIGN DATA_P WRAPPER': 'foreignDataWrapper',
	'opt_procedural LANGUAGE': 'language',
	PUBLICATION: 'publication',
	SCHEMA: 'schema',
	SERVER: 'foreignServer',
	POLICY: 'policy',
	RULE: 'rule',
	TRIGGER: 'trigger',
};

function objectTypeOf(ctx: BuildContext, node: CstNode, kinds: readonly string[]): ObjectType {
	if (!kinds.includes(node.kind)) throw unexpectedNode(node);
	const production = productionOf(ctx, node);
	if (production === 'drop_type_name') return objectTypeOf(ctx, nodeAt(node, 0), ['drop_type_name']);
	const type = objectTypes[production];
	if (type === undefined) throw unexpectedNode(node);
	return type;
}

/** Builds an object_type_any_name, such as `TABLE` or `TEXT SEARCH PARSER`. */
export function buildObjectTypeAnyName(ctx: BuildContext, node: CstNode): ObjectType {
	return objectTypeOf(ctx, node, ['object_type_any_name']);
}

/** Builds an object_type_name or drop_type_name, such as `SCHEMA` or `FOREIGN DATA WRAPPER`. `PROCEDURAL LANGUAGE` is `language`. */
export function buildObjectTypeName(ctx: BuildContext, node: CstNode): ObjectType {
	return objectTypeOf(ctx, node, ['object_type_name', 'drop_type_name']);
}

/** Builds an object_type_name_on_any_name: `POLICY`, `RULE` or `TRIGGER`. */
export function buildObjectTypeOnName(ctx: BuildContext, node: CstNode): ObjectType {
	return objectTypeOf(ctx, node, ['object_type_name_on_any_name']);
}

/** Builds an opt_drop_behavior. An empty clause is `restrict`, as in Postgres. */
export function buildDropBehavior(_ctx: BuildContext, node: CstNode): 'cascade' | 'restrict' {
	return hasToken(node, 'CASCADE') ? 'cascade' : 'restrict';
}
