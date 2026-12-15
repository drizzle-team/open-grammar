import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readReference, type ReferenceAlternative } from '../generator/grammar-reference.ts';
import { compileGrammar } from '../generator/compile.ts';
import type { Grammar } from '../generator/grammar-reader.ts';
import { buildReference, describeSource, keywordNamesOf, loadDefinition, postgresDefinitionFile, referencePath, repositoryDir } from '../generator/main.ts';
import { purgeFirst } from './fixtures/changes/dialects.ts';

const packageJson = JSON.parse(readFileSync(join(repositoryDir, 'package.json'), 'utf8')) as { scripts: Record<string, string> };

/** The definition file and the reference file of the query grammar, as `npm run generate:query` names them. */
function queryScriptOptions(): { definitionFile: string; referenceFile: string } {
	const script = packageJson.scripts['generate:query'];
	const definition = /--grammar (\S+)/.exec(script);
	const reference = /--reference (\S+)/.exec(script);
	assert.ok(definition !== null && reference !== null, script);
	return { definitionFile: definition[1], referenceFile: join(repositoryDir, reference[1]) };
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

test('the committed Postgres reference is the one that the generator writes, and it reads back to the compiled grammar', async () => {
	const compiled = compileGrammar(await loadDefinition(postgresDefinitionFile));
	const markdown = buildReference(compiled, 'postgres', 'npm run generate', postgresDefinitionFile);
	assert.ok(readFileSync(referencePath, 'utf8') === markdown, 'docs/grammar/postgres.md is out of date. Run npm run generate.');
	assertRoundTrip(compiled.grammar, markdown);
});

test('the committed query reference is the one that the generator writes, and it reads back to the subset', async () => {
	const { definitionFile, referenceFile } = queryScriptOptions();
	const compiled = compileGrammar(await loadDefinition(definitionFile));
	const markdown = buildReference(compiled, 'query', 'node generator/main.ts', describeSource(definitionFile, undefined));
	assert.ok(readFileSync(referenceFile, 'utf8') === markdown, `${referenceFile} is out of date. Run npm run generate.`);
	assertRoundTrip(compiled.grammar, markdown);
	assert.ok(!markdown.includes('### CreateStmt\n'), 'The subset reference holds a removed statement.');
});

test('a reference with change sets names the place of each added alternative, marks the changed rules, and reads back', () => {
	const compiled = compileGrammar(purgeFirst);
	const markdown = buildReference(compiled, 'purge', 'node generator/main.ts', 'test/fixtures/changes/dialects.ts');
	assert.match(
		markdown,
		/### PurgeStmt\n\ntest\/fixtures\/changes\/purge\.ts line 9\. Used by: \[stmt\]\(#rule-stmt\)\.\n\n- `PURGE` `TABLE` \[qualified_name\]\(#rule-qualified_name\) \(from test\/fixtures\/changes\/purge\.ts line 9\)/,
	);
	assert.match(markdown, /- `TABLESPACE` \[name\]\(#rule-name\) `COMPRESSED` \(from test\/fixtures\/changes\/compressed\.ts line 9\)/);
	assert.match(markdown, /### stmt\n\ngram\.y line 1000\. It differs from Postgres: test\/fixtures\/changes\/purge\.ts line 11 changes it\. Used by:/);
	assert.match(markdown, /### where_clause\n\ngram\.y line \d+\. Used by:/);
	assertRoundTrip(compiled.grammar, markdown);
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
