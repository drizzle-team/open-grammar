import assert from 'node:assert/strict';
import { test } from 'node:test';
import { updatePostgresOptions } from '../../src/codemirror/index.ts';
import { editor, schema } from './simulator.ts';

const withSchema = (initial: string) => editor(initial, { schema });
const texts = (sql: ReturnType<typeof editor>) => sql.warnings().map((warning) => warning.text);

test('names: a misspelled column of a loaded text is underlined with the message and the hint of Postgres', () => {
	assert.deepEqual(withSchema('select emial from users').warnings(), [
		{ text: 'emial', message: 'column "emial" does not exist', hint: 'Perhaps you meant to reference the column "users.email".', actions: ['Use users.email'] },
	]);
});

test('names: the word that is typed has no mark until the cursor leaves it', () => {
	const sql = withSchema('▏');
	sql.type('select emial');
	assert.deepEqual(texts(sql), []);
	sql.type(' from users');
	assert.deepEqual(texts(sql), ['emial']);
});

test('names: the word at the cursor gets its mark after the pause', () => {
	const sql = withSchema('select * from users where nam▏');
	assert.deepEqual(texts(sql), ['nam']);
	sql.type('e2');
	assert.deepEqual(texts(sql), []);
	sql.pause();
	assert.deepEqual(texts(sql), ['name2']);
});

test('names: moving the cursor out of the typed word shows its mark', () => {
	const sql = withSchema('select emai▏ from users');
	sql.type('l');
	sql.backspace().backspace();
	assert.deepEqual(texts(sql), []);
	sql.left();
	assert.deepEqual(texts(sql), []);
	sql.moveTo(0);
	assert.deepEqual(texts(sql), ['ema']);
});

test('names: a cursor that comes back into a word without typing does not hide its mark', () => {
	const sql = withSchema('select emial from users');
	sql.moveTo(9);
	assert.deepEqual(texts(sql), ['emial']);
});

test('names: a selection ends the wait for the typed word', () => {
	const sql = withSchema('select emia▏ from users');
	sql.type('x');
	assert.deepEqual(texts(sql), []);
	sql.select(0, 6);
	assert.deepEqual(texts(sql), ['emiax']);
});

test('names: typing in one statement keeps the marks of the other statements', () => {
	const sql = withSchema('select emial from users;\nselect ▏');
	sql.type('idd from orders');
	assert.deepEqual(texts(sql), ['emial', 'idd']);
	sql.type(' where statu');
	assert.deepEqual(texts(sql), ['emial', 'idd']);
	sql.pause();
	assert.deepEqual(texts(sql), ['emial', 'idd', 'statu']);
});

test('names: the action replaces the name with the closest one', () => {
	const sql = withSchema('select emial from users');
	sql.applyWarning(0);
	assert.equal(sql.text(), 'select email from users▏');
	assert.deepEqual(sql.warnings(), []);
});

test('names: the action of a qualified name replaces only the column', () => {
	const sql = withSchema('select u.emial from users u');
	assert.equal(sql.warnings()[0].text, 'u.emial');
	sql.applyWarning(0);
	assert.equal(sql.text().replace('▏', ''), 'select u.email from users u');
});

test('names: two closest columns give two actions with a qualifier', () => {
	const sql = withSchema('select idd from users, orders');
	assert.deepEqual(sql.warnings()[0].actions, ['Use users.id', 'Use orders.id']);
	sql.applyWarning(0, 1);
	assert.equal(sql.text().replace('▏', ''), 'select orders.id from users, orders');
});

test('names: an unknown relation has an action with the closest relation name', () => {
	const sql = withSchema('select * from userz');
	assert.deepEqual(sql.warnings(), [{ text: 'userz', message: 'relation "userz" does not exist', hint: 'Perhaps you meant the relation "users".', actions: ['Use users'] }]);
	sql.applyWarning(0);
	assert.deepEqual(sql.warnings(), []);
});

test('names: an ambiguous column is underlined', () => {
	assert.deepEqual(withSchema('select id from users, orders').warnings(), [{ text: 'id', message: 'column reference "id" is ambiguous', actions: [] }]);
});

test('names: without a schema only the text proves a problem', () => {
	const sql = editor('select emial from users; with c as (select 1 as total) select totl from c');
	assert.deepEqual(texts(sql), ['totl']);
});

test('names: switching the schema on and off changes the marks', () => {
	const sql = editor('select emial from users');
	assert.deepEqual(texts(sql), []);
	sql.setOptions({ effects: updatePostgresOptions({ schema }) });
	assert.deepEqual(texts(sql), ['emial']);
	sql.setOptions({ effects: updatePostgresOptions({ schema: undefined }) });
	assert.deepEqual(texts(sql), []);
});

test('names: a table that the text creates counts, and a column added to it ends the mark', () => {
	const sql = withSchema('create table audit_log (id int, actor text);\nselect actor, action from audit_log');
	assert.deepEqual(texts(sql), ['action']);
	sql.moveTo(43).type(', action text');
	assert.deepEqual(texts(sql), []);
});

test('names: a statement with a syntax error has its error and no name warning', () => {
	const sql = withSchema('select emial from users where');
	assert.equal(sql.errors().length, 1);
	assert.deepEqual(sql.warnings(), []);
});

test('names: a paste is not typing, so its names are marked at once', () => {
	const sql = withSchema('▏');
	sql.setOptions({ changes: { from: 0, insert: 'select emial from users where nam' }, selection: { anchor: 33 }, userEvent: 'input.paste' });
	assert.deepEqual(texts(sql), ['emial', 'nam']);
	sql.type('z');
	assert.deepEqual(texts(sql), ['emial']);
	sql.pause();
	assert.deepEqual(texts(sql), ['emial', 'namz']);
});
