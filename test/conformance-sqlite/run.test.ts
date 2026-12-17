import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { differencesPath, findDifferences, readCorpus, type KnownDifference } from '../../tools/corpus/sqlite.ts';

test('the parser agrees with SQLite on the statements of its test files, except for the known differences', (context) => {
	const entries = readCorpus();
	const known = JSON.parse(readFileSync(differencesPath, 'utf8')) as KnownDifference[];
	const key = (item: KnownDifference): string => JSON.stringify([item.sql, item.sqlite, item.ours]);
	const found = findDifferences(entries);
	const knownKeys = new Set(known.map(key));
	const foundKeys = new Set(found.map(key));
	assert.deepEqual(
		found.filter((item) => !knownKeys.has(key(item))),
		[],
		'These statements differ from SQLite. Fix the parser, or add them with a reason to test/conformance-sqlite/differences.json.',
	);
	assert.deepEqual(
		known.filter((item) => !foundKeys.has(key(item))),
		[],
		'These known differences are gone. Remove them from test/conformance-sqlite/differences.json.',
	);
	assert.ok(known.every((item) => item.reason !== ''));
	const accepted = entries.filter((entry) => entry.answer === true).length;
	context.diagnostic(`${entries.length} statements, ${accepted} that SQLite accepts, ${found.length} known differences.`);
});
