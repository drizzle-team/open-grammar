import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AstNode, Statement } from '../../../dialects/sqlite/src/index.ts';
import { assertSameAst, ast } from './helpers.ts';

type ChildTypes<T> = T extends unknown ? { [K in keyof T]-?: K extends 'cst' ? never : NodesIn<T[K]> }[keyof T] : never;
type NodesIn<V> = V extends readonly (infer Item)[] ? NodesIn<Item>
	: V extends { readonly kind: string; readonly start: number; readonly cst: unknown } ? V
	: never;

// A type-level test: the union holds every statement and every node type that a node of the union holds.
const isClosed: [Exclude<ChildTypes<AstNode>, AstNode>] extends [never] ? true : false = true;
const holdsStatements: [Statement] extends [AstNode] ? true : false = true;

test('the SQLite node union holds every statement and every child node', () => {
	assert.ok(isClosed && holdsStatements);
});

test('keyword case, white space and comments do not change the AST', () => {
	assertSameAst([
		'SELECT a FROM t WHERE b IS NOT NULL',
		'select a from t where b is not null',
		'SeLeCt  a\n FROM\tt /* c */ WHERE b -- d\n IS NOT NULL',
	]);
});

test('the JSON of an AST is pure data with positions and without the CST link', () => {
	const sql = 'select a, f(b) from t where c';
	const statement = ast(sql);
	const json = JSON.stringify(statement);
	assert.equal(json.includes('"cst"'), false);
	const parsed = JSON.parse(json) as { start: number; end: number; targets: { start: number }[] };
	assert.deepEqual([parsed.start, parsed.end, parsed.targets[1].start], [0, sql.length, 'select a, '.length]);
	assert.equal(statement.cst.type, 'node');
});
