import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildAst } from '../../../dialects/postgres/src/ast/index.ts';
import type { Statement } from '../../../dialects/postgres/src/ast/types/statement.ts';
import { parse } from '../../../dialects/postgres/src/dialect.ts';
import { AstBuildError, utils, type AstNode, type ColumnReference, type FunctionCall } from '../../../dialects/postgres/src/index.ts';
import { corpusPath, readJson, type CorpusEntry, type OracleEntry } from '../../postgres/conformance/report.ts';

const { walk, find, findAll, some, nodeAt, childrenOf } = utils.ast;

function astOf(sql: string): Statement {
	const result = parse(sql);
	assert.deepEqual(result.errors, [], sql);
	return buildAst(sql, result.statements[0]);
}

function textOf(sql: string, node: { readonly start: number; readonly end: number }): string {
	return sql.slice(node.start, node.end);
}

/** The node types in the enumerable fields of a type, without the hidden `cst` link. */
type ChildTypes<T> = T extends unknown ? { [K in keyof T]-?: K extends 'cst' ? never : NodesIn<T[K]> }[keyof T] : never;
type NodesIn<V> = V extends readonly (infer Item)[] ? NodesIn<Item> : V extends { readonly kind: string; readonly start: number; readonly cst: unknown } ? V : never;

// A type-level test: the union holds every statement and every node type that a node of the union holds.
// So the union is closed, and a node type that is reachable from a statement cannot be missing.
const isClosed: [Exclude<ChildTypes<AstNode>, AstNode>] extends [never] ? true : false = true;
const holdsStatements: [Statement] extends [AstNode] ? true : false = true;

