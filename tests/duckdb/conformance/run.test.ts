import { test } from 'node:test';
import { assertKnownDifferences } from '../../kit/known.ts';
import { findDifferences, readCorpus, type KnownDifference } from './oracle.ts';

test('the parser agrees with the legacy parser of DuckDB on the statements of its test files, except for the known differences', (context) => {
	const entries = readCorpus();
	const known = assertKnownDifferences({
		found: findDifferences(entries),
		file: new URL('differences.json', import.meta.url),
		key: (item: KnownDifference) => JSON.stringify([item.sql, item.duckdb, item.ours]),
		newText: 'These statements differ from DuckDB. Fix the parser',
		goneText: 'These known differences are gone',
	});
	const accepted = entries.filter((entry) => entry.legacy === true).length;
	context.diagnostic(`${entries.length} statements, ${accepted} that the legacy parser accepts, ${known.length} known differences.`);
});
