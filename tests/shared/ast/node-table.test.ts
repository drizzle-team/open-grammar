import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dialects } from '../../../dialects/index.ts';
import { renderNodeTableModules } from '../../../generator/node-table.ts';
import type { NodeTable } from '../../../shared/ast/node-table.ts';
import { checkShape } from '../../kit/ast-audit.ts';

for (const { name } of dialects) {
	const sourceDir = new URL(`../../../dialects/${name}/src/`, import.meta.url);
	if (!existsSync(new URL('ast', sourceDir))) continue;
	test(`the committed tables of the ${name} node kinds equal a fresh build from the interfaces`, () => {
		for (const [file, text] of Object.entries(renderNodeTableModules(name))) assert.ok(text === readFileSync(new URL(`generated/${file}`, sourceDir), 'utf8'), 'Run npm run generate.');
	});
}

test('the shape check rejects a node that differs from the table', () => {
	const table: NodeTable = {
		item: {},
		root: {
			child: { kinds: ['item'], canBeNull: true },
			rows: { kinds: ['item'], listDepth: 2 },
			bounds: { values: ['number'], listDepth: 1, canItemBeNull: true },
			value: { values: ['string'], kinds: ['item'] },
			word: { words: ['a', 'b'] },
		},
	};
	const item = { kind: 'item', start: 0, end: 1 };
	const root = { kind: 'root', start: 0, end: 1, child: null, rows: [[item], []], bounds: [1, null], value: 'x', word: 'a' };
	const errorsOf = (changes: object): string[] => {
		const errors: string[] = [];
		checkShape({ ...root, ...changes }, table, null, 'root', errors);
		return errors;
	};
	assert.deepEqual(errorsOf({}), []);
	assert.deepEqual(errorsOf({ child: item, value: item }), []);
	assert.deepEqual(errorsOf({ child: root }), ['root.child (root): the kind root is not allowed']);
	assert.deepEqual(errorsOf({ rows: [item] }), ['root.rows (root): the value is no list in the list']);
	assert.deepEqual(errorsOf({ rows: [null] }), ['root.rows (root): null is not allowed in the list']);
	assert.deepEqual(errorsOf({ rows: null }), ['root.rows (root): null is not allowed']);
	assert.deepEqual(errorsOf({ bounds: ['1'] }), ['root.bounds (root): a string is not allowed in the list']);
	assert.deepEqual(errorsOf({ value: ['x'] }), ['root.value (root): a list is not allowed']);
	assert.deepEqual(errorsOf({ word: 'c' }), ['root.word (root): the word c is not allowed']);
	assert.deepEqual(errorsOf({ other: true }), ['root.other (root): the table has no such field']);
	const { child, ...rest } = root;
	const errors: string[] = [];
	checkShape(rest, table, null, 'root', errors);
	assert.deepEqual(errors, ['root.child (root): the field is missing']);
});
