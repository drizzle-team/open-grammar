import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Completion } from '@codemirror/autocomplete';
import { EditorState, StateEffect } from '@codemirror/state';
import { diagnosticsOf, inlineSuggestionAt, parseStatusOf, postgresEditor, tabActionOf, updatePostgresOptions, type PostgresEditorOptions } from '../../src/codemirror/index.ts';
import { documentField, reparseEffect } from '../../src/codemirror/document.ts';
import { acceptInlineSpec, insertTextOf } from '../../src/codemirror/inline.ts';
import type { Suggestion } from '../../src/postgres/index.ts';
import { editor, schema } from './simulator.ts';

const withSchema = (initial: string, options: PostgresEditorOptions = {}) => editor(initial, { schema, ...options });

test('inline: nothing before a letter is typed, then the rest of the keyword and its snippet', () => {
	const sql = withSchema('▏');
	assert.equal(sql.inline(), '');
	sql.type('sel');
	assert.equal(sql.inline(), 'ECT * FROM ');
});

for (const [keywordCase, typed, expected] of [
	['upper', 'sel', 'ECT * FROM '],
	['lower', 'sel', 'ect * from '],
	['lower', 'SEL', 'ect * from '],
	['typed', 'sel', 'ect * from '],
	['typed', 'SEL', 'ECT * FROM '],
	['typed', 'Sel', 'ECT * FROM '],
] as const) {
	test(`inline: keyword case ${keywordCase} gives the rest of "${typed}" in the case of the suggestion`, () => {
		assert.equal(withSchema('', { keywordCase }).type(typed).inline(), expected);
	});
}

test('inline: nothing inside a word', () => {
	assert.equal(withSchema('select cou▏nt').inline(), '');
	assert.equal(withSchema('select * from us▏ers').inline(), '');
});

test('inline: nothing at an empty word of the select list', () => {
	assert.equal(withSchema('select count(*) ▏').inline(), '');
	assert.equal(withSchema('select ▏').inline(), '');
});

test('inline: nothing with a selection', () => {
	assert.equal(withSchema('select * from users where na').select(26, 28).inline(), '');
});

test('inline: nothing when the prefix already equals the suggestion', () => {
	assert.equal(withSchema('select * from users▏').inline(), '');
	assert.equal(withSchema('select name▏ from users').inline(), '');
});

for (const [initial, expected] of [
	['select * from ▏', 'users'],
	['select * from users join ▏', 'users'],
	['insert into ▏', 'users'],
	['update ▏', 'users'],
	['delete from ▏', 'users'],
	['truncate ▏', 'users'],
	['with recent as (select 1) select * from ▏', 'recent'],
	['prepare items as select 1; execute ▏', 'items'],
	['declare c cursor for select 1; fetch from ▏', 'c'],
] as const) {
	test(`inline: the best name after a keyword that takes one: ${JSON.stringify(initial)}`, () => {
		assert.equal(withSchema(initial).inline(), expected);
	});
}

for (const initial of [
	'select * from users, ▏',
	'select * from users where id = ▏',
	'select * from users where ▏',
	'insert into users (▏',
	'insert into users (id, ▏',
	'update users set ▏',
	'select * from users order by ▏',
	'select * from users group by ▏',
	'select * from users u join orders o on ▏',
	'select u.▏ from users u',
	'create table ▏',
	'alter table ▏',
	'select * from ▏ users;',
	'select * from ▏ "Order Items";',
	'execute ▏',
	'create view ▏',
	'create materialized view ▏',
	'create table t (a int references ▏',
	'select 1 into ▏ from users',
] as const) {
	test(`inline: quiet at ${JSON.stringify(initial)}`, () => {
		assert.equal(withSchema(initial).inline(), '');
	});
}

test('inline: a keyword after the cursor leaves the place empty', () => {
	assert.equal(withSchema('select * from ▏ where x').inline(), 'users');
	assert.equal(withSchema('select * from ▏;').inline(), 'users');
});

