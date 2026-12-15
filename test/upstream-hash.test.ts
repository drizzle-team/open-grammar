import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildKeywordsModule, keywordsOutputUrl } from '../generator/keywords.ts';
import { normalizeSource, readUpstreamFile, upstreamHash } from '../generator/upstream-hash.ts';
import { upstreamFiles as lexerFiles } from '../src/postgres/lexer.ts';
import { upstreamFiles as splitFiles } from '../src/postgres/split.ts';
import { upstreamFiles as filterFiles } from '../src/postgres/token-filter.ts';

const ports: [string, Record<string, string>][] = [
	['src/postgres/lexer.ts', lexerFiles],
	['src/postgres/token-filter.ts', filterFiles],
	['src/postgres/split.ts', splitFiles],
];

for (const [port, files] of ports) {
	for (const [name, recorded] of Object.entries(files)) {
		test(`${port} was ported from the current ${name}`, () => {
			assert.equal(recorded, upstreamHash(readUpstreamFile(name)), `${name} changed. Review ${port} against it, then record the new hash.`);
		});
	}
}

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
	assert.equal(readFileSync(keywordsOutputUrl, 'utf8'), buildKeywordsModule(readUpstreamFile('kwlist.h')));
});
