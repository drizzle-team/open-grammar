import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDifferences, readAnswers } from './oracle.ts';

test('libSQL accepts and rejects the statements of the stored answers of the libsql package', () => {
	assert.deepEqual(findDifferences(readAnswers()), []);
});
