import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AuditExample } from '../../kit/ast-audit.ts';
import { createRandom } from '../../postgres/conformance/mutate.ts';
import { acceptedStatements, corpusSources, runSqliteAudit, unreachedProductions } from '../../../dialects/sqlite/tools/sqlite-ast.ts';

function describe(groups: Map<string, AuditExample[]>): string {
	return [...groups].map(([key, examples]) => `${examples.length} x ${key}: ${examples[0].sql}`).join('\n');
}

test('the SQLite AST of a corpus sample keeps every value and keyword and has a valid shape', () => {
	const sources = corpusSources();
	const random = createRandom(1);
	const sample = Array.from({ length: 3000 }, () => sources[Math.floor(random() * sources.length)]);
	const report = runSqliteAudit(acceptedStatements(sample), true);
	assert.ok(report.built >= 2000, `${report.built} statements built`);
	assert.equal(report.failures.size, 0, describe(report.failures));
	assert.equal(report.mismatchCount, 0, describe(report.mismatches));
	assert.equal(report.shapeErrorCount, 0, describe(report.shapeErrors));
	assert.equal(report.keywordCount, 0, describe(report.ignoredKeywords));
});

/** Statements for the productions that no corpus statement reaches. The tests of the constructs check their ASTs. */
const extraStatements = [
	"create table t (a 'my type', b \"x\" 'y', c default indexed, d references p on insert cascade, e float(+1.5, -2.5))",
	"select a collate 'rtrim', indexed(1), indexed(a order by b), left(a order by b), indexed(*), left(*), left(a) over w, f(a order by b) over w",
	'select indexed(a) over w, indexed(a order by b) over w, left(a order by b) over w, indexed(*) over w, left(*) over w, a >> b, a is distinct from b',
	'select f() over (w partition by a) from t',
	'select cast(a as real(+1.5)), cast(a as real(1.5)), cast(a as real(-1.5))',
	'pragma a = default',
	'pragma a = +1.5',
	'pragma a(1.5)',
	'pragma a = -1.5',
	"attach 'f' as s key 'k'",
	'create virtual table v using m(a (b (c)))',
];

test('the corpus and a few statements reach every production of the statement kinds with a builder', () => {
	// Grammar checks reject COLLATE in a list of column names and an index clause in a trigger step, so no valid statement reaches these.
	assert.deepEqual(unreachedProductions(acceptedStatements([...corpusSources(), ...extraStatements])), [
		'collate ::= COLLATE ID',
		'collate ::= COLLATE STRING',
		'tridxby ::= INDEXED BY nm',
		'tridxby ::= NOT INDEXED',
	]);
});
