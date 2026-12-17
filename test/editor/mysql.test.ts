import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insertBracket } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { sqlEditor } from '../../src/codemirror/index.ts';
import { mysqlEditorDialect, type SchemaDescription } from '../../src/mysql/index.ts';
import { editor } from './simulator.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'shop',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'int' }, { name: 'order', type: 'text' }] },
				{ name: 'Order Items', kind: 'table', columns: [{ name: 'order_id', type: 'int' }] },
			],
		},
	],
	searchPath: ['shop'],
};

const mysql = (initial: string) => editor(initial, { schema }, mysqlEditorDialect);

test('mysql: a function of the server is inserted with its parentheses and no space before them', () => {
	const sql = mysql('SELECT ▏ FROM users').type('group_con');
	sql.tab();
	assert.equal(sql.text(), 'SELECT GROUP_CONCAT(▏) FROM users');
});

test('mysql: a name in backticks gets its gray text and Tab in backticks, and a keyword name gets backticks', () => {
	const sql = mysql('SELECT * FROM ▏').type('`Ord');
	assert.equal(sql.inline(), 'er Items`');
	sql.tab();
	assert.equal(sql.text(), 'SELECT * FROM `Order Items`▏');
	const column = mysql('SELECT ▏ FROM users').type('ord');
	column.tab();
	assert.equal(column.text(), 'SELECT `order`▏ FROM users');
	const state = EditorState.create({ doc: '', extensions: [sqlEditor(mysqlEditorDialect).extension] });
	assert.equal(insertBracket(state, '`')?.state.doc.toString(), '``');
});

test('mysql: an unknown column is a warning with the message of the server', () => {
	assert.deepEqual(mysql('SELECT nam FROM users').warnings(), [{ text: 'nam', message: "Unknown column 'nam' in 'field list'", actions: [] }]);
});
