import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables } from '../../generator/main.ts';
import { defineGrammar } from '../../generator/rules.ts';
import { grammar as sqlite } from '../../dialects/sqlite/grammar/index.ts';
import { parseKinds } from '../kit/parse-kinds.ts';
import * as archive from './fixtures/archive.ts';

test('a change set adds a keyword that stays a name', () => {
	const compiled = compileGrammar(defineGrammar({ base: sqlite, changes: [archive] }));
	assert.deepEqual(
		compiled.grammar.keywords.map((item) => [item.name, item.token, item.category, item.isBareLabel]),
		[['archive', 'ARCHIVE', 'unreserved', true]],
	);
	const { tables } = buildTables(compiled.grammar);
	assert.match(parseKinds(tables, ['ARCHIVE', 'TABLE', 'ID']) ?? '', /archive_statement\(ARCHIVE TABLE fullname/);
	assert.notEqual(parseKinds(tables, ['SELECT', 'ARCHIVE', 'FROM', 'ID']), null);
	assert.notEqual(parseKinds(tables, ['CREATE', 'TABLE', 'ARCHIVE', 'LP', 'ID', 'RP']), null);
});
