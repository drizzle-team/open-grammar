import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMutationReport, runMutations } from '../../tools/corpus/mutate.ts';

const mutantCount = 2000;
const seed = 1;
/** The agreement that the parser reached on this sample. It must not go down. */
const minimumAgreement = 2000;

test('the parser agrees with Postgres on broken corpus statements', async (context) => {
	const result = await runMutations(mutantCount, seed);
	const report = formatMutationReport(result);
	context.diagnostic(report.split('\n')[0]);
	assert.ok(result.agree >= minimumAgreement, report);
});
