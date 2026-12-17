import assert from 'node:assert/strict';
import { test } from 'node:test';
import corpus from '../postgres/conformance/corpus.json' with { type: 'json' };
import { AstBuildError } from '../../shared/ast/errors.ts';
import { buildAst } from '../../dialects/postgres/src/ast/index.ts';
import { completeScope, expectedAt, readDocument, suggest } from '../../dialects/postgres/src/completion/complete.ts';
import type { ArrangeSuggestions, SchemaDescription, Suggestion, SuggestionContext } from '../../shared/completion/types.ts';
import { highlightTokens } from '../../dialects/postgres/src/highlight.ts';
import { parse } from '../../dialects/postgres/src/parse.ts';
import { createDocument, type SqlDocument } from '../../dialects/postgres/src/document.ts';

const schema: SchemaDescription = {
	schemas: [
		{
			name: 'public',
			relations: [
				{ name: 'users', kind: 'table', columns: [{ name: 'id', type: 'integer' }, { name: 'email', type: 'text' }] },
				{ name: 'onek', kind: 'table', columns: [{ name: 'unique1', type: 'integer' }, { name: 'stringu1', type: 'name' }] },
			],
			functions: [{ name: 'user_count', signature: '() returns bigint' }],
		},
	],
};

const otherSchema: SchemaDescription = {
	schemas: [{ name: 'public', relations: [{ name: 'orders', kind: 'table', columns: [{ name: 'total', type: 'numeric' }] }] }],
};

/** A description with every kind of gap: a partial relation, a partial schema, a schema name of two schemas and a search path that is not known. */
const partialSchema: SchemaDescription = {
	isPartial: true,
	isSearchPathKnown: false,
	schemas: [
		{ ...schema.schemas[0], isPartial: true, relations: schema.schemas[0].relations.map((relation) => (relation.name === 'users' ? { ...relation, isPartial: true } : relation)) },
		{ name: 'auth', relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'nick' }], isColumnOrderKnown: false }] },
	],
};

function labels(document: SqlDocument, offset: number): string[] {
	return document.suggest(offset).suggestions.map((suggestion) => suggestion.label);
}

test('sql document: create gives the statements, the errors and the trailing trivia', () => {
	const document = createDocument('select 1; selec 2; -- end\n');
	assert.equal(document.source, 'select 1; selec 2; -- end\n');
	assert.equal(document.statements.length, 2);
	assert.deepEqual(document.statements, parse(document.source).statements);
	assert.deepEqual(
		document.errors.map((error) => [error.message, error.statement]),
		[['syntax error at or near "selec"', 1]],
	);
	assert.deepEqual(
		document.trailing.map((trivia) => trivia.kind),
		['whitespace', 'line_comment', 'whitespace'],
	);
});

test('sql document: update gives the results of the new text and keeps the objects of an unchanged statement', () => {
	const document = createDocument('select a from t; select b from u; select c from v');
	const first = document.statements[0];
	const firstAst = document.ast(first);
	document.update('select a from t; select bb from u; select c from v');
	assert.equal(document.statements[0], first);
	assert.equal(document.ast(0), firstAst);
	assert.deepEqual(document.statements, parse(document.source).statements);
	document.update('select aa from t; select bb from u; select c from v');
	assert.deepEqual(document.ast(2), buildAst(document.source, parse(document.source).statements[2]));
	assert.deepEqual(document.highlight(), highlightTokens(parse(document.source)));
});

test('sql document: setSchema replaces and removes the schema description', () => {
	const document = createDocument('select  from users', { schema });
	assert.equal(document.schema, schema);
	assert.ok(labels(document, 7).includes('email'));
	document.setSchema(otherSchema);
	assert.equal(document.schema, otherSchema);
	assert.ok(!labels(document, 7).includes('email'));
	document.update('select  from orders');
	assert.ok(labels(document, 7).includes('total'));
	document.setSchema(undefined);
	assert.equal(document.schema, undefined);
	assert.ok(!labels(document, 7).includes('total'));
});

