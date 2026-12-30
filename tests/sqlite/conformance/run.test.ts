import { test } from 'node:test';
import { assertKnownDifferences } from '../../kit/known.ts';
import { findDifferences, type KnownDifference, readCorpus } from './oracle.ts';

test('the parser agrees with SQLite on the statements of its test files, except for the known differences', (context) => {
	const entries = readCorpus();
	const found = findDifferences(entries);
	const known = assertKnownDifferences({
		found,
		file: new URL('differences.json', import.meta.url),
		key: (item: KnownDifference) => JSON.stringify([item.sql, item.sqlite, item.ours]),
		newText: 'These statements differ from SQLite. Fix the parser',
		goneText: 'These known differences are gone',
	});
	const accepted = entries.filter((entry) => entry.answer === true).length;
	context.diagnostic(
		`${entries.length} statements, ${accepted} that SQLite accepts, ${known.length} known differences.`,
	);
});
