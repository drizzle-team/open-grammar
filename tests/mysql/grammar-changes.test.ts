import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables } from '../../generator/main.ts';
import { defineGrammar } from '../../generator/rules.ts';
import { grammar as mysql } from '../../dialects/mysql/grammar/index.ts';
import { parseKinds } from '../kit/parse-kinds.ts';
import * as archive from './fixtures/archive.ts';

test('a change set adds a keyword that stays a name and an alias without AS', () => {
	const compiled = compileGrammar(defineGrammar({ base: mysql, changes: [archive] }));
	assert.deepEqual(
		compiled.grammar.keywords.map((item) => [item.name, item.token, item.category, item.isBareLabel]),
		[['archive', 'ARCHIVE', 'unreserved', true]],
	);
	const { tables } = buildTables(compiled.grammar);
	assert.match(parseKinds(tables, ['ARCHIVE', 'TABLE', 'IDENT']) ?? '', /archive_statement\(ARCHIVE TABLE qualified_name/);
	assert.notEqual(parseKinds(tables, ['SELECT', 'ARCHIVE', 'FROM', 'IDENT']), null);
	assert.notEqual(parseKinds(tables, ['SELECT', 'IDENT', 'ARCHIVE', 'FROM', 'IDENT']), null);
});
