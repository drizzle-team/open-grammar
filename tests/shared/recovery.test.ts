import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cstText, parseWith, type CstElement, type CstNode, type Dialect, type ParseResult } from '../../shared/parser/index.ts';
import { postgresDialect } from '../../dialects/postgres/src/dialect.ts';
import { parse, tokenize } from '../../dialects/postgres/src/parse.ts';

const withoutRecovery: Dialect = { ...postgresDialect, recovery: undefined };

function rebuild(result: ParseResult): string {
	let text = '';
	for (const statement of result.statements) {
		text += cstText(result.source, statement.cst);
		if (statement.terminator !== undefined) text += cstText(result.source, statement.terminator);
	}
	for (const trivia of result.trailing) text += result.source.slice(trivia.start, trivia.end);
	return text;
}

function hasRepairMark(element: CstElement): boolean {
	if (element.type === 'token') return element.isMissing;
	if (element.kind === 'error' && element.production === -1) return true;
	return element.children.some(hasRepairMark);
}

function missingKinds(element: CstElement, found: string[] = []): string[] {
	if (element.type === 'token') {
		if (element.isMissing) found.push(element.kind);
	} else {
		for (const child of element.children) missingKinds(child, found);
	}
	return found;
}

function deletedTexts(source: string, element: CstElement, found: string[] = []): string[] {
	if (element.type === 'node') {
		if (element.kind === 'error' && element.production === -1) found.push(cstText(source, element).trim());
		else for (const child of element.children) deletedTexts(source, child, found);
	}
	return found;
}

/** Offsets in tree order never go back. */
function assertOrdered(element: CstElement, state = { offset: 0 }): void {
	if (element.type === 'token') {
		for (const trivia of element.leading) {
			assert.ok(trivia.start >= state.offset, 'trivia goes back');
			state.offset = trivia.end;
		}
		assert.ok(element.start >= state.offset, `token ${element.kind} at ${element.start} goes back before ${state.offset}`);
		state.offset = element.end;
		return;
	}
	for (const child of element.children) {
		if (child.type === 'token' ? !child.isMissing : child.start !== child.end) {
			assert.ok(child.start >= element.start && child.end <= element.end, `${child.kind} [${child.start}, ${child.end}] lies outside ${element.kind} [${element.start}, ${element.end}]`);
		}
		assertOrdered(child, state);
	}
}

function checkedParse(source: string): ParseResult {
	const result = parse(source);
	assert.equal(rebuild(result), source);
	for (const statement of result.statements) assertOrdered(statement.cst);
	return result;
}

test('a missing identifier after a comma is inserted', () => {
	const source = 'SELECT a, FROM t';
	const [statement] = checkedParse(source).statements;
	assert.equal(statement.hasRepair, true);
	assert.equal(statement.cst.kind, 'parse_toplevel');
	assert.deepEqual(missingKinds(statement.cst), ['IDENT']);
	assert.equal(statement.errors[0].message, 'syntax error at or near "FROM"');
	const missing = (function find(element: CstElement): CstElement | undefined {
		if (element.type === 'token') return element.isMissing ? element : undefined;
		for (const child of element.children) {
			const found = find(child);
			if (found !== undefined) return found;
		}
		return undefined;
	})(statement.cst);
	assert.equal(missing?.start, 9);
	assert.equal(missing?.end, 9);
});

test('a missing operand at the end of the input is inserted', () => {
	const [statement] = checkedParse('SELECT * FROM t WHERE').statements;
	assert.equal(statement.hasRepair, true);
	assert.deepEqual(missingKinds(statement.cst), ['IDENT']);
	assert.equal(statement.errors[0].message, 'syntax error at end of input');
});

test('an open parenthesis gets an operand and the closing parenthesis', () => {
	const [statement] = checkedParse('SELECT (1 + FROM t').statements;
	assert.equal(statement.hasRepair, true);
	assert.deepEqual(missingKinds(statement.cst), ['IDENT', ')']);
});

test('a missing closing parenthesis of a column list is inserted', () => {
	const [statement] = checkedParse('INSERT INTO t (a, b VALUES (1, 2)').statements;
	assert.equal(statement.hasRepair, true);
	assert.deepEqual(missingKinds(statement.cst), [')']);
	assert.equal(statement.errors[0].message, 'syntax error at or near "VALUES"');
});

test('a dot before FROM is valid SQL, because FROM is a column label there', () => {
	const [statement] = checkedParse('SELECT a. FROM t').statements;
	assert.equal(statement.hasRepair, false);
	assert.deepEqual(statement.errors, []);
});

test('a token that no insertion fixes is deleted and kept in an error node', () => {
	const source = ') SELECT 1';
	const [statement] = checkedParse(source).statements;
	assert.equal(statement.hasRepair, true);
	assert.deepEqual(deletedTexts(source, statement.cst), [')']);
	assert.equal(statement.cst.start, 0);
});

