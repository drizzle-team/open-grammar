import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/libsql/src/index.ts';
import { assertHighlightCoversCorpus, highlightClasses } from '../kit/highlight.ts';
import { kit } from './kit.ts';

test('the highlighting reads the words of libSQL as keywords only where libSQL reads them so', () => {
	const classes = (sql: string) =>
		highlightClasses(sql, createDocument(sql).highlight()).map(([text, name]) => `${text}:${name}`);
	assert.deepEqual(classes("CREATE FUNCTION f LANGUAGE wasm AS 'x'"), [
		'CREATE:keyword',
		'FUNCTION:keyword',
		'f:identifier',
		'LANGUAGE:keyword',
		'wasm:identifier',
		'AS:keyword',
		"'x':string",
	]);
	assert.deepEqual(classes('SELECT language, random() FROM function'), [
		'SELECT:keyword',
		'language:identifier',
		',:punctuation',
		'random:function',
		'(:punctuation',
		'):punctuation',
		'FROM:keyword',
		'function:identifier',
	]);
});

test('the entries cover each text of the corpus in order', () => {
	assertHighlightCoversCorpus(kit, kit.corpus());
});
