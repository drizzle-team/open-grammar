import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError, AstNotImplementedError, createDocument } from '../../src/sqlite/index.ts';

test('the document gives the statements, the errors and the AST of each statement, and updates', () => {
	const document = createDocument('select 1; selec 2;');
	assert.equal(document.statements.length, 2);
	assert.equal(document.errors[0]?.message, 'near "selec": syntax error');
	assert.equal(document.ast(0).kind, 'select');
	assert.equal(document.ast(document.statements[0]), document.ast(0));
	assert.throws(() => document.ast(1), AstBuildError);
	document.update('delete from t');
	assert.equal(document.source, 'delete from t');
	assert.equal(document.ast(0).kind, 'delete');
	assert.throws(() => createDocument('select 1;;').ast(1), AstBuildError);
});

test('a statement kind without a builder throws AstNotImplementedError with its kind', () => {
	const kinds = ['pragma foo', 'explain select 1', 'create view v as select 1', 'create index i on t (a)', 'begin', 'drop table t'].map((sql) => {
		try {
			createDocument(sql).ast(0);
			return 'built';
		} catch (error) {
			assert.ok(error instanceof AstNotImplementedError, sql);
			return error.cstKind;
		}
	});
	assert.deepEqual(kinds, ['PRAGMA nm dbnm', 'explain cmdx', 'createkw temp VIEW ifnotexists nm dbnm eidlist_opt AS select', 'createkw uniqueflag INDEX ifnotexists nm dbnm ON nm LP sortlist RP where_opt', 'BEGIN transtype trans_opt', 'DROP TABLE ifexists fullname']);
});

test('a generated column of another kind than STORED or VIRTUAL has no AST, because SQLite rejects it', () => {
	const document = createDocument('create table t (a as (1) wat)');
	assert.deepEqual(document.errors, []);
	assert.throws(() => document.ast(0), AstBuildError);
});
