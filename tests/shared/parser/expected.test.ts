import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '../../../dialects/postgres/src/dialect.ts';
import { tables } from '../../../dialects/postgres/src/generated/tables.ts';
import { advanceStates, expectedTerminals, grammarOf, terminalOf } from '../../../shared/parser/index.ts';
import { completeSyntax, expectedAt } from '../postgres.ts';

function keywordsAt(text: string): readonly string[] {
	return completeSyntax(text, text.length).keywords;
}

test('the expected set equals one trial per terminal', () => {
	const grammar = grammarOf(tables);
	for (
		const kinds of [[], ['SELECT'], ['SELECT', 'ICONST', '+'], ['SELECT', 'IDENT', 'FROM', 'IDENT'], [
			'CREATE',
			'TABLE',
			'IDENT',
			'(',
		]]
	) {
		const states = [0];
		let depth = 1;
		for (const kind of kinds) depth = advanceStates(tables, states, depth, terminalOf(grammar, kind));
		const trials: number[] = [];
		for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
			if (advanceStates(tables, states.slice(0, depth), depth, terminal) >= 0) trials.push(terminal);
		}
		assert.deepEqual(expectedTerminals(tables, states, depth), trials, kinds.join(' '));
	}
});

test('after NOT in an expression the keywords are the ones that make NOT_LA', () => {
	assert.deepEqual(keywordsAt('SELECT a FROM t WHERE a NOT '), ['BETWEEN', 'ILIKE', 'IN', 'LIKE', 'SIMILAR']);
});

test('after WITH in a type the keyword is TIME', () => {
	assert.deepEqual(keywordsAt('SELECT 1::timestamp WITH '), ['TIME']);
});

test('after ALTER TABLE t the keywords are the ALTER TABLE subcommands', () => {
	const found = keywordsAt('ALTER TABLE t ');
	for (
		const keyword of [
			'ADD',
			'ALTER',
			'DROP',
			'RENAME',
			'OWNER',
			'SET',
			'RESET',
			'ENABLE',
			'DISABLE',
			'ATTACH',
			'DETACH',
			'VALIDATE',
		]
	) {
		assert.ok(found.includes(keyword), `${keyword} is missing`);
	}
	assert.ok(!found.includes('SELECT'));
	assert.ok(!found.includes('TABLE'));
});

test('at the statement start the keywords start statements, and no MODE token is among them', () => {
	const found = keywordsAt('');
	for (
		const keyword of [
			'SELECT',
			'INSERT',
			'UPDATE',
			'DELETE',
			'WITH',
			'CREATE',
			'ALTER',
			'DROP',
			'VALUES',
			'TABLE',
			'BEGIN',
			'COMMIT',
			'EXPLAIN',
		]
	) {
		assert.ok(found.includes(keyword), `${keyword} is missing`);
	}
	assert.ok(!found.some((keyword) => keyword.startsWith('MODE')));
	assert.ok(!found.includes('FROM'));
	assert.deepEqual(keywordsAt('SELECT 1; '), found);
});

test('keywords are written as in SQL, and a lookahead token is given as its keyword', () => {
	const found = keywordsAt('SELECT * FROM t ORDER BY a ');
	assert.ok(found.includes('NULLS'));
	assert.ok(!found.some((keyword) => keyword.endsWith('_LA') || keyword.endsWith('_P')));
	assert.ok(keywordsAt('').includes('ABORT'));
});

test('expectedAt gives the expected set of a syntax error', () => {
	const source = 'SELECT a, FROM t';
	const [error] = parse(source).errors;
	const expected = expectedAt(source, error.start);
	assert.ok(expected.includes('IDENT'));
	assert.ok(expected.includes('('));
	assert.ok(!expected.includes('FROM'));
	assert.ok(!expected.includes('$end'));
});

test('expectedAt decides a pending NOT or WITH from each candidate', () => {
	const afterNot = 'SELECT a FROM t WHERE a NOT ';
	assert.deepEqual(expectedAt(afterNot, afterNot.length), ['BETWEEN', 'ILIKE', 'IN_P', 'LIKE', 'SIMILAR']);
	const afterWith = 'SELECT 1::timestamp WITH ';
	assert.deepEqual(expectedAt(afterWith, afterWith.length), ['TIME']);
});

test('expectedAt leaves out the terminals that the lexer never produces', () => {
	const expected = expectedAt('', 0);
	assert.ok(expected.includes('SELECT'));
	assert.ok(!expected.some((kind) => kind.startsWith('MODE_') || kind.endsWith('_LA')));
	assert.ok(expectedAt('SELECT * FROM t ORDER BY a ', 27).includes('NULLS_P'));
});

test('expectedAt reads the statement at the offset', () => {
	const source = 'SELECT 1; SELECT * FROM t WHERE ';
	const expected = expectedAt(source, source.length);
	assert.ok(expected.includes('IDENT'));
	assert.ok(expected.includes('NOT'));
	assert.ok(expectedAt(source, 8).includes('$end'));
});
