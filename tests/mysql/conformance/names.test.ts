import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertFewFalseProblems, assertKnownDifferences } from '../../kit/known.ts';
import { compareNames, differenceKey, readNameOracle } from './names.ts';

const entries = readNameOracle();

test('the name problems agree with MySQL on the queries and writes of the corpus, except for the known false problems', (context) => {
	const results = [compareNames(entries), compareNames(entries, true)];
	assertKnownDifferences({
		found: results.flatMap((result) => result.falseProblems),
		file: new URL('name-differences.json', import.meta.url),
		key: differenceKey,
		newText: 'The server resolves these statements, and the name problems report a name. Fix the name rules',
		goneText: 'These known false problems are gone',
	});
	for (const [index, result] of results.entries()) {
		assertFewFalseProblems(result.falseProblems.length, result.resolved);
		const tables = index === 0 ? 'the columns of the statements' : 'only the filler column';
		context.diagnostic(
			`With ${tables}: ${result.resolved} statements that the server resolves, ${result.falseProblems.length} false problems.`,
		);
		context.diagnostic(
			`With ${tables}: ${result.rejectedForName} statements that the server rejects for a name, ${result.misses.length} misses, ${result.otherMessages.length} other messages.`,
		);
	}
});

test('each error of a name that the problems find has the message of the server, when the tables have the columns of the statement', () => {
	assert.deepEqual(
		compareNames(entries).otherMessages,
		[],
		'The server rejects these statements for a name with a message that none of our problems has.',
	);
});
