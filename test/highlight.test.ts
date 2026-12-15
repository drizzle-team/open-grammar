import assert from 'node:assert/strict';
import { test } from 'node:test';
import { highlightTokens, type HighlightToken } from '../src/postgres/highlight.ts';
import { parse } from '../src/postgres/parse.ts';

function classes(source: string): [string, string][] {
	return highlightTokens(parse(source))
		.filter((token) => token.class !== 'whitespace')
		.map((token) => [source.slice(token.start, token.end), token.class]);
}

function assertCovers(source: string, tokens: readonly HighlightToken[]): void {
	let offset = 0;
	for (const token of tokens) {
		assert.equal(token.start, offset, `A gap or an overlap at ${offset}`);
		assert.ok(token.end > token.start);
		offset = token.end;
	}
	assert.equal(offset, source.length);
}

test('the entries cover the input in order, with trivia and terminators', () => {
	for (const source of ['SELECT 1; -- note\nSELECT a FROM t /* x */ ;  ', 'SELECT a, FROM t', ') SELECT 1', '', '   ', 'CREATE TABLE ( ;;; ) )) foo']) {
		assertCovers(source, highlightTokens(parse(source)));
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
		classes('CREATE TABLE t (a integer, b varchar(10), c my_type, d timestamp with time zone)').filter(([, tokenClass]) => tokenClass === 'type'),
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
	assert.deepEqual(classes('SELECT varchar(10) \'x\'')[3], ['10', 'number']);
});

test('deleted tokens keep their lexer class', () => {
	assert.deepEqual(classes(') SELECT 1'), [
		[')', 'punctuation'],
		['SELECT', 'keyword'],
		['1', 'number'],
	]);
});
