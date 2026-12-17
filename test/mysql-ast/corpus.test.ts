import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstNotImplementedError, createDocument } from '../../src/mysql/index.ts';
import { readEntries } from '../../tools/corpus/mysql/conformance.ts';

const builtKinds = new Set(['select_statement', 'insert_statement', 'replace_statement', 'update_statement', 'delete_statement', 'create_table_statement']);

test('each statement of the corpus that the parser accepts has an AST, or throws AstNotImplementedError for a kind of another family', () => {
	const failures: string[] = [];
	let built = 0;
	for (const { sql, sqlMode } of readEntries()) {
		const document = createDocument(sql, { sqlMode });
		if (document.errors.length > 0) continue;
		for (const statement of document.statements) {
			const node = statement.cst.children[0];
			if (node === undefined || node.type !== 'node') continue;
			const kind = node.children[0]?.kind ?? '';
			try {
				document.ast(statement);
				built++;
				if (!builtKinds.has(kind)) failures.push(`${kind} has an AST: ${sql}`);
			} catch (error) {
				if (!(error instanceof AstNotImplementedError) || builtKinds.has(kind)) failures.push(`${kind}: ${(error as Error).message}\n  ${sql}`);
			}
		}
	}
	assert.deepEqual(failures.slice(0, 20), []);
	assert.ok(built > 3900, `${built} statements built`);
});
