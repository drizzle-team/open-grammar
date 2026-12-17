import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../../dialects/libsql/src/index.ts';
import { assertLongStatementsBuild } from '../../kit/long-statements.ts';

test('INSERT with 100,000 rows, and chains of 20,000 joins, parentheses, AND items, operators and set operations build into the shared nodes', () => {
	assertLongStatementsBuild((sql) => {
		const document = createDocument(sql);
		assert.deepEqual(document.errors, []);
		return document.ast(0);
	});
});
