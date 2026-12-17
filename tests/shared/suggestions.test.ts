import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggest, type SchemaDescription, type SuggestionList } from './completion.ts';

/** Splits a text with one "|" into the source and the cursor offset. */
function cursor(text: string): [string, number] {
	const offset = text.indexOf('|');
	assert.ok(offset >= 0, 'The text has no cursor');
	return [text.slice(0, offset) + text.slice(offset + 1), offset];
}

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }, { name: 'Email', type: 'text' }, { name: 'user', type: 'text' }] },
				{ name: 'orders', kind: 'table', columns: [{ name: 'id' }, { name: 'user_id' }, { name: 'total' }] },
				{ name: 'Order Items', kind: 'view', columns: [{ name: 'order_id' }] },
			],
			functions: [{ name: 'now', signature: 'now() returns timestamptz' }, { name: 'lower' }],
			types: ['mood'],
		},
		{ name: 'audit', relations: [{ name: 'log', kind: 'table', columns: [{ name: 'at' }, { name: 'message' }] }], functions: [{ name: 'log_event' }] },
	],
};

function labels(list: SuggestionList, kind?: string): string[] {
	return list.suggestions.filter((suggestion) => kind === undefined || suggestion.kind === kind).map((suggestion) => suggestion.label);
}

/** The suggestion list without a schema, or with the one given. */
const suggestAt = (text: string, description?: SchemaDescription) => suggest(...cursor(text), description);

function includesAll(found: readonly string[], expected: readonly string[]): void {
	for (const item of expected) assert.ok(found.includes(item), `${item} is missing from ${JSON.stringify(found.slice(0, 40))}`);
}

const keyedSchema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'Tenant' }] },
				{
					name: 'orders',
					kind: 'table',
					columns: [{ name: 'id' }, { name: 'user_id' }],
					foreignKeys: [{ columns: ['user_id'], references: { name: 'users', columns: ['id'] } }],
				},
				{
					name: 'items',
					kind: 'table',
					columns: [{ name: 'order_id' }],
					foreignKeys: [{ columns: ['order_id'], references: { schema: 'public', name: 'orders', columns: ['id'] } }],
				},
				{ name: 'products', kind: 'table', columns: [{ name: 'id' }] },
				{ name: 'nodes', kind: 'table', columns: [{ name: 'id' }, { name: 'parent_id' }], foreignKeys: [{ columns: ['parent_id'], references: { name: 'nodes', columns: ['id'] } }] },
			],
		},
		{
			name: 'audit',
			relations: [
				{
					name: 'log',
					kind: 'table',
					columns: [{ name: 'user_id' }, { name: 'tenant' }],
					foreignKeys: [{ columns: ['user_id', 'tenant'], references: { schema: 'public', name: 'users', columns: ['id', 'Tenant'] } }],
				},
				{ name: 'users', kind: 'table', columns: [{ name: 'id' }] },
			],
		},
	],
};

const joinsAt = (text: string): string[] => labels(suggestAt(text, keyedSchema), 'join');

function detailOf(list: SuggestionList, label: string): string | undefined {
	return list.suggestions.find((suggestion) => suggestion.label === label)?.detail;
}

test('document: with a schema, the schema columns come first, the columns that the text defines follow, and used columns that the schema lacks are left out', () => {
	const text = 'alter table users add column last_seen timestamptz;\nselect u.nickname from users u;\nselect u.| from users u';
	const list = suggestAt(text, schema);
	assert.deepEqual(labels(list), ['id', 'name', 'Email', 'user', 'last_seen']);
	assert.deepEqual(
		list.suggestions.map((suggestion) => suggestion.origin),
		['schema', 'schema', 'schema', 'schema', 'definition'],
	);
	assert.equal(detailOf(list, 'id'), 'integer');
	assert.equal(detailOf(list, 'last_seen'), 'timestamptz, defined in this text');
});

test('document: with a schema, the column order is schema, then definition, then usage', () => {
	const text = 'create table notes (like base_notes, body text);\nselect n.color from notes n;\nselect | from users u, notes n';
	const found = labels(suggestAt(text, schema), 'column');
	assert.ok(found.indexOf('Email') < found.indexOf('body'));
	assert.ok(found.indexOf('body') < found.indexOf('color'));
});

test('document: with a schema, a relation that only the text knows is listed after the schema relations', () => {
	const list = suggestAt('create table audit_log (id int);\nselect * from |', schema);
	const found = labels(list, 'relation');
	assert.deepEqual(found, ['users', 'orders', 'log', 'audit_log', 'Order Items']);
	assert.equal(detailOf(list, 'audit_log'), 'table, defined in this text');
	assert.equal(detailOf(list, 'users'), 'table in public');
	assert.deepEqual(labels(suggestAt('select * from users;\nselect * from |', schema), 'relation'), ['users', 'orders', 'log', 'Order Items']);
});

test('document: with a schema, a misspelled name in the text is not suggested', () => {
	assert.deepEqual(labels(suggestAt('select emial from users;\nselect u.| from users u', schema)), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('select emial from users where |', schema), 'column'), ['id', 'name', 'Email', 'user']);
	assert.deepEqual(labels(suggestAt('select * from userz;\nselect * from |', schema), 'relation'), ['users', 'orders', 'log', 'Order Items']);
	assert.deepEqual(labels(suggestAt('select emial from users;\nselect u.| from users u')), ['emial']);
	assert.deepEqual(labels(suggestAt('select * from userz;\nselect * from |'), 'relation'), ['userz']);
});

