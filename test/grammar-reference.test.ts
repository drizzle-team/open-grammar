import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readReference, type ReferenceAlternative } from '../generator/grammar-reference.ts';
import type { Grammar } from '../generator/grammar-reader.ts';
import { buildReference, compileGrammar, defaultSubsetModes, describeSources, grammarPath, keywordNamesOf, referencePath, repositoryDir } from '../generator/main.ts';

const source = readFileSync(grammarPath, 'utf8');
const packageJson = JSON.parse(readFileSync(join(repositoryDir, 'package.json'), 'utf8')) as { scripts: Record<string, string> };

/** The statement kinds and the reference file of the query subset, as `npm run generate:query` names them. */
function queryScriptOptions(): { statements: string[]; referenceFile: string } {
	const script = packageJson.scripts['generate:query'];
	const statements = /--statements (\S+)/.exec(script);
	const reference = /--reference (\S+)/.exec(script);
	assert.ok(statements !== null && reference !== null, script);
	return { statements: statements[1].split(','), referenceFile: join(repositoryDir, reference[1]) };
}

function alternativesOf(grammar: Grammar): Map<string, ReferenceAlternative[]> {
	const result = new Map<string, ReferenceAlternative[]>();
	for (const production of grammar.productions) {
		const list = result.get(production.ruleName) ?? [];
		list.push({ symbols: production.symbols, precedenceSymbol: production.precedenceSymbol });
		result.set(production.ruleName, list);
	}
	return result;
}

function assertRoundTrip(grammar: Grammar, markdown: string): void {
	const read = readReference(markdown, grammar.terminals, keywordNamesOf(grammar));
	const expected = alternativesOf(grammar);
	assert.deepEqual([...read.keys()].sort(), [...expected.keys()].sort());
	for (const [ruleName, alternatives] of expected) {
		assert.deepEqual(read.get(ruleName), alternatives, `The rule ${ruleName} reads back differently.`);
	}
}

test('the committed Postgres reference is the one that the generator writes, and it reads back to the compiled grammar', () => {
	const { grammar } = compileGrammar(source);
	const markdown = buildReference(grammar, 'postgres', 'npm run generate');
	assert.ok(readFileSync(referencePath, 'utf8') === markdown, 'docs/grammar/postgres.md is out of date. Run npm run generate.');
	assertRoundTrip(grammar, markdown);
});

test('the committed query reference is the one that the generator writes, and it reads back to the subset', () => {
	const { statements, referenceFile } = queryScriptOptions();
	const subset = { statements, modes: defaultSubsetModes };
	const { grammar } = compileGrammar(source, [], subset);
	const markdown = buildReference(grammar, 'query', 'node generator/main.ts', [describeSources([], subset)]);
	assert.ok(readFileSync(referenceFile, 'utf8') === markdown, `${referenceFile} is out of date. Run npm run generate.`);
	assertRoundTrip(grammar, markdown);
	assert.ok(!markdown.includes('### CreateStmt\n'), 'The subset reference holds a removed statement.');
});

test('a reference with fragments names the fragment line of each added alternative and reads back', () => {
	const fragmentsDir = join(repositoryDir, 'test', 'fixtures', 'fragments');
	const fragments = ['purge.y', 'compressed.y'].map((name) => ({ name, source: readFileSync(join(fragmentsDir, name), 'utf8') }));
	const { grammar } = compileGrammar(source, fragments);
	const markdown = buildReference(grammar, 'purge', 'node generator/main.ts', [describeSources(['purge.y', 'compressed.y'], undefined)]);
	assert.match(markdown, /### PurgeStmt\n\npurge\.y line 5\. Used by: \[stmt\]\(#rule-stmt\)\.\n\n- `PURGE` `TABLE` \[qualified_name\]\(#rule-qualified_name\) \(from purge\.y line 5\)/);
	assert.match(markdown, /- `TABLESPACE` \[name\]\(#rule-name\) `COMPRESSED` \(from compressed\.y line 4\)/);
	assertRoundTrip(grammar, markdown);
});

test('the reference shows short forms only where they are exact', () => {
	const markdown = readFileSync(referencePath, 'utf8');
	assert.match(markdown, /### target_list\n\ngram\.y line \d+\. Used by: [^\n]+\n\n- \[target_el\]\(#rule-target_el\), \.\.\.\n\n/);
	assert.match(markdown, /### opt_all_clause\n\ngram\.y line \d+\. Used by: [^\n]+\n\n- \\\[`ALL`\\\]\n\n/);
	assert.match(markdown, /- `'-'` \[a_expr\]\(#rule-a_expr\) \(precedence of `UMINUS`\)/);
	assert.match(markdown, /\| \d+ \| left \| `'\+'` `'-'` \|/);
	assert.match(markdown, /### reserved_keyword\n\n[^\n]+\n\n[^\n]+\n\n- one of: `ALL` `ANALYSE` `ANALYZE` `AND`/);
	assert.ok(markdown.length < 1_000_000, `The reference has ${markdown.length} characters.`);
});
