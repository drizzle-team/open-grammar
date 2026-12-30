import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument, type DocumentOptions } from '../../dialects/mysql/src/index.ts';
import {
	assertHighlightCovers,
	assertHighlightCoversCorpus,
	highlightClasses,
	highlightClassOf,
} from '../kit/highlight.ts';
import { kit } from './kit.ts';

function classes(source: string, options: DocumentOptions = {}): [string, string][] {
	return highlightClasses(source, createDocument(source, options).highlight());
}

function classOf(source: string, word: string, from = 0): string | undefined {
	return highlightClassOf(source, createDocument(source).highlight(), word, from);
}

test('mysql highlight: the entries cover the text in order, with trivia, terminators and DELIMITER lines', () => {
	for (
		const source of [
			'select 1; -- note\nselect a from t /* x */ ;  ',
			'select 1 # note\n',
			'select a, from t',
			') select 1',
			'',
			'create table ( ;;; ) )) foo',
			'DELIMITER //\nCREATE PROCEDURE p () BEGIN SELECT 1; END//\nDELIMITER ;\nSELECT 2;',
		]
	) {
		assertHighlightCovers(source, createDocument(source).highlight());
	}
});

test('mysql highlight: a keyword that is used as a name is an identifier', () => {
	assert.deepEqual(
		classes('select action, comment, `order`, status from shop.events as `end` join logs using (date)'),
		[
			['select', 'keyword'],
			['action', 'identifier'],
			[',', 'punctuation'],
			['comment', 'identifier'],
			[',', 'punctuation'],
			['`order`', 'quoted_identifier'],
			[',', 'punctuation'],
			['status', 'identifier'],
			['from', 'keyword'],
			['shop', 'identifier'],
			['.', 'punctuation'],
			['events', 'identifier'],
			['as', 'keyword'],
			['`end`', 'quoted_identifier'],
			['join', 'keyword'],
			['logs', 'identifier'],
			['using', 'keyword'],
			['(', 'punctuation'],
			['date', 'identifier'],
			[')', 'punctuation'],
		],
	);
	assert.equal(classOf('select * from a left join b on 1', 'left'), 'keyword');
	assert.equal(classOf('select "x" from t', '"x"'), 'string');
	assert.deepEqual(classes('select "x" from t', { sqlMode: 'ANSI_QUOTES' })[1], ['"x"', 'quoted_identifier']);
});

test('mysql highlight: a called function, the keywords that look like calls, and the types', () => {
	const source =
		'select count(*), left(a, 1), replace(a, 1), now(), current_date, cast(a as unsigned), exists (select 1) from t where a in (1)';
	for (const word of ['count', 'left', 'replace', 'now', 'current_date']) {
		assert.equal(classOf(source, word), 'function', word);
	}
	assert.equal(classOf(source, 'cast'), 'keyword');
	assert.equal(classOf(source, 'exists'), 'keyword');
	assert.equal(classOf(source, 'in', source.indexOf('where')), 'keyword');
	assert.equal(classOf(source, 'unsigned'), 'type');
	const table =
		'create table t (a int unsigned not null, b varchar(10) character set utf8mb4, c decimal(10, 2), d json)';
	for (const word of ['int', 'varchar', 'decimal', 'json']) assert.equal(classOf(table, word), 'type', word);
	for (const word of ['unsigned', 'character', 'not', 'null']) assert.equal(classOf(table, word), 'keyword', word);
	assert.equal(classOf(table, '10'), 'number');
	assert.equal(classOf('create procedure p (in a bigint) begin declare b text; end', 'bigint'), 'type');
	assert.equal(classOf('create procedure p (in a bigint) begin declare b text; end', 'text'), 'type');
});

test('mysql highlight: TRUE, FALSE and NULL as values, and the variables', () => {
	assert.equal(classOf('select true, false, null', 'true'), 'boolean');
	assert.equal(classOf('select true, false, null', 'false'), 'boolean');
	assert.equal(classOf('select true, false, null', 'null'), 'null');
	assert.equal(classOf('select a from t where a is not null', 'null'), 'null');
	assert.equal(classOf('create table t (a int not null)', 'null'), 'keyword');
	assert.equal(classOf('select @total, @@global.sql_mode', '@total'), 'parameter');
	assert.equal(classOf('select @total, @@global.sql_mode', '@@'), 'parameter');
});

test('mysql highlight: the entries cover each text of the corpus in order', () => {
	assertHighlightCoversCorpus(kit, kit.corpus());
});
