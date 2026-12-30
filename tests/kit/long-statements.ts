import assert from 'node:assert/strict';

// The ASTs of these statements are too deep for `deepStrictEqual` and `JSON.stringify`, so the checks walk them in loops.

/** A node of the shared AST, read without the types of a dialect. */
interface AnyNode {
	readonly kind: string;
	readonly start: number;
	readonly [field: string]: unknown;
}

const count = 20_000;

function repeat(times: number, item: (index: number) => string, separator: string): string {
	return Array.from({ length: times }, (_, index) => item(index)).join(separator);
}

function targetOf(statement: AnyNode): AnyNode {
	return (statement.targets as { expression: AnyNode }[])[0].expression;
}

/** The number of nodes down a field while the node has the kind, and the node below them. */
function depthOf(node: AnyNode, kind: string, field: string): { readonly depth: number; readonly inner: AnyNode } {
	let depth = 0;
	let inner = node;
	for (; inner.kind === kind; inner = inner[field] as AnyNode) depth++;
	return { depth, inner };
}

/**
 * Fails when a long statement of the SQL that the dialects share does not build into the shared nodes: 100,000 rows of
 * INSERT, and chains of 20,000 joins, parentheses, AND items, operators and set operations. `ast` gives the AST of a text
 * with one statement.
 */
export function assertLongStatementsBuild(ast: (sql: string) => unknown): void {
	const insert = ast(
		`INSERT INTO t (a, b) VALUES ${repeat(100_000, (index) => `(${index}, 'name ${index}')`, ', ')}`,
	) as AnyNode;
	const rows = (insert.query as AnyNode).rows as AnyNode[][];
	assert.equal(rows.length, 100_000);
	assert.deepEqual(rows[99_999].map((item) => item.kind), ['integerLiteral', 'stringLiteral']);
	assert.equal(rows[99_999][0].value, 99_999);

	const select = ast(
		`SELECT * FROM t0 ${repeat(count, (index) => `JOIN t${index + 1} ON t${index}.a = t${index + 1}.a`, ' ')}`,
	) as AnyNode;
	let item = (select.from as AnyNode[])[0];
	let depth = 0;
	for (; item.kind === 'join'; item = item.left as AnyNode) {
		const right = item.right as AnyNode;
		assert.equal(right.kind === 'relation' && (right.name as string[])[0], `t${count - depth}`);
		depth++;
	}
	assert.equal(depth, count);
	assert.equal(item.kind === 'relation' && (item.name as string[])[0], 't0');

	const sql = `SELECT ${'('.repeat(count)}1${')'.repeat(count)}`;
	const parenthesized = targetOf(ast(sql) as AnyNode);
	assert.equal(parenthesized.kind, 'integerLiteral');
	assert.equal(parenthesized.start, sql.indexOf('1'));

	const and = targetOf(ast(`SELECT ${repeat(count, (index) => `a${index}`, ' AND ')}`) as AnyNode);
	assert.equal(and.kind === 'and' && (and.operands as unknown[]).length, count);

	const sum = depthOf(
		targetOf(ast(`SELECT ${repeat(count, (index) => String(index), ' + ')}`) as AnyNode),
		'binaryExpression',
		'left',
	);
	assert.equal(sum.depth, count - 1);
	assert.equal(sum.inner.kind, 'integerLiteral');

	const union = depthOf(
		ast(repeat(count, (index) => `SELECT ${index}`, ' UNION ALL ')) as AnyNode,
		'setOperation',
		'left',
	);
	assert.equal(union.depth, count - 1);
	assert.equal(union.inner.kind, 'select');
}
