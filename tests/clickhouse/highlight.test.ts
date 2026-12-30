import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/clickhouse/src/index.ts';
import { assertHighlightCovers, assertHighlightCoversCorpus, highlightClassOf } from '../kit/highlight.ts';
import { kit } from './kit.ts';

function classOf(source: string, word: string, from = 0): string | undefined {
	return highlightClassOf(source, createDocument(source).highlight(), word, from);
}

test('clickhouse highlight: the entries cover the text in order, with the comments of ClickHouse and inline data', () => {
	for (
		const source of [
			'select 1; -- a\nselect 2 # b\n#! c\n',
			'insert into t format CSV\n1,2\n\nselect 1',
			'select a, from t',
			'',
		]
	) {
		assertHighlightCovers(source, createDocument(source).highlight());
	}
});

test('clickhouse highlight: a keyword that stands as a name is an identifier, and functions and types keep their class', () => {
	const source = 'select select, from, key from default.tables where toUInt8(x) = CAST(1 AS UInt8)';
	assert.equal(classOf(source, 'select', 1), 'identifier');
	assert.equal(classOf(source, 'from', 0), 'identifier');
	assert.equal(classOf(source, 'key'), 'identifier');
	assert.equal(classOf(source, 'default'), 'identifier');
	assert.equal(classOf(source, 'tables'), 'identifier');
	assert.equal(classOf(source, 'toUInt8'), 'function');
	assert.equal(classOf(source, 'UInt8', source.indexOf('AS')), 'type');
});

test('clickhouse highlight: the words of SHOW, SYSTEM, GRANT and access management are keywords, and the names among them are names', () => {
	const show = "show tables from system where engine like '%x%'";
	assert.equal(classOf(show, 'tables'), 'keyword');
	assert.equal(classOf(show, 'system'), 'identifier');
	assert.equal(classOf(show, 'engine'), 'identifier');
	assert.equal(classOf(show, 'like'), 'keyword');
	const system = 'system stop merges data on cluster c';
	assert.equal(classOf(system, 'stop'), 'keyword');
	assert.equal(classOf(system, 'data'), 'identifier');
	assert.equal(classOf(system, 'cluster'), 'keyword');
	const grant = 'grant select(key) on system.tables to default';
	assert.equal(classOf(grant, 'select'), 'keyword');
	assert.equal(classOf(grant, 'key'), 'identifier');
	assert.equal(classOf(grant, 'tables'), 'identifier');
	assert.equal(classOf(grant, 'default'), 'identifier');
	assert.equal(classOf('drop workload if exists all', 'all'), 'identifier');
});

test('clickhouse highlight: the inline data of INSERT is one token of data', () => {
	const source = "insert into t format CSV\n1,'select'\n";
	assert.equal(classOf(source, "1,'select'\n"), 'data');
	assert.equal(classOf('insert into t values (1, now())', '(1, now())'), 'data');
});

test('clickhouse highlight: the highlighting covers each text of the corpus in order', () => {
	assertHighlightCoversCorpus(kit, kit.corpus());
});
