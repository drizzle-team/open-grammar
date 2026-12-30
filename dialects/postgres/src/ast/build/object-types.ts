import { hasToken, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import type { BuildContext } from '../cst.ts';
import type { ObjectType } from '../types/utility.ts';

/** The object types of object_type_any_name, object_type_name, drop_type_name and object_type_name_on_any_name by production. */
const objectTypes: Partial<
	Record<
		ProductionText<
			CstNodes['object_type_any_name' | 'object_type_name' | 'drop_type_name' | 'object_type_name_on_any_name']
		>,
		ObjectType
	>
> = {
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

function objectTypeOf(
	ctx: BuildContext,
	node: CstNodes['object_type_any_name' | 'drop_type_name' | 'object_type_name_on_any_name' | 'object_type_name'],
	kinds: readonly string[],
): ObjectType {
	if (!kinds.includes(node.kind)) throw unexpectedNode(node);
	const { text: production, matched } = matchProduction(ctx, node);
	if (production === 'drop_type_name') return objectTypeOf(ctx, matched.children[0], ['drop_type_name']);
	const type = objectTypes[production];
	if (type === undefined) throw unexpectedNode(node);
	return type;
}

/** Builds an object_type_any_name, such as `TABLE` or `TEXT SEARCH PARSER`. */
export function buildObjectTypeAnyName(ctx: BuildContext, node: CstNodes['object_type_any_name']): ObjectType {
	return objectTypeOf(ctx, node, ['object_type_any_name']);
}

/** Builds an object_type_name or drop_type_name, such as `SCHEMA` or `FOREIGN DATA WRAPPER`. `PROCEDURAL LANGUAGE` is `language`. */
export function buildObjectTypeName(
	ctx: BuildContext,
	node: CstNodes['drop_type_name' | 'object_type_name'],
): ObjectType {
	return objectTypeOf(ctx, node, ['object_type_name', 'drop_type_name']);
}

/** Builds an object_type_name_on_any_name: `POLICY`, `RULE` or `TRIGGER`. */
export function buildObjectTypeOnName(ctx: BuildContext, node: CstNodes['object_type_name_on_any_name']): ObjectType {
	return objectTypeOf(ctx, node, ['object_type_name_on_any_name']);
}

/** Builds an opt_drop_behavior. An empty clause is `restrict`, as in Postgres. */
export function buildDropBehavior(_ctx: BuildContext, node: CstNodes['opt_drop_behavior']): 'cascade' | 'restrict' {
	return hasToken(node, 'CASCADE') ? 'cascade' : 'restrict';
}
