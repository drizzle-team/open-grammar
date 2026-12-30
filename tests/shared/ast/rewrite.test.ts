import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as mysql from '../../../dialects/mysql/src/index.ts';
import {
	ast,
	type AstNode,
	nodeFrom,
	parse,
	parseAst,
	rewrite,
	utils,
} from '../../../dialects/postgres/src/query/index.ts';

function expressionOf(sql: string): AstNode {
	const { ast: node } = parseAst(sql, ast.expression);
	assert.ok(node !== null, sql);
	return node;
}

/** The tree without positions. */
const contentOf = (node: AstNode): unknown =>
	JSON.parse(JSON.stringify(node, (field, value) => (field === 'start' || field === 'end' ? undefined : value)));

function assertSameContent(node: AstNode, sql: string): void {
	assert.deepEqual(contentOf(node), contentOf(expressionOf(sql)));
}

test('rewrite without rules gives an equal copy, and each node of the copy keeps its cst', () => {
	const statement = parse(
		'with c as (values (1, a), (2, b)) select x.*, case when y in (1, 2) then f(z) end from c x order by 1',
	).ast!;
	const copy = rewrite(statement, {});
	assert.deepEqual(copy, statement);
	const originals = utils.ast.findAll(statement, 'integerLiteral');
	const copies = utils.ast.findAll(copy, 'integerLiteral');
	assert.equal(copies.length, 5);
	copies.forEach((node, index) => {
		assert.notEqual(node, originals[index]);
		assert.equal(node.cst, originals[index].cst);
	});
	assert.equal(Object.keys(copy).includes('cst'), false);
});

test('rewrite calls the rule of a node after the rules of its children, with the node before the rewrite', () => {
	const expression = expressionOf('a + (b + (c + d))');
	const before = contentOf(expression);
	const calls: string[] = [];
	const result = rewrite(expression, {
		columnReference: (node) => ({ ...node, name: ['t', ...node.name] }),
		binaryExpression: (node, original) => {
			calls.push(
				`${original.left.kind === 'columnReference' && original.left.name.join('.')} ${
					node.left.kind === 'columnReference' && node.left.name.join('.')
				}`,
			);
			return node;
		},
	});
	assertSameContent(result, 't.a + (t.b + (t.c + t.d))');
	assert.deepEqual(calls, ['c t.c', 'b t.b', 'a t.a']);
	assert.deepEqual(contentOf(expression), before);
});

test('rewrite reaches the nodes in a list of lists', () => {
	const statement = parse('values (1, a), (2, b)').ast!;
	const result = rewrite(statement, { columnReference: (node) => ({ ...node, name: ['t', ...node.name] }) });
	assert.deepEqual(utils.ast.findAll(result, 'columnReference').map((node) => node.name), [['t', 'a'], ['t', 'b']]);
});

test('a rule can give a child, a new node or a copy, and each result has a cst', () => {
	const expression = expressionOf("x::text = 'a'::text and y between 1 and 2");
	const result = rewrite(expression, {
		cast: (node) => node.expression,
		columnReference: (node) => ({ ...node, name: node.name.map((part) => part.toUpperCase()) }),
		and: (node) => ({
			...node,
			operands: node.operands.flatMap((operand) => (operand.kind === 'and' ? operand.operands : [operand])),
		}),
		between: (node) =>
			nodeFrom(node, 'and', {
				operands: [
					nodeFrom(node, 'binaryExpression', { operator: ['>='], left: node.expression, right: node.lower }),
					nodeFrom(node, 'binaryExpression', { operator: ['<='], left: node.expression, right: node.upper }),
				],
			}),
	});
	assertSameContent(result, `"X" = 'a' and "Y" >= 1 and "Y" <= 2`);
	utils.ast.walk(result, { enter: (node) => assert.ok(node.cst !== undefined, node.kind) });

	const between = utils.ast.find(expression, 'between')!;
	const added = utils.ast.findAll(result, 'binaryExpression')[1];
	assert.deepEqual(added.operator, ['>=']);
	assert.deepEqual([added.start, added.end], [between.start, between.end]);
	assert.equal(added.cst, between.cst);
	assert.equal(Object.keys(added).includes('cst'), false);
});

test('rewrite reads all fields of a node of a kind that the dialect does not have', () => {
	const inner = expressionOf('a');
	const unknownNode = { kind: 'madeByCaller', start: 0, end: 1, items: [[inner]] };
	const result = rewrite(unknownNode, { columnReference: (node) => ({ ...node, name: ['b'] }) });
	assert.deepEqual(result, { ...unknownNode, items: [[{ ...inner, name: ['b'] }]] });
});

test('each dialect exports rewrite and nodeFrom in utils.ast', () => {
	const statement = mysql.createDocument('select a from t').ast(0)!;
	const result = mysql.utils.ast.rewrite(statement, {
		columnReference: (node) => mysql.utils.ast.nodeFrom(node, 'integerLiteral', { value: 1 }),
	});
	assert.equal(mysql.utils.ast.find(result, 'integerLiteral')?.value, 1);
	assert.equal(mysql.utils.ast.find(result, 'columnReference'), null);
});
