import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertFewFalseProblems, assertKnownDifferences } from '../../kit/known.ts';
import { compareNames, differenceKey, readNameOracle } from './names.ts';

const entries = readNameOracle();

test('the name problems agree with the server on the queries of the test files, except for the known false problems', (context) => {
	const result = compareNames(entries);
	assertKnownDifferences({
		found: result.falseProblems,
		file: new URL('name-differences.json', import.meta.url),
		key: differenceKey,
		newText: 'The server resolves these statements, and the name problems report a name. Fix the name rules',
		goneText: 'These known false problems are gone',
	});
	assertFewFalseProblems(result.falseProblems.length, result.resolved);
	context.diagnostic(
		`${result.resolved} statements that the server resolves, ${result.falseProblems.length} false problems.`,
	);
	context.diagnostic(
		`${result.rejectedForName} statements that the server rejects for a name, ${result.misses.length} misses.`,
	);
});

test('each error of a name that the problems find has the code of the server', () => {
	assert.deepEqual(compareNames(entries).otherCodes, []);
});
