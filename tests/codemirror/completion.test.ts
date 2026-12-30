import { CompletionContext } from '@codemirror/autocomplete';
import { history } from '@codemirror/commands';
import { EditorState, StateEffect } from '@codemirror/state';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardOf, completionSource, sqlDocumentOf, sqlEditor, type SqlEditorOptions } from '../../codemirror/index.ts';
import { postgresEditorDialect, type SchemaDescription, type Suggestion } from '../../dialects/postgres/src/index.ts';
import { type Editor, editor, schema } from './simulator.ts';

const withSchema = (initial: string, options: SqlEditorOptions = {}) => editor(initial, { schema, ...options });

function includes(sql: Editor, ...labels: string[]): void {
	const options = sql.options();
	for (const label of labels) {
		assert.ok(options.includes(label), `${label} is missing at ${sql.text()}: ${options.slice(0, 20).join(', ')}`);
	}
}

test('popup: typing a word opens the popup with the entries of that word', () => {
	const sql = withSchema('select ▏ from users').type('c');
	assert.ok(sql.isPopupOpen());
	includes(sql, 'created_at');
	assert.ok(sql.options().every((label) => label.toLowerCase().startsWith('c')));
});

test('popup: an empty word does not open the popup, an explicit request does', () => {
	const sql = withSchema('select count(*)').type(' ');
	assert.equal(sql.isPopupOpen(), false);
	includes(sql.open(), 'FROM');
});

test('popup: a dot opens the popup with the columns of the qualifier', () => {
	const sql = withSchema('select ▏ from users u').type('u.');
	assert.ok(sql.isPopupOpen());
	assert.deepEqual(sql.options(), ['id', 'name', 'email', 'created_at']);
});

const keyed: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', isPrimaryKey: true }] },
				{
					name: 'orders',
					kind: 'table',
					columns: [{ name: 'user_id', type: 'integer', isNotNull: false }],
					foreignKeys: [{ columns: ['user_id'], references: { name: 'users', columns: ['id'] } }],
				},
			],
		},
	],
};

test('popup: a space after ON opens the popup with the condition of the foreign key, and Tab accepts it', () => {
	const sql = editor('select * from users u join orders o on▏\nwhere true', { schema: keyed }).type(' ');
	assert.ok(sql.isPopupOpen());
	assert.equal(sql.options()[0], 'o.user_id = u.id');
	assert.equal(sql.inline(), 'o.user_id = u.id');
	assert.equal(sql.tab().text(), 'select * from users u join orders o on o.user_id = u.id▏\nwhere true');
});

/** The card of an entry of the popup at the cursor, as `label: value` lines after the title. */
function cardAt(text: string, label: string, description: SchemaDescription = keyed): string[] | null {
	const offset = text.indexOf('▏');
	const state = EditorState.create({
		doc: text.replace('▏', ''),
		selection: { anchor: offset },
		extensions: sqlEditor(postgresEditorDialect, { schema: description }).extension,
	});
	const suggestion = sqlDocumentOf(state).suggest(offset).suggestions.find((item) => item.label === label)!;
	const card = cardOf(state, suggestion, offset);
	return card && [card.title, ...card.rows.map((row) => `${row.label}: ${row.value}`)];
}

test('card: a join condition, a column, a table, an alias and a result alias', () => {
	assert.deepEqual(cardAt('select * from users u join orders on ▏', 'orders.user_id = u.id'), [
		'Join on a foreign key',
		'From: orders: user_id',
		'References: users (u): id',
	]);
	assert.deepEqual(cardAt('select ▏ from orders', 'user_id'), [
		'user_id',
		'Table: orders',
		'Type: integer',
		'References: users.id',
		'Nullable: yes',
	]);
	assert.deepEqual(cardAt('select ▏ from users', 'id'), ['id', 'Table: users', 'Primary key: yes']);
	assert.deepEqual(cardAt('select * from users u join ▏', 'orders'), [
		'orders',
		'Kind: table',
		'Schema: public',
		'Columns: 1',
		'Related to: users (u)',
	]);
	assert.deepEqual(cardAt('select ▏ from users u', 'u'), [
		'u',
		'Alias of: users',
		'Kind: table',
		'Schema: public',
		'Columns: 1',
	]);
	assert.deepEqual(cardAt('select id  *  2 as twice from users order by ▏', 'twice'), ['twice', 'Expression: id * 2']);
	assert.equal(cardAt('select ▏', 'DISTINCT'), null);
});