for (const [initial, expected] of [
	['select * from ▏', 'select * from users▏'],
	['select * from ▏;', 'select * from users▏;'],
	['select * from ▏ ;', 'select * from users▏;'],
	['select * from ▏ where x', 'select * from users▏ where x'],
	['select * from ▏  \nwhere x', 'select * from users▏\nwhere x'],
	['del▏ ', 'DELETE FROM ▏'],
	['sel▏  ;', 'SELECT * FROM ▏;'],
	['select * from users where na▏ = 1', 'select * from users where name▏ = 1'],
] as const) {
	test(`inline: accept gives no double space and joins no words: ${JSON.stringify(initial)}`, () => {
		assert.equal(withSchema(initial).tab().text(), expected);
	});
}

test('inline: a statement that goes on after the cursor gets no snippet', () => {
	assert.equal(withSchema('select▏ from products').inline(), '');
	assert.equal(withSchema('select▏\nfrom products').inline(), '');
	assert.equal(withSchema('select▏ name from products').inline(), '');
	assert.equal(withSchema('sel▏ from products').tab().text(), 'SELECT▏ from products');
	assert.equal(withSchema('del▏ from users').tab().text(), 'DELETE▏ from users');
});

test('inline: the end of a statement, a closing parenthesis and an empty line keep the snippet', () => {
	assert.equal(withSchema('select▏; select 1').inline(), ' * FROM ');
	assert.equal(withSchema('with a as (select▏) select 1').inline(), ' * FROM ');
	assert.equal(withSchema('select▏\n\nselect * from users').inline(), ' * FROM ');
});

test('inline: Tab accepts, and Tab, Tab gives a whole query', () => {
	const sql = withSchema('').type('sel').tab();
	assert.equal(sql.text(), 'SELECT * FROM ▏');
	assert.equal(sql.inline(), 'users');
	sql.tab();
	assert.equal(sql.text(), 'SELECT * FROM users▏');
	assert.equal(sql.inline(), '');
});

test('inline: the chain works for insert, delete and update', () => {
	assert.equal(withSchema('').type('ins').tab().tab().text(), 'INSERT INTO users▏');
	assert.equal(withSchema('').type('del').tab().tab().text(), 'DELETE FROM users▏');
	assert.equal(withSchema('').type('upd').tab().tab().text(), 'UPDATE users▏');
});

test('inline: typing after a snippet continues the typed word', () => {
	const sql = withSchema('').type('sel').tab().type('o');
	assert.equal(sql.inline(), 'rders');
	assert.equal(sql.tab().text(), 'SELECT * FROM orders▏');
});

test('inline: deleting back into the word shows its rest again', () => {
	const sql = withSchema('sele▏');
	assert.equal(sql.inline(), 'CT * FROM ');
	sql.backspace();
	assert.equal(sql.inline(), 'ECT * FROM ');
});

test('inline: backspace then space gives the same inline suggestion and popup', () => {
	const start = withSchema('select * from ▏');
	const sql = withSchema('select * from ▏').backspace().type(' ');
	assert.equal(sql.text(), start.text());
	assert.equal(sql.inline(), start.inline());
	assert.deepEqual(sql.options(), start.options());
});

test('inline: Escape hides the suggestion until the next change of the text', () => {
	const sql = withSchema('').type('sel').escape();
	assert.equal(sql.inline(), '');
	assert.equal(sql.pressTab(), false);
	sql.left().right();
	assert.equal(sql.inline(), '');
	sql.type('e');
	assert.equal(sql.inline(), 'CT * FROM ');
});

test('inline: Tab without an inline suggestion and without a popup goes to the next key binding', () => {
	const sql = withSchema('select ▏');
	assert.equal(sql.pressTab(), false);
	assert.equal(sql.text(), 'select ▏');
});

test('inline: a word continues by the best entry, also a column', () => {
	assert.equal(withSchema('select * from users where na▏').inline(), 'me');
	assert.equal(withSchema('select u.na▏ from users u').inline(), 'me');
	assert.equal(withSchema('select na▏ from users where id = 1').inline(), 'me');
	assert.equal(withSchema('select * from Ord▏').inline(), 'ers');
});

test('inline: a quoted name continues only when its insert text continues the prefix', () => {
	const onlyQuoted = (suggestions: readonly Suggestion[]) => suggestions.filter((suggestion) => suggestion.label === 'Order Items');
	const sql = withSchema('select * from Ord▏', { arrangeSuggestions: onlyQuoted });
	assert.equal(sql.inline(), '');
	assert.deepEqual(sql.open().options(), ['Order Items']);
	assert.equal(sql.tab().text(), 'select * from "Order Items"▏');
});

