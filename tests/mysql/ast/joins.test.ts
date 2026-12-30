import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { FromItem, Select } from '../../../dialects/mysql/src/index.ts';
import { ast } from './helpers.ts';

interface JoinCase {
	readonly from: string;
	readonly printed: Readonly<Record<string, string>>;
}

/**
 * The grouping of a view print of the servers: the tables and the parentheses of the joins, without the conditions and
 * the join words. A derived table is its alias.
 */
function printedGrouping(printed: string): string {
	let text = printed.replace(/\(select [^()]*\) (`\w+`)/g, '$1');
	for (let start = text.indexOf(' on('); start >= 0; start = text.indexOf(' on(')) {
		let depth = 0;
		let end = start + 3;
		for (; end < text.length; end++) {
			if (text[end] === '(') depth++;
			else if (text[end] === ')' && --depth === 0) break;
		}
		text = text.slice(0, start) + text.slice(end + 1);
	}
	return text.replace(/\b(left |straight_)?join\b/g, ' ').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(
		/ \)/g,
		')',
	);
}

/** The grouping of a FROM item in the form of `printedGrouping`. The servers print a right join as a left join with its sides swapped. */
function astGrouping(item: FromItem): string {
	switch (item.kind) {
		case 'relation':
			return `\`${item.name[item.name.length - 1]}\``;
		case 'subquerySource':
			return `\`${item.alias?.name}\``;
		case 'join':
			return item.joinType === 'right'
				? `(${astGrouping(item.right)} ${astGrouping(item.left)})`
				: `(${astGrouping(item.left)} ${astGrouping(item.right)})`;
	}
	throw new Error(`No grouping for ${item.kind}.`);
}

test('the joins group as the three servers group them in the views of joins.json', () => {
	const cases = JSON.parse(readFileSync(new URL('../conformance/joins.json', import.meta.url), 'utf8')) as JoinCase[];
	assert.ok(cases.length >= 20);
	for (const joinCase of cases) {
		const prints = new Set(Object.values(joinCase.printed));
		assert.equal(prints.size, 1, `The versions print ${joinCase.from} in different ways.`);
		const statement = ast(`SELECT 1 FROM ${joinCase.from}`) as Select;
		// The servers print the items of a FROM list as inner joins of them, from the left.
		const grouping = statement.from.map(astGrouping).reduce((left, right) => `(${left} ${right})`);
		assert.equal(grouping, printedGrouping([...prints][0]), joinCase.from);
	}
});

test('a join without a condition joins the table on its left, and the condition of the regrouped join sees that table', () => {
	const statement = ast('SELECT 1 FROM a JOIN b JOIN c ON a.x = c.x') as Select;
	const join = statement.from[0];
	assert.equal(join.kind, 'join');
	if (join.kind !== 'join') return;
	assert.equal(astGrouping(join), '((`a` `b`) `c`)');
	assert.deepEqual([join.on?.kind, join.left.kind, join.right.kind], ['binaryExpression', 'join', 'relation']);
	assert.deepEqual([join.start, join.end], [14, 'SELECT 1 FROM a JOIN b JOIN c ON a.x = c.x'.length]);
	assert.deepEqual([join.left.start, join.left.end], [14, 'SELECT 1 FROM a JOIN b'.length]);
});
