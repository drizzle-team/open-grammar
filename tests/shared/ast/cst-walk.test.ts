import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAst } from '../../../dialects/postgres/src/ast/index.ts';
import { parse } from '../../../dialects/postgres/src/dialect.ts';
import { utils } from '../../../dialects/postgres/src/index.ts';
import { type CstNode, cstText } from '../../../shared/parser/index.ts';

const { walk, find, findAll, some, nodeAt, tokensOf, commentsOf, textOf, cstOf } = utils.cst;

function rootOf(sql: string): CstNode {
	const result = parse(sql);
	assert.deepEqual(result.errors, [], sql);
	return result.statements[0].cst;
}

test('walk visits nodes and tokens in source order, with functions by rule name', () => {
	const sql = 'select a from t';
	const events: string[] = [];
	walk(rootOf(sql), {
		enter(element) {
			if (element.type === 'token') events.push(`token ${element.kind}`);
		},
		ColId: {
			enter(node, path) {
				events.push(`ColId ${textOf(sql, node)} in ${path.parent?.kind}`);
			},
			exit(node) {
				events.push(`end ${textOf(sql, node)}`);
			},
		},
	});
	assert.deepEqual(events, [
		'token SELECT',
		'ColId a in columnref',
		'token IDENT',
		'end a',
		'token FROM',
		'ColId t in qualified_name',
		'token IDENT',
		'end t',
	]);
});

test('skip leaves out the children, stop ends the walk, and the path finds ancestors', () => {
	const sql = 'select (select 1), 2';
	const root = rootOf(sql);
	const numbers: string[] = [];
	walk(root, {
		select_with_parens: () => 'skip',
		enter(element, path) {
			if (element.type === 'token' && element.kind === 'ICONST') {
				numbers.push(`${textOf(sql, element)}:${path.index}:${path.closest('target_list')?.kind}`);
				return 'stop';
			}
			return undefined;
		},
	});
	assert.deepEqual(numbers, ['2:0:target_list']);
	const at = nodeAt(root, sql.indexOf('1'));
	assert.equal(at?.node.type === 'token' && at.node.kind, 'ICONST');
	assert.equal(at?.path.ancestors[0], root);
	assert.ok(at?.path.ancestors.some((node) => node.kind === 'select_with_parens'));
});

test('find, findAll, some and tokensOf', () => {
	const sql = 'select a, b from t where c > 1';
	const root = rootOf(sql);
	assert.deepEqual(
		findAll(root, 'columnref').map((node) => textOf(sql, node)),
		['a', 'b', 'c'],
	);
	assert.equal(textOf(sql, find(root, 'where_clause') as CstNode), 'where c > 1');
	assert.equal(find(root, 'join_qual'), null);
	assert.equal(
		some(root, (element) => element.type === 'token' && element.kind === 'WHERE'),
		true,
	);
	assert.deepEqual(
		tokensOf(find(root, 'where_clause') as CstNode).map((token) => textOf(sql, token)),
		['where', 'c', '>', '1'],
	);
});

test('commentsOf gives the comments inside the node and directly before it', () => {
	const sql = 'select 1, -- first\n  /* second */ a /* inside */ + b -- after\n from t';
	const root = rootOf(sql);
	const sum = findAll(root, 'a_expr').find((node) => textOf(sql, node) === 'a /* inside */ + b') as CstNode;
	assert.deepEqual(
		commentsOf(sql, sum).map((comment) => `${comment.kind}:${comment.text}`),
		['line_comment:-- first', 'block_comment:/* second */', 'block_comment:/* inside */'],
	);
	assert.deepEqual(
		commentsOf(sql, find(root, 'from_clause') as CstNode).map((comment) => comment.text),
		['-- after'],
	);
});

test('textOf leaves out the trivia before the element, and cstOf gives the CST of an AST node', () => {
	const sql = 'select  /* x */ a + 1 from t';
	const result = parse(sql);
	const ast = buildAst(sql, result.statements[0]);
	const target = utils.ast.find(ast, 'binaryExpression');
	assert.ok(target !== null);
	const element = cstOf(target);
	assert.equal(textOf(sql, element), 'a + 1');
	assert.equal(cstText(sql, element), '  /* x */ a + 1');
});

test('the walk does not overflow on a VALUES list of 10,000 rows', () => {
	const sql = `values ${Array.from({ length: 10000 }, (_, index) => `(${index})`).join(', ')}`;
	const root = rootOf(sql);
	assert.equal(findAll(root, 'values_clause').length, 10000);
	assert.equal(tokensOf(root).filter((token) => token.kind === 'ICONST').length, 10000);
	assert.equal(nodeAt(root, sql.length - 2)?.node.type, 'token');
});
