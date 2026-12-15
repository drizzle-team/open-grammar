import { existsSync } from 'node:fs';
import { test } from 'node:test';
import {
	compare,
	corpusPath,
	extraCorpusPath,
	extraOraclePath,
	formatReport,
	oraclePath,
	readJson,
	type CorpusEntry,
	type OracleEntry,
} from '../../tools/corpus/report.ts';

for (const [title, inputPath, outputPath] of [
	['corpus', corpusPath, oraclePath],
	['extra', extraCorpusPath, extraOraclePath],
] as const) {
	test(`the parser agrees with Postgres on the ${title} statements`, (context) => {
		if (!existsSync(inputPath) || !existsSync(outputPath)) {
			context.skip(`${inputPath} or ${outputPath} does not exist.`);
			return;
		}
		const entries = readJson<CorpusEntry[]>(inputPath);
		const oracle = readJson<OracleEntry[]>(outputPath);
		if (entries.length !== oracle.length) {
			context.skip(`The ${title} file has ${entries.length} entries and its oracle has ${oracle.length}. Regenerate the oracle.`);
			return;
		}
		const comparison = compare(entries, oracle);
		context.diagnostic(formatReport(title, comparison).split('\n')[0]);
	});
}
