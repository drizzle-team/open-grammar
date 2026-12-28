import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dialects } from '../../../dialects/index.ts';
import { renderChildFieldsModule } from '../../../generator/child-fields.ts';
import { defineNodes, type NodeFrom, type NodeSchema } from '../../../shared/ast/node-schema.ts';
import { checkShape } from '../../kit/ast-audit.ts';
import { nodeTableOf, type NodeTable } from '../../kit/node-schema.ts';

for (const { name } of dialects) {
	const sourceDir = new URL(`../../../dialects/${name}/src/`, import.meta.url);
	if (!existsSync(new URL('ast/schema.ts', sourceDir))) continue;
	test(`the committed child fields of the ${name} nodes equal a fresh build from the schema`, async () => {
		const { schema } = (await import(new URL('ast/schema.ts', sourceDir).href)) as { schema: NodeSchema };
		assert.ok(renderChildFieldsModule(name, schema) === readFileSync(new URL('generated/child-fields.ts', sourceDir), 'utf8'), 'Run npm run generate.');
	});
}

const schema = defineNodes({
	groups: { expression: ['not', 'slice'], groupingElement: ['expression', 'cube'] },
	nodes: {
		not: { operand: 'expression' },
		slice: { lower: 'expression?', bounds: 'number?[]' },
		cube: { rows: 'expression[][]', items: 'groupingElement[]?', side: ['left', 'right', null], origin: { words: ['none', null], or: 'not' }, events: { listOf: ['a', 'b'] }, name: 'qualifiedName?', value: { anyOf: ['not', 'string', 'number?'] } },
	},
});
type Cube = NodeFrom<'cube', typeof schema.nodes.cube, Nodes>;
interface Nodes {
	readonly not: NodeFrom<'not', typeof schema.nodes.not, Nodes>;
	readonly slice: NodeFrom<'slice', typeof schema.nodes.slice, Nodes>;
	readonly cube: Cube;
	readonly expression: Nodes['not' | 'slice'];
	readonly groupingElement: Nodes['expression' | 'cube'];
}

test('the table of a schema has the kinds of each group, the lists, the words and the nulls', () => {
	assert.deepEqual(nodeTableOf(schema), {
		not: { operand: { kinds: ['not', 'slice'] } },
		slice: { lower: { kinds: ['not', 'slice'], canBeNull: true }, bounds: { values: ['number'], listDepth: 1, canItemBeNull: true } },
		cube: {
			rows: { kinds: ['not', 'slice'], listDepth: 2 },
			items: { kinds: ['cube', 'not', 'slice'], listDepth: 1, canBeNull: true },
			side: { words: ['left', 'right'], canBeNull: true },
			origin: { kinds: ['not'], words: ['none'], canBeNull: true },
			events: { words: ['a', 'b'], listDepth: 1 },
			name: { values: ['string'], listDepth: 1, canBeNull: true },
			value: { kinds: ['not'], values: ['number', 'string'], canBeNull: true },
		},
	});
});

test('the compiler rejects an unknown name in a schema and a wrong value in a derived node', () => {
	// @ts-expect-error The group names a kind that does not exist.
	defineNodes({ groups: { expression: ['missing'] }, nodes: { not: { operand: 'expression' } } });
	// @ts-expect-error The field names a group that does not exist.
	defineNodes({ groups: { expression: ['not'] }, nodes: { not: { operand: 'expresion' } } });
	// @ts-expect-error The items of `rows` are lists of expressions.
	const rows: Cube['rows'] = ['text'];
	// @ts-expect-error `middle` is no word of `side`.
	const side: Cube['side'] = 'middle';
	assert.ok(rows && side);
});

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
