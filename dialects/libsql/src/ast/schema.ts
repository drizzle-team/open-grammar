import { childFieldsOf, defineNodes, type NodeFrom, type NodeTypesOf } from '../../../../shared/ast/node-schema.ts';
import { schema as sqlite } from '../../../sqlite/src/ast/schema.ts';
import type { LibsqlNodes } from './types/nodes.ts';

/**
 * The nodes of the libSQL AST: the schema of SQLite with the nodes and groups that libSQL changes. A name in an inherited node or
 * group means the node or group of this schema, so `alterTable.actions` also holds `alterColumn` here.
 */
export const schema = defineNodes({
	groups: {
		...sqlite.groups,
		alterTableAction: [...sqlite.groups.alterTableAction, 'alterColumn'],
		explainableStatement: [...sqlite.groups.explainableStatement, 'createUserFunction'],
		functionCode: ['stringLiteral', 'blobLiteral'],
	},
	nodes: {
		...sqlite.nodes,
		beginTransaction: {
			...sqlite.nodes.beginTransaction,
			isReadOnly: 'boolean',
		},
		createTable: {
			...sqlite.nodes.createTable,
			hasRandomRowid: 'boolean',
		},
		createIndex: {
			...sqlite.nodes.createIndex,
			indexType: 'string[]',
		},
		alterColumn: {
			column: 'string',
			definition: 'columnDefinition',
		},
		drop: {
			...sqlite.nodes.drop,
			objectType: [...sqlite.nodes.drop.objectType, 'function'],
		},
		createUserFunction: {
			hasIfNotExists: 'boolean',
			name: 'string',
			language: 'string',
			body: 'functionCode',
		},
	},
});

export const childFields = /* @__PURE__ */ childFieldsOf(schema);

type Schema = typeof schema;
export type NodeKind = keyof Schema['nodes'];

/** The kinds of a group. */
export type KindsOf<Group extends keyof Schema['groups']> = Schema['groups'][Group][number];

/** The fields of a node kind. An interface in `types/` extends it, so that the compiler prints a short name for the node. */
export type NodeOf<Kind extends NodeKind, Types extends NodeTypesOf<Schema> = LibsqlNodes> = NodeFrom<
	Kind,
	Schema['nodes'][Kind],
	Types
>;
