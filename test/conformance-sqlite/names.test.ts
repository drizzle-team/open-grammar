import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compareNames, differenceKey, nameDifferencesPath, type NameDifference } from '../../tools/corpus/sqlite-names.ts';
import { readCorpus } from '../../tools/corpus/sqlite.ts';

test('the name problems agree with SQLite on the statements of its test files, except for the known false problems', (context) => {
	const known = JSON.parse(readFileSync(nameDifferencesPath, 'utf8')) as NameDifference[];
	const result = compareNames(readCorpus());
	const knownKeys = new Set(known.map(differenceKey));
	const foundKeys = new Set(result.falseProblems.map(differenceKey));
	assert.deepEqual(
		result.falseProblems.filter((item) => !knownKeys.has(differenceKey(item))),
		[],
		'SQLite prepares these statements, and the name problems report a name. Fix the name rules, or add them with a reason to test/conformance-sqlite/name-differences.json.',
	);
	assert.deepEqual(
		known.filter((item) => !foundKeys.has(differenceKey(item))),
		[],
		'These known false problems are gone. Remove them from test/conformance-sqlite/name-differences.json.',
	);
	assert.ok(known.every((item) => item.reason !== ''));
	assert.ok(result.falseProblems.length < result.prepared * 0.002);
	context.diagnostic(`${result.prepared} statements that SQLite prepares, ${result.falseProblems.length} false problems.`);
	context.diagnostic(`${result.rejectedForName} statements that SQLite rejects for a name, ${result.misses.length} misses.`);
	context.diagnostic(`${result.needModules} statements need FTS3, FTS4 or Geopoly, which the package lacks, and are not compared.`);
});