test('sql document: keywordCase sets the case of the keyword suggestions only', () => {
	const document = createDocument('create table Orders (Total int);\nselect | from orders');
	const offset = document.source.indexOf('|');
	document.update(document.source.replace('|', ''));
	assert.equal(document.keywordCase, 'upper');
	const upper = document.suggest(offset).suggestions;
	assert.ok(upper.some((suggestion) => suggestion.kind === 'keyword' && suggestion.label === 'DISTINCT'));
	document.setKeywordCase('lower');
	assert.equal(document.keywordCase, 'lower');
	const lower = document.suggest(offset).suggestions;
	assert.deepEqual(
		lower.map((suggestion) => suggestion.label),
		upper.map((suggestion) => (suggestion.kind === 'keyword' || suggestion.origin === undefined ? suggestion.label.toLowerCase() : suggestion.label)),
	);
	assert.ok(lower.every((suggestion) => suggestion.kind !== 'keyword' || (suggestion.label === suggestion.label.toLowerCase() && suggestion.insertText === undefined)));
	const typed = createDocument('select * from orders whe', { keywordCase: 'lower' });
	assert.deepEqual(typed.suggest(typed.source.length).suggestions.filter((suggestion) => suggestion.kind === 'keyword').map((suggestion) => suggestion.label), ['where']);
	const typedUpper = createDocument('select * from orders WHE', { keywordCase: 'lower' });
	assert.ok(typedUpper.suggest(typedUpper.source.length).suggestions.some((suggestion) => suggestion.label === 'where'));
	document.setKeywordCase('upper');
	assert.deepEqual(document.suggest(offset), createDocument(document.source).suggest(offset));
});

/** The keyword labels at the end of the text, or at the "|" in it, for the typed keyword case. */
function typedKeywords(text: string): string[] {
	const offset = text.includes('|') ? text.indexOf('|') : text.length;
	const source = text.replace('|', '');
	const document = createDocument(source, { keywordCase: 'typed' });
	const labels = document.suggest(offset).suggestions.filter((suggestion) => suggestion.kind === 'keyword').map((suggestion) => suggestion.label);
	assert.deepEqual(labels, suggest(source, offset, undefined, 'typed').suggestions.filter((suggestion) => suggestion.kind === 'keyword').map((suggestion) => suggestion.label));
	return labels;
}

test('sql document: the typed keyword case follows the letters of the prefix', () => {
	assert.deepEqual(typedKeywords('SELECT * FROM orders whe'), ['where']);
	assert.deepEqual(typedKeywords('select * from orders WHE'), ['WHERE']);
	assert.deepEqual(typedKeywords('select * from orders Whe'), ['WHERE']);
	assert.deepEqual(typedKeywords('select * from orders wHe'), ['WHERE']);
});

test('sql document: without a prefix the typed keyword case follows the nearest keyword before the cursor', () => {
	assert.ok(typedKeywords('SELECT * from orders ').includes('where'));
	assert.ok(typedKeywords('select * FROM orders ').includes('WHERE'));
	assert.ok(typedKeywords('select 1; Select * from orders; ').every((label) => label === label.toLowerCase()));
	assert.ok(typedKeywords('Select 1;\n').every((label) => label === label.toUpperCase()));
	assert.ok(typedKeywords('select 1;\n').includes('select'));
	assert.ok(typedKeywords('select 1; | INSERT INTO t VALUES (1)').includes('select'));
	assert.ok(typedKeywords('').includes('SELECT'));
	assert.ok(typedKeywords('orders | ').every((label) => label === label.toUpperCase()));
});

test('sql document: suggest without a schema uses what the text shows', () => {
	const document = createDocument('create table audit_log (entry_id int, note text); select  from audit_log');
	const offset = document.source.indexOf('select ') + 7;
	assert.deepEqual(document.suggest(offset), suggest(document.source, offset));
	assert.ok(labels(document, offset).includes('entry_id'));
	assert.deepEqual(document.suggest(offset), document.suggest(offset));
});

test('sql document: suggest with a schema merges the schema and the text', () => {
	const document = createDocument('select  from users u join audit_log a on true; create table audit_log (note text)', { schema });
	assert.deepEqual(document.suggest(7), suggest(document.source, 7, schema));
	assert.ok(labels(document, 7).includes('email'));
	assert.ok(labels(document, 7).includes('note'));
});

test('sql document: the word at the cursor does not teach the completion about itself', () => {
	const document = createDocument('select * from audit');
	assert.ok(!labels(document, 19).includes('audit'));
	assert.deepEqual(
		document.knowledgeAt(19).relations.map((relation) => relation.name),
		[],
	);
	assert.deepEqual(
		document.knowledge.relations.map((relation) => relation.name),
		['audit'],
	);
});

