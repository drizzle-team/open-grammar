import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/sqlite/src/index.ts';
import {
	assertHighlightCovers,
	assertHighlightCoversCorpus,
	highlightClasses,
	highlightClassOf,
} from '../kit/highlight.ts';
import { kit } from './kit.ts';

function classes(source: string): [string, string][] {
	return highlightClasses(source, createDocument(source).highlight());
}

function classOf(source: string, word: string, from = 0): string | undefined {
	return highlightClassOf(source, createDocument(source).highlight(), word, from);
}

test('sqlite highlight: the entries cover the text in order, with trivia and terminators', () => {
	for (
		const source of [
			'select 1; -- note\nselect a from t /* x */ ;  ',
			'select a, from t',
			') select 1',
			'',
			'create table ( ;;; ) )) foo',
		]
	) {
		assertHighlightCovers(source, createDocument(source).highlight());
	}
});

test('sqlite highlight: a keyword that is used as a name is an identifier', () => {
	assert.deepEqual(classes('select key, action, replace, left from main.temp as "end" join [order] using (row)'), [
		['select', 'keyword'],
		['key', 'identifier'],
		[',', 'punctuation'],
		['action', 'identifier'],
		[',', 'punctuation'],
		['replace', 'identifier'],
		[',', 'punctuation'],
		['left', 'identifier'],
		['from', 'keyword'],
		['main', 'identifier'],
		['.', 'punctuation'],
		['temp', 'identifier'],
		['as', 'keyword'],
		['"end"', 'quoted_identifier'],
		['join', 'keyword'],
		['[order]', 'quoted_identifier'],
		['using', 'keyword'],
		['(', 'punctuation'],
		['row', 'identifier'],
		[')', 'punctuation'],
	]);
	assert.equal(classOf('create table t (abort, if, key primary key)', 'if'), 'identifier');
	assert.equal(classOf('select * from a left join b on 1', 'left'), 'keyword');
});

test('sqlite highlight: a called function, a table function, and the keywords that look like calls', () => {
	const source =
		'select count(*), replace(a, 1), cast(a as int), exists (select 1) from json_each(x), t where a in (1)';
	assert.equal(classOf(source, 'count'), 'function');
	assert.equal(classOf(source, 'replace'), 'function');
	assert.equal(classOf(source, 'cast'), 'keyword');
	assert.equal(classOf(source, 'exists'), 'keyword');
	assert.equal(classOf(source, 'json_each'), 'function');
	assert.equal(classOf(source, 'in', source.indexOf('where')), 'keyword');
	assert.equal(classOf(source, 'int'), 'type');
	assert.equal(classOf('select * from a, (select 1) s', 'a'), 'identifier');
});

test('sqlite highlight: TRUE, FALSE and NULL as values, and the table options and STORED as keywords', () => {
	assert.equal(classOf('select true, false, null', 'true'), 'boolean');
	assert.equal(classOf('select true, false, null', 'false'), 'boolean');
	assert.equal(classOf('select true, false, null', 'null'), 'null');
	assert.equal(classOf('select "true"', '"true"'), 'quoted_identifier');
	const table = 'create table t (a int generated always as (1) stored, b as (2) virtual) strict, without rowid';
	for (const word of ['stored', 'virtual', 'strict', 'without', 'rowid']) {
		assert.equal(classOf(table, word), 'keyword', word);
	}
	assert.equal(classOf('select rowid from t', 'rowid'), 'identifier');
});

test('sqlite highlight: the entries cover each text of the corpus in order', () => {
	assertHighlightCoversCorpus(kit, kit.corpus());
});
