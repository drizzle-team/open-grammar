import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const distDir = join(repositoryDir, 'dist');

// The build takes about 2 seconds, so the test always builds and never tests an old dist/.
rmSync(distDir, { recursive: true, force: true });
execFileSync(process.execPath, [join(repositoryDir, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(repositoryDir, 'tsconfig.build.json')], { stdio: 'inherit' });

const files = readdirSync(distDir, { recursive: true, encoding: 'utf8' }).map((file) => join(distDir, file));

test('the entry points load through the package name in plain Node, and the one-shot functions are gone', () => {
	const output = execFileSync(process.execPath, [join(repositoryDir, 'tests', 'package', 'package-consumer.mjs')], { encoding: 'utf8' });
	assert.deepEqual(JSON.parse(output), {
		errorCount: 0,
		text: 'select a from t',
		line: 2,
		astKind: 'select',
		firstSuggestion: 'FROM',
		hasParseWith: true,
		removedFunctions: [],
		queryAstKind: 'createView',
		sqliteError: 'near "selec": syntax error',
		sqliteTokenCount: 3,
		libsqlDropType: 'function',
		mysqlError: 'syntax error near "selec"',
		mysqlTokenCount: 5,
		mysqlIsStraight: true,
		queryError: 'syntax error at or near "table"',
		removedEntryPoints: 0,
		isUtilsShared: true,
		viewReads: ['t'],
		codemirrorMembers: ['completion', 'completionSource', 'diagnostics', 'extension', 'highlighting', 'inlineSuggestions', 'keymap', 'nameDiagnostics'],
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

test('the query entry point imports no completion, knowledge, name problem, highlight, recovery, expected-set, full-tables or statement-family file', () => {
	const importPattern = /(?:\bfrom\s*|\bimport\s*)['"](\.[^'"]+)['"]/g;
	const reached = new Set<string>();
	const pending = [join(distDir, 'dialects', 'postgres', 'src', 'query', 'index.js')];
	while (pending.length > 0) {
		const file = pending.pop()!;
		if (reached.has(file)) continue;
		reached.add(file);
		for (const match of readFileSync(file, 'utf8').matchAll(importPattern)) pending.push(join(dirname(file), match[1]));
	}
	const names = [...reached].map((file) => file.slice(distDir.length + 1)).sort();
	assert.ok(names.includes('dialects/postgres/src/query/generated/tables.js') && names.includes('dialects/postgres/src/ast/build/views.js'), names.join(', '));
	const forbidden = [/^dialects\/postgres\/src\/completion\//, /^shared\/(completion|knowledge|problems)\//, /^dialects\/postgres\/src\/(highlight|document)\.js$/, /^shared\/(highlight|document\/sql-document)\.js$/, /^shared\/parser\/(recovery|expected)\.js$/, /^dialects\/postgres\/src\/generated\/tables\.js$/, /^dialects\/postgres\/src\/ast\/statements\//, /^dialects\/postgres\/src\/checks\/statements\.js$/];
	assert.deepEqual(
		names.filter((name) => forbidden.some((pattern) => pattern.test(name))),
		[],
	);
});

/** The repository files with bytes in an esbuild bundle of the source, or null when esbuild cannot run. esbuild is not a dependency, so npx runs it. */
function bundledFiles(source: string): string[] | null {
	const dir = mkdtempSync(join(tmpdir(), 'pg-parser-bundle-'));
	try {
		writeFileSync(join(dir, 'consumer.ts'), source);
		const metafile = join(dir, 'meta.json');
		try {
			execFileSync('npx', ['--yes', 'esbuild', join(dir, 'consumer.ts'), '--bundle', '--minify', '--format=esm', `--metafile=${metafile}`, `--outfile=${join(dir, 'out.js')}`, '--log-level=error'], { cwd: repositoryDir, stdio: 'ignore' });
		} catch {
			return null;
		}
		const meta = JSON.parse(readFileSync(metafile, 'utf8')) as { outputs: Record<string, { inputs: Record<string, { bytesInOutput: number }> }> };
		return Object.entries(Object.values(meta.outputs)[0].inputs)
			.filter(([, input]) => input.bytesInOutput > 0)
			.map(([path]) => relative(repositoryDir, resolve(repositoryDir, path)));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('a consumer that does not use utils bundles none of it, and a consumer of utils gets no completion code from the query entry point', (context) => {
	const entry = join(repositoryDir, 'dialects', 'postgres', 'src', 'query', 'index.ts');
	const plain = bundledFiles(`import { createQueryDocument } from ${JSON.stringify(entry)};\nconsole.log(createQueryDocument('select 1').ast(0).kind);\n`);
	if (plain === null) {
		context.skip('esbuild is not available');
		return;
	}
	assert.ok(plain.includes('dialects/postgres/src/ast/build/views.ts'), plain.join(', '));
	assert.deepEqual(
		plain.filter((file) => file.startsWith('dialects/postgres/src/utils/') || ['shared/ast/walk.ts', 'shared/ast/cst-walk.ts'].includes(file) || file.startsWith('shared/names/') || file === 'dialects/postgres/src/utils/names.ts'),
		[],
	);
	const withUtils = bundledFiles(`import { createQueryDocument, utils } from ${JSON.stringify(entry)};\nutils.ast.walk(createQueryDocument('select 1').ast(0), {});\n`) ?? [];
	assert.ok(withUtils.includes('shared/ast/walk.ts'), withUtils.join(', '));
	assert.deepEqual(
		withUtils.filter((file) => /^dialects\/postgres\/src\/(completion\/|highlight\.ts|document\.ts|generated\/tables\.ts|ast\/statements\/)|^shared\/(completion\/|knowledge\/|problems\/|highlight\.ts|document\/sql-document\.ts)|^shared\/parser\/(recovery|expected)\.ts/.test(file)),
		[],
	);
});

/** The files of dist/ that an entry point imports, directly or through other files, relative to dist/. */
function reachedFiles(entry: string): string[] {
	const importPattern = /(?:\bfrom\s*|\bimport\s*)['"](\.[^'"]+)['"]/g;
	const reached = new Set<string>();
	const pending = [join(distDir, entry)];
	while (pending.length > 0) {
		const file = pending.pop()!;
		if (reached.has(file)) continue;
		reached.add(file);
		for (const match of readFileSync(file, 'utf8').matchAll(importPattern)) pending.push(join(dirname(file), match[1]));
	}
	return [...reached].map((file) => file.slice(distDir.length + 1)).sort();
}

test('the SQLite entry point imports no file of another dialect', () => {
	const names = reachedFiles(join('dialects', 'sqlite', 'src', 'index.js'));
	assert.ok(names.includes('dialects/sqlite/src/generated/tables.js') && names.includes('dialects/sqlite/src/ast/index.js'), names.join(', '));
	assert.deepEqual(
		names.filter((name) => !name.startsWith('dialects/sqlite/src/') && !name.startsWith('shared/')),
		[],
	);
});

test('the libSQL entry point imports neither the SQLite tables nor a file of the Postgres dialect', () => {
	const names = reachedFiles(join('dialects', 'libsql', 'src', 'index.js'));
	assert.ok(names.includes('dialects/libsql/src/generated/tables.js') && names.includes('dialects/sqlite/src/ast/build/tables.js'), names.join(', '));
	assert.deepEqual(
		names.filter((name) => name === 'dialects/sqlite/src/generated/tables.js' || (!name.startsWith('dialects/libsql/src/') && !name.startsWith('dialects/sqlite/src/') && !name.startsWith('shared/'))),
		[],
	);
});

test('the parser entry point imports only the files of shared/parser/', () => {
	const names = reachedFiles(join('shared', 'parser', 'index.js'));
	assert.ok(names.includes('shared/parser/parser.js') && names.includes('shared/parser/tables.js'), names.join(', '));
	assert.deepEqual(
		names.filter((name) => !name.startsWith('shared/parser/')),
		[],
	);
});

test('the build holds only the code of the entry points, with declarations and without paths of this machine', () => {
	const names = files.filter((file) => !statSync(file).isDirectory()).map((file) => relative(distDir, file));
	assert.ok(names.includes(join('dialects', 'postgres', 'src', 'index.d.ts')) && names.includes(join('shared', 'parser', 'index.d.ts')));
	assert.deepEqual(
		names.filter((name) => !/^(dialects\/[a-z]+\/src|shared|codemirror)\//.test(name) || !/\.(js|d\.ts)$/.test(name)),
		[],
	);
	assert.deepEqual(
		names.filter((name) => readFileSync(join(distDir, name), 'utf8').includes(repositoryDir)),
		[],
	);
});

test('the codemirror entry point imports no file of a dialect', () => {
	const names = reachedFiles(join('codemirror', 'index.js'));
	assert.ok(names.includes('codemirror/state.js'), names.join(', '));
	assert.deepEqual(
		names.filter((name) => !name.startsWith('codemirror/') && !name.startsWith('shared/')),
		[],
	);
});

test('a consumer of the editor bundles only the dialect that it imports', (context) => {
	const editorEntry = JSON.stringify(join(repositoryDir, 'codemirror', 'index.ts'));
	const consumerOf = (entry: string, name: string) =>
		`import { sqlEditor } from ${editorEntry};\nimport { ${name} } from ${JSON.stringify(join(repositoryDir, 'dialects', entry, 'src', 'index.ts'))};\nconsole.log(sqlEditor(${name}));\n`;
	const sqlite = bundledFiles(consumerOf('sqlite', 'sqliteEditorDialect'));
	if (sqlite === null) {
		context.skip('esbuild is not available');
		return;
	}
	assert.ok(sqlite.includes('codemirror/state.ts') && sqlite.includes('dialects/sqlite/src/generated/tables.ts'), sqlite.join(', '));
	assert.deepEqual(
		sqlite.filter((file) => file.startsWith('dialects/postgres/src/') || file.startsWith('dialects/mysql/src/') || file.startsWith('dialects/libsql/src/')),
		[],
	);
	const libsql = bundledFiles(consumerOf('libsql', 'libsqlEditorDialect')) ?? [];
	assert.ok(libsql.includes('dialects/libsql/src/generated/tables.ts'), libsql.join(', '));
	assert.deepEqual(
		libsql.filter((file) => file.startsWith('dialects/postgres/src/') || file.startsWith('dialects/mysql/src/') || file === 'dialects/sqlite/src/generated/tables.ts'),
		[],
	);
	const postgres = bundledFiles(consumerOf('postgres', 'postgresEditorDialect')) ?? [];
	assert.ok(postgres.includes('dialects/postgres/src/generated/tables.ts'), postgres.join(', '));
	assert.deepEqual(
		postgres.filter((file) => file.startsWith('dialects/mysql/src/') || file.startsWith('dialects/sqlite/src/') || file.startsWith('dialects/libsql/src/')),
		[],
	);
	const mysql = bundledFiles(consumerOf('mysql', 'mysqlEditorDialect')) ?? [];
	assert.ok(mysql.includes('codemirror/state.ts') && mysql.includes('dialects/mysql/src/generated/tables.ts'), mysql.join(', '));
	assert.deepEqual(
		mysql.filter((file) => file.startsWith('dialects/postgres/src/') || file.startsWith('dialects/sqlite/src/') || file.startsWith('dialects/libsql/src/')),
		[],
	);
});

test('the MySQL entry point imports no file of another dialect', () => {
	const names = reachedFiles(join('dialects', 'mysql', 'src', 'index.js'));
	assert.ok(names.includes('dialects/mysql/src/generated/tables.js') && names.includes('dialects/mysql/src/ast/build/queries.js'), names.join(', '));
	assert.deepEqual(
		names.filter((name) => !name.startsWith('dialects/mysql/src/') && !name.startsWith('shared/')),
		[],
	);
});

test('only the codemirror entry point imports CodeMirror, and no other entry point reaches it', () => {
	const importPattern = /^(?:(?:import|export)\b[^;\n]*?\bfrom|import) ['"]([^'"]+)['"];$/gm;
	const exportsField = (JSON.parse(readFileSync(join(repositoryDir, 'package.json'), 'utf8')) as { exports: Record<string, { default: string }> }).exports;
	const pending = Object.entries(exportsField)
		.filter(([name]) => name !== './codemirror')
		.map(([, target]) => join(repositoryDir, target.default));
	assert.ok(pending.length >= 3);
	const reached = new Set<string>();
	const bad: string[] = [];
	while (pending.length > 0) {
		const file = pending.pop()!;
		if (reached.has(file)) continue;
		reached.add(file);
		for (const match of readFileSync(file, 'utf8').matchAll(importPattern)) {
			if (match[1].startsWith('.')) pending.push(join(dirname(file), match[1]));
			else bad.push(`${file}: ${match[1]}`);
		}
	}
	assert.ok(reached.size > 3);
	assert.deepEqual(
		[...reached].filter((file) => file.includes(`${join('dist', 'codemirror')}`)),
		[],
	);
	assert.deepEqual(bad, []);
	const outside = files.filter((file) => file.endsWith('.js') && !file.includes(`${join('dist', 'codemirror')}`) && readFileSync(file, 'utf8').includes('@codemirror/'));
	assert.deepEqual(outside, []);
});

test('the code of the package outside codemirror/ compiles without the DOM library', () => {
	execFileSync(process.execPath, [join(repositoryDir, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(repositoryDir, 'tsconfig.nodom.json')], { stdio: 'inherit' });
});
