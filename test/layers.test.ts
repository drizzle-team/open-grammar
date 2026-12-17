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
	const result: Import[] = [];
	for (const name of readdirSync(join(sourceDir, dir), { recursive: true, encoding: 'utf8' })) {
		if (!name.endsWith('.ts')) continue;
		const path = join(sourceDir, dir, name);
		for (const match of readFileSync(path, 'utf8').matchAll(pattern)) {
			result.push({ file: relative(sourceDir, path), target: relative(sourceDir, resolve(dirname(path), match[3])), isTypeOnly: match[2] !== undefined });
		}
	}
	return result;
}

test('the shared parts import only the core and each other, and the AST types of Postgres as types', () => {
	const imports = importsOf('shared');
	assert.ok(
		imports.some((item) => item.file === join('shared', 'sql-document.ts')),
		'src/shared/sql-document.ts has imports',
	);
	const isAllowed = (item: Import): boolean => item.target.startsWith(`shared/`) || item.target.startsWith('core/') || (item.isTypeOnly && item.target.startsWith('postgres/ast/types/'));
	assert.deepEqual(
		imports.filter((item) => !isAllowed(item)).map((item) => `${item.file}: ${item.target}`),
		[],
	);
});

test('the core imports nothing of the shared parts or of a dialect', () => {
	assert.deepEqual(
		importsOf('core')
			.filter((item) => !item.target.startsWith('core/'))
			.map((item) => `${item.file}: ${item.target}`),
		[],
	);
});