test('popup: opensAfterSpace opens it where a new word goes, except for the number of LIMIT', () => {
	const isOpen = (text: string, opensAfterSpace: boolean): boolean => {
		const state = EditorState.create({
			doc: text,
			extensions: sqlEditor(postgresEditorDialect, { schema: keyed, opensAfterSpace }).extension,
		});
		return completionSource(new CompletionContext(state, text.length, false)) !== null;
	};
	for (const text of ['select ', 'select id, ', 'select count(', 'select * from ']) {
		assert.equal(isOpen(text, true), true, text);
		assert.equal(isOpen(text, false), false, text);
	}
	for (const text of ['select * from users limit ', 'select 1+']) assert.equal(isOpen(text, true), false, text);
});

test('popup: a call gets its parentheses, with the cursor between them', () => {
	assert.equal(withSchema('select coal▏ from users').tab().text(), 'select COALESCE(▏) from users');
	assert.equal(withSchema('select coal▏(1) from users').tab().text(), 'select COALESCE▏(1) from users');
	assert.equal(withSchema('select coalesce▏ from users').inline(), '');
});

test('popup: Tab and Escape', () => {
	const sql = withSchema('select * from users where ').type('na');
	assert.ok(sql.isPopupOpen());
	assert.equal(sql.tab().text(), 'select * from users where name▏');
	assert.equal(sql.isPopupOpen(), false);
	const closed = withSchema('select * from users where ').type('na').escape();
	assert.equal(closed.isPopupOpen(), false);
	assert.equal(closed.inline(), '');
});

test('popup: the replace range is the whole word at the cursor', () => {
	assert.equal(withSchema('select na▏me from users').open().tab().text(), 'select name▏ from users');
	assert.equal(withSchema('select * from us▏ers').open().tab().text(), 'select * from users▏');
});

test('popup: the first entry agrees with the inline suggestion', () => {
	for (
		const initial of [
			'sel',
			'select * from users where na',
			'select * from o',
			'select u.e from users u',
			'insert into users (na',
		]
	) {
		const end = initial.indexOf(' from users u');
		const sql = end < 0
			? withSchema('').type(initial)
			: withSchema(`▏${initial.slice(end)}`).type(initial.slice(0, end));
		const first = sql.options()[0];
		assert.ok(first !== undefined && sql.inline() !== '', initial);
		const typed = end < 0 ? initial : initial.slice(0, end);
		assert.ok(first.toLowerCase().startsWith(typed.slice(typed.search(/\w*$/)).toLowerCase()), initial);
	}
});

test('popup: undo after a popup accept', () => {
	const sql = withSchema('select * from users where ').type('na').tab();
	assert.equal(sql.undo().text(), 'select * from users where na▏');
});

const columns = ['id', 'name', 'email', 'created_at'];

for (
	const [initial, expected] of [
		['insert into users (▏', columns],
		['insert into users (id, ▏', columns],
		['update users set ▏', columns],
		['update users set name = 1, ▏', columns],
		['select * from users order by ▏', columns],
		['select * from users group by ▏', columns],
		['select * from users where ▏', columns],
		['select ▏ from users where id = 1', columns],
		['select o.▏ from orders o', ['id', 'user_id', 'status', 'total']],
		['select ▏ from users u join orders o on o.user_id = u.id', [
			...columns,
			'id',
			'user_id',
			'status',
			'total',
			'u',
			'o',
		]],
		['select * from users u join orders o on ▏', [...columns, 'id', 'user_id', 'status', 'total', 'u', 'o']],
		['with recent as (select id, name from users) select ▏ from recent', ['id', 'name']],
		['select * from users; select ▏ from orders', ['id', 'user_id', 'status', 'total']],
		['select from where;\nselect ▏ from users', columns],
		['select * from users where;\nupdate orders set ▏', ['id', 'user_id', 'status', 'total']],
	] as const
) {
	test(`popup: the columns come first at ${JSON.stringify(initial)}`, () => {
		const options = withSchema(initial).open().options().filter((label) => label !== '*');
		assert.deepEqual(options.slice(0, expected.length), expected);
	});
}

test('popup: relations after FROM and JOIN, and a CTE first', () => {
	assert.deepEqual(withSchema('select * from ▏').open().options().slice(0, 3), ['users', 'orders', 'Order Items']);
	assert.deepEqual(withSchema('select * from users join ▏').open().options().slice(0, 2), ['users', 'orders']);
	assert.equal(withSchema('with recent as (select 1) select * from ▏').open().options()[0], 'recent');
});

test('popup: a quoted name is inserted with quotes', () => {
	const sql = withSchema('select * from Ord');
	sql.open();
	assert.ok(sql.options().includes('Order Items'));
	const quoted = withSchema('select * from "Order Items" where ▏').open();
	includes(quoted, 'Unit Price', 'order_id');
	const unit = withSchema('select * from "Order Items" where ').type('Un');
	assert.equal(unit.options()[0], 'Unit Price');
	assert.equal(unit.tab().text(), 'select * from "Order Items" where "Unit Price"▏');
});

