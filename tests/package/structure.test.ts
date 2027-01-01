import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dialects as dialectList } from '../../dialects/index.ts';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dialects = dialectList.map((dialect) => dialect.name);

/** The names that a directory of each dialect may hold, as docs/dialects.md lists the roles. A dialect has a name only when it has the role. */
const knownNames: Readonly<Record<string, readonly string[]>> = {
	'dialects/<dialect>': ['README.md', 'sources.md', 'src', 'grammar', 'import', 'upstream', 'tools'],
	'dialects/<dialect>/src': [
		'index.ts',
		'dialect.ts',
		'document.ts',
		'lexer.ts',
		'token-filter.ts',
		'split.ts',
		'keywords.ts',
		'checks',
		'ast',
		'names.ts',
		'completion',
		'highlight.ts',
		'format.ts',
		'format-layout.ts',
		'summary.ts',
		'generated',
		'utils',
		'query',
		'types',
	],
	'dialects/<dialect>/src/completion': ['marks.ts', 'scope.ts', 'data.ts'],
	'dialects/<dialect>/src/utils': ['index.ts', 'ast.ts', 'names.ts'],
	'dialects/<dialect>/import': [
		'import.ts',
		'catalog.ts',
		'keywords.ts',
		'checks.md',
		'production-hashes.ts',
		'bison.ts',
		'lemon.ts',
		'lemon.txt',
	],
	'dialects/<dialect>/tools': ['completion-data.ts', 'names.ts', 'summary.ts', 'trace.ts', 'types.ts'],
	'tests/<dialect>': [
		'README.md',
		'kit.ts',
		'parse.test.ts',
		'lexer.test.ts',
		'token-filter.test.ts',
		'split.test.ts',
		'checks.test.ts',
		'grammar.test.ts',
		'ast',
		'names.test.ts',
		'knowledge.test.ts',
		'completion.test.ts',
		'highlight.test.ts',
		'format.test.ts',
		'summary.test.ts',
		'conformance',
		'grammar-changes.test.ts',
		'query-parse.test.ts',
		'query-tables.test.ts',
		'query-ast.test.ts',
		'query-compare.test.ts',
		'types.test.ts',
		'types-null.test.ts',
		'catalog.test.ts',
		'database-schema.ts',
		'fixtures',
	],
};

/** The test files of a conformance directory. Its other files are data and the programs that write the data. */
const conformanceTests = [
	'run.test.ts',
	'data.test.ts',
	'names.test.ts',
	'completion.test.ts',
	'mutation.test.ts',
	'trees.test.ts',
];

test('each directory of a dialect holds only the known names of the roles', () => {
	const unknown: string[] = [];
	for (const dialect of dialects) {
		for (const [pattern, names] of Object.entries(knownNames)) {
			const dir = pattern.replace('<dialect>', dialect);
			if (!existsSync(join(repositoryDir, dir))) continue;
			for (const name of readdirSync(join(repositoryDir, dir))) {
				if (!names.includes(name)) unknown.push(`${dir}/${name}`);
			}
		}
		const conformanceDir = `tests/${dialect}/conformance`;
		if (existsSync(join(repositoryDir, conformanceDir))) {
			for (const name of readdirSync(join(repositoryDir, conformanceDir))) {
				if (name.endsWith('.test.ts') && !conformanceTests.includes(name)) unknown.push(`${conformanceDir}/${name}`);
			}
		}
	}
	assert.deepEqual(unknown, []);
});

test('each dialect has an entry point, the dialect, a grammar definition and checks, and a dialect with an AST has a document', () => {
	const missing = dialects.flatMap((dialect) => {
		const paths = ['src/index.ts', 'src/dialect.ts', 'src/checks/index.ts', 'grammar/index.ts', 'README.md'];
		if (existsSync(join(repositoryDir, 'dialects', dialect, 'src', 'ast'))) paths.push('src/document.ts');
		return paths.map((path) => `dialects/${dialect}/${path}`).filter((path) => !existsSync(join(repositoryDir, path)));
	});
	assert.deepEqual(missing, []);
});
