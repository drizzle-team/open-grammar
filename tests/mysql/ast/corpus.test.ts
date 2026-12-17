import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDocument } from '../../../dialects/mysql/src/index.ts';
import { readEntries } from '../conformance/conformance.ts';

test('each statement of the corpus that the parser accepts has an AST and a summary with its writes', () => {
	const failures: string[] = [];
	let built = 0;
	for (const { sql, sqlMode } of readEntries()) {
		const document = createDocument(sql, { sqlMode });
		if (document.errors.length > 0) continue;
		for (const statement of document.statements) {
			const node = statement.cst.children[0];
			if (node === undefined) continue;
			try {
				document.ast(statement);
				built++;
				if (document.summary(statement).writes === undefined) failures.push(`no writes in the summary: ${sql}`);
			} catch (error) {
				failures.push(`${(error as Error).message}\n  ${sql}`);
			}
		}
	}
	assert.deepEqual(failures.slice(0, 20), []);
	assert.ok(built > 9000, `${built} statements built`);
});
