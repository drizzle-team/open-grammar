import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(repositoryDir, 'dist');

// The build takes about 2 seconds, so the test always builds and never tests an old dist/.
execFileSync(process.execPath, [join(repositoryDir, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(repositoryDir, 'tsconfig.build.json')], { stdio: 'inherit' });

const files = readdirSync(distDir, { recursive: true, encoding: 'utf8' }).map((file) => join(distDir, file));

test('the entry points load through the package name in plain Node, and the one-shot functions are gone', () => {
	const output = execFileSync(process.execPath, [join(repositoryDir, 'test', 'fixtures', 'package-consumer.mjs')], { encoding: 'utf8' });
	assert.deepEqual(JSON.parse(output), {
		errorCount: 0,
		text: 'select a from t',
		line: 2,
		astKind: 'select',
		firstSuggestion: 'FROM',
		hasParseWith: true,
		removedFunctions: [],
		queryAstKind: 'createView',
		queryError: 'syntax error at or near "table"',
		removedEntryPoints: 0,
	});
});

test('the build holds no WebAssembly and imports neither Node modules nor PGlite', () => {
	assert.deepEqual(
		files.filter((file) => file.endsWith('.wasm')),
		[],
	);
	const importPattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
	const badImports: string[] = [];
	for (const file of files.filter((name) => name.endsWith('.js') || name.endsWith('.d.ts'))) {
		for (const match of readFileSync(file, 'utf8').matchAll(importPattern)) {
			if (match[1].startsWith('node:') || match[1].startsWith('@electric-sql/pglite')) badImports.push(`${file}: ${match[1]}`);
		}
	}
	assert.deepEqual(badImports, []);
});

test('the query entry point imports no completion, highlight, recovery, expected-set, full-tables or statement-family file', () => {
	const importPattern = /(?:\bfrom\s*|\bimport\s*)['"](\.[^'"]+)['"]/g;
	const reached = new Set<string>();
	const pending = [join(distDir, 'postgres', 'query', 'index.js')];
	while (pending.length > 0) {
		const file = pending.pop()!;
		if (reached.has(file)) continue;
		reached.add(file);
		for (const match of readFileSync(file, 'utf8').matchAll(importPattern)) pending.push(join(dirname(file), match[1]));
	}
	const names = [...reached].map((file) => file.slice(distDir.length + 1)).sort();
	assert.ok(names.includes('postgres/query/generated/tables.js') && names.includes('postgres/ast/build/views.js'), names.join(', '));
	const forbidden = [/^postgres\/completion\//, /^postgres\/(highlight|sql-document)\.js$/, /^core\/(recovery|expected)\.js$/, /^postgres\/generated\/tables\.js$/, /^postgres\/ast\/statements\//, /^postgres\/statement-checks\.js$/];
	assert.deepEqual(
		names.filter((name) => forbidden.some((pattern) => pattern.test(name))),
		[],
	);
});
