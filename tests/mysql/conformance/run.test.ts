import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from '../../../dialects/mysql/src/index.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import {
	assertGroupingsMatch,
	compareAll,
	coveredKinds,
	dataDir,
	differenceKey,
	differencesPath,
	kindOf,
	type KnownDifference,
	readEntries,
} from './conformance.ts';
import { servers } from './servers.ts';

const entries = readEntries();

test('the parser agrees with the servers on the statements of its kinds, except for the known differences', (context) => {
	const { differences, compared, skipped } = compareAll(entries);
	const known = assertKnownDifferences({
		found: differences,
		file: new URL('differences.json', import.meta.url),
		key: differenceKey,
		newText: 'These statements differ from the servers. Fix the parser',
		goneText: 'These known differences are gone',
	});
	const skippedText = [...skipped].sort((left, right) => right[1] - left[1]).map(([kind, count]) => `${kind} ${count}`)
		.join(', ');
	context.diagnostic(
		`${compared} statements compared, ${known.length} known differences. Skipped by kind: ${skippedText}.`,
	);
});

test('a statement of these kinds that only some server versions accept is accepted', (context) => {
	const known = new Set(
		(JSON.parse(readFileSync(differencesPath, 'utf8')) as KnownDifference[]).map((item) => item.sql),
	);
	const versions = servers.map((server) => server.version);
	const split = entries.filter((entry) =>
		coveredKinds.has(kindOf(entry.sql, entry.sqlMode))
		&& new Set(versions.map((version) => entry.answers[version].accepted)).size > 1
	);
	assert.ok(split.length > 0);
	const rejected = split.filter((entry) =>
		!known.has(entry.sql)
		&& !versions.some((version) =>
			entry.answers[version].accepted && parse(entry.sql, { sqlMode: entry.sqlMode, version }).errors.length === 0
		)
	);
	assert.deepEqual(
		rejected.map((entry) => entry.sql),
		[],
	);
	context.diagnostic(
		`${split.length} statements that only some versions accept: ${split.map((entry) => entry.sql).join(' | ')}`,
	);
});

test('the parser groups the operators as the servers do in a view', () => {
	assertGroupingsMatch(JSON.parse(readFileSync(join(dataDir, 'structure.json'), 'utf8')), parse);
});
