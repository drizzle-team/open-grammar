import { test } from 'node:test';
import { assertKnownDifferences } from '../../kit/known.ts';
import {
	compare,
	type CorpusEntry,
	corpusPath,
	type Example,
	extraCorpusPath,
	extraOraclePath,
	formatReport,
	type OracleEntry,
	oraclePath,
	readJson,
} from './report.ts';

/** A difference as the file of known differences holds it: the text, the answer of Postgres and ours, each a message and a position or `accepted`. */
function differenceOf(example: Example): { readonly sql: string; readonly postgres: string; readonly ours: string } {
	const postgres = example.oracle.accepted ? 'accepted' : `${example.oracle.message} @${example.oracle.position}`;
	const ours = example.ours.accepted ? 'accepted' : `${example.ours.message} @${example.ours.position}`;
	return { sql: example.entry.sql, postgres, ours };
}

test('the parser agrees with Postgres on the corpus and the extra statements, except for the known differences', (context) => {
	const found = [];
	for (
		const [title, inputPath, outputPath] of [
			['corpus', corpusPath, oraclePath],
			['extra', extraCorpusPath, extraOraclePath],
		] as const
	) {
		const comparison = compare(readJson<CorpusEntry[]>(inputPath), readJson<OracleEntry[]>(outputPath));
		found.push(
			...[
				...comparison.weAcceptSyntax,
				...[...comparison.weAcceptOther.values()].flat(),
				...comparison.weReject,
				...comparison.bothRejectDiffer,
			].map(differenceOf),
		);
		context.diagnostic(formatReport(title, comparison).split('\n')[0]);
	}
	assertKnownDifferences({
		found,
		file: new URL('differences.json', import.meta.url),
		key: (item) => JSON.stringify([item.sql, item.postgres, item.ours]),
		newText: 'These statements differ from Postgres. Fix the parser',
		goneText: 'These known differences are gone',
	});
});
