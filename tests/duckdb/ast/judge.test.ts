import { test } from 'node:test';
import { assertKnownDifferences } from '../../kit/known.ts';
import { hashOf, query, readTrees, treeTexts } from '../conformance/trees.ts';

test('the AST of each query of the corpus, also inside CREATE TABLE AS, CREATE VIEW, INSERT, COPY and PREPARE, maps to the classes and main fields of the tree of DuckDB, apart from the known differences', (context) => {
	const trees = readTrees();
	const found: { sql: string; ours: string }[] = [];
	let compared = 0;
	let inner = 0;
	for (const item of treeTexts()) {
		const tree = trees.get(hashOf(item.sql));
		if (tree === undefined) continue;
		compared++;
		if (item.sql !== item.statement) inner++;
		const ours = hashOf(query(item.query));
		if (ours !== tree) found.push({ sql: item.sql, ours });
	}
	const known = assertKnownDifferences({
		found,
		file: new URL('../conformance/tree-differences.json', import.meta.url),
		key: (item: { sql: string; ours: string }) => `${item.ours} ${item.sql}`,
		newText:
			'The AST of these queries differs from the tree of DuckDB. Fix the builder or the mapping of tests/duckdb/conformance/trees.ts',
		goneText: 'These known differences are gone',
	});
	context.diagnostic(
		`${compared} queries, ${inner} of them inside other statements, ${known.length} known differences.`,
	);
});
