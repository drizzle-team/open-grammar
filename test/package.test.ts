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
