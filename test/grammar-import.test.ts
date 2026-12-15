import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { importedDir, importGrammar, readUpstream, repositoryDir } from '../generator/import.ts';

test('the committed imported files are the files that the import writes, so nobody edited them by hand', () => {
	const { gramText, kwlistText } = readUpstream();
	const files = importGrammar(gramText, kwlistText);
	for (const [path, text] of files) {
		assert.ok(readFileSync(join(repositoryDir, path), 'utf8') === text, `${path} differs from the import. Run npm run grammar:import, and put your own changes into grammar/changes/.`);
	}
	const committed = readdirSync(join(repositoryDir, importedDir)).map((name) => `${importedDir}/${name}`);
	assert.deepEqual(committed.filter((path) => !files.has(path)), [], `${importedDir} holds files that the import does not write.`);
});

test('the build reads only the TypeScript rules: it works in a copy without upstream/ and writes the committed files', () => {
	const dir = mkdtempSync(join(tmpdir(), 'pg-parser-no-upstream-'));
	try {
		for (const path of ['package.json', 'generator', 'grammar', 'src/core']) cpSync(join(repositoryDir, path), join(dir, path), { recursive: true });
		assert.ok(!existsSync(join(dir, 'upstream')));
		execFileSync(process.execPath, [join(dir, 'generator', 'main.ts')], { cwd: dir, stdio: 'pipe' });
		const query = ['--grammar', 'grammar/dialects/query.ts', '--output', 'src/postgres/query/generated', '--reference', 'docs/grammar/query.md'];
		execFileSync(process.execPath, [join(dir, 'generator', 'main.ts'), ...query], { cwd: dir, stdio: 'pipe' });
		const outputs = ['src/postgres/generated/tables.ts', 'src/postgres/generated/keywords.ts', 'docs/grammar/postgres.md', 'src/postgres/query/generated/tables.ts', 'docs/grammar/query.md'];
		for (const path of outputs) {
			assert.ok(readFileSync(join(dir, path), 'utf8') === readFileSync(join(repositoryDir, path), 'utf8'), `${path} differs. Run npm run generate.`);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