test('join: ON offers the condition of a foreign key first, in both directions', () => {
	const list = suggestAt('select 1 from users u join orders o on |\ngroup by 1\norder by 1;', keyedSchema);
	assert.deepEqual(list.suggestions[0], {
		kind: 'join',
		label: 'o.user_id = u.id',
		detail: 'foreign key',
		origin: 'schema',
		foreignKey: { from: { relation: { name: 'orders', schema: 'public' }, alias: 'o', columns: ['user_id'] }, references: { relation: { name: 'users', schema: 'public' }, alias: 'u', columns: ['id'] } },
	});
	assert.equal(list.suggestions[1].kind, 'column');
	assert.deepEqual(joinsAt('select 1 from orders join users on |'), ['orders.user_id = users.id']);
	assert.deepEqual(joinsAt('select 1 from nodes a left join nodes b on |'), ['b.parent_id = a.id', 'a.parent_id = b.id']);
	assert.deepEqual(joinsAt('merge into orders o using users u on |'), ['o.user_id = u.id']);
});

test('join: the condition relates the joined side to the tables before it', () => {
	assert.deepEqual(joinsAt('select 1 from users u join orders o on o.user_id = u.id join items i on |'), ['i.order_id = o.id']);
	assert.deepEqual(joinsAt('select 1 from users u join orders o on | join items i on true'), ['o.user_id = u.id']);
	assert.deepEqual(joinsAt('select 1 from users u, products p join orders o on |'), []);
	assert.deepEqual(joinsAt('select 1 from users u join products p on |'), []);
	assert.deepEqual(joinsAt('select (select 1 from products p join orders o on |) from users u'), []);
	assert.deepEqual(joinsAt('select 1 from users u join orders o on | where ) ('), ['o.user_id = u.id']);
});

test('join: a condition of several columns, a schema and names that need quotes', () => {
	assert.deepEqual(joinsAt('select 1 from users "U" join audit.log on |'), ['log.user_id = "U".id AND log.tenant = "U"."Tenant"']);
	assert.deepEqual(joinsAt('select 1 from audit.users u join orders o on |'), []);
});

test('join: a CTE or a subquery with a star keeps the foreign keys of its table', () => {
	assert.deepEqual(joinsAt('with recent as (select * from orders) select 1 from recent r join users u on |'), ['r.user_id = u.id']);
	assert.deepEqual(joinsAt('select 1 from users u join (select * from orders) o on |'), ['o.user_id = u.id']);
	assert.deepEqual(joinsAt('select 1 from users u join orders o (a, b) on |'), []);
});

test('join: only the whole condition is offered, and the prefix filters it', () => {
	assert.deepEqual(joinsAt('select 1 from users u join orders o on o|'), ['o.user_id = u.id']);
	for (const rest of ['x|', 'o.|', '"o|', 'o.id = |', 'true and |', '| = 1', '(|)']) assert.deepEqual(joinsAt(`select 1 from users u join orders o on ${rest}`), [], rest);
	assert.deepEqual(joinsAt('select 1 from users u join orders o on true where |'), []);
	assert.deepEqual(joinsAt('insert into orders select 1 from users on conflict |'), []);
});

test('relations: after JOIN, the relations that a foreign key links to the query come first', () => {
	const list = suggestAt('select * from items join |', keyedSchema);
	assert.equal(list.suggestions[0].label, 'orders');
	assert.deepEqual(list.suggestions[0].relatedTo, [{ relation: { name: 'items', schema: 'public' } }]);
	assert.equal(list.suggestions[0].detail, 'related table in public');
	assert.deepEqual(suggestAt('select * from orders o join |', keyedSchema).suggestions.slice(0, 3).map((suggestion) => suggestion.insertText ?? suggestion.label), ['users', 'items', 'orders']);
});

test('columns: before FROM, the columns of all relations, each with its relation', () => {
	const columns = (text: string): string[] => suggestAt(text, schema).suggestions.filter((suggestion) => suggestion.kind === 'column').map((suggestion) => suggestion.insertText ?? suggestion.label);
	assert.deepEqual(columns('select |').slice(0, 6), ['users.id', 'users.name', 'users."Email"', 'users."user"', 'orders.id', 'orders.user_id']);
	assert.deepEqual(columns('select em|'), ['users."Email"']);
	assert.deepEqual(columns('select | from users'), ['id', 'name', '"Email"', '"user"']);
	assert.deepEqual(columns('set |'), []);
});

test('columns: the primary key comes first, and an alias of the select list before the columns', () => {
	const described: SchemaDescription = { schemas: [{ name: 'public', relations: [{ name: 't', kind: 'table', columns: [{ name: 'a' }, { name: 'key', isPrimaryKey: true }] }] }] };
	assert.deepEqual(labels(suggestAt('select a as b from t order by |', described), 'column'), ['b', 'key', 'a']);
});

test('star: it comes first right after SELECT only', () => {
	assert.equal(labels(suggestAt('select | from users', schema))[0], '*');
	for (const text of ['select i| from users', 'select id, | from users', 'select * from users where |']) assert.ok(!labels(suggestAt(text, schema)).includes('*'), text);
});

test('functions: a keyword that is called is a function, and FROM offers calls only with a typed letter', () => {
	assert.equal(suggestAt('select coal| from users').suggestions[0].kind, 'function');
	assert.equal(suggestAt('select current_dat|').suggestions[0].kind, 'keyword');
	assert.deepEqual(labels(suggestAt('select * from |', schema), 'function'), []);
	includesAll(labels(suggestAt('select * from json_t|', schema), 'function'), ['JSON_TABLE']);
	// Without any described function, the list offers the common ones.
	includesAll(labels(suggestAt('select |', keyedSchema), 'function'), ['COUNT', 'NOW']);
	assert.ok(!labels(suggestAt('select |', schema), 'function').includes('COUNT'));
});
