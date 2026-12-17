import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AstBuildError, createDocument, utils, type AstNode, type Statement } from '../../../dialects/mysql/src/index.ts';
import { assertSameAst, ast, statementData } from './helpers.ts';

type ChildTypes<T> = T extends unknown ? { [K in keyof T]-?: K extends 'cst' ? never : NodesIn<T[K]> }[keyof T] : never;
type NodesIn<V> = V extends readonly (infer Item)[] ? NodesIn<Item> : V extends { readonly kind: string; readonly start: number; readonly cst: unknown } ? V : never;

// A type-level test: the union holds every statement and every node type that a node of the union holds.
const isClosed: [Exclude<ChildTypes<AstNode>, AstNode>] extends [never] ? true : false = true;
const holdsStatements: [Statement] extends [AstNode] ? true : false = true;

test('the MySQL node union lists every node interface of the type files', () => {
	assert.ok(isClosed && holdsStatements);
	const typesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dialects', 'mysql', 'src', 'ast', 'types');
	const members = new Set([...readFileSync(join(typesDir, 'nodes.ts'), 'utf8').matchAll(/^\t\| (\w+);?$/gm)].map((match) => match[1]));
	const declared: string[] = [];
	for (const file of readdirSync(typesDir).filter((name) => name.endsWith('.ts') && name !== 'nodes.ts')) {
		const source = readFileSync(join(typesDir, file), 'utf8');
		for (const match of source.matchAll(/^export interface (\w+) extends [^{]*\{/gm)) declared.push(match[1]);
		for (const match of source.matchAll(/^export type \{ ([^}]+) \};$/gm)) declared.push(...match[1].split(', ').filter((name) => name !== 'ReferentialAction'));
	}
	assert.ok(declared.length > 120, `${declared.length} node interfaces`);
	assert.deepEqual(
		declared.filter((name) => !members.has(name)),
		[],
	);
	assert.equal(members.size, declared.length);
});

test('keyword case, white space, comments and version comments for the version do not change the AST', () => {
	assertSameAst(['SELECT a FROM t WHERE b IS NOT NULL', 'select a from t where b is not null', 'SeLeCt  a\n FROM\tt /* c */ WHERE b -- d\n IS NOT NULL', 'SELECT a FROM t /*!80000 WHERE b IS NOT NULL */']);
	assert.deepEqual(statementData('SELECT a /*!99999 FROM t */'), statementData('SELECT a'));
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

test('the document builds each AST once, with its options, and throws for errors and for an empty statement', () => {
	const document = createDocument("select 'a\\tb'; show tables; selec 1; ;", { sqlMode: 'NO_BACKSLASH_ESCAPES' });
	assert.equal(document.ast(0), document.ast(document.statements[0]));
	assert.deepEqual(statementData("select 'a\\tb'", { sqlMode: 'NO_BACKSLASH_ESCAPES' }), statementData("select 'a\\\\tb'"));
	assert.equal(document.ast(1).kind, 'show');
	assert.throws(() => document.ast(2), AstBuildError);
	assert.throws(() => document.ast(3), AstBuildError);
	document.update('select 1');
	assert.equal(document.ast(0).kind, 'select');
});

test('every node of the AST links to its CST element', () => {
	const sources = [
		'ALTER USER u DEFAULT ROLE r1, r2',
		"ALTER USER USER() IDENTIFIED BY 'x'",
		'RENAME USER a TO b, c TO d',
		'SET DEFAULT ROLE ALL TO u',
		"CREATE PROCEDURE p(a INT) BEGIN DECLARE x INT; SELECT a INTO x; END",
		'SHOW GRANTS FOR u USING r',
	];
	for (const sql of sources) {
		utils.ast.walk(ast(sql), {
			enter(node) {
				assert.equal(typeof node.cst?.type, 'string', `${node.kind} of ${sql} has no CST element`);
			},
		});
	}
});
