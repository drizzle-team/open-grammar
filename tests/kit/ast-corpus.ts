import assert from 'node:assert/strict';
import type { DialectKit, KitText } from './dialect.ts';

/**
 * Fails when a statement of a text that the parser accepts has no AST, or a summary without writes or without a command,
 * or when fewer than `minimumBuilt` statements built.
 */
export function assertCorpusBuilds<Options extends object>(kit: DialectKit<Options>, texts: readonly KitText<Options>[], minimumBuilt: number): void {
	const failures: string[] = [];
	let built = 0;
	for (const { sql, options } of texts) {
		const document = kit.createDocument(sql, options);
		if (document.errors.length > 0) continue;
		for (const statement of document.statements) {
			if (kit.audit.statementNode(statement) === null) continue;
			try {
				document.ast(statement);
				built++;
			} catch (error) {
				failures.push(`${(error as Error).message}\n  ${sql}`);
				continue;
			}
			const summary = document.summary(statement);
			if (summary.writes === undefined || summary.command === '') failures.push(`the summary has no writes or no command\n  ${sql}`);
		}
	}
	assert.deepEqual(failures.slice(0, 20), []);
	assert.ok(built > minimumBuilt, `${built} statements built`);
}
