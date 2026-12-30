import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAst } from '../../../dialects/libsql/src/ast/index.ts';
import type { KindsOf, NodeKind, NodeOf, schema } from '../../../dialects/libsql/src/ast/schema.ts';
import type { AlterColumn, AlterTable, LibsqlNodes } from '../../../dialects/libsql/src/ast/types/nodes.ts';
import { parse } from '../../../dialects/libsql/src/index.ts';
import type { AlterTable as SqliteAlterTable } from '../../../dialects/sqlite/src/ast/types/tables.ts';

type AreEqual<Left, Right> = [Left] extends [Right] ? ([Right] extends [Left] ? true : false) : false;
type DifferentNames<Left, Right extends Record<keyof Left, unknown>> = {
	[Name in keyof Left]: AreEqual<Left[Name], Right[Name]> extends true ? never : Name;
}[keyof Left];

// A type-level test: the map takes most nodes from SQLite, so each of them must be the node that the libSQL schema describes. A node
// that holds a changed libSQL node or group and still comes from SQLite is in this type.
type OwnNodes = { [Kind in NodeKind]: NodeOf<Kind> };
type OwnGroups = { [Group in keyof typeof schema.groups]: LibsqlNodes[KindsOf<Group>] };
const areNodesEqual: [DifferentNames<OwnNodes, LibsqlNodes> | DifferentNames<OwnGroups, LibsqlNodes>] extends [never]
	? true
	: false = true;
const holdsAlterColumn: AlterColumn extends AlterTable['actions'][number] ? true : false = true;
const isInSqlite: AlterColumn extends SqliteAlterTable['actions'][number] ? true : false = false;

test('the nodes that libSQL takes from SQLite have the children of the libSQL schema', () => {
	assert.ok(areNodesEqual && holdsAlterColumn && !isInSqlite);
	const sql = 'alter table t alter column a to a text';
	const statement = buildAst(sql, parse(sql).statements[0]);
	assert.deepEqual(statement.kind === 'alterTable' && statement.actions.map(({ kind }) => kind), ['alterColumn']);
});
