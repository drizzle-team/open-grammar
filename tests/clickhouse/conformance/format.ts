// Checks the format of ClickHouse on a corpus, outside of the tests.
//
// Usage: node tests/clickhouse/conformance/format.ts [--judge] [corpus.json oracle.json]
// Without --judge, the tool runs the format checks of tests/kit on the corpus, by default the full set that port.ts
// writes to ~/.cache/pg-parser-clickhouse-tests. With --judge, it asks the judge for the tree of each accepted
// statement and of its format, with each option set of the format checks, and fails when a tree differs. For an
// INSERT with inline data, it compares the text before the data. The default corpus of --judge is the stored corpus.

import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ClickhouseOptions } from '../../../dialects/clickhouse/src/dialect.ts';
import { format } from '../../../dialects/clickhouse/src/format.ts';
import { assertCommentsKept, assertFormatKeepsCorpus, corpusFormatOptions, standardComments } from '../../kit/format.ts';
import { corpusTexts, kit, treeOf } from '../kit.ts';
import { readJson, type Entry } from './compare.ts';
import { withJudge } from './oracle.ts';

/**
 * The statements whose tree changes with the keyword case, because the parser reads a column name as a keyword there,
 * where the judge reads a name. The format keeps their text with the default options.
 */
const knownDifferences: ReadonlySet<string> = new Set([
	// The judge reads `from` as the second item of the select list, and the parser as the start of FROM.
	'SELECT c1, from FROM t_column_named_from WHERE (from IS NOT NULL) ORDER BY c1',
	// The judge reads `codec Nullable(String)` as a column named codec, and the parser as the codec of a column.
	'CREATE TABLE t_subcolumn_codecs_column (id UInt64, s String, codec Nullable(String), codec_params Array(UInt8) DEFAULT [], CODEC id (ZSTD(3)), CODEC s (LZ4HC(4))) ENGINE = MergeTree ORDER BY id',
]);

const isJudge = process.argv.includes('--judge');
const paths = process.argv.slice(2).filter((argument) => argument !== '--judge');
const directory = isJudge ? import.meta.dirname : join(homedir(), '.cache', 'pg-parser-clickhouse-tests');
const [corpusPath = join(directory, isJudge ? 'corpus.json' : 'corpus-full.json'), oraclePath = join(directory, isJudge ? 'corpus-oracle.json' : 'corpus-full-oracle.json')] = paths;
const entries = readJson<Entry[]>(corpusPath);
const texts = corpusTexts(corpusPath, oraclePath);
const accepted = texts.flatMap((text, index) => (text.isAccepted && kit.parse(text.sql, text.options).errors.length === 0 ? [{ ...text, settings: entries[index].settings }] : []));
const started = performance.now();

if (!isJudge) {
	assertFormatKeepsCorpus(kit, accepted, { invariants: { tree: treeOf } });
	assertCommentsKept(kit, accepted, { comments: [...standardComments, '# g\n', '#! h\n'], minimumChecked: 500 });
	console.log(`${accepted.length} statements keep their tokens, their comments and their tree, ${((performance.now() - started) / 1000).toFixed(1)} s.`);
} else {
	// The judge has no tree for an INSERT with inline data, so the tool compares the trees of the text before the data.
	const head = (text: string, options: ClickhouseOptions): string => text.slice(0, kit.tokenize(text, options).tokens.find((token) => token.kind === 'INSERT_DATA')?.start ?? text.length);
	let withoutTree = 0;
	const differences = await withJudge(async ({ judge }) => {
		const found: string[] = [];
		let next = 0;
		await Promise.all(
			Array.from({ length: 16 }, async () => {
				while (next < accepted.length) {
					const { sql, options, settings } = accepted[next++];
					const before = await judge.parse(head(sql, options), settings);
					if (before.accepted && before.tree === null) withoutTree++;
					for (const formatOptions of corpusFormatOptions) {
						const formatted = format(sql, { ...options, ...formatOptions });
						if (formatted === sql) continue;
						const after = await judge.parse(head(formatted, options), settings);
						if (JSON.stringify(after) !== JSON.stringify(before) && !knownDifferences.has(sql)) found.push(`${sql}\n=>\n${formatted}`);
					}
				}
			}),
		);
		return found;
	});
	console.log(differences.join('\n----\n'));
	console.log(`${accepted.length} statements compared with the judge, ${differences.length} differ, ${withoutTree} have no tree of the judge and are compared by the acceptance only, ${((performance.now() - started) / 1000).toFixed(1)} s.`);
	assert.deepEqual(differences, []);
}
