import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSameAst, ast, expressionData } from './helpers.ts';

test('keyword case and white space do not change the AST', () => {
	assertSameAst([
		'SELECT a FROM t WHERE b IS NOT NULL',
		'select A from T where B is not null',
		'SeLeCt  a\n FROM\tt /* c */ WHERE b IS NOT NULL -- d',
	]);
});

test('int, integer and int4 give the same type', () => {
	assertSameAst(['CAST(x AS int)', 'CAST(x AS integer)', 'CAST(x AS int4)'], expressionData);
	assertSameAst(['CAST(x AS boolean)', 'CAST(x AS bool)'], expressionData);
	assertSameAst(['CAST(x AS character varying(3))', 'CAST(x AS varchar(3))'], expressionData);
	assertSameAst(['CAST(x AS timestamp with time zone)', 'CAST(x AS timestamptz)'], expressionData);
});

test('every spelling of a cast gives the same node', () => {
	assertSameAst(['CAST(x AS text)', 'x::text', '(x)::text'], expressionData);
	assertSameAst(["CAST('2020-01-01' AS date)", "'2020-01-01'::date", "date '2020-01-01'"], expressionData);
});

test('redundant parentheses do not change the AST', () => {
	assertSameAst(['(a + b) * c', '((a + b)) * (c)'], expressionData);
	assertSameAst(['SELECT a FROM t WHERE (a = 1)', 'SELECT (a) FROM t WHERE ((a) = 1)']);
	assertSameAst(['SELECT 1 FROM t WHERE a IN (SELECT 1)', 'SELECT 1 FROM t WHERE a IN ((SELECT 1))']);
});

test('!= and <> give the same operator', () => {
	assertSameAst(['a != b', 'a <> b', 'a OPERATOR(<>) b'], expressionData);
});

test('noise words do not change the AST', () => {
	assertSameAst(['SELECT 1 FROM a LEFT OUTER JOIN b ON true', 'SELECT 1 FROM a LEFT JOIN b ON true']);
	assertSameAst(['a BETWEEN ASYMMETRIC 1 AND 2', 'a BETWEEN 1 AND 2'], expressionData);
	assertSameAst(['SELECT 1 UNION DISTINCT SELECT 2', 'SELECT 1 UNION SELECT 2']);
	assertSameAst(['a = SOME (b)', 'a = ANY (b)'], expressionData);
	assertSameAst(['a ISNULL', 'a IS NULL'], expressionData);
	assertSameAst(["'a'\n'b'", "'ab'"], expressionData);
});

test('the JSON of an AST is pure data with positions and without the CST link', () => {
	const statement = ast('SELECT a, f(b) FROM t WHERE c');
	const json = JSON.stringify(statement);
	assert.equal(json.includes('"cst"'), false);
	assert.equal(json.includes('"type":"node"'), false);
	const parsed = JSON.parse(json) as { start: number; end: number; targets: { start: number }[] };
	assert.equal(parsed.start, 0);
	assert.equal(parsed.end, 'SELECT a, f(b) FROM t WHERE c'.length);
	assert.equal(parsed.targets[1].start, 'SELECT a, '.length);
	assert.equal(statement.cst.type, 'node');
});
