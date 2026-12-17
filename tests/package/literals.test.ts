import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { dialects } from '../../dialects/index.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { loadDefinition } from '../../generator/main.ts';
import { repositoryDir } from '../../generator/writer.ts';

/** Names of rules that are also the names of SQL functions, which the shared code may write. */
const sqlNames: ReadonlySet<string> = new Set(['json_table']);

function filesOf(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesOf(path) : path.endsWith('.ts') ? [path] : [];
	});
}

test('the shared code, the editor extension and the generator name no rule or token of a dialect grammar in a string', async () => {
	// A name without `_` or an upper case letter, such as `select`, is also a word of SQL or an AST kind.
	const names = new Set<string>();
	for (const definition of dialects.flatMap((dialect) => dialect.grammars.map((grammar) => grammar.definition))) {
		const { grammar } = compileGrammar(await loadDefinition(definition));
		for (const name of grammar.nonterminals) if (/[_A-Z]/.test(name)) names.add(name);
		for (const name of grammar.terminals) if (name.includes('_')) names.add(name);
	}
	const found: string[] = [];
	for (const file of ['shared', 'codemirror', 'generator'].flatMap((dir) => filesOf(join(repositoryDir, dir)))) {
		const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
		for (const match of code.matchAll(/'([^'\\\n]+)'|"([^"\\\n]+)"|`([^`\\$\n]+)`/g)) {
			const value = match[1] ?? match[2] ?? match[3];
			if (names.has(value) && !sqlNames.has(value)) found.push(`${relative(repositoryDir, file)}: ${value}`);
		}
	}
	assert.deepEqual(found, []);
});
