import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/libsql/src/index.ts';

test('the summary names the command of each new statement and counts it as a write', () => {
	const summaries = (sql: string) => {
		const document = createDocument(sql);
		return document.statements.map((statement) => {
			const { command, writes, returnsRows } = document.summary(statement);
			return { command, writes: writes?.map((write) => write.command), returnsRows };
		});
	};
	assert.deepEqual(
		summaries(
			"create function if not exists f language wasm as 'x'; drop function if exists f; create index i using v on t (a); alter table t alter column a to b; begin readonly; create table t (a) random rowid",
		),
		[
			{ command: 'CREATE FUNCTION', writes: ['CREATE FUNCTION'], returnsRows: false },
			{ command: 'DROP FUNCTION', writes: ['DROP FUNCTION'], returnsRows: false },
			{ command: 'CREATE INDEX', writes: ['CREATE INDEX'], returnsRows: false },
			{ command: 'ALTER TABLE', writes: ['ALTER TABLE'], returnsRows: false },
			{ command: 'BEGIN', writes: ['BEGIN'], returnsRows: false },
			{ command: 'CREATE TABLE', writes: ['CREATE TABLE'], returnsRows: false },
		],
	);
	assert.deepEqual(summaries("explain create function f language wasm as x'00'; select random() from function"), [
		{ command: 'EXPLAIN', writes: [], returnsRows: true },
		{ command: 'SELECT', writes: [], returnsRows: true },
	]);
});
