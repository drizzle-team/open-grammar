import assert from 'node:assert/strict';
import { AstBuildError } from '../../shared/ast/errors.ts';
import { checkShape } from './ast-audit.ts';
import type { AstKit, KitText } from './dialect.ts';

/**
 * Fails when a statement of a text that the parser accepts has no AST, an AST with a wrong shape, or a summary without writes or
 * without a command, when a statement of `shapeDifferences` has an AST with a valid shape, or when fewer than `minimumBuilt` statements built.
 * A statement that the AST rejects because the server rejects it, such as a column with two defaults, does not count.
 */
export function assertCorpusBuilds<Options extends object>(
	kit: AstKit<Options>,
	texts: readonly KitText<Options>[],
	minimumBuilt: number,
): void {
	const failures: string[] = [];
	let built = 0;
	for (const { sql, options } of texts) {
		const document = kit.createDocument(sql, options);
		if (document.errors.length > 0) continue;
		for (const statement of document.statements) {
			if (kit.audit.statementNode(statement) === null) continue;
			const shapeErrors: string[] = [];
			try {
				checkShape(document.ast(statement), kit.nodeTable, null, 'statement', shapeErrors);
				built++;
			} catch (error) {
				if (error instanceof AstBuildError) continue;
				failures.push(`${(error as Error).message}\n  ${sql}`);
				continue;
			}
			const hasKnownDifference = kit.shapeDifferences?.[sql] !== undefined;
			if (hasKnownDifference !== shapeErrors.length > 0) {
				failures.push(
					`${shapeErrors[0] ?? 'the shape is valid, so shapeDifferences must not list the statement'}\n  ${sql}`,
				);
			}
			const summary = document.summary(statement);
			if (summary.writes === undefined || summary.command === '') {
				failures.push(`the summary has no writes or no command\n  ${sql}`);
			}
		}
	}
	assert.deepEqual(failures.slice(0, 20), []);
	assert.ok(built > minimumBuilt, `${built} statements built`);
}
