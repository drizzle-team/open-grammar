import { test } from 'node:test';
import { assertFewFalseProblems, assertKnownDifferences } from '../../kit/known.ts';
import { compareNames, differenceKey } from './names.ts';
import { readCorpus } from './oracle.ts';

test('the name problems agree with SQLite on the statements of its test files, except for the known false problems', (context) => {
	const result = compareNames(readCorpus());
	assertKnownDifferences({
		found: result.falseProblems,
		file: new URL('name-differences.json', import.meta.url),
		key: differenceKey,
		newText: 'SQLite prepares these statements, and the name problems report a name. Fix the name rules',
		goneText: 'These known false problems are gone',
	});
	assertFewFalseProblems(result.falseProblems.length, result.prepared);
	context.diagnostic(
		`${result.prepared} statements that SQLite prepares, ${result.falseProblems.length} false problems.`,
	);
	context.diagnostic(
		`${result.rejectedForName} statements that SQLite rejects for a name, ${result.misses.length} misses.`,
	);
	context.diagnostic(
		`${result.needModules} statements need FTS3, FTS4 or Geopoly, which the package lacks, and are not compared.`,
	);
});
