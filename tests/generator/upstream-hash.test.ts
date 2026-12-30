import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { upstreamFiles as duckdbPegFiles } from '../../dialects/duckdb/grammar/index.ts';
import {
	upstreamFiles as duckdbImportFiles,
	upstreamRoot as duckdbUpstreamRoot,
} from '../../dialects/duckdb/import/import.ts';
import { upstreamFiles as duckdbCheckFiles } from '../../dialects/duckdb/src/checks/index.ts';
import { upstreamFiles as duckdbLexerFiles } from '../../dialects/duckdb/src/lexer.ts';
import { upstreamFiles as duckdbSplitFiles } from '../../dialects/duckdb/src/split.ts';
import { upstreamFiles as duckdbFilterFiles } from '../../dialects/duckdb/src/token-filter.ts';
import {
	upstreamDir as libsqlUpstreamDir,
	upstreamFiles as libsqlGrammarFiles,
} from '../../dialects/libsql/grammar/changes/libsql.ts';
import { libsqlKeywordTokens, upstreamFiles as libsqlKeywordFiles } from '../../dialects/libsql/src/keywords.ts';
import { upstreamDir } from '../../dialects/postgres/import/import.ts';
import { readKeywords } from '../../dialects/postgres/import/keywords.ts';
import { keywords } from '../../dialects/postgres/src/generated/keywords.ts';
import { upstreamFiles as lexerFiles } from '../../dialects/postgres/src/lexer.ts';
import { upstreamFiles as splitFiles } from '../../dialects/postgres/src/split.ts';
import { upstreamFiles as filterFiles } from '../../dialects/postgres/src/token-filter.ts';
import { sqliteUpstreamDir, sqliteVersion } from '../../dialects/sqlite/import/import.ts';
import { upstreamFiles as sqliteCheckFiles } from '../../dialects/sqlite/src/checks/index.ts';
import { keywordTokens, upstreamFiles as sqliteKeywordFiles } from '../../dialects/sqlite/src/keywords.ts';
import { upstreamFiles as sqliteLexerFiles } from '../../dialects/sqlite/src/lexer.ts';
import { upstreamFiles as sqliteSplitFiles } from '../../dialects/sqlite/src/split.ts';
import { normalizeSource, readUpstreamFile, upstreamHash } from '../../generator/upstream-hash.ts';
import { openDatabase } from '../sqlite/conformance/database.ts';

const ports: [string, Record<string, string>, URL][] = [
	['dialects/postgres/src/lexer.ts', lexerFiles, upstreamDir],
	['dialects/postgres/src/token-filter.ts', filterFiles, upstreamDir],
	['dialects/postgres/src/split.ts', splitFiles, upstreamDir],
	['dialects/sqlite/src/lexer.ts', sqliteLexerFiles, sqliteUpstreamDir],
	['dialects/sqlite/src/keywords.ts', sqliteKeywordFiles, sqliteUpstreamDir],
	['dialects/sqlite/src/split.ts', sqliteSplitFiles, sqliteUpstreamDir],
	['dialects/sqlite/src/checks/index.ts', sqliteCheckFiles, sqliteUpstreamDir],
	['dialects/libsql/grammar/changes/libsql.ts', libsqlGrammarFiles, libsqlUpstreamDir],
	['dialects/libsql/src/keywords.ts', libsqlKeywordFiles, libsqlUpstreamDir],
	['dialects/duckdb/import/import.ts', duckdbImportFiles, duckdbUpstreamRoot],
	['dialects/duckdb/src/lexer.ts', duckdbLexerFiles, duckdbUpstreamRoot],
	['dialects/duckdb/src/token-filter.ts', duckdbFilterFiles, duckdbUpstreamRoot],
	['dialects/duckdb/src/split.ts', duckdbSplitFiles, duckdbUpstreamRoot],
	['dialects/duckdb/src/checks/index.ts', duckdbCheckFiles, duckdbUpstreamRoot],
	['dialects/duckdb/grammar/index.ts', duckdbPegFiles, duckdbUpstreamRoot],
];

const duckdbChangesDir = new URL('../../dialects/duckdb/grammar/changes/', import.meta.url);
for (const name of readdirSync(duckdbChangesDir).filter((file) => file.endsWith('.ts')).sort()) {
	const module = (await import(new URL(name, duckdbChangesDir).href)) as { upstreamFiles: Record<string, string> };
	ports.push([`dialects/duckdb/grammar/changes/${name}`, module.upstreamFiles, duckdbUpstreamRoot]);
}

test('the list of the PEG grammar of DuckDB names each file of its snapshot', () => {
	const grammarDir = new URL('duckdb-v2.0.1/src/parser/peg/grammar/', duckdbUpstreamRoot);
	const files = ['keywords', 'statements'].flatMap((dir) =>
		readdirSync(new URL(`${dir}/`, grammarDir)).map((file) => `duckdb-v2.0.1/src/parser/peg/grammar/${dir}/${file}`)
	);
	assert.deepEqual(Object.keys(duckdbPegFiles).sort(), files.sort());
});

for (const [port, files, dir] of ports) {
	for (const [name, recorded] of Object.entries(files)) {
		test(`${port} was ported from the current ${name}`, () => {
			assert.equal(
				recorded,
				upstreamHash(readUpstreamFile(name, dir)),
				`${name} changed. Review ${port} against it, then record the new hash.`,
			);
		});
	}
}

/** The keywords of the keyword table of mkkeywordhash.c for the default build, in lower case, with their tokens. */
function keywordRows(dir: URL): [string, string][] {
	const table = readUpstreamFile('mkkeywordhash.c', dir);
	const rows = [...table.matchAll(/\{ "(\w+)",\s*"TK_(\w+)",\s*([A-Z|]+),/g)].filter((row) => row[3] !== 'ORDERSET');
	return rows.map((row) => [row[1].toLowerCase(), row[2]]);
}

test('the SQLite keyword list is the keyword table of mkkeywordhash.c for the default build', () => {
	assert.deepEqual([...keywordTokens], keywordRows(sqliteUpstreamDir));
});

test('the libSQL keyword list adds the keywords of the libSQL keyword table that SQLite does not have', () => {
	const added = keywordRows(libsqlUpstreamDir).filter(([name]) => !keywordTokens.has(name));
	assert.deepEqual(added.map(([name]) => name), ['function', 'language', 'random', 'readonly']);
	assert.deepEqual(
		[...libsqlKeywordTokens].filter(([name]) => !keywordTokens.has(name)),
		added,
	);
});

test('the normalized text keeps C strings that contain comment starts', () => {
	const normalized = normalizeSource(readUpstreamFile('scan.l', upstreamDir));
	assert.ok(normalized.includes('strstr(yytext,"--")'));
	assert.ok(normalized.includes('yyerror("unterminated /* comment");'));
	assert.ok(!normalized.includes('LCOV_EXCL_START'));
});

test('normalizeSource removes whitespace and comments only', () => {
	assert.equal(normalizeSource('a /* x */ b // y\n c "/* s */" \'"\''), 'abc"/* s */"\'"\'');
});

test('the generated keyword list matches kwlist.h', () => {
	assert.deepEqual(keywords, readKeywords(readUpstreamFile('kwlist.h', upstreamDir)));
});

test('the SQLite that the tests compare with has the version of the upstream SQLite files', () => {
	assert.equal(openDatabase().value('select sqlite_version()'), sqliteVersion);
	assert.ok(sqliteUpstreamDir.pathname.endsWith(`/dialects/sqlite/upstream/version-${sqliteVersion}/`));
});