for (
	const [keywordCase, typed, expected] of [
		['upper', 'sel', 'SELECT'],
		['lower', 'SEL', 'select'],
		['typed', 'sel', 'select'],
		['typed', 'SEL', 'SELECT'],
	] as const
) {
	test(`popup: keyword case ${keywordCase} with "${typed}"`, () => {
		const sql = withSchema('', { keywordCase }).type(typed);
		assert.equal(sql.options()[0], expected);
		assert.equal(
			sql.tab().text(),
			`${expected}${keywordCase === 'upper' || expected === 'SELECT' ? ' * FROM ' : ' * from '}▏`,
		);
	});
}

test('popup: se gives SELECT first, and Tab completes it', () => {
	const sql = withSchema('').type('se');
	assert.deepEqual(sql.options(), ['SELECT', 'SET', 'SECURITY LABEL']);
	assert.equal(sql.inline(), 'LECT * FROM ');
	assert.equal(sql.tab().text(), 'SELECT * FROM ▏');
	assert.equal(withSchema('').type('sel').tab().tab().text(), 'SELECT * FROM users▏');
});

test('popup: a select-list alias in ORDER BY', () => {
	const sql = withSchema('select name as label from users order by ').type('la');
	assert.deepEqual(sql.options(), ['label']);
	assert.equal(sql.tab().text(), 'select name as label from users order by label▏');
	assert.deepEqual(sql.errors(), []);
});

test('popup: an ambiguous column is inserted with its qualifier', () => {
	const sql = withSchema('select ▏ from users u join orders o on o.user_id = u.id').type('i');
	assert.deepEqual(sql.options().slice(0, 2), ['id', 'id']);
	assert.equal(sql.tab().text(), 'select u.id▏ from users u join orders o on o.user_id = u.id');
	assert.deepEqual(sql.errors(), []);
	const plain = withSchema('select ▏ from users join orders using (id)').type('i');
	assert.deepEqual(plain.options().filter((label) => label === 'id'), ['id']);
	assert.equal(plain.tab().text(), 'select id▏ from users join orders using (id)');
});

test('popup: an unclosed quoted name is replaced from its quote and closed', () => {
	const sql = withSchema('select * from ').type('"Ord');
	assert.ok(sql.isPopupOpen());
	assert.equal(sql.options()[0], 'Order Items');
	assert.equal(sql.inline(), 'er Items"');
	assert.equal(sql.tab().text(), 'select * from "Order Items"▏');
	assert.deepEqual(sql.errors(), []);
	const between = withSchema('select * from ▏"').type('"');
	assert.equal(between.open().tab().text(), 'select * from "users"▏');
	const column = withSchema('select * from "Order Items" where ').type('"Un');
	assert.equal(column.options()[0], 'Unit Price');
	assert.equal(column.pressTab(), true);
	assert.equal(column.text(), 'select * from "Order Items" where "Unit Price"▏');
});

test('popup: keyword case typed follows the nearest keyword at an empty word', () => {
	includes(withSchema('select * from users ▏', { keywordCase: 'typed' }).open(), 'where');
	includes(withSchema('SELECT * FROM users ▏', { keywordCase: 'typed' }).open(), 'WHERE');
});

test('popup: without a schema, the text gives the tables and columns', () => {
	const sql = editor('create table t (a int, b text);\nselect ▏ from t');
	assert.deepEqual(sql.open().options().slice(0, 3), ['*', 'a', 'b']);
	const used = editor('insert into logs (actor, action) values (1, 2);\nselect ▏ from logs');
	assert.deepEqual(used.open().options().slice(0, 3), ['*', 'actor', 'action']);
	assert.deepEqual(editor('select * from ▏').open().options().filter((label) => label === 'users'), []);
});