test('a deletion before an insertion stays inside the ranges of its ancestors', () => {
	const source = 'SELECT * FROM point_tbl WHERE  IS NULL';
	const [statement] = checkedParse(source).statements;
	assert.equal(statement.hasRepair, true);
	assert.deepEqual(deletedTexts(source, statement.cst), ['NULL']);
});

test('a statement can get several repairs', () => {
	const source = 'SELECT a, FROM t WHERE';
	const [statement] = checkedParse(source).statements;
	assert.equal(statement.hasRepair, true);
	assert.deepEqual(missingKinds(statement.cst), ['IDENT', 'IDENT']);
	assert.equal(statement.errors.length, 1);
	assert.equal(statement.errors[0].message, 'syntax error at or near "FROM"');
});

test('input without a repair gives an error root, and the next statement parses', () => {
	const source = 'CREATE TABLE ( ;;; ) )) foo bar baz qux';
	const result = checkedParse(source);
	assert.equal(result.statements[0].cst.kind, 'error');
	assert.equal(result.errors[0].message, 'syntax error at or near "("');
});

test('a dialect without recovery costs keeps the error root', () => {
	const result = parseWith(withoutRecovery, 'SELECT a, FROM t');
	assert.equal(result.statements[0].cst.kind, 'error');
	assert.equal(result.statements[0].hasRepair, false);
});

/** A small seeded generator, so that the broken statements are the same in every run. */
function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

function brokenStatements(count: number): string[] {
	const corpus = JSON.parse(readFileSync(new URL('../postgres/conformance/corpus.json', import.meta.url), 'utf8')) as { sql: string }[];
	const random = seededRandom(20261215);
	const result: string[] = [];
	while (result.length < count) {
		const sql = corpus[Math.floor(random() * corpus.length)].sql;
		const tokens = tokenize(sql).tokens.filter((token) => !token.isTrivia);
		if (tokens.length < 3) continue;
		const removed = tokens[Math.floor(random() * tokens.length)];
		result.push(sql.slice(0, removed.start) + sql.slice(removed.end));
	}
	return result;
}

test('2,000 broken corpus statements rebuild their text, keep the first error and mark the repair', (context) => {
	const sources = brokenStatements(2000);
	let repaired = 0;
	let errorRoots = 0;
	let broken = 0;
	const times: number[] = [];
	for (const source of sources) {
		const started = performance.now();
		const result = parse(source);
		times.push(performance.now() - started);
		assert.equal(rebuild(result), source, `The CST does not give back the source: ${JSON.stringify(source)}`);
		assert.deepEqual(result.errors, parseWith(withoutRecovery, source).errors, `The first error changed: ${JSON.stringify(source)}`);
		for (const statement of result.statements) {
			try {
				assertOrdered(statement.cst);
			} catch (error) {
				throw new Error(`${(error as Error).message}: ${JSON.stringify(source)}`);
			}
			assert.ok(statement.errors.length <= 1);
			const hasSyntaxError = statement.errors.some((error) => error.kind === 'syntax');
			if (statement.hasRepair) {
				assert.equal(statement.errors.length, 1, `A repair without an error: ${JSON.stringify(source)}`);
				assert.ok(hasRepairMark(statement.cst), `A repair without a mark in the CST: ${JSON.stringify(source)}`);
			}
			if (!hasSyntaxError) continue;
			broken++;
			if (statement.cst.kind === 'error') {
				errorRoots++;
			} else {
				assert.equal(statement.hasRepair, true, `A repaired statement without hasRepair: ${JSON.stringify(source)}`);
				repaired++;
			}
		}
	}
	times.sort((left, right) => left - right);
	const percentile = (fraction: number): string => times[Math.floor(times.length * fraction)].toFixed(3);
	context.diagnostic(`broken statements: ${broken}, repaired: ${repaired}, error roots: ${errorRoots}`);
	context.diagnostic(`parse time per input in ms: median ${percentile(0.5)}, p90 ${percentile(0.9)}, p99 ${percentile(0.99)}, max ${times[times.length - 1].toFixed(3)}`);
	assert.ok(repaired > broken * 0.8, `Only ${repaired} of ${broken} broken statements were repaired`);
});

test('grammar checks do not report errors from repaired nodes', () => {
	const seen: string[] = [];
	const dialect: Dialect = {
		...postgresDialect,
		checks: {
			target_el(node: CstNode, source: string) {
				seen.push(cstText(source, node).trim());
				return { kind: 'check', message: 'no target is allowed', code: '42601', start: node.start, end: node.end };
			},
		},
	};
	const result = parseWith(dialect, 'SELECT FROM WHERE, a');
	assert.equal(rebuild(result), 'SELECT FROM WHERE, a');
	assert.equal(result.errors.length, 1);
	assert.equal(result.errors[0].kind, 'syntax');
	assert.deepEqual(seen, []);
});
