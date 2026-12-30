import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dialects } from '../../dialects/index.ts';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const names = dialects.map((dialect) => dialect.name);

test('the list holds each directory of dialects/ once, and each base is a dialect of the list', () => {
	const directories = readdirSync(join(repositoryDir, 'dialects'), { withFileTypes: true }).filter((entry) =>
		entry.isDirectory()
	).map((entry) => entry.name);
	assert.deepEqual([...names].sort(), directories.sort());
	assert.equal(new Set(names).size, names.length);
	assert.deepEqual(
		dialects.filter((dialect) => dialect.base !== null && !names.includes(dialect.base)).map((dialect) => dialect.name),
		[],
	);
});

test('each path of the list exists, and the files of a dialect are in its own directories', () => {
	for (const dialect of dialects) {
		const paths = [
			...dialect.entryPoints.map((entry) => entry.file),
			...dialect.grammars.flatMap((grammar) => [grammar.definition, grammar.output]),
			...(dialect.kit === null ? [] : [dialect.kit]),
		];
		assert.deepEqual(
			paths.filter((path) => !existsSync(join(repositoryDir, path))),
			[],
			dialect.name,
		);
		assert.deepEqual(
			paths.filter((path) =>
				!path.startsWith(`dialects/${dialect.name}/`) && !path.startsWith(`tests/${dialect.name}/`)
			),
			[],
			dialect.name,
		);
		assert.ok(dialect.example.length > 0, dialect.name);
	}
});

test('the exports of package.json are the entry points of the published dialects and the shared entry points', () => {
	const exportsField = (JSON.parse(readFileSync(join(repositoryDir, 'package.json'), 'utf8')) as {
		exports: Record<string, { types: string; default: string }>;
	}).exports;
	const expected: Record<string, { types: string; default: string }> = {
		'./parser': { types: './dist/shared/parser/index.d.ts', default: './dist/shared/parser/index.js' },
		'./codemirror': { types: './dist/codemirror/index.d.ts', default: './dist/codemirror/index.js' },
		'./trace': { types: './dist/shared/parser/trace.d.ts', default: './dist/shared/parser/trace.js' },
	};
	for (const entry of dialects.filter((dialect) => dialect.isPublished).flatMap((dialect) => dialect.entryPoints)) {
		const path = `./dist/${entry.file.replace(/\.ts$/, '')}`;
		expected[entry.packagePath] = { types: `${path}.d.ts`, default: `${path}.js` };
	}
	assert.deepEqual(exportsField, expected);
});

test('the union of the AST nodes names the nodes of each dialect of the list', () => {
	const union = readFileSync(join(repositoryDir, 'shared', 'ast', 'dialects.ts'), 'utf8');
	const imported = [
		...union.matchAll(/^import type \{ (\w+) \} from '\.\.\/\.\.\/dialects\/([a-z]+)\/src\/ast\/types\/nodes\.ts';$/gm),
	];
	assert.deepEqual(
		imported.map((match) => match[2]).sort(),
		dialects.filter((dialect) => dialect.kit !== null).map((dialect) => dialect.name).sort(),
	);
	const members = /export type AllDialectNodes = ([^;]+);/.exec(union)?.[1].split('|').map((member) => member.trim())
		?? [];
	assert.deepEqual([...members].sort(), imported.map((match) => match[1]).sort());
});

/** The relative imports of the TypeScript files below a directory, as paths relative to the repository. */
function importedPaths(dir: string): string[] {
	const pattern = /^(?:import|export)\s[^;]*?\bfrom\s+'(\.[^']+)';|\bimport\('(\.[^']+)'\)/gms;
	const paths: string[] = [];
	for (const name of readdirSync(join(repositoryDir, dir), { recursive: true, encoding: 'utf8' })) {
		if (!name.endsWith('.ts')) continue;
		const file = join(repositoryDir, dir, name);
		for (const match of readFileSync(file, 'utf8').matchAll(pattern)) {
			paths.push(join(dirname(file), match[1] ?? match[2]).slice(repositoryDir.length + 1));
		}
	}
	return paths;
}

test('no code of the package imports the list', () => {
	const sources = ['shared', 'codemirror', ...names.map((name) => `dialects/${name}/src`)];
	assert.deepEqual(
		sources.flatMap(importedPaths).filter((path) => path === join('dialects', 'index.ts')),
		[],
	);
});
