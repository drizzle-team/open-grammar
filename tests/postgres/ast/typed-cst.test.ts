import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nodeAt } from '../../../dialects/postgres/src/ast/cst.ts';
import { tables } from '../../../dialects/postgres/src/generated/tables.ts';
import {
	childOf,
	createCstTransform,
	type CstNode,
	type CstNodes,
	findChild,
	hasToken,
	parse,
	utils,
} from '../../../dialects/postgres/src/index.ts';
import { tables as queryTables } from '../../../dialects/postgres/src/query/generated/tables.ts';
import { parse as parseQuery } from '../../../dialects/postgres/src/query/index.ts';
import { isProduction, matchProduction, readProductionTexts } from '../../../shared/ast/cst.ts';
import { assertCstTypesAreFresh, assertCstTypesMatch } from '../../kit/typed-cst.ts';

function findNode<Kind extends keyof CstNodes>(source: string, kind: Kind): CstNodes[Kind] {
	const node = utils.cst.find(parse(source).statements[0].cst, kind);
	assert.ok(node !== null, `The CST of "${source}" has no ${kind}.`);
	return node as CstNode as CstNodes[Kind];
}

test('the committed CST types equal a fresh build of the grammar definition', () => assertCstTypesAreFresh('postgres'));

test('the children of the nodes of the corpus have the generated types of their production', () => {
	const corpus = JSON.parse(readFileSync(new URL('../conformance/corpus.json', import.meta.url), 'utf8')) as {
		readonly sql: string;
	}[];
	assertCstTypesMatch('postgres', corpus.map(({ sql }) => parse(sql)), 2000);
});

test('the read helpers give the type of the child and reject a name that no child can have', () => {
	const column = findNode('CREATE TABLE t (a int NOT NULL)', 'columnDef');
	const typeName: CstNodes['Typename'] = childOf(column, 'Typename');
	const bounds: CstNodes['opt_array_bounds'] | null = findChild(typeName, 'opt_array_bounds');
	assert.equal(bounds?.kind, 'opt_array_bounds');
	const simple: CstNodes['SimpleTypename'] | CstNodes['Typename'] = nodeAt(typeName, 0);
	assert.equal(simple.kind, 'SimpleTypename');
	// @ts-expect-error A columnDef has no child a_expr.
	assert.equal(findChild(column, 'a_expr'), null);
	// @ts-expect-error A columnDef has no child token SELECT.
	assert.equal(hasToken(column, 'SELECT'), false);
	// @ts-expect-error The type of the child is the type of its rule.
	const wrong: CstNodes['ColId'] = childOf(column, 'Typename');
	assert.equal(wrong.kind, 'Typename');
	const untyped: CstNode = column;
	assert.equal(findChild(untyped, 'a_expr'), null);
});

test('a comparison with the production number gives the exact children', () => {
	const sum = findNode('SELECT a + b', 'a_expr');
	assert.equal(sum.production, 2055);
	if (sum.production !== 2055) return;
	const [left, operator, right]: readonly [CstNodes['a_expr'], { readonly kind: '+' }, CstNodes['a_expr']] =
		sum.children;
	assert.deepEqual([left.kind, operator.kind, right.kind], ['a_expr', '+', 'a_expr']);
	// @ts-expect-error The production has three children.
	assert.equal(sum.children[3], undefined);
});

test('the production text narrows a node of the full tables and of the query tables', () => {
	const source = 'SELECT a + b';
	const entries = [
		{ cst: parse(source).statements[0].cst, context: { source, productionTexts: readProductionTexts(tables) } },
		{ cst: parseQuery(source).cst, context: { source, productionTexts: readProductionTexts(queryTables) } },
	];
	for (const { cst, context } of entries) {
		const sum = utils.cst.find(cst, 'a_expr') as CstNode as CstNodes['a_expr'];
		assert.equal(isProduction(context, sum, 'a_expr - a_expr'), false);
		// @ts-expect-error The rule has no production with this text.
		assert.equal(isProduction(context, sum, 'a_expr plus a_expr'), false);
		assert.ok(isProduction(context, sum, 'a_expr + a_expr'));
		const right: CstNodes['a_expr'] = sum.children[2];
		assert.equal(source.slice(right.start, right.end), 'b');
		// @ts-expect-error The production has no child row.
		assert.equal(findChild(sum, 'row'), null);

		const { text, matched } = matchProduction(context, childOf(right, 'c_expr'));
		assert.equal(text, 'columnref');
		if (text !== 'columnref') continue;
		const column: CstNodes['columnref'] = matched.children[0];
		assert.equal(column.kind, 'columnref');
		// @ts-expect-error The production has no child case_expr.
		assert.equal(findChild(matched, 'case_expr'), null);
	}
});

test('a transform builds the results of its functions and accepts only a node that has a function', () => {
	const source = 'CREATE TABLE t (id int[], name text)';
	interface Results {
		columnDef: { name: string; type: string };
		ColId: string;
		Typename: string;
	}
	const transform = createCstTransform<CstNodes, Results>({
		columnDef: (node, transform) => ({
			name: transform(childOf(node, 'ColId')),
			type: transform(childOf(node, 'Typename')),
		}),
		ColId: (node) => source.slice(node.start, node.end),
		Typename: (node) => source.slice(node.start, node.end),
	});
	const columns = utils.cst.findAll(
		parse(source).statements[0].cst,
		'columnDef',
	) as CstNode[] as CstNodes['columnDef'][];
	assert.deepEqual(columns.map((column) => transform(column)), [{ name: 'id', type: 'int[]' }, {
		name: 'name',
		type: 'text',
	}]);
	// @ts-expect-error The transform has no function for ColQualList.
	assert.throws(() => transform(childOf(columns[0], 'ColQualList')), /no function for the rule ColQualList/);
});