test('sql document: arrangeSuggestions can remove, reorder and change the suggestions', () => {
	const text = 'select  from users';
	const plain = createDocument(text, { schema }).suggest(7);
	const withoutKeywords = createDocument(text, { schema, arrangeSuggestions: (suggestions) => suggestions.filter((suggestion) => suggestion.kind !== 'keyword') });
	assert.deepEqual(withoutKeywords.suggest(7), { ...plain, suggestions: plain.suggestions.filter((suggestion) => suggestion.kind !== 'keyword') });
	const reversed = createDocument(text, { schema, arrangeSuggestions: (suggestions) => [...suggestions].reverse() });
	assert.deepEqual(reversed.suggest(7).suggestions, [...plain.suggestions].reverse());
	const changed = createDocument(text, { schema, arrangeSuggestions: (suggestions) => suggestions.map((suggestion) => ({ ...suggestion, detail: 'changed' })) });
	assert.ok(changed.suggest(7).suggestions.every((suggestion) => suggestion.detail === 'changed'));
});

test('sql document: arrangeSuggestions is called for an empty list and can add entries', () => {
	const extra: Suggestion = { kind: 'relation', label: 'zzz_archive', detail: 'added' };
	const calls: (readonly Suggestion[])[] = [];
	const document = createDocument('select * from zzz', {
		arrangeSuggestions: (suggestions) => {
			calls.push(suggestions);
			return [...suggestions, extra];
		},
	});
	assert.deepEqual(document.suggest(17).suggestions, [extra]);
	assert.deepEqual(calls, [[]]);
});

test('sql document: setArrangeSuggestions replaces and removes the function, and no result of it is cached', () => {
	const document = createDocument('select  from users', { schema });
	const plain = document.suggest(7);
	assert.equal(document.arrangeSuggestions, undefined);
	let limit = 1;
	const first: ArrangeSuggestions = (suggestions) => suggestions.slice(0, limit);
	document.setArrangeSuggestions(first);
	assert.equal(document.arrangeSuggestions, first);
	assert.equal(document.suggest(7).suggestions.length, 1);
	limit = 2;
	assert.equal(document.suggest(7).suggestions.length, 2);
	const second: ArrangeSuggestions = () => [];
	document.setArrangeSuggestions(second);
	assert.equal(document.arrangeSuggestions, second);
	assert.deepEqual(document.suggest(7).suggestions, []);
	document.setArrangeSuggestions(undefined);
	assert.equal(document.arrangeSuggestions, undefined);
	assert.deepEqual(document.suggest(7), plain);
});

test('sql document: an error of arrangeSuggestions reaches the caller of suggest unchanged', () => {
	const failure = new Error('The suggestions cannot be arranged.');
	const document = createDocument('select  from users', {
		arrangeSuggestions: () => {
			throw failure;
		},
	});
	assert.throws(() => document.suggest(7), (error) => error === failure);
});

test('sql document: arrangeSuggestions gets the prefix, the qualifier, the name positions, the relations in scope and the offset', () => {
	const catalog: SchemaDescription = {
		schemas: [...schema.schemas, { name: 'pg_catalog', relations: [{ name: 'pg_class', kind: 'table', columns: [{ name: 'relname', type: 'name' }] }] }],
		searchPath: ['pg_catalog', 'public'],
	};
	const contexts: SuggestionContext[] = [];
	const arrangeSuggestions: ArrangeSuggestions = (suggestions, context) => {
		contexts.push(context);
		return suggestions;
	};
	const document = createDocument('select c.rel from pg_class c join public.users on true', { schema: catalog, arrangeSuggestions });
	const columns = document.suggest(12).suggestions;
	assert.deepEqual(contexts[0], {
		prefix: 'rel',
		qualifier: ['c'],
		positions: document.syntaxAt(12).positions,
		relations: [
			{ kind: 'table', name: 'pg_class', alias: 'c', start: 18, end: 28, nameRange: { start: 18, end: 26 } },
			{ kind: 'table', name: 'users', schema: 'public', start: 34, end: 46, nameRange: { start: 34, end: 46 } },
		],
		offset: 12,
	});
	assert.ok(contexts[0].positions.includes('column'));
	assert.deepEqual(columns.map((suggestion) => [suggestion.label, suggestion.relation]), [['relname', { name: 'pg_class', schema: 'pg_catalog' }]]);
	document.update('select * from pg_catalog.');
	document.suggest(document.source.length);
	assert.deepEqual([contexts[1].prefix, contexts[1].qualifier, contexts[1].offset], ['', ['pg_catalog'], document.source.length]);
	assert.ok(contexts[1].positions.includes('relation'));
});

test('sql document: arrangeSuggestions does not change syntaxAt, scopeAt and knowledge', () => {
	const text = 'create table notes (body text); select  from notes n';
	const offset = text.indexOf('select ') + 7;
	const plain = createDocument(text, { schema });
	const arranged = createDocument(text, { schema, arrangeSuggestions: () => [] });
	assert.deepEqual(arranged.suggest(offset).suggestions, []);
	assert.deepEqual(arranged.syntaxAt(offset), plain.syntaxAt(offset));
	assert.deepEqual(arranged.scopeAt(offset), plain.scopeAt(offset));
	assert.deepEqual(arranged.knowledge, plain.knowledge);
	assert.deepEqual(arranged.knowledgeAt(offset), plain.knowledgeAt(offset));
	assert.deepEqual(arranged.expectedAt(offset), plain.expectedAt(offset));
});

