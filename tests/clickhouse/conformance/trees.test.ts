import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildAst } from '../../../dialects/clickhouse/src/ast/index.ts';
import { parse } from '../../../dialects/clickhouse/src/index.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import { optionsOf } from './compare.ts';
import { acceptedEntries, astFacts, type TreeFacts } from './trees.ts';

/** A statement whose AST prints otherwise than the tree of the judge. */
interface TreeDifference {
	readonly sql: string;
	readonly settings?: Readonly<Record<string, string>>;
	readonly ast: string;
	readonly judge: string;
}

function printed(facts: TreeFacts): string {
	return [facts.type, ...[...facts.selects].sort()].join('\n');
}

test('the AST of each statement maps to the tree of the judge, except for the known differences', (context) => {
	const entries = acceptedEntries();
	const trees = JSON.parse(readFileSync(join(import.meta.dirname, 'trees.json'), 'utf8')) as (TreeFacts | null)[];
	const found: TreeDifference[] = [];
	let compared = 0;
	for (const [index, entry] of entries.entries()) {
		const tree = trees[index];
		if (tree === null) continue;
		const options = optionsOf(entry.settings);
		const result = parse(entry.sql, options);
		const statements = result.statements.filter((statement) => statement.cst.children.length > 0);
		if (result.errors.length > 0 || statements.length !== 1) continue;
		compared++;
		const ast = printed(astFacts(buildAst(entry.sql, statements[0], options), entry.sql));
		const judge = printed(tree);
		if (ast !== judge) {
			found.push({ sql: entry.sql, ...(entry.settings === undefined ? {} : { settings: entry.settings }), ast, judge });
		}
	}
	const known = assertKnownDifferences({
		found,
		file: new URL('tree-differences.json', import.meta.url),
		key: (item) => JSON.stringify([item.sql, item.settings ?? {}, item.ast, item.judge]),
		newText: 'The AST of these statements maps to another tree than the judge gives. Fix the AST or the mapping',
		goneText: 'These known differences of the trees are gone',
	});
	context.diagnostic(`${compared} trees compared, ${known.length} known differences.`);
});