test('inline: snippets can be replaced or switched off', () => {
	assert.equal(withSchema('', { snippets: false }).type('sel').inline(), 'ECT');
	assert.equal(withSchema('', { snippets: { select: ' 1' } }).type('sel').inline(), 'ECT 1');
	assert.equal(withSchema('', { snippets: { select: ' 1' } }).type('ins').inline(), 'ERT INTO');
	assert.equal(withSchema('', { snippets: { insert: ' into users ' } }).type('ins').inline(), 'ERT INTO USERS ');
	assert.equal(withSchema('select * from users order▏').inline(), ' BY');
});

test('inline: without a schema, a table of the text is the best name', () => {
	assert.equal(editor('select * from ▏').inline(), '');
	assert.equal(editor('create table audit_log (id int);\nselect * from ▏').inline(), 'audit_log');
	assert.equal(editor('create table audit_log (id int);\nselect * from audit_log where ac▏').inline(), '');
	assert.equal(editor('create table audit_log (id int, actor text);\nselect * from audit_log where ac▏').inline(), 'tor');
});

test('inline: several statements, and a broken statement above the cursor', () => {
	assert.equal(withSchema('select 1;\nsel▏').inline(), 'ECT * FROM ');
	assert.equal(withSchema('select from where;\nselect * from ▏').inline(), 'users');
	assert.equal(withSchema('select * from users where;\nselect * from orders where st▏').inline(), 'atus');
});

test('inline: undo after accept gives back the text before the accept', () => {
	const sql = withSchema('').type('sel').tab();
	assert.equal(sql.undo().text(), 'sel▏');
	const chain = withSchema('').type('sel').tab().tab();
	assert.equal(chain.undo().text(), 'SELECT * FROM ▏');
});

test('inline: arrangeSuggestions decides the best entry', () => {
	const reverse = (suggestions: readonly Suggestion[]) => [...suggestions].reverse();
	// Reversed, the best entry is a keyword, so the quiet rule shows nothing.
	assert.equal(withSchema('select * from ▏', { arrangeSuggestions: reverse }).inline(), '');
	const withoutRelations = (suggestions: readonly Suggestion[]) => suggestions.filter((suggestion) => suggestion.kind !== 'relation');
	assert.equal(withSchema('select * from ▏', { arrangeSuggestions: withoutRelations }).inline(), 'public');
	const onlyKeywords = (suggestions: readonly Suggestion[]) => suggestions.filter((suggestion) => suggestion.kind === 'keyword');
	assert.equal(withSchema('select * from ▏', { arrangeSuggestions: onlyKeywords }).inline(), '');
});

test('inline: options change in a live editor', () => {
	const sql = editor('select * from ▏');
	assert.equal(sql.inline(), '');
	sql.setOptions({ effects: updatePostgresOptions({ schema }) });
	assert.equal(sql.inline(), 'users');
	sql.type('\n;\nsel');
	assert.equal(sql.inline(), 'ECT * FROM ');
	// An open popup keeps the entries of the old options, so it closes first.
	sql.moveTo(sql.offset);
	sql.setOptions({ effects: updatePostgresOptions({ keywordCase: 'lower' }) });
	assert.equal(sql.inline(), 'ect * from ');
	sql.setOptions({ effects: updatePostgresOptions({ schema: undefined }) });
	assert.equal(sql.document.schema, undefined);
});

// Tab with both visible: the popup entry wins, unless it is the entry of the inline suggestion.

const completionOf = (suggestion: Suggestion): Completion => ({ label: suggestion.label, apply: insertTextOf(suggestion), suggestion }) as Completion;

test('tab: an open popup with the entry of the inline suggestion accepts the inline suggestion with its snippet', () => {
	const sql = withSchema('').type('sel');
	assert.ok(sql.isPopupOpen());
	assert.equal(sql.tab().text(), 'SELECT * FROM ▏');
});

test('tab: an open popup with another entry accepts that entry', () => {
	const sql = withSchema('select * from users where ').type('e');
	const inline = inlineSuggestionAt(sql.state);
	assert.equal(inline?.suggestion.label, 'email');
	const other = sql.document.suggest(sql.offset).suggestions.find((suggestion) => suggestion.kind === 'keyword')!;
	const action = tabActionOf(inline, completionOf(other));
	assert.equal(action.kind, 'popup');
	assert.equal(tabActionOf(inline, completionOf(inline!.suggestion)).kind, 'inline');
	assert.equal(tabActionOf(null, null).kind, 'none');
	assert.equal(tabActionOf(null, { label: 'from another source' }).kind, 'popup');
});

