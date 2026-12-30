import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type DocumentKnowledge, type KnownRelation, readDocument, type TextRange } from './postgres.ts';

function relationOf(knowledge: DocumentKnowledge, name: string, schema?: string): KnownRelation | undefined {
	return knowledge.relations.find((relation) => relation.name === name && relation.schema === schema);
}

/** The columns of a relation as "name type origin", or "name origin" without a type. */
function columnsOf(text: string, name: string, schema?: string, ignore?: TextRange): string[] | undefined {
	const relation = relationOf(readDocument(text, ignore), name, schema);
	return relation?.columns.map((column) =>
		[column.name, column.type, column.origin].filter((part) => part !== undefined).join(' ')
	);
}

function names(text: string): string[] {
	return readDocument(text).relations.map((
		relation,
	) => (relation.schema !== undefined ? `${relation.schema}.${relation.name}` : relation.name));
}

test('document: a change before the definition does not survive the definition', () => {
	assert.deepEqual(columnsOf('alter table t add column x int; create table t (a int)', 't'), ['a int definition']);
});

test('document: DROP TABLE removes the relation, and a later use brings it back as used', () => {
	assert.deepEqual(names('create table t (a int); drop table t'), []);
	const text = 'create table t (a int); drop table if exists t, other; select b from t';
	assert.deepEqual(relationOf(readDocument(text), 't'), {
		name: 't',
		origin: 'usage',
		columns: [{ name: 'b', origin: 'usage' }],
		isComplete: false,
	});
});

test('document: a complete definition wins over the uses, an incomplete one takes the used columns too', () => {
	assert.deepEqual(columnsOf('create table t (a int); select t.b from t', 't'), ['a int definition']);
	const text = 'create table t (like unknown_table, a int); select t.b from t';
	assert.deepEqual(columnsOf(text, 't'), ['a int definition', 'b usage']);
	assert.equal(relationOf(readDocument(text), 't')?.isComplete, false);
});

test('document: the word in the ignore range is not learned', () => {
	const text = 'select na from users';
	assert.deepEqual(relationOf(readDocument(text, { start: 7, end: 9 }), 'users')?.columns, []);
	assert.deepEqual(names('select * from use'), ['use']);
	assert.deepEqual(readDocument('select * from use', { start: 14, end: 17 }).relations, []);
});

test('document: a broken statement still gives its relations, its qualified columns and its CREATE TABLE columns', () => {
	assert.deepEqual(columnsOf('select u.name, u.email from users u where', 'users'), ['name usage', 'email usage']);
	assert.deepEqual(columnsOf('select u.name, u. from users u', 'users', undefined, { start: 17, end: 17 }), [
		'name usage',
	]);
	assert.deepEqual(columnsOf('select u.name from users u', 'users', undefined, { start: 9, end: 9 }), ['name usage']);
	assert.deepEqual(columnsOf('create table draft (id int, title text, body', 'draft'), [
		'id int definition',
		'title text definition',
		'body definition',
	]);
	assert.deepEqual(columnsOf('insert into t (a, b', 't'), ['a usage', 'b usage']);
	assert.deepEqual(columnsOf('update t set a = 1, b =', 't'), ['a usage', 'b usage']);
});

test('document: a broken statement or a statement without facts does not lose the others', () => {
	const text =
		'create table a (x int); selec garbage from where; ;; vacuum; set search_path = x; create table b (y int); select from from from';
	assert.deepEqual(names(text), ['a', 'b']);
});

test('document: an edit of one statement gives the new facts', () => {
	const text = 'create table a (x int); create table b (y int)';
	assert.deepEqual(columnsOf('create table a (x int); create table b (z int)', 'b'), ['z int definition']);
	assert.deepEqual(columnsOf(text, 'a'), ['x int definition']);
});
