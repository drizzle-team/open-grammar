import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grammar as mysql } from '../../dialects/mysql/grammar/index.ts';
import * as k from '../../dialects/mysql/grammar/keywords.ts';
import { alias_clause, name_list_in_parentheses, qualified_name } from '../../dialects/mysql/grammar/names.ts';
import {
	index_hint,
	limit_value,
	select_limit,
	table_ref,
	tablesample_clause,
} from '../../dialects/mysql/grammar/queries.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables } from '../../generator/main.ts';
import {
	addAlternatives,
	choice,
	defineGrammar,
	list,
	optional,
	removeAlternatives,
	replaceRule,
	sequence,
} from '../../generator/rules.ts';
import { parseKinds } from '../kit/parse-kinds.ts';
import * as archive from './fixtures/archive.ts';
import * as brackets from './fixtures/brackets.ts';

test('a change set adds a keyword that stays a name and an alias without AS', () => {
	const compiled = compileGrammar(defineGrammar({ base: mysql, changes: [archive] }));
	assert.deepEqual(
		compiled.grammar.keywords.map((item) => [item.name, item.token, item.category, item.isBareLabel]),
		[['archive', 'ARCHIVE', 'unreserved', true]],
	);
	const { tables } = buildTables(compiled.grammar);
	assert.match(
		parseKinds(tables, ['ARCHIVE', 'TABLE', 'IDENT']) ?? '',
		/archive_statement\(ARCHIVE TABLE qualified_name/,
	);
	assert.notEqual(parseKinds(tables, ['SELECT', 'ARCHIVE', 'FROM', 'IDENT']), null);
	assert.notEqual(parseKinds(tables, ['SELECT', 'IDENT', 'ARCHIVE', 'FROM', 'IDENT']), null);
});

test('a change quotes the inline parts of the base, and the inline parts of a replaced rule replace those of the base', () => {
	const changes = {
		limitWithoutOffset: replaceRule(select_limit, {
			expected: sequence(
				k.LIMIT,
				limit_value,
				optional(choice(sequence(',', limit_value), sequence(k.OFFSET, limit_value))),
			),
			replacement: sequence(k.LIMIT, limit_value, optional(choice(sequence(',', limit_value)))),
		}),
		tableWithoutHints: removeAlternatives(
			table_ref,
			sequence(
				qualified_name,
				optional(sequence(k.PARTITION, name_list_in_parentheses)),
				optional(alias_clause),
				optional(list(index_hint)),
				optional(tablesample_clause),
			),
		),
		tableWithAlias: addAlternatives(table_ref, sequence(qualified_name, optional(alias_clause))),
	};
	const { tables } = buildTables(compileGrammar(defineGrammar({ base: mysql, changes: [changes] })).grammar);
	assert.notEqual(parseKinds(tables, ['SELECT', 'NUM', 'FROM', 'IDENT', 'IDENT', 'LIMIT', 'NUM', ',', 'NUM']), null);
	assert.equal(parseKinds(tables, ['SELECT', 'NUM', 'FROM', 'IDENT', 'LIMIT', 'NUM', 'OFFSET', 'NUM']), null);
	assert.equal(parseKinds(tables, ['SELECT', 'NUM', 'FROM', 'IDENT', 'PARTITION', '(', 'IDENT', ')']), null);
});

test('a change set can use punctuation that the base does not use', () => {
	const { tables } = buildTables(compileGrammar(defineGrammar({ base: mysql, changes: [brackets] })).grammar);
	assert.match(
		parseKinds(tables, ['TRUNCATE', 'TABLE', 'IDENT', '[', 'IDENT', ']']) ?? '',
		/truncate_statement\(TRUNCATE truncate_statement_optional_TABLE\(TABLE\)/,
	);
	assert.notEqual(parseKinds(tables, ['TRUNCATE', 'IDENT']), null);
});
