import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError, createDocument } from '../../../dialects/sqlite/src/index.ts';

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

test('a generated column of another kind than STORED or VIRTUAL has no AST, because SQLite rejects it', () => {
	const document = createDocument('create table t (a as (1) wat)');
	assert.deepEqual(document.errors, []);
	assert.throws(() => document.ast(0), AstBuildError);
});
