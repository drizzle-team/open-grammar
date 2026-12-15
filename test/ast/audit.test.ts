import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptedCorpusStatements, runAudit, type AuditExample } from '../../tools/ast-audit.ts';
import { createRandom } from '../../tools/corpus/mutate.ts';

const sampleSize = 3000;

function sample(sources: readonly string[], count: number, seed: number): string[] {
	const random = createRandom(seed);
	const picked = new Set<number>();
	while (picked.size < Math.min(count, sources.length)) picked.add(Math.floor(random() * sources.length));
	return [...picked].map((index) => sources[index]);
}

function describe(groups: Map<string, AuditExample[]>): string {
	return [...groups].map(([key, examples]) => `${examples.length} x ${key}: ${examples[0].sql}`).join('\n');
}

test('the AST of a corpus sample keeps every value and keyword and has a valid shape', () => {
	const report = runAudit(sample(acceptedCorpusStatements(), sampleSize, 1), true);
	assert.ok(report.statementCount >= sampleSize);
	assert.equal(report.mismatchCount, 0, describe(report.mismatchGroups));
	assert.equal(report.shapeErrorCount, 0, describe(report.shapeErrorGroups));
	assert.equal(report.keywordCount, 0, describe(report.keywordGroups));
});
