import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildAst, type Select } from '../../../dialects/duckdb/src/ast/index.ts';
import { parse } from '../../../dialects/duckdb/src/index.ts';
import { type StructureCase, structurePath } from '../conformance/structure.ts';

type Group = string | readonly Group[];

/** A group with one member is that member, and the members of a group are sorted, so that only the grouping counts. */
function canonical(group: Group): string {
	if (typeof group === 'string') return group;
	const members = group.map(canonical).filter((member) => member !== '');
	if (members.length <= 1) return members[0] ?? '';
	return `(${members.sort().join(' ')})`;
}

/** The grouping of the names a to d in a tree of `json_serialize_sql` as structure.json writes it. */
function treeGrouping(text: string): Group {
	const stack: Group[][] = [[]];
	for (const match of text.matchAll(/[({[]|[)}\]]|\b[a-f]\b/g)) {
		const [token] = match;
		if ('({['.includes(token)) stack.push([]);
		else if (')}]'.includes(token)) {
			const done = stack.pop()!;
			stack[stack.length - 1].push(done);
		} else stack[stack.length - 1].push(token);
	}
	return stack[0];
}

/** The grouping of the names a to d in an AST: each node is a group of its children. */
function astGrouping(value: unknown): Group {
	if (Array.isArray(value)) return value.map(astGrouping);
	if (value === null || typeof value !== 'object') return '';
	const node = value as { kind?: string; name?: readonly string[] };
	if (node.kind === 'columnReference' && node.name !== undefined) return node.name.join('.');
	return Object.values(node).map(astGrouping);
}

test('the AST groups an arrow as DuckDB 2.0 does, also where the CST groups it as the legacy parser does', () => {
	const cases = (JSON.parse(readFileSync(structurePath, 'utf8')) as StructureCase[]).filter((item) =>
		/->(?!>)/.test(item.expression)
	);
	assert.ok(cases.length > 60);
	const wrong: string[] = [];
	for (const item of cases) {
		if (item.peg.startsWith('error')) continue;
		const sql = `SELECT ${item.expression}`;
		const [statement] = parse(sql).statements;
		const expression = (buildAst(sql, statement) as Select).targets[0].expression;
		if (canonical(astGrouping(expression)) !== canonical(treeGrouping(item.peg))) {
			wrong.push(`${item.expression}: ${canonical(astGrouping(expression))} and ${canonical(treeGrouping(item.peg))}`);
		}
	}
	assert.deepEqual(wrong, []);
});

test('an arrow before ->> is its left operand, as in DuckDB 2.0', () => {
	const sql = 'SELECT a -> b ->> c';
	const expression = (buildAst(sql, parse(sql).statements[0]) as Select).targets[0].expression;
	assert.equal(canonical(astGrouping(expression)), '((a b) c)');
	assert.equal(expression.kind === 'binaryExpression' && expression.operator[0], '->>');
});

test('a chain of arrows groups as DuckDB 2.0 groups it', () => {
	// The groupings come from json_serialize_sql of DuckDB 2.0.1.
	const cases: Record<string, string> = {
		'a -> b AND c -> d': '(a (b (c d)))',
		'a -> b ->> c AND d -> e': '(((a b) c) (d e))',
		'a -> b AND d -> e ->> f': '(a (b ((d e) f)))',
		'a -> b ->> c AND d -> e ->> f': '(((a b) c) ((d e) f))',
		'a = b -> c AND d -> e': '(a (b (c (d e))))',
		'a -> b -> c': '((a b) c)',
	};
	for (const [text, grouping] of Object.entries(cases)) {
		const sql = `SELECT ${text}`;
		const expression = (buildAst(sql, parse(sql).statements[0]) as Select).targets[0].expression;
		assert.equal(canonical(astGrouping(expression)), canonical(treeGrouping(grouping)), text);
	}
});