test('popup: typing a whole query key by key with a schema', () => {
	const query = 'select name, email from users u join orders o on o.user_id = u.id where o.status = 1 order by name';
	const checks: Record<number, (sql: Editor) => void> = {
		3: (sql) => assert.equal(sql.inline(), 'ECT * FROM '),
		['select name, email from u'.length]: (sql) => assert.equal(sql.inline(), 'sers'),
		['select name, email from users u join '.length]: (sql) => assert.equal(sql.inline(), 'users'),
		['select name, email from users u join o'.length]: (sql) => assert.equal(sql.inline(), 'rders'),
		['select name, email from users u join orders o on o.'.length]: (sql) =>
			assert.deepEqual(sql.options(), ['id', 'user_id', 'status', 'total']),
		['select name, email from users u join orders o on o.user_id = u.'.length]: (sql) =>
			assert.deepEqual(sql.options(), columns),
		['select name, email from users u join orders o on o.user_id = u.id where o.st'.length]: (sql) =>
			assert.equal(sql.inline(), 'atus'),
		['select name, email from users u join orders o on o.user_id = u.id where o.status = 1 order by n'.length]: (sql) =>
			includes(sql, 'name'),
	};
	const sql = withSchema('');
	for (let index = 0; index < query.length; index++) {
		sql.type(query[index]);
		const open = sql.options();
		const word = query.slice(0, index + 1).match(/[\w$]*$/)![0].toLowerCase();
		for (const label of open) assert.ok(label.toLowerCase().startsWith(word), `${label} at ${sql.text()}`);
		if (sql.inline() !== '') assert.ok(sql.text().endsWith('▏'));
		checks[index + 1]?.(sql);
	}
	assert.equal(sql.text(), `${query}▏`);
	assert.deepEqual(sql.errors(), []);
});

test('popup: typing a whole query key by key without a schema', () => {
	const prefix = 'create table audit_log (id int, actor text, action text);\n';
	const query = 'select actor from audit_log a where a.action = 1';
	const sql = editor(prefix);
	for (let index = 0; index < query.length; index++) {
		sql.type(query[index]);
		const typed = query.slice(0, index + 1);
		if (typed === 'select actor from au') assert.equal(sql.inline(), 'dit_log');
		if (typed === 'select actor from audit_log a where a.') assert.deepEqual(sql.options(), ['id', 'actor', 'action']);
		if (typed === 'select actor from audit_log a where a.ac') assert.equal(sql.inline(), 'tor');
	}
	assert.deepEqual(sql.errors(), []);
});

test('popup: arrangeSuggestions changes the popup', () => {
	const onlyColumns = (suggestions: readonly Suggestion[]) =>
		suggestions.filter((suggestion) => suggestion.kind === 'column');
	assert.deepEqual(withSchema('select ▏ from users', { arrangeSuggestions: onlyColumns }).open().options(), columns);
	const renamed = (suggestions: readonly Suggestion[]) =>
		suggestions.map((suggestion) => ({ ...suggestion, label: `${suggestion.label}!` }));
	assert.equal(withSchema('select * from ▏', { arrangeSuggestions: renamed }).open().options()[0], 'users!');
});

test('errors: an empty error range at the end moves back to the last character', () => {
	const sql = withSchema('select * from users where ');
	const [error] = sql.errors();
	assert.equal(sql.errors().length, 1);
	assert.deepEqual({ from: error.from, to: error.to }, { from: 24, to: 25 });
	assert.match(error.message, /syntax error at end of input \(SQLSTATE 42601, syntax error, line 1, column 2\d\)/);
	assert.deepEqual(withSchema('select 1;').errors(), []);
});

test('errors: they follow the text', () => {
	const sql = withSchema('select 1 from');
	assert.equal(sql.errors().length, 1);
	sql.backspace().backspace().backspace().backspace().backspace();
	assert.deepEqual(sql.errors(), []);
});

test('editor: a full reconfigure keeps the document and takes the new options', () => {
	const sql = editor('select * from ▏');
	const before = sqlDocumentOf(sql.state);
	sql.setOptions({
		effects: StateEffect.reconfigure.of([
			sqlEditor(postgresEditorDialect, { schema, keywordCase: 'lower' }).extension,
			history(),
		]),
	});
	assert.equal(sqlDocumentOf(sql.state), before);
	assert.equal(sql.inline(), 'users');
	assert.equal(before.keywordCase, 'lower');
});

test('editor: two editors share nothing', () => {
	const first = withSchema('select * from users where ▏');
	const second = editor('create table t (a int); select ▏ from t');
	assert.notEqual(first.document, second.document);
	assert.deepEqual(first.open().options().slice(0, 1), ['id']);
	assert.deepEqual(second.open().options().slice(0, 2), ['*', 'a']);
	first.type('na');
	assert.equal(second.document.source, 'create table t (a int); select  from t');
	assert.equal(second.document.schema, undefined);
});

test('popup: in ON, the popup offers only the two sides of the join', () => {
	const sql = withSchema('select * from users u join orders o on ▏ join "Order Items" i on true');
	sql.type('u');
	assert.ok(sql.options().includes('user_id'), sql.options().join(', '));
	assert.ok(!sql.options().includes('Unit Price'));
	sql.backspace().open();
	includes(sql, 'u', 'o');
	assert.ok(!sql.options().includes('i'));
	sql.type('i.');
	assert.deepEqual(sql.options(), []);
});
