import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../dialects/libsql/src/index.ts';

test('the highlighting reads the words of libSQL as keywords only where libSQL reads them so', () => {
	const classes = (sql: string) =>
		createDocument(sql)
			.highlight()
			.filter((token) => token.class !== 'whitespace')
			.map((token) => `${sql.slice(token.start, token.end)}:${token.class}`);
	assert.deepEqual(classes("CREATE FUNCTION f LANGUAGE wasm AS 'x'"), ['CREATE:keyword', 'FUNCTION:keyword', 'f:identifier', 'LANGUAGE:keyword', 'wasm:identifier', 'AS:keyword', "'x':string"]);
	assert.deepEqual(classes('SELECT language, random() FROM function'), ['SELECT:keyword', 'language:identifier', ',:punctuation', 'random:function', '(:punctuation', '):punctuation', 'FROM:keyword', 'function:identifier']);
});