test('sql document: statementAt gives the statement at the offset or the nearest one before it', () => {
	const document = createDocument('  select 1;\n\nselect 2;  ');
	assert.equal(document.statementAt(0), undefined);
	assert.equal(document.statementAt(2), document.statements[0]);
	assert.equal(document.statementAt(12), document.statements[0]);
	assert.equal(document.statementAt(13), document.statements[1]);
	assert.equal(document.statementAt(100), document.statements[1]);
	assert.equal(createDocument('').statementAt(0), undefined);
});

test('sql document: ast is cached, and a statement with errors throws AstBuildError', () => {
	const document = createDocument('select 1; select from from');
	assert.equal(document.ast(0), document.ast(document.statements[0]));
	assert.equal(document.ast(0).kind, 'select');
	assert.throws(() => document.ast(1), AstBuildError);
	const old = document.statements[1];
	document.update('select 22; select from from');
	assert.throws(() => document.ast(old), RangeError);
});

test('sql document: expectedAt reads the stored tokens', () => {
	const document = createDocument('select 1; select a from');
	assert.deepEqual(document.expectedAt(23), expectedAt(document.source, 23));
	assert.ok(document.expectedAt(23).includes('IDENT'));
	assert.ok(document.syntaxAt(17).positions.includes('column'));
	assert.deepEqual(document.scopeAt(10).relations, []);
});

test('sql document: two instances do not affect each other', () => {
	const left = createDocument('create table a (x int); select  from a');
	const right = createDocument('create table a (y int); select  from a', { schema });
	const offset = left.source.indexOf('select ') + 7;
	const leftLabels = labels(left, offset);
	const rightLabels = labels(right, offset);
	assert.ok(leftLabels.includes('x') && !leftLabels.includes('y'));
	right.update('create table a (z int); select  from a');
	left.highlight();
	assert.deepEqual(labels(left, offset), leftLabels);
	assert.notDeepEqual(labels(right, offset), rightLabels);
	assert.deepEqual(labels(right, offset), labels(createDocument(right.source, { schema }), offset));
	assert.deepEqual(left.knowledge, createDocument(left.source).knowledge);
});

/** The offsets of every AST node and CST element, collected with an explicit stack, because `deepEqual` recurses. */
function offsetsOf(root: unknown): number[] {
	const offsets: number[] = [];
	const pending: unknown[] = [root];
	while (pending.length > 0) {
		const value = pending.pop();
		if (typeof value !== 'object' || value === null) continue;
		const node = value as Record<string, unknown>;
		if (typeof node.start === 'number' && typeof node.end === 'number') offsets.push(node.start, node.end);
		for (const key in node) pending.push(node[key]);
	}
	return offsets;
}

for (const [name, separator, select] of [
	['UNION', ' union ', (index: number) => `select a, ${index} from t`],
	['||', ' || ', (index: number) => `'item ${index}'`],
] as const) {
	test(`sql document: a statement with 20,000 ${name} items works for every call`, () => {
		const items = Array.from({ length: 20_000 }, (_, index) => select(index));
		const text = `${name === 'UNION' ? items.join(separator) : `select ${items.join(separator)} from t where a > 0 and a < 9`};`;
		// The last name `a` of the text. The other uses of `a` teach the column, because the word at the cursor is not a fact.
		const last = text.lastIndexOf(' a') + 1;
		const document = createDocument(text);
		assert.equal(document.errors.length, 0);
		assert.ok(['select', 'setOperation'].includes(document.ast(0).kind));
		assert.equal(document.highlight().length, createDocument(text).highlight().length);
		assert.deepEqual(document.knowledge.relations.map((relation) => [relation.name, relation.columns.map((column) => column.name)]), [['t', ['a']]]);
		assert.ok(labels(document, last).includes('a'));
		const offset = text.indexOf(name === 'UNION' ? 'select a, 10000' : "'item 10000'") + (name === 'UNION' ? 7 : 0);
		assert.ok(labels(document, offset).includes('a'));

		// The update moves the statement, which keeps its record, so its offsets move in place.
		const moved = `select 1;\n${text}`;
		document.update(moved);
		const fresh = createDocument(moved);
		assert.equal(document.statements[1].start, fresh.statements[1].start);
		assert.deepEqual(offsetsOf(document.statements[1].cst), offsetsOf(fresh.statements[1].cst));
		assert.deepEqual(offsetsOf(document.ast(1)), offsetsOf(fresh.ast(1)));
		assert.deepEqual(document.highlight(), fresh.highlight());
		assert.equal(document.knowledge.relations.length, 1);
		assert.ok(labels(document, last + 10).includes('a'));
	});
}

