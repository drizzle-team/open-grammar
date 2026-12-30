import { CompletionContext, insertBracket } from '@codemirror/autocomplete';
import { history } from '@codemirror/commands';
import { EditorState, StateEffect } from '@codemirror/state';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completionSource, sqlEditor } from '../../codemirror/index.ts';
import { libsqlEditorDialect } from '../../dialects/libsql/src/index.ts';
import { type SchemaDescription, sqliteEditorDialect } from '../../dialects/sqlite/src/index.ts';
import { editor } from './simulator.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'main',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'name', type: 'TEXT' }] },
				{
					name: 'orders',
					kind: 'table',
					columns: [{ name: 'id', type: 'INTEGER' }, { name: 'user_id', type: 'INTEGER' }],
				},
				{ name: 'Order Items', kind: 'table', columns: [{ name: 'order_id', type: 'INTEGER' }] },
			],
		},
		{ name: 'temp', relations: [] },
	],
};

const sqlite = (initial: string) => editor(initial, { schema }, sqliteEditorDialect);

test('sqlite: typing a word opens the popup with the tables of SQLite, and Tab accepts the first one', () => {
	const sql = sqlite('SELECT * FROM ▏').type('us');
	assert.deepEqual(sql.options(), ['users']);
	sql.tab();
	assert.equal(sql.text(), 'SELECT * FROM users▏');
});

test('sqlite: a name in brackets or backticks gets its gray text and Tab in the same quotes', () => {
	for (const [opening, closing] of [['[', ']'], ['`', '`'], ['"', '"']]) {
		const sql = sqlite('SELECT * FROM ▏').type(`${opening}Ord`);
		assert.equal(sql.inline(), `er Items${closing}`, opening);
		sql.tab();
		assert.equal(sql.text(), `SELECT * FROM ${opening}Order Items${closing}▏`, opening);
	}
});

test('sqlite: the closing quote of a bracket or a backtick is typed with the opening one', () => {
	const state = EditorState.create({ doc: '', extensions: [sqlEditor(sqliteEditorDialect).extension] });
	for (const [opening, closing] of [['[', ']'], ['`', '`'], ['"', '"'], ["'", "'"]]) {
		assert.equal(insertBracket(state, opening)?.state.doc.toString(), `${opening}${closing}`, opening);
	}
});

test('sqlite: a word in quotes is replaced as a whole, with the quotes the person typed', () => {
	const sql = sqlite('SELECT * FROM [Ord▏]').open();
	assert.equal(sql.options()[0], 'Order Items');
	sql.tab();
	assert.equal(sql.text(), 'SELECT * FROM [Order Items]▏');
});

test('sqlite: a qualified column shows its qualifier in the popup, and a quoted name shows without quotes', () => {
	const labels = (text: string) => {
		const sql = sqlite(text);
		return (completionSource(new CompletionContext(sql.state, sql.offset, true))?.options ?? []).map((option) =>
			option.displayLabel ?? option.label
		);
	};
	const columns = labels('SELECT ▏ FROM users JOIN orders ON 1');
	assert.ok(columns.includes('users.id') && columns.includes('orders.id'), columns.join(', '));
	assert.ok(labels('SELECT * FROM ▏').includes('Order Items'));
});

test('sqlite: a syntax error has the message of SQLite and no SQLSTATE in its tooltip', () => {
	assert.deepEqual(sqlite('SELEC 1').tooltips(), [{
		message: 'near "SELEC": syntax error (syntax error, line 1, column 1)',
		lines: ['near "SELEC": syntax error', 'syntax error, line 1, column 1'],
		actions: [],
	}]);
});

test('sqlite: an unknown column is a warning with the message of SQLite, and rowid is none', () => {
	assert.deepEqual(sqlite('SELECT nam, rowid FROM users').warnings(), [{
		text: 'nam',
		message: 'no such column: nam',
		actions: ['Use users.name'],
	}]);
	assert.deepEqual(sqlite('SELECT * FROM userz').warnings(), [{
		text: 'userz',
		message: 'no such table: userz',
		actions: ['Use users'],
	}]);
});

test('libsql: the statements of libSQL have no errors, and a switch to SQLite reads them again with its own grammar', () => {
	const sql = editor("CREATE FUNCTION f LANGUAGE wasm AS 'x'", {}, libsqlEditorDialect);
	assert.deepEqual(sql.errors(), []);
	sql.setOptions({ effects: StateEffect.reconfigure.of([sqlEditor(sqliteEditorDialect).extension, history()]) });
	assert.deepEqual(
		sql.errors().map((error) => error.message),
		['near "FUNCTION": syntax error (syntax error, line 1, column 8)'],
	);
});
