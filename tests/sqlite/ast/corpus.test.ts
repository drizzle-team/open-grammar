import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createDocument } from '../../../dialects/sqlite/src/index.ts';

type Corpus = Record<string, [number, string, unknown][]>;

test('each statement of the corpus that the parser accepts has an AST and a summary with its writes', () => {
	const corpus = JSON.parse(readFileSync(new URL('../conformance/corpus.json', import.meta.url), 'utf8')) as Corpus;
	const failures: string[] = [];
	let built = 0;
	for (const [file, entries] of Object.entries(corpus)) {
		for (const [line, sql] of entries) {
			const document = createDocument(sql);
			if (document.errors.length > 0) continue;
			for (const statement of document.statements) {
				if (statement.cst.children.length === 0) continue;
				try {
					document.ast(statement);
					built++;
				} catch (error) {
					failures.push(`${file}:${line}: ${(error as Error).message}\n  ${sql}`);
					continue;
				}
				const summary = document.summary(statement);
				if (summary.writes === undefined || summary.command === '') failures.push(`${file}:${line}: the summary has no writes or no command\n  ${sql}`);
			}
		}
	}
	assert.deepEqual(failures.slice(0, 20), []);
	assert.ok(built > 40_000, `${built} statements built`);
});
