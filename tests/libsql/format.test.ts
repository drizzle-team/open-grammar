import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatText } from '../../dialects/libsql/src/format.ts';
import { format, parse } from '../../dialects/libsql/src/index.ts';
import { acceptedTexts } from '../kit/dialect.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	assertLongStatementsFormat,
	standardComments,
} from '../kit/format.ts';
import { isSameSqliteAst } from '../sqlite/kit.ts';
import { libsqlStatements } from './ast/helpers.ts';
import { kit } from './kit.ts';

test('the format keeps the tokens of each new statement, a second run changes nothing, and a new keyword as a name stays a name', () => {
	for (const sql of libsqlStatements) {
		for (const options of [{}, { lineWidth: 20, keywordCase: 'upper' } as const]) {
			const once = formatText(sql, options, () => assert.fail(`The format kept the text of ${sql}`));
			assert.equal(format(once, options), once, sql);
			assert.deepEqual(parse(once).errors, [], once);
		}
	}
	assert.equal(
		format('create unique index if not exists main.i using a, b on t (b) where b > 0', { lineWidth: 30 }),
		'create unique index if not exists main.i\n  using a, b\n  on t (b)\n  where b > 0',
	);
	assert.equal(
		format("create function f language wasm as x'00'", { keywordCase: 'upper' }),
		"CREATE FUNCTION f LANGUAGE wasm AS x'00'",
	);
	assert.equal(
		format('select random() from function where readonly', { keywordCase: 'upper' }),
		'SELECT random()\nFROM function\nWHERE readonly',
	);
});

test('the format keeps the tokens and the AST of each accepted statement of the stored answers, also with comments', () => {
	assertFormatKeepsCorpus(kit, acceptedTexts(kit), { isSameAst: isSameSqliteAst });
	assertCommentsKept(kit, acceptedTexts(kit), { comments: standardComments, minimumChecked: 2 });
});

test('very deep statements and very long lists keep their text or are formatted, without an error', () => {
	assertLongStatementsFormat(kit, {});
});
