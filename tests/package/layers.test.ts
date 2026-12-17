import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

interface Import {
	/** The importing file, relative to the repository. */
	readonly file: string;
	/** The imported file, relative to the repository. */
	readonly target: string;
	readonly isTypeOnly: boolean;
}

/** The relative imports and re-exports of the TypeScript files below a directory of the repository. */
function importsOf(dir: string): Import[] {
	const pattern = /^(import|export)\s+(type\s+)?[^;]*?\bfrom\s+'(\.[^']+)';/gms;
	const typeExpression = /\bimport\('(\.[^']+)'\)/g;
	const result: Import[] = [];
	for (const name of readdirSync(join(repositoryDir, dir), { recursive: true, encoding: 'utf8' })) {
		if (!name.endsWith('.ts') || name.split('/').includes('upstream')) continue;
		const path = join(repositoryDir, dir, name);
		const text = readFileSync(path, 'utf8');
		const add = (specifier: string, isTypeOnly: boolean): void => {
			result.push({ file: relative(repositoryDir, path), target: relative(repositoryDir, resolve(dirname(path), specifier)), isTypeOnly });
		};
		for (const match of text.matchAll(pattern)) add(match[3], match[2] !== undefined);
		for (const match of text.matchAll(typeExpression)) add(match[1], true);
	}
	return result;
}

const dialects = readdirSync(join(repositoryDir, 'dialects'));
const baseOf: Readonly<Record<string, string>> = { libsql: 'sqlite' };

test('the dialects are the directories of dialects/', () => {
	assert.deepEqual([...dialects].sort(), ['libsql', 'mysql', 'postgres', 'sqlite']);
});

test('the shared parts, the editor extension and the generator import no dialect, and only the union of all dialects names the types of the dialects', () => {
	const unionFile = join('shared', 'ast', 'dialects.ts');
	const imports = ['shared', 'codemirror', 'generator'].flatMap(importsOf);
	assert.ok(imports.some((item) => item.file === join('codemirror', 'document.ts')) && imports.some((item) => item.file === join('generator', 'main.ts')));
	const isAllowed = (item: Import): boolean =>
		!item.target.startsWith('dialects/') || (item.file === unionFile && item.isTypeOnly && /^dialects\/[a-z]+\/src\/ast\/types\//.test(item.target));
	assert.deepEqual(
		imports.filter((item) => !isAllowed(item)).map((item) => `${item.file}: ${item.target}`),
		[],
	);
	assert.ok(imports.some((item) => item.file === unionFile && item.target.startsWith('dialects/postgres/')), 'the union of all dialects names Postgres');
});

test('the shared parts and the generator do not import the editor extension, and the code of the package imports no test', () => {
	const imports = ['shared', 'generator', ...dialects.map((dialect) => `dialects/${dialect}/src`)].flatMap(importsOf);
	assert.deepEqual(
		imports.filter((item) => item.target.startsWith('codemirror/') || item.target.startsWith('tests/') || item.target.startsWith('tools/')).map((item) => `${item.file}: ${item.target}`),
		[],
	);
});

test('the code of a dialect imports the shared parts, itself and its base dialect, and no other dialect', () => {
	for (const dialect of dialects) {
		const own = [`dialects/${dialect}/src/`, ...(baseOf[dialect] === undefined ? [] : [`dialects/${baseOf[dialect]}/src/`])];
		const imports = importsOf(`dialects/${dialect}/src`);
		assert.ok(imports.length > 0, dialect);
		assert.deepEqual(
			imports.filter((item) => !item.target.startsWith('shared/') && !own.some((prefix) => item.target.startsWith(prefix))).map((item) => `${item.file}: ${item.target}`),
			[],
			dialect,
		);
	}
});

/**
 * The import of SQLite reuses the writer of the Postgres import: the printing of rule bodies, the placing of comments and the
 * atomic write. This writer is no fact of Postgres, but it stands in the file of the Postgres import.
 */
const knownImports = new Set(['dialects/sqlite/import/sqlite-import.ts: dialects/postgres/import/import.ts']);

test('the grammar, the import and the tools of a dialect import no other dialect than its base, apart from the known imports', () => {
	for (const dialect of dialects) {
		const imports = ['grammar', 'import', 'tools'].flatMap((part) => {
			const dir = `dialects/${dialect}/${part}`;
			return readdirSync(join(repositoryDir, `dialects/${dialect}`)).includes(part) ? importsOf(dir) : [];
		});
		assert.ok(imports.length > 0, dialect);
		const others = dialects.filter((name) => name !== dialect && name !== baseOf[dialect]);
		assert.deepEqual(
			imports
				.filter((item) => others.some((name) => item.target.startsWith(`dialects/${name}/`) || item.target.startsWith(`tests/${name}/`)))
				.map((item) => `${item.file}: ${item.target}`)
				.filter((text) => !knownImports.has(text)),
			[],
			dialect,
		);
	}
});
