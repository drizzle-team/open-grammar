import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	AstBuildError,
	AstNotImplementedError,
	buildAst,
	hasStatementBuilder,
	type Select,
} from '../../../dialects/postgres/src/ast/index.ts';
import { parse } from '../../../dialects/postgres/src/dialect.ts';
import { ast } from './helpers.ts';

test('a statement with a syntax error has no AST', () => {
	const sql = 'SELECT FROM WHERE';
	const statement = parse(sql).statements[0];
	assert.throws(() => buildAst(sql, statement), AstBuildError);
});

test('an empty statement has no AST', () => {
	const sql = ';';
	const statement = parse(sql).statements[0];
	assert.throws(() => buildAst(sql, statement), AstBuildError);
});

test('a statement kind without a builder throws AstNotImplementedError with its CST kind', (context) => {
	const samples: [string, string][] = [
		['CHECKPOINT', 'CheckPointStmt'],
		["LOAD 'x'", 'LoadStmt'],
		['DISCARD ALL', 'DiscardStmt'],
		['CREATE TABLE t (a int)', 'CreateStmt'],
		['GRANT SELECT ON t TO r', 'GrantStmt'],
		["CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'select 1'", 'CreateFunctionStmt'],
	];
	const sample = samples.find(([, kind]) => !hasStatementBuilder(kind));
	if (sample === undefined) {
		context.skip('Every sample statement kind has a builder.');
		return;
	}
	const [sql, kind] = sample;
	assert.throws(
		() => buildAst(sql, parse(sql).statements[0]),
		(error: unknown) => error instanceof AstNotImplementedError && error.cstKind === kind,
	);
});

test('every node has a hidden link to its CST node', () => {
	const statement = ast('SELECT a FROM t') as Select;
	assert.equal(statement.cst.type, 'node');
	assert.equal(Object.keys(statement).includes('cst'), false);
	const target = statement.targets[0];
	assert.equal(target.cst.type === 'node' && target.cst.kind, 'target_el');
});

test('offsets cover the source text of the node without the surrounding trivia', () => {
	const sql = 'SELECT  ( a + 1 ) * 2 AS x  FROM s.t';
	const statement = ast(sql) as Select;
	const product = statement.targets[0].expression;
	assert.equal(sql.slice(product.start, product.end), '( a + 1 ) * 2');
	assert.ok(product.kind === 'binaryExpression');
	assert.equal(sql.slice(product.left.start, product.left.end), 'a + 1');
	assert.equal(sql.slice(statement.from[0].start, statement.from[0].end), 's.t');
	assert.equal(sql.slice(statement.start, statement.end), 'SELECT  ( a + 1 ) * 2 AS x  FROM s.t');
});

test('a column reference before a subscript covers only the names', () => {
	const sql = 'SELECT t.a[1]';
	const expression = (ast(sql) as Select).targets[0].expression;
	assert.ok(expression.kind === 'indirection');
	assert.equal(sql.slice(expression.base.start, expression.base.end), 't.a');
	assert.equal(sql.slice(expression.start, expression.end), 't.a[1]');
});

test('an implied node has zero width at the end of the CST node that implies it', () => {
	const sql = 'SELECT x::char';
	const cast = (ast(sql) as Select).targets[0].expression;
	assert.ok(cast.kind === 'cast');
	const length = cast.type.modifiers[0];
	assert.equal(length.start, length.end);
	assert.equal(length.end, sql.length);
});

test('long chains of set operations and operators build without a stack overflow', () => {
	const union = `SELECT ${Array(10000).fill('1').join(' UNION ALL SELECT ')}`;
	assert.equal(ast(union).kind, 'setOperation');
	const concatenation = ast(`SELECT ${Array(10000).fill("'a'").join(' || ')}`) as Select;
	assert.equal(concatenation.targets[0].expression.kind, 'binaryExpression');
	const conjunction = ast(`SELECT ${Array(10000).fill('a').join(' AND ')}`) as Select;
	const and = conjunction.targets[0].expression;
	assert.ok(and.kind === 'and');
	assert.equal(and.operands.length, 10000);
});
