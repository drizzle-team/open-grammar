import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { importedFile, importGrammar, readUpstream } from '../../dialects/postgres/import/import.ts';
import { skipBraces, skipComment, skipQuoted } from '../../generator/c-text.ts';
import { repositoryDir } from '../../generator/writer.ts';

test('the committed imported files are the files that the import writes, so nobody edited them by hand', () => {
	const { gramText, kwlistText, scanText } = readUpstream();
	const files = importGrammar(gramText, kwlistText, scanText);
	assert.ok(files.has(importedFile));
	for (const [path, text] of files) {
		assert.ok(
			readFileSync(join(repositoryDir, path), 'utf8') === text,
			`${path} differs from the import. Run bun run grammar:import, and put your own changes into dialects/postgres/grammar/.`,
		);
	}
});

/** The comments of gram.y from the comments above the first %token line to the end of the rules, without the comments in C actions. */
function grammarComments(source: string): string[] {
	let start = source.search(/^%token\b/m);
	while (source.slice(0, start).trimEnd().endsWith('*/')) start = source.slice(0, start).trimEnd().lastIndexOf('/*');
	const end = source.indexOf('\n%%', source.indexOf('\n%%\n') + 1);
	const comments: string[] = [];
	for (let index = start; index < end;) {
		const character = source[index];
		if (character === '{') index = skipBraces(source, index);
		else if (character === "'" || character === '"') index = skipQuoted(source, index);
		else if (source.startsWith('/*', index)) {
			const commentEnd = skipComment(source, index);
			comments.push(source.slice(index, commentEnd));
			index = commentEnd;
		} else index++;
	}
	return comments;
}

const withoutIndentation = (text: string): string =>
	text
		.split('\n')
		.map((line) => line.trim())
		.join('\n');

test('the imported file keeps every comment of the token part, the precedence part and the rules of gram.y, in their order', () => {
	// `optional` and `nothing` say what the marker /*EMPTY*/ of an empty alternative says.
	const comments = grammarComments(readUpstream().gramText).filter((comment) =>
		!/^\/\*\s*empty\s*\*\/$/i.test(comment)
	);
	const file = readFileSync(join(repositoryDir, importedFile), 'utf8');
	const text = withoutIndentation(file);
	let position = 0;
	for (const comment of comments) {
		const found = text.indexOf(withoutIndentation(comment), position);
		assert.ok(
			found >= 0,
			`The comment ${JSON.stringify(comment.slice(0, 80))} is missing after offset ${position} of ${importedFile}.`,
		);
		position = found + 1;
	}
	// The file has one block comment of its own: the doc comment of postgresGrammar.
	assert.equal(file.split('/*').length - 1, comments.length + 1);
	assert.ok(comments.length > 300, `Only ${comments.length} comments were found in gram.y.`);
});

test('the build reads only the TypeScript rules: it works in a copy without the upstream snapshots and writes the committed files', () => {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-no-upstream-'));
	try {
		const grammars = ['postgres', 'sqlite', 'libsql', 'mysql', 'duckdb'].map((dialect) =>
			`dialects/${dialect}/grammar`
		);
		for (const path of ['package.json', 'generator', 'shared/parser', ...grammars]) {
			cpSync(join(repositoryDir, path), join(dir, path), { recursive: true });
		}
		assert.ok(
			!existsSync(join(dir, 'dialects', 'postgres', 'upstream'))
				&& !existsSync(join(dir, 'dialects', 'sqlite', 'upstream')),
		);
		execFileSync(process.execPath, [
			join(dir, 'generator', 'main.ts'),
			'--grammar',
			'dialects/postgres/grammar/index.ts',
			'--output',
			'dialects/postgres/src/generated',
		], { cwd: dir, stdio: 'pipe' });
		const query = [
			'--grammar',
			'dialects/postgres/grammar/query.ts',
			'--output',
			'dialects/postgres/src/query/generated',
		];
		execFileSync(process.execPath, [join(dir, 'generator', 'main.ts'), ...query], { cwd: dir, stdio: 'pipe' });
		execFileSync(process.execPath, [
			join(dir, 'generator', 'main.ts'),
			'--grammar',
			'dialects/sqlite/grammar/index.ts',
			'--output',
			'dialects/sqlite/src/generated',
		], { cwd: dir, stdio: 'pipe' });
		execFileSync(process.execPath, [
			join(dir, 'generator', 'main.ts'),
			'--grammar',
			'dialects/libsql/grammar/index.ts',
			'--output',
			'dialects/libsql/src/generated',
		], { cwd: dir, stdio: 'pipe' });
		execFileSync(process.execPath, [
			join(dir, 'generator', 'main.ts'),
			'--grammar',
			'dialects/mysql/grammar/index.ts',
			'--output',
			'dialects/mysql/src/generated',
		], { cwd: dir, stdio: 'pipe' });
		execFileSync(process.execPath, [
			join(dir, 'generator', 'main.ts'),
			'--grammar',
			'dialects/duckdb/grammar/index.ts',
			'--output',
			'dialects/duckdb/src/generated',
		], { cwd: dir, stdio: 'pipe' });
		const outputs = [
			'dialects/postgres/src/generated/tables.ts',
			'dialects/postgres/src/generated/keywords.ts',
			'dialects/postgres/src/query/generated/tables.ts',
			'dialects/sqlite/src/generated/tables.ts',
			'dialects/libsql/src/generated/tables.ts',
			'dialects/mysql/src/generated/tables.ts',
			'dialects/duckdb/src/generated/tables.ts',
			'dialects/duckdb/src/generated/keywords.ts',
		];
		for (const path of outputs) {
			assert.ok(
				readFileSync(join(dir, path), 'utf8') === readFileSync(join(repositoryDir, path), 'utf8'),
				`${path} differs. Run bun run generate.`,
			);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