test('sql document: CREATE TABLE AS with 20,000 UNION items defines the table', () => {
	const text = `create table wide as ${Array.from({ length: 20_000 }, (_, index) => `select ${index} as total`).join(' union ')}`;
	const relation = createDocument(text).knowledge.relations.find((candidate) => candidate.name === 'wide');
	assert.equal(relation?.origin, 'definition');
	assert.deepEqual(relation?.columns.map((column) => column.name), ['total']);
});

function problemsOf(text: string, documentSchema: SchemaDescription | null = schema): string[] {
	return createDocument(text, { schema: documentSchema ?? undefined })
		.nameProblems()
		.map((problem) => `${problem.statement}:${text.slice(problem.start, problem.end)}: ${problem.message}`);
}

test('sql document: nameProblems gives the messages of Postgres and keeps them out of errors', () => {
	const document = createDocument('select emial from users; select * from userz', { schema });
	assert.deepEqual(document.errors, []);
	const [column, relation] = document.nameProblems();
	assert.deepEqual(
		{ kind: column.kind, code: column.code, message: column.message, hint: column.hint, statement: column.statement, start: column.start, end: column.end },
		{ kind: 'unknownColumn', code: '42703', message: 'column "emial" does not exist', hint: 'Perhaps you meant to reference the column "users.email".', statement: 0, start: 7, end: 12 },
	);
	assert.deepEqual(column.replacements, [{ start: 7, end: 12, text: 'email', label: 'users.email' }]);
	assert.equal(relation.message, 'relation "userz" does not exist');
	assert.equal(relation.code, '42P01');
});

test('sql document: an unknown INSERT target is the written table name, without its alias', () => {
	const text = 'insert into public.userz as u (email) values (1)';
	const [problem] = createDocument(text, { schema }).nameProblems();
	assert.equal(text.slice(problem.start, problem.end), 'public.userz');
	assert.equal(problem.message, 'relation "public.userz" does not exist');
	assert.deepEqual(problem.replacements, [{ start: 19, end: 24, text: 'users', label: 'users' }]);
});

test('sql document: a relation that the text defines, changes or renames counts with all its columns in every statement', () => {
	assert.deepEqual(problemsOf('select b, c from t; create table t (a int); alter table t add column b int; alter table t rename column a to c; alter table t drop column b; select a, b, c, d from t'), ['5:d: column "d" does not exist']);
	assert.deepEqual(problemsOf('select x from t2; create table t (x int); alter table t rename to t2; drop table t2; select y from t'), ['4:y: column "y" does not exist']);
	assert.deepEqual(problemsOf('alter table users add column phone text; select phone, mobile from users'), ['1:mobile: column "mobile" does not exist']);
	assert.deepEqual(problemsOf('create table t (like users); create view v as select * from users; select phone from t; select phone from v'), ['2:phone: column "phone" does not exist', '3:phone: column "phone" does not exist']);
});

test('sql document: without a schema, only what the text proves is a problem', () => {
	assert.deepEqual(problemsOf('select nope from users; select x.id from users; with c as (select 1 as q) select r from c; create table t (a int); select b from t', null), [
		'1:x.id: missing FROM-clause entry for table "x"',
		'2:r: column "r" does not exist',
		'4:b: column "b" does not exist',
	]);
});

test('sql document: incomplete definitions, a search path change, hidden definitions and broken statements give no problem', () => {
	assert.deepEqual(problemsOf('create table t as select * from generate_series(1, 2) g; select a from t'), []);
	assert.deepEqual(problemsOf('create table t (a int, b; select c from t'), []);
	assert.deepEqual(problemsOf('set search_path = other; select nope from users; select * from userz'), []);
	assert.deepEqual(problemsOf('create extension x; select * from userz; select nope from users'), ['2:nope: column "nope" does not exist']);
	assert.deepEqual(problemsOf('select emial from users where'), []);
	assert.deepEqual(problemsOf('create table t (a int); select * from users', { schemas: [] }), []);
	assert.deepEqual(problemsOf('select * from pg_class; select * from information_schema.tables; select ctid from users'), []);
	assert.deepEqual(problemsOf('create function f() returns int language sql begin atomic select nope from users; end'), []);
	assert.deepEqual(problemsOf('create schema s create table t (a int check (b > 0))'), []);
});

