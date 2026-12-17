import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AstNode, Statement } from '../../../dialects/sqlite/src/index.ts';
import { assertSameAst, ast } from './helpers.ts';

type ChildTypes<T> = T extends unknown ? { [K in keyof T]-?: K extends 'cst' ? never : NodesIn<T[K]> }[keyof T] : never;
type NodesIn<V> = V extends readonly (infer Item)[] ? NodesIn<Item> : V extends { readonly kind: string; readonly start: number; readonly cst: unknown } ? V : never;

// A type-level test: the union holds every statement and every node type that a node of the union holds.
const isClosed: [Exclude<ChildTypes<AstNode>, AstNode>] extends [never] ? true : false = true;
const holdsStatements: [Statement] extends [AstNode] ? true : false = true;

test('the SQLite node union lists every node interface of the type files', () => {
	assert.ok(isClosed && holdsStatements);
	const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
	const typesDir = join(root, 'dialects', 'sqlite', 'src', 'ast', 'types');
	const sharedDir = join(root, 'shared', 'ast');
	const members = new Set([...readFileSync(join(typesDir, 'nodes.ts'), 'utf8').matchAll(/^\t\| (\w+);?$/gm)].map((match) => match[1]));
	const sharedNodes = new Set(readdirSync(sharedDir).flatMap((file) => [...readFileSync(join(sharedDir, file), 'utf8').matchAll(/^export interface (\w+)\b[^{]*\{[^}]*?readonly kind: '/gm)].map((match) => match[1])));
	const declared: string[] = [];
	for (const file of readdirSync(typesDir).filter((name) => name.endsWith('.ts') && name !== 'nodes.ts')) {
		const source = readFileSync(join(typesDir, file), 'utf8');
		const aliases = new Map([...source.matchAll(/\b(\w+) as (\w+),/g)].map((match) => [match[2], match[1]]));
		for (const match of source.matchAll(/^export interface (\w+) extends NodeBase\b[^{]*\{[^}]*?readonly kind: '/gm)) declared.push(match[1]);
		for (const match of source.matchAll(/^export interface (\w+) extends (\w+)/gm)) if (sharedNodes.has(aliases.get(match[2]) ?? match[2])) declared.push(match[1]);
		for (const match of source.matchAll(/^export type \{ ([^}]+) \};$/gm)) declared.push(...match[1].split(', ').filter((name) => sharedNodes.has(name)));
	}
	assert.ok(declared.length > 70, `${declared.length} node interfaces`);
	assert.deepEqual(
		declared.filter((name) => !members.has(name)),
		[],
	);
	assert.equal(members.size, declared.length);
});

test('keyword case, white space and comments do not change the AST', () => {
	assertSameAst(['SELECT a FROM t WHERE b IS NOT NULL', 'select a from t where b is not null', 'SeLeCt  a\n FROM\tt /* c */ WHERE b -- d\n IS NOT NULL']);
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
