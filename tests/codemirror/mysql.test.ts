import { insertBracket } from '@codemirror/autocomplete';
import { toggleComment } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type EditorDialect, sqlEditor } from '../../codemirror/index.ts';
import {
	createDocument,
	createMysqlEditorDialect,
	mysqlEditorDialect,
	type SchemaDescription,
	type SqlDocument,
} from '../../dialects/mysql/src/index.ts';
import { postgresEditorDialect } from '../../dialects/postgres/src/index.ts';
import { sqliteEditorDialect } from '../../dialects/sqlite/src/index.ts';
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
	assert.deepEqual(mysql('SELECT nam FROM users').warnings(), [{
		text: 'nam',
		message: "Unknown column 'nam' in 'field list'",
		actions: [],
	}]);
});

test('mysql: after each change of a DELIMITER script, each statement has the errors and the classes of a new document', () => {
	const script =
		'DELIMITER //\nCREATE PROCEDURE p () BEGIN SELECT 1; SELEC 2; END//\nDELIMITER ;\nSELECT 3;\nselect 4 from//\n';
	const sql = mysql(script);
	const facts = (document: Pick<SqlDocument, 'statements' | 'highlight'>) => ({
		statements: document.statements.map((
			statement,
		) => [statement.start, statement.end, statement.errors.map((error) => error.message)]),
		classes: document.highlight().map((token) => `${token.start} ${token.class}`),
	});
	const changes = [
		{ from: 0, to: 13, insert: '' },
		{ from: 0, to: 0, insert: 'DELIMITER //\n' },
		{ from: script.indexOf('DELIMITER ;'), to: script.indexOf('DELIMITER ;') + 12, insert: '' },
		{ from: script.indexOf('DELIMITER ;'), to: script.indexOf('DELIMITER ;'), insert: 'DELIMITER $$\n' },
		{ from: 10, to: 12, insert: '$$' },
	];
	for (const change of changes) {
		sql.setOptions({ changes: change });
		const text = sql.state.doc.toString();
		assert.deepEqual(facts(sql.document), facts(createDocument(text)), text);
	}
	assert.deepEqual(
		mysql(script).document.statements.map((statement) => statement.errors.length),
		[1, 0, 1],
	);
});

test('mysql: with ANSI_QUOTES a name in double quotes gets its gray text and Tab, and without it a double quote opens a string', () => {
	const ansi = createMysqlEditorDialect({ sqlMode: 'ANSI_QUOTES' });
	assert.equal(createMysqlEditorDialect({ sqlMode: 'ANSI_QUOTES' }), ansi);
	assert.equal(createMysqlEditorDialect({}), mysqlEditorDialect);
	const text = '/*!99999 DELETE FROM t */ SELECT 1';
	assert.deepEqual(
		createMysqlEditorDialect({ version: '9.7.4' }).createDocument(text).summary(0).writes,
		createDocument(text, { version: '9.7.4' }).summary(0).writes,
	);
	const quoted = editor('SELECT * FROM ▏', { schema }, ansi).type('"Ord');
	assert.equal(quoted.inline(), 'er Items"');
	quoted.tab();
	assert.equal(quoted.text(), 'SELECT * FROM "Order Items"▏');
	assert.deepEqual(editor('SELECT "nam" FROM users', { schema }, ansi).warnings(), [{
		text: '"nam"',
		message: "Unknown column 'nam' in 'field list'",
		actions: [],
	}]);
	const string = mysql('SELECT * FROM ▏').type('"Ord');
	assert.equal(string.inline(), '');
	assert.deepEqual(mysql('SELECT "nam" FROM users').warnings(), []);
});

test('mysql: toggling a comment puts # before the line and takes it away again, and Postgres and SQLite use --', () => {
	const toggled = (dialect: EditorDialect, doc: string) => {
		let state = EditorState.create({ doc, extensions: [sqlEditor(dialect).extension] });
		toggleComment({ state, dispatch: (transaction) => (state = transaction.state) });
		return state.doc.toString();
	};
	assert.equal(toggled(mysqlEditorDialect, 'SELECT 1'), '# SELECT 1');
	assert.equal(toggled(mysqlEditorDialect, '# SELECT 1'), 'SELECT 1');
	assert.equal(toggled(postgresEditorDialect, 'SELECT 1'), '-- SELECT 1');
	assert.equal(toggled(sqliteEditorDialect, 'SELECT 1'), '-- SELECT 1');
});

test('mysql: Tab completes a table inside a procedure body between DELIMITER lines', () => {
	const sql = mysql('DELIMITER //\nCREATE PROCEDURE p () BEGIN SELECT * FROM ▏; END//\nDELIMITER ;').type('us');
	assert.equal(sql.inline(), 'ers');
	sql.tab();
	assert.equal(sql.text(), 'DELIMITER //\nCREATE PROCEDURE p () BEGIN SELECT * FROM users▏; END//\nDELIMITER ;');
	assert.deepEqual(sql.errors(), []);
});