test('sql document: DROP without IF EXISTS, TRUNCATE and COPY name relations', () => {
	assert.deepEqual(problemsOf('drop table nope; drop table if exists nope; drop view users; truncate userz; copy userz from stdin; drop table nope.x'), [
		'0:nope: table "nope" does not exist',
		'3:userz: relation "userz" does not exist',
		'4:userz: relation "userz" does not exist',
	]);
});

test('sql document: a schema that the description does not hold gives no problem in any statement', () => {
	const statements = [
		'select * from auth.users',
		'select nick, auth.users.nick from auth.users',
		'insert into auth.users (nick) values (1)',
		'update auth.users set nick = 1',
		'delete from auth.users where nick = 1',
		'truncate auth.users',
		'copy auth.users from stdin',
		'lock auth.users',
		'vacuum auth.users',
		'analyze auth.users',
		'refresh materialized view auth.recent',
		'drop table auth.users',
		'drop view auth.recent',
	];
	assert.deepEqual(problemsOf(statements.join(';\n')), []);
	// A schema that the text creates holds what the text proves, and nothing more is proven missing.
	assert.deepEqual(problemsOf('create schema auth; create table auth.users (id int); select nick from auth.users; select * from auth.roles; drop table auth.roles'), ['2:nick: column "nick" does not exist']);
});

test('sql document: a name with a database gives no problem', () => {
	assert.deepEqual(problemsOf('select nick from otherdb.public.users; select otherdb.public.users.nick from otherdb.public.users; select * from otherdb.public.nope; truncate otherdb.public.nope'), []);
});

test('sql document: a partial relation, a partial schema and a search path that is not known prove only what is certain', () => {
	const withUsers = (users: Partial<SchemaDescription['schemas'][number]['relations'][number]>, extra: Partial<SchemaDescription> = {}, namespace: Partial<SchemaDescription['schemas'][number]> = {}): SchemaDescription => ({
		...extra,
		schemas: [{ ...schema.schemas[0], ...namespace, relations: schema.schemas[0].relations.map((relation) => (relation.name === 'users' ? { ...relation, ...users } : relation)) }, ...(extra.schemas ?? [])],
	});
	// The columns of a partial relation are not loaded, so no column of it is missing, and no hint names another relation.
	assert.deepEqual(problemsOf('select nope, users.nope from users; select emial from users, onek', withUsers({ isPartial: true })), []);
	assert.deepEqual(problemsOf('select o.stringu2 from users u, onek o', withUsers({ isPartial: true })), ['0:o.stringu2: column o.stringu2 does not exist']);
	assert.equal(createDocument('select o.stringu2 from users u, onek o', { schema: withUsers({ isPartial: true }) }).nameProblems()[0].hint, undefined);
	// A partial schema can hold the relation.
	assert.deepEqual(problemsOf('select * from userz; drop table userz; truncate public.userz; select emial from users', withUsers({}, {}, { isPartial: true })), ['3:emial: column "emial" does not exist']);
	// A search path that is not known: a name of two schemas is not certain, and a name of one schema is.
	const twoSchemas = withUsers({}, { isSearchPathKnown: false, schemas: [{ name: 'auth', relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'nick' }] }] }] });
	assert.deepEqual(problemsOf('select emial from users; select stringu2 from onek; select nick from auth.users; select * from userz', twoSchemas), [
		'1:stringu2: column "stringu2" does not exist',
		'3:userz: relation "userz" does not exist',
	]);
	assert.deepEqual(problemsOf('select * from userz', { ...twoSchemas, isPartial: true }), []);
});

test('sql document: an update analyzes only the changed statement unless the definitions change', () => {
	const text = Array.from({ length: 50 }, (_, index) => `select emial${index} from users`).join(';\n');
	const document = createDocument(text, { schema });
	const first = document.nameProblems();
	assert.equal(first.length, 50);
	assert.equal(document.nameProblems(), first);
	document.update(`select 1;\n${text}`);
	assert.deepEqual(document.nameProblems().map((problem) => problem.statement), Array.from({ length: 50 }, (_, index) => index + 1));
	document.update(`create table users (emial3 int);\n${text}`);
	assert.equal(document.nameProblems().length, 49);
	document.setSchema(undefined);
	assert.deepEqual(document.nameProblems(), createDocument(document.source).nameProblems());
	document.update(text);
	assert.deepEqual(document.nameProblems(), []);
});

// The property test: any sequence of edits gives the same results as a fresh instance for the final text.

const statements = (corpus as { sql: string }[]).map((item) => item.sql);

/** A small fast generator with a seed, so that a failure can be repeated. */
function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