// Random keys

function random(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

test('inline: 2000 random keys never throw, and the inline text is the continuation of the best entry', () => {
	const next = random(20261215);
	const characters = 'selctfromuwhrdinapy *,.();\n"';
	const words = ['select ', 'from ', 'where ', 'join ', 'insert into ', 'update ', 'sel', 'fr', 'us', 'na', 'o.', 'u.', 'users u ', 'orders o ', 'id = ', ';\n'];
	const sql = withSchema('');
	let accepted = 0;
	for (let step = 0; step < 2000; step++) {
		const roll = next();
		if (roll < 0.45) sql.type(characters[Math.floor(next() * characters.length)]);
		else if (roll < 0.6) sql.type(words[Math.floor(next() * words.length)]);
		else if (roll < 0.72) sql.tab();
		else if (roll < 0.78) sql.escape();
		else if (roll < 0.84) sql.backspace();
		else if (roll < 0.88) sql.delete();
		else if (roll < 0.92) sql.left();
		else if (roll < 0.96) sql.right();
		else if (roll < 0.98) sql.open();
		else sql.moveTo(Math.floor(next() * (sql.state.doc.length + 1)));
		if (sql.state.doc.length > 300) sql.select(0, sql.state.doc.length).backspace();

		const inline = inlineSuggestionAt(sql.state);
		if (inline === null) continue;
		const source = sql.state.doc.toString();
		const list = sql.document.suggest(sql.offset);
		const prefix = source.slice(list.replace.start, sql.offset);
		const best = prefix === '' ? list.suggestions[0] : list.suggestions.find((suggestion) => insertTextOf(suggestion).toLowerCase().startsWith(prefix.toLowerCase()));
		assert.ok(best !== undefined, `step ${step}: ${sql.text()}`);
		assert.equal(inline.suggestion.label, best.label, `step ${step}: ${sql.text()}`);
		assert.ok(inline.insert.startsWith(insertTextOf(best)), `step ${step}: ${sql.text()}`);
		assert.equal(inline.text, inline.insert.slice(prefix.length));
		const after = sql.state.update(acceptInlineSpec(inline)).state.doc.toString();
		assert.ok(after.includes(inline.insert), `step ${step}: ${sql.text()}`);
		accepted++;
	}
	assert.ok(accepted > 50, `only ${accepted} inline suggestions were checked`);
});

test('inline: nothing in a read-only editor', () => {
	const sql = withSchema('').type('sel');
	sql.setOptions({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) });
	assert.equal(sql.inline(), '');
});

test('inline: a slow parse maps the marks, hides the inline suggestion, and the next frame parses', (context) => {
	let state = EditorState.create({ doc: 'select a, b from t where c = 1;\n'.repeat(20000), extensions: [postgresEditor({ schema }).extension] });
	if (parseStatusOf(state).parseMilliseconds <= 30) {
		context.skip('the parse is fast on this machine');
		return;
	}
	const marks = state.field(documentField).decorations.size;
	state = state.update({ changes: { from: 0, insert: 'sel' }, selection: { anchor: 3 } }).state;
	assert.equal(parseStatusOf(state).isStale, true);
	assert.equal(state.field(documentField).decorations.size, marks);
	assert.equal(inlineSuggestionAt(state), null);
	state = state.update({ effects: reparseEffect.of(null) }).state;
	assert.equal(parseStatusOf(state).isStale, false);
	assert.equal(diagnosticsOf(state).length, 1);
});

test('the gray text never differs from the entry that Tab accepts', () => {
	const query = 'select ▏ from users u join orders o on o.user_id = u.id';
	const ambiguous = editor(query, { schema }).type('i');
	assert.equal(ambiguous.options()[0], 'id');
	assert.equal(ambiguous.inline(), '');
	assert.equal(ambiguous.tab().text(), 'select u.id▏ from users u join orders o on o.user_id = u.id');
	const escaped = editor(query, { schema }).type('i').escape();
	assert.equal(escaped.isPopupOpen(), false);
	assert.equal(escaped.inline(), '');
});
