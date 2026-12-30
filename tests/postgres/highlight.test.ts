import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../../dialects/postgres/src/dialect.ts';
import { highlightFragment, highlightTokens } from '../../dialects/postgres/src/highlight.ts';
import { assertHighlightCovers, assertHighlightCoversCorpus, highlightClasses } from '../kit/highlight.ts';
import { kit } from './kit.ts';

function classes(source: string): [string, string][] {
	return highlightClasses(source, highlightTokens(parse(source)));
}

test('the entries cover the input in order, with trivia and terminators', () => {
	for (
		const source of [
			'SELECT 1; -- note\nSELECT a FROM t /* x */ ;  ',
			'SELECT a, FROM t',
			') SELECT 1',
			'',
			'   ',
			'CREATE TABLE ( ;;; ) )) foo',
		]
	) {
		assertHighlightCovers(source, highlightTokens(parse(source)));
	}
	assert.deepEqual(classes('SELECT 1; -- note'), [
		['SELECT', 'keyword'],
		['1', 'number'],
		[';', 'punctuation'],
		['-- note', 'comment'],
	]);
});

test('a keyword that is used as a name is an identifier', () => {
	assert.deepEqual(classes('SELECT name, action FROM public.table_a AS current'), [
		['SELECT', 'keyword'],
		['name', 'identifier'],
		[',', 'punctuation'],
		['action', 'identifier'],
		['FROM', 'keyword'],
		['public', 'identifier'],
		['.', 'punctuation'],
		['table_a', 'identifier'],
		['AS', 'keyword'],
		['current', 'identifier'],
	]);
	assert.deepEqual(classes('SELECT t.select FROM t'), [
		['SELECT', 'keyword'],
		['t', 'identifier'],
		['.', 'punctuation'],
		['select', 'identifier'],
		['FROM', 'keyword'],
		['t', 'identifier'],
	]);
});

test('the name of a called function is a function', () => {
	assert.deepEqual(
		classes('SELECT lower(name), pg_catalog.now()').filter(([, tokenClass]) => tokenClass === 'function'),
		[
			['lower', 'function'],
			['now', 'function'],
		],
	);
	assert.deepEqual(classes('SELECT pg_catalog.now()')[1], ['pg_catalog', 'identifier']);
});

test('the words of a type name are a type', () => {
	assert.deepEqual(
		classes('CREATE TABLE t (a integer, b varchar(10), c my_type, d timestamp with time zone)').filter((
			[, tokenClass],
		) => tokenClass === 'type'),
		[
			['integer', 'type'],
			['varchar', 'type'],
			['my_type', 'type'],
			['timestamp', 'type'],
			['with', 'type'],
			['time', 'type'],
			['zone', 'type'],
		],
	);
	assert.deepEqual(classes('SELECT 1::text')[3], ['text', 'type']);
	assert.deepEqual(classes("SELECT varchar(10) 'x'")[3], ['10', 'number']);
});

test('deleted tokens keep their lexer class', () => {
	assert.deepEqual(classes(') SELECT 1'), [
		[')', 'punctuation'],
		['SELECT', 'keyword'],
		['1', 'number'],
	]);
});

/** The classes of TRUE, FALSE and NULL in the text, in order. */
function literalClasses(source: string): string[] {
	return classes(source)
		.filter(([text]) => /^(true|false|null)$/i.test(text))
		.map(([text, tokenClass]) => `${text}:${tokenClass}`);
}

test('TRUE, FALSE and NULL are boolean and null where they stand for a value', () => {
	assert.deepEqual(literalClasses('SELECT TRUE, false, NULL, a IS NULL, a IS NOT TRUE, a = null'), [
		'TRUE:boolean',
		'false:boolean',
		'NULL:null',
		'NULL:null',
		'TRUE:boolean',
		'null:null',
	]);
	assert.deepEqual(literalClasses('create table t (a int default null, b bool default false)'), [
		'null:null',
		'false:boolean',
	]);
	assert.deepEqual(
		literalClasses(
			"set enable_seqscan = true; explain (analyze false) select 1; comment on table t is null; select json_value(j, '$' null on empty)",
		),
		['true:boolean', 'false:boolean', 'null:null', 'null:null'],
	);
});

test('TRUE, FALSE and NULL in a phrase of keywords are keywords', () => {
	assert.deepEqual(
		literalClasses('create table t (a int not null, b int null, c int references u on delete set null)'),
		['null:keyword', 'null:keyword', 'null:keyword'],
	);
	assert.deepEqual(literalClasses('alter table t alter a drop not null; select * from t order by a nulls first'), [
		'null:keyword',
	]);
	assert.deepEqual(
		literalClasses(
			"create function f() returns int returns null on null input language sql as 'select 1'; select json_object('a': 1 absent on null)",
		),
		['null:keyword', 'null:keyword', 'null:keyword'],
	);
});

/** The fragment as `text:class` pairs without whitespace, and its kind. */
function fragment(source: string, kind?: 'statement' | 'expression' | 'type'): string {
	const result = highlightFragment(source, kind);
	assertHighlightCovers(source, result.tokens);
	return `${result.kind}: ${
		result.tokens
			.filter((token) => token.class !== 'whitespace')
			.map((token) => `${source.slice(token.start, token.end)}:${token.class}`)
			.join(' ')
	}`;
}

test('highlightFragment reads the text as statements, then as an expression, then as a type name', () => {
	assert.equal(
		fragment('select 1; drop table t'),
		'statement: select:keyword 1:number ;:punctuation drop:keyword table:keyword t:identifier',
	);
	assert.equal(fragment('upper(name)'), 'expression: upper:function (:punctuation name:identifier ):punctuation');
	assert.equal(
		fragment(" a::text || 'x' -- note"),
		"expression: a:identifier :::operator text:type ||:operator 'x':string -- note:comment",
	);
	assert.equal(
		fragment('a is null, b as c'),
		'expression: a:identifier is:keyword null:null ,:punctuation b:identifier as:keyword c:identifier',
	);
	assert.equal(
		fragment('numeric(12, 2)'),
		'type: numeric:type (:punctuation 12:number ,:punctuation 2:number ):punctuation',
	);
	assert.equal(fragment('timestamp with time zone'), 'type: timestamp:type with:type time:type zone:type');
	assert.equal(fragment('int[]'), 'type: int:type [:punctuation ]:punctuation');
	// A name that can be a column reads as an expression, unless the call names the type reading.
	assert.equal(fragment('text'), 'expression: text:identifier');
	assert.equal(fragment('text', 'type'), 'type: text:type');
	assert.equal(fragment(''), 'statement: ');
});

test('highlightFragment gives the lexer classes and the errors with offsets of the text when no reading parses', () => {
	assert.equal(fragment('1 from t'), 'tokens: 1:number from:keyword t:identifier');
	assert.equal(fragment('a; b'), 'tokens: a:identifier ;:punctuation b:identifier');
	const open = highlightFragment('upper(name');
	assert.equal(open.kind, 'tokens');
	assert.deepEqual(open.errors.map((error) => [error.message, error.start, error.end]), [[
		'syntax error at end of input',
		10,
		10,
	]]);
	assert.deepEqual(highlightFragment("'open").errors.map((error) => [error.message, error.start, error.end]), [[
		'unterminated quoted string at or near "\'open"',
		0,
		5,
	]]);
	assert.deepEqual(
		highlightFragment('select from where', 'statement').errors.map((error) => [error.start, error.end]),
		[[12, 17]],
	);
});

test('the entries cover each text of the corpus in order', () => {
	assertHighlightCoversCorpus(kit, kit.corpus());
});