const fragments = ['a', 'x', ' ', ';', "'", '"', '(', ')', ',', '.', '-', '--', '/*', '*/', '$$', '\n', '1', 'select ', 'from ', 'end', 'begin atomic '];

function pick<T>(random: () => number, items: readonly T[]): T {
	return items[Math.floor(random() * items.length)];
}

function randomStatement(random: () => number): string {
	const statement = pick(random, statements);
	return statement.length > 200 ? statement.slice(0, 200) : statement;
}

function randomText(random: () => number): string {
	const count = 2 + Math.floor(random() * 6);
	const parts: string[] = [];
	for (let index = 0; index < count; index++) parts.push(randomStatement(random));
	return `${parts.join(random() < 0.5 ? ';\n' : '; ')}${random() < 0.5 ? ';' : ''}`;
}

/** One random edit of the text, and its name for the failure message. */
function editText(random: () => number, document: SqlDocument): { text: string; name: string } {
	const text = document.source;
	const position = Math.floor(random() * (text.length + 1));
	const choice = random();
	if (choice < 0.2) return { text: text.slice(0, position) + pick(random, fragments) + text.slice(position), name: 'insert' };
	if (choice < 0.35) return { text: text.slice(0, position) + text.slice(position + 1 + Math.floor(random() * 4)), name: 'delete' };
	if (choice < 0.5) return { text: text.slice(0, position) + pick(random, fragments) + text.slice(position + 1 + Math.floor(random() * 3)), name: 'replace' };
	if (choice < 0.62) {
		const boundary = document.statements.length === 0 ? 0 : (pick(random, document.statements).terminator?.end ?? text.length);
		return { text: `${text.slice(0, boundary)}\n${randomStatement(random)};${text.slice(boundary)}`, name: 'paste a statement' };
	}
	if (choice < 0.72 && document.statements.length > 0) {
		const statement = pick(random, document.statements);
		return { text: text.slice(0, statement.start) + text.slice(statement.terminator?.end ?? statement.end), name: 'delete a statement' };
	}
	if (choice < 0.9) {
		const inside = document.highlight().filter((token) => token.class === 'string' || token.class === 'comment');
		if (inside.length > 0) {
			const token = pick(random, inside);
			const at = token.start + 1 + Math.floor(random() * Math.max(1, token.end - token.start - 1));
			return { text: text.slice(0, at) + pick(random, ["'", ';', '*/', '\n', '$$', 'x']) + text.slice(at), name: 'edit inside a string or a comment' };
		}
	}
	if (choice < 0.95) return { text: `${randomStatement(random)};\n${text}`, name: 'paste before the first statement' };
	return { text: `${text}\n${randomText(random)}`, name: 'extend the text' };
}

function astOutcomes(document: SqlDocument): unknown[] {
	return document.statements.map((statement) => {
		try {
			return document.ast(statement);
		} catch (error) {
			return (error as Error).message;
		}
	});
}

function pureAstOutcomes(source: string): unknown[] {
	return parse(source).statements.map((statement) => {
		try {
			return buildAst(source, statement);
		} catch (error) {
			return (error as Error).message;
		}
	});
}

/** Compares the instance with a fresh instance and the fresh instance with the pure functions. Each part runs on some steps only, so that the caches cross updates both filled and empty. */
function compare(random: () => number, document: SqlDocument, message: string): void {
	const source = document.source;
	const fresh = createDocument(source, { schema: document.schema, keywordCase: document.keywordCase });
	assert.deepStrictEqual(document.statements, fresh.statements, message);
	assert.deepStrictEqual(document.errors, fresh.errors, message);
	assert.deepStrictEqual(document.trailing, fresh.trailing, message);
	if (random() < 0.2) {
		const result = parse(source);
		assert.deepStrictEqual(fresh.statements, result.statements, message);
		assert.deepStrictEqual(fresh.errors, result.errors, message);
		assert.deepStrictEqual(fresh.trailing, result.trailing, message);
	}
	if (random() < 0.4) {
		assert.deepStrictEqual(document.highlight(), fresh.highlight(), message);
		if (random() < 0.3) assert.deepStrictEqual(fresh.highlight(), highlightTokens(parse(source)), message);
	}
	if (random() < 0.4) {
		assert.deepStrictEqual(document.knowledge, fresh.knowledge, message);
		if (random() < 0.3) assert.deepStrictEqual(fresh.knowledge, readDocument(source), message);
	}
	if (random() < 0.4) assert.deepStrictEqual(document.nameProblems(), fresh.nameProblems(), message);
	if (random() < 0.3) {
		assert.deepStrictEqual(astOutcomes(document), astOutcomes(fresh), message);
		if (random() < 0.3) assert.deepStrictEqual(astOutcomes(fresh), pureAstOutcomes(source), message);
	}
	if (random() < 0.35) {
		const offset = Math.floor(random() * (source.length + 1));
		assert.deepStrictEqual(document.suggest(offset), fresh.suggest(offset), `${message} at offset ${offset}`);
		assert.deepStrictEqual(document.knowledgeAt(offset), fresh.knowledgeAt(offset), `${message} at offset ${offset}`);
		assert.deepStrictEqual(document.scopeAt(offset), fresh.scopeAt(offset), `${message} at offset ${offset}`);
		if (random() < 0.3) assert.deepStrictEqual(fresh.scopeAt(offset), completeScope(source, offset), `${message} at offset ${offset}`);
		if (random() < 0.3) assert.deepStrictEqual(fresh.suggest(offset), suggest(source, offset, document.schema, document.keywordCase), `${message} at offset ${offset}`);
		if (random() < 0.3) assert.deepStrictEqual(document.expectedAt(offset), expectedAt(source, offset), `${message} at offset ${offset}`);
	}
}