test('the node union lists every node interface of the type files', () => {
	assert.ok(isClosed && holdsStatements);
	const typesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dialects', 'postgres', 'src', 'ast', 'types');
	const union = readFileSync(join(typesDir, 'nodes.ts'), 'utf8');
	const members = new Set([...union.matchAll(/^\t\| (\w+);?$/gm)].map((match) => match[1]));
	const nodeInterfaces = /^export interface (\w+)\b[^{]*\{[^}]*?readonly kind: '/gm;
	const sharedDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'shared', 'ast');
	const sharedNodes = new Set(readdirSync(sharedDir).flatMap((file) => [...readFileSync(join(sharedDir, file), 'utf8').matchAll(nodeInterfaces)].map((match) => match[1])));
	const declared: string[] = [];
	for (const file of readdirSync(typesDir).filter((name) => name.endsWith('.ts') && name !== 'nodes.ts')) {
		const source = readFileSync(join(typesDir, file), 'utf8');
		for (const match of source.matchAll(/^export interface (\w+) extends NodeBase\b[^{]*\{[^}]*?readonly kind: '/gm)) declared.push(match[1]);
		for (const match of source.matchAll(/^export interface (\w+) extends (\w+)/gm)) if (sharedNodes.has(match[2])) declared.push(match[1]);
		for (const match of source.matchAll(/^export type \{ ([^}]+) \};$/gm)) declared.push(...match[1].split(', ').filter((name) => sharedNodes.has(name)));
	}
	assert.ok(declared.length > 400, `${declared.length} node interfaces`);
	assert.deepEqual(
		declared.filter((name) => !members.has(name)),
		[],
	);
	assert.equal(members.size, declared.length);
});

test('a visitor function gets the node type of its kind, and enter and exit wrap it', () => {
	const sql = 'select a, f(b) from t';
	const events: string[] = [];
	walk(astOf(sql), {
		enter(node) {
			events.push(`enter ${node.kind}`);
		},
		columnReference(node, path) {
			const typed: ColumnReference = node;
			events.push(`column ${typed.name.join('.')} in ${path.parent?.kind}.${path.field}`);
		},
		functionCall: {
			enter(node) {
				const typed: FunctionCall = node;
				events.push(`call ${typed.name.join('.')}`);
			},
			exit(node) {
				events.push(`end call ${node.arguments.length}`);
			},
		},
		exit(node) {
			if (node.kind === 'select') events.push('exit select');
		},
	});
	assert.deepEqual(events, [
		'enter select',
		'enter target',
		'enter columnReference',
		'column a in target.expression',
		'enter target',
		'enter functionCall',
		'call f',
		'enter columnReference',
		'column b in functionCall.arguments',
		'end call 1',
		'enter relation',
		'exit select',
	]);
});

test('skip leaves out the children, and stop ends the walk', () => {
	const ast = astOf('select f(a), b, c from t');
	const seen: string[] = [];
	walk(ast, {
		functionCall: () => 'skip',
		columnReference(node) {
			seen.push(node.name[0]);
			if (node.name[0] === 'b') return 'stop';
			return undefined;
		},
	});
	assert.deepEqual(seen, ['b']);
});

test('the path gives the parent, the field, the index, the ancestors and the nearest ancestor of a kind', () => {
	const sql = 'select 1 from t where exists (select x from u where u.a in (1, 2))';
	const ast = astOf(sql);
	const paths: { text: string; field: string | null; index: number | null; ancestors: string; closest: string | undefined }[] = [];
	walk(ast, {
		integerLiteral(node, path) {
			paths.push({ text: textOf(sql, node), field: path.field, index: path.index, ancestors: path.ancestors.map((item) => item.kind).join('>'), closest: path.closest('select')?.kind });
		},
	});
	assert.deepEqual(paths, [
		{ text: '1', field: 'expression', index: null, ancestors: 'select>target', closest: 'select' },
		{ text: '1', field: 'values', index: 0, ancestors: 'select>exists>select>inList', closest: 'select' },
		{ text: '2', field: 'values', index: 1, ancestors: 'select>exists>select>inList', closest: 'select' },
	]);
	const deep = nodeAt(ast, sql.indexOf('2)'));
	assert.equal(deep?.path.closest('exists')?.kind, 'exists');
	assert.equal(deep?.path.closest('select'), (ast as { where: { query: AstNode } }).where.query);
	assert.equal(deep?.path.parentPath?.node.kind, 'inList');
});

test('the children keep source order where the fields differ, and lists of lists and lists with nulls work', () => {
	const sql = 'select a from t offset 2 limit 1';
	assert.deepEqual(
		childrenOf(astOf(sql)).map((node) => textOf(sql, node)),
		['a', 't', '2', '1'],
	);
	const rows = 'values (1, 2), (3, 4)';
	const indexes: string[] = [];
	walk(astOf(rows), {
		integerLiteral(node, path) {
			indexes.push(`${textOf(rows, node)}:${path.field}[${path.index}]`);
		},
	});
	assert.deepEqual(indexes, ['1:rows[0]', '2:rows[0]', '3:rows[1]', '4:rows[1]']);
	const operator = 'drop operator - (none, int)';
	assert.deepEqual(
		findAll(astOf(operator), 'typeName').map((node) => textOf(operator, node)),
		['int'],
	);
});

test('find, findAll, some and nodeAt', () => {
	const sql = 'select count(*), lower(b) from t join u on t.id = u.id where upper(b) > $1';
	const ast = astOf(sql);
	const calls = findAll(ast, 'functionCall');
	assert.deepEqual(
		calls.map((call) => call.name.join('.')),
		['count', 'lower', 'upper'],
	);
	assert.equal(find(ast, 'parameter')?.number, 1);
	assert.equal(find(ast, 'subquerySource'), null);
	assert.equal(
		some(ast, (node, path) => node.kind === 'columnReference' && path.closest('join') !== null),
		true,
	);
	assert.equal(
		some(ast, (node) => node.kind === 'insert'),
		false,
	);
	const at = nodeAt(ast, sql.indexOf('u.id'));
	assert.equal(at?.node.kind, 'columnReference');
	assert.deepEqual(
		at?.path.ancestors.map((node) => node.kind),
		['select', 'join', 'binaryExpression'],
	);
	assert.equal(nodeAt(ast, sql.length)?.node.kind, 'parameter');
	assert.equal(nodeAt(ast, sql.length + 1), null);
	assert.equal(findAll(ast, 'select')[0], ast);
});

test('nodes of a derived dialect are walked by their fields', () => {
	const custom = { kind: 'pipeline', start: 0, end: 20, steps: [{ kind: 'step', start: 10, end: 20, name: 'b' }, { kind: 'step', start: 0, end: 9, name: 'a' }], note: 'x' };
	const seen: string[] = [];
	walk(custom, {
		enter(node, path) {
			seen.push(`${node.kind}:${path.field}:${path.index}`);
		},
	});
	assert.deepEqual(seen, ['pipeline:null:null', 'step:steps:1', 'step:steps:0']);
	assert.equal(findAll(custom, 'step').length, 2);
});

test('the walk does not overflow on 10,000 UNION items and 10,000 operators', () => {
	const union = astOf(Array.from({ length: 10000 }, (_, index) => `select ${index}`).join(' union '));
	assert.equal(findAll(union, 'integerLiteral').length, 10000);
	let depth = 0;
	walk(union, {
		integerLiteral(node, path) {
			if (node.value === 0) depth = path.ancestors.length;
		},
	});
	assert.equal(depth, 10001);
	const chain = astOf(`select ${Array.from({ length: 10000 }, (_, index) => `a${index}`).join(' || ')}`);
	assert.equal(findAll(chain, 'columnReference').length, 10000);
	assert.equal(nodeAt(chain, 7)?.node.kind, 'columnReference');
});

test('walk and analyze accept the AST of every corpus statement that Postgres accepts', () => {
	const entries = readJson<CorpusEntry[]>(corpusPath);
	const oracle = readJson<OracleEntry[]>(corpusPath.replace('corpus.json', 'oracle.json'));
	let statements = 0;
	let references = 0;
	for (let index = 0; index < entries.length; index++) {
		if (!oracle[index]?.accepted) continue;
		const { sql } = entries[index];
		for (const statement of parse(sql).statements) {
			if (statement.errors.length > 0 || statement.end === statement.start) continue;
			let ast: Statement;
			try {
				ast = buildAst(sql, statement);
			} catch (error) {
				// The oracle runs the parser of Postgres only. The analysis that follows rejects a repeated clause, and so does the AST.
				if (error instanceof AstBuildError) continue;
				throw error;
			}
			statements++;
			const analysis = utils.names.analyze(ast);
			walk(ast, {
				enter(node) {
					switch (node.kind) {
						case 'columnReference':
						case 'allColumns':
						case 'assignmentTarget':
						case 'relation':
						case 'insert':
						case 'windowReference':
						case 'windowSpecification':
							references++;
							analysis.resolve(node as Parameters<typeof analysis.resolve>[0]);
							analysis.scopeOf(node)?.relations.forEach((relation) => relation.columns);
					}
				},
			});
			analysis.relations();
		}
	}
	assert.ok(statements > 50000, `${statements} statements`);
	assert.ok(references > 70000, `${references} references`);
});

test('writesOf gives nothing for a statement that only reads', () => {
	for (const sql of [
		'select 1',
		'values (1)',
		'table users',
		'(select 1) union select 2',
		'show search_path',
		"select e'\\' ; delete from t --'",
		'select "update", \'delete\' from "insert"',
		'with x as (select * from t) select * from x',
		'explain delete from t',
		'explain (analyze false) delete from t',
		'explain (analyze, verbose) select * from t',
	])
		assert.deepEqual(utils.ast.writesOf(astOf(sql)), [], sql);
});

test('writesOf gives the nodes that change rows, create a table or lock', () => {
	for (const [sql, expected] of [
		['with x as (delete from t returning *) select * from x', ['delete from t returning *']],
		['select * from (with x as (insert into t values (1) returning *) table x) s', ['insert into t values (1) returning *']],
		['select * into copy from t', ['into copy']],
		['select 1 union select a from t for update', ['for update']],
		['select (select a from t for share) from u', ['for share']],
		['with x as (update t set a = 1 returning a) delete from u', ['with x as (update t set a = 1 returning a) delete from u']],
		['explain analyze with x as (delete from t) select 1', ['delete from t']],
		['explain (analyze off, analyze) update t set a = 1', ['update t set a = 1']],
		['explain analyze create table c as select 1', ['create table c as select 1']],
		['set x = 1', ['set x = 1']],
		['begin', ['begin']],
		['copy t to stdout', ['copy t to stdout']],
		['do $$ begin end $$', ['do $$ begin end $$']],
	] as const)
		assert.deepEqual(utils.ast.writesOf(astOf(sql)).map((node) => textOf(sql, node)), expected, sql);
});
