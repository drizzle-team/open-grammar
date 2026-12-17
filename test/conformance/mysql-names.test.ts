import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compareNames, differenceKey, nameDifferencesPath, readNameOracle, type NameDifference } from '../../tools/corpus/mysql/names.ts';

const entries = readNameOracle();

test('the name problems agree with MySQL on the queries and writes of the corpus, except for the known false problems', (context) => {
	const known = JSON.parse(readFileSync(nameDifferencesPath, 'utf8')) as NameDifference[];
	const results = [compareNames(entries), compareNames(entries, true)];
	const falseProblems = results.flatMap((result) => result.falseProblems);
	const knownKeys = new Set(known.map(differenceKey));
	const foundKeys = new Set(falseProblems.map(differenceKey));
	assert.deepEqual(
		falseProblems.filter((item) => !knownKeys.has(differenceKey(item))),
		[],
		'The server resolves these statements, and the name problems report a name. Fix the name rules, or add them with a reason to test/conformance/mysql/name-differences.json.',
	);
	assert.deepEqual(
		known.filter((item) => !foundKeys.has(differenceKey(item))),
		[],
		'These known false problems are gone. Remove them from test/conformance/mysql/name-differences.json.',
	);
	assert.ok(known.every((item) => item.reason !== ''));
	for (const [index, result] of results.entries()) {
		assert.ok(result.falseProblems.length < result.resolved * 0.002);
		const tables = index === 0 ? 'the columns of the statements' : 'only the filler column';
		context.diagnostic(`With ${tables}: ${result.resolved} statements that the server resolves, ${result.falseProblems.length} false problems.`);
		context.diagnostic(`With ${tables}: ${result.rejectedForName} statements that the server rejects for a name, ${result.misses.length} misses, ${result.otherMessages.length} other messages.`);
	}
});

test('each error of a name that the problems find has the message of the server, when the tables have the columns of the statement', () => {
	assert.deepEqual(compareNames(entries).otherMessages, [], 'The server rejects these statements for a name with a message that none of our problems has.');
});