/** The number of steps comes from PROPERTY_STEPS, so that a longer run needs no change of the test. */
const totalSteps = Number(process.env.PROPERTY_STEPS ?? 3000);
const stepsPerSequence = 150;

test(`sql document: ${totalSteps} random edits give the same results as a fresh instance`, () => {
	const firstSeed = Number(process.env.PROPERTY_SEED ?? 1);
	let steps = 0;
	for (let seed = firstSeed; steps < totalSteps; seed++) {
		const random = createRandom(seed);
		const document = createDocument(randomText(random), { schema: random() < 0.5 ? pick(random, [schema, partialSchema]) : undefined });
		for (let step = 0; step < stepsPerSequence && steps < totalSteps; step++, steps++) {
			if (random() < 0.05) document.setSchema(random() < 0.5 ? undefined : pick(random, [schema, otherSchema, partialSchema]));
			if (random() < 0.05) document.setKeywordCase(pick(random, ['upper', 'lower', 'typed'] as const));
			const edit = document.source.length > 1200 ? { text: randomText(random), name: 'replace the text' } : editText(random, document);
			document.update(edit.text);
			compare(random, document, `seed ${seed}, step ${step} (${edit.name})`);
		}
	}
	assert.equal(steps, totalSteps);
});

test('sql document: summary gives the command, the writes and whether rows come back', () => {
	const summaryOf = (source: string): [string, readonly string[] | undefined, boolean] => {
		const { command, writes, returnsRows } = createDocument(source).summary(0);
		return [command, writes?.map((write) => write.command), returnsRows];
	};
	assert.deepEqual(summaryOf('(values (1)) union table t'), ['SELECT', [], true]);
	assert.deepEqual(summaryOf('with d as (delete from t returning *) select * from d for  update'), ['SELECT', ['DELETE', 'FOR UPDATE'], true]);
	assert.deepEqual(summaryOf('select * into c from t'), ['SELECT', ['CREATE TABLE'], false]);
	assert.deepEqual(summaryOf('with a as (select 1) insert into t select 1 returning id'), ['INSERT', ['INSERT'], true]);
	assert.deepEqual(summaryOf('update t set a = 1'), ['UPDATE', ['UPDATE'], false]);
	assert.deepEqual(summaryOf('explain delete from t'), ['EXPLAIN', [], true]);
	assert.deepEqual(summaryOf('explain analyze create materialized view v as select 1'), ['EXPLAIN', ['CREATE MATERIALIZED VIEW'], true]);
	assert.deepEqual(summaryOf('show x'), ['SHOW', [], true]);
	assert.deepEqual(summaryOf('start transaction'), ['BEGIN', ['BEGIN'], false]);
	for (const [source, command] of [
		['create or replace temp view v as select 1', 'CREATE VIEW'],
		['create unique index concurrently i on t (a)', 'CREATE INDEX'],
		['create event trigger e on ddl_command_end execute function f()', 'CREATE EVENT TRIGGER'],
		['drop foreign table t', 'DROP FOREIGN TABLE'],
		['vacuum t', 'VACUUM'],
		['grant select on t to u', 'GRANT'],
	])
		assert.deepEqual(summaryOf(source).slice(0, 2), [command, [command]], source);
	// The effect of a broken statement is unknown.
	assert.deepEqual(summaryOf('alter table t broken'), ['ALTER TABLE', undefined, false]);
	assert.deepEqual(summaryOf('selec 1'), ['', undefined, false]);
});
