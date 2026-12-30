import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/postgres/src/document.ts';

// The statement summary of the shared code, through the Postgres document.

test('summary: the summary gives the command, the writes and whether rows come back', () => {
	const summaryOf = (source: string): [string, readonly string[] | undefined, boolean] => {
		const { command, writes, returnsRows } = createDocument(source).summary(0);
		return [command, writes?.map((write) => write.command), returnsRows];
	};
	assert.deepEqual(summaryOf('(values (1)) union table t'), ['SELECT', [], true]);
	assert.deepEqual(summaryOf('with d as (delete from t returning *) select * from d for  update'), ['SELECT', [
		'DELETE',
		'FOR UPDATE',
	], true]);
	assert.deepEqual(summaryOf('select * into c from t'), ['SELECT', ['CREATE TABLE'], false]);
	assert.deepEqual(summaryOf('with a as (select 1) insert into t select 1 returning id'), ['INSERT', ['INSERT'], true]);
	assert.deepEqual(summaryOf('update t set a = 1'), ['UPDATE', ['UPDATE'], false]);
	assert.deepEqual(summaryOf('explain delete from t'), ['EXPLAIN', [], true]);
	assert.deepEqual(summaryOf('explain analyze create materialized view v as select 1'), ['EXPLAIN', [
		'CREATE MATERIALIZED VIEW',
	], true]);
	assert.deepEqual(summaryOf('show x'), ['SHOW', [], true]);
	assert.deepEqual(summaryOf('start transaction'), ['BEGIN', ['BEGIN'], false]);
	for (
		const [source, command] of [
			['create or replace temp view v as select 1', 'CREATE VIEW'],
			['create unique index concurrently i on t (a)', 'CREATE INDEX'],
			['create event trigger e on ddl_command_end execute function f()', 'CREATE EVENT TRIGGER'],
			['drop foreign table t', 'DROP FOREIGN TABLE'],
			['vacuum t', 'VACUUM'],
			['grant select on t to u', 'GRANT'],
		]
	) {
		assert.deepEqual(summaryOf(source).slice(0, 2), [command, [command]], source);
	}
	// The effect of a broken statement is unknown.
	assert.deepEqual(summaryOf('alter table t broken'), ['ALTER TABLE', undefined, false]);
	assert.deepEqual(summaryOf('selec 1'), ['', undefined, false]);
});
