import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readKeywords } from '../generator/keywords.ts';
import { normalizeSource, readUpstreamFile, sqliteUpstreamDir, upstreamDir, upstreamHash } from '../generator/upstream-hash.ts';
import { upstreamFiles as lexerFiles } from '../src/postgres/lexer.ts';
import { upstreamFiles as splitFiles } from '../src/postgres/split.ts';
import { upstreamFiles as filterFiles } from '../src/postgres/token-filter.ts';
import { keywords } from '../src/postgres/generated/keywords.ts';
import { upstreamFiles as sqliteCheckFiles } from '../src/sqlite/checks.ts';
import { keywordTokens, upstreamFiles as sqliteKeywordFiles } from '../src/sqlite/keywords.ts';
import { upstreamFiles as sqliteLexerFiles } from '../src/sqlite/lexer.ts';
import { upstreamFiles as sqliteSplitFiles } from '../src/sqlite/split.ts';

const ports: [string, Record<string, string>, URL][] = [
	['src/postgres/lexer.ts', lexerFiles, upstreamDir],
	['src/postgres/token-filter.ts', filterFiles, upstreamDir],
	['src/postgres/split.ts', splitFiles, upstreamDir],
	['src/sqlite/lexer.ts', sqliteLexerFiles, sqliteUpstreamDir],
	['src/sqlite/keywords.ts', sqliteKeywordFiles, sqliteUpstreamDir],
	['src/sqlite/split.ts', sqliteSplitFiles, sqliteUpstreamDir],
	['src/sqlite/checks.ts', sqliteCheckFiles, sqliteUpstreamDir],
];

for (const [port, files, dir] of ports) {
	for (const [name, recorded] of Object.entries(files)) {
		test(`${port} was ported from the current ${name}`, () => {
			assert.equal(recorded, upstreamHash(readUpstreamFile(name, dir)), `${name} changed. Review ${port} against it, then record the new hash.`);
		});
	}
}

test('the SQLite keyword list is the keyword table of mkkeywordhash.c for the default build', () => {
	const table = readUpstreamFile('mkkeywordhash.c', sqliteUpstreamDir);
	const rows = [...table.matchAll(/\{ "(\w+)",\s*"TK_(\w+)",\s*([A-Z|]+),/g)].filter((row) => row[3] !== 'ORDERSET');
	assert.deepEqual(
		[...keywordTokens],
		rows.map((row) => [row[1].toLowerCase(), row[2]]),
	);
});

test('the normalized text keeps C strings that contain comment starts', () => {
	const normalized = normalizeSource(readUpstreamFile('scan.l'));
	assert.ok(normalized.includes('strstr(yytext,"--")'));
	assert.ok(normalized.includes('yyerror("unterminated /* comment");'));
	assert.ok(!normalized.includes('LCOV_EXCL_START'));
});

test('normalizeSource removes whitespace and comments only', () => {
	assert.equal(normalizeSource('a /* x */ b // y\n c "/* s */" \'"\''), 'abc"/* s */"\'"\'');
});

test('the generated keyword list matches kwlist.h', () => {
	assert.deepEqual(keywords, readKeywords(readUpstreamFile('kwlist.h')));
});
