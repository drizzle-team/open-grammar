import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const sourceDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

interface Import {
	readonly file: string;
	/** The imported file, relative to src/. */
	readonly target: string;
	readonly isTypeOnly: boolean;
}

/** The relative imports and re-exports of the TypeScript files below a directory of src/. */
function importsOf(dir: string): Import[] {
	const pattern = /^(import|export)\s+(type\s+)?[^;]*?\bfrom\s+'(\.[^']+)';/gms;
	const typeExpression = /\bimport\('(\.[^']+)'\)/g;
	const result: Import[] = [];
	for (const name of readdirSync(join(sourceDir, dir), { recursive: true, encoding: 'utf8' })) {
		if (!name.endsWith('.ts')) continue;
		const path = join(sourceDir, dir, name);
		for (const match of readFileSync(path, 'utf8').matchAll(pattern)) {
			result.push({ file: relative(sourceDir, path), target: relative(sourceDir, resolve(dirname(path), match[3])), isTypeOnly: match[2] !== undefined });
		}
		for (const match of readFileSync(path, 'utf8').matchAll(typeExpression)) {
			result.push({ file: relative(sourceDir, path), target: relative(sourceDir, resolve(dirname(path), match[1])), isTypeOnly: true });
		}
	}
	return result;
}

test('the shared parts import only the core and each other, and only the union of all dialects names the dialects', () => {
	const imports = importsOf('shared');
	assert.ok(
		imports.some((item) => item.file === join('shared', 'sql-document.ts')),
		'src/shared/sql-document.ts has imports',
	);
	const unionFile = join('shared', 'ast', 'dialects.ts');
	const isAllowed = (item: Import): boolean =>
		item.target.startsWith('shared/') || item.target.startsWith('core/') || (item.file === unionFile && item.isTypeOnly && /^([a-z]+\/)+ast\/types\//.test(item.target));
	assert.deepEqual(
		imports.filter((item) => !isAllowed(item)).map((item) => `${item.file}: ${item.target}`),
		[],
	);
	assert.ok(imports.some((item) => item.file === unionFile && item.target.startsWith('postgres/')), 'the union of all dialects names Postgres');
});

test('the core imports nothing of the shared parts or of a dialect', () => {
	assert.deepEqual(
		importsOf('core')
			.filter((item) => !item.target.startsWith('core/'))
			.map((item) => `${item.file}: ${item.target}`),
		[],
	);
});

test('a dialect imports the core, the shared parts and itself, and no other dialect', () => {
	for (const dialect of ['postgres', 'sqlite', 'mysql']) {
		assert.deepEqual(
			importsOf(dialect)
				.filter((item) => !item.target.startsWith(`${dialect}/`) && !item.target.startsWith('shared/') && !item.target.startsWith('core/'))
				.map((item) => `${item.file}: ${item.target}`),
			[],
			dialect,
		);
	}
});
