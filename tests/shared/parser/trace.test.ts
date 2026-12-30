import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse, postgresDialect } from '../../../dialects/postgres/src/dialect.ts';
import { queryDialect } from '../../../dialects/postgres/src/query/dialect.ts';
import { compileGrammar } from '../../../generator/compile.ts';
import { buildTables, loadDefinition } from '../../../generator/main.ts';
import { ParseRunner } from '../../../shared/parser/dialect-parser.ts';
import { grammarOf } from '../../../shared/parser/parser.ts';
import { deletedNode, placeDeletedNodes } from '../../../shared/parser/recovery.ts';
import { acceptAction, actionFor, gotoFor, nonterminalsWithGoto, type Tables } from '../../../shared/parser/tables.ts';
import {
	formatTrace,
	itemsInProgress,
	productionText,
	rulesInProgress,
	stackSymbols,
	stepText,
	trace,
	type TraceStackEntry,
	type TraceStep,
	type TraceToken,
} from '../../../shared/parser/trace.ts';
import type { CstElement, CstNode, CstToken } from '../../../shared/parser/types.ts';
import { createRandom } from '../../kit/random.ts';
import { buildMutants } from '../../postgres/conformance/mutate.ts';
import { type CorpusEntry, corpusPath, readJson } from '../../postgres/conformance/report.ts';

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const terminalTexts = new Map(postgresDialect.keywords.map((keyword) => [keyword.token, keyword.name.toUpperCase()]));
const tracePostgres = (source: string): TraceStep[] => trace(postgresDialect, source);
const formatPostgres = (steps: readonly TraceStep[]): string =>
	formatTrace(steps, postgresDialect.tables, undefined, terminalTexts);

type Shape = { kind: string; production: number; start: number; end: number; children: Shape[] } | {
	token: string;
	start: number;
	end: number;
	isMissing: boolean;
};

/** The parts of a CST that the parse decides. Trivia and token classes come from the lexer, and the trace does not hold them. */
function shapeOf(element: CstElement): Shape {
	if (element.type === 'token') {
		return { token: element.kind, start: element.start, end: element.end, isMissing: element.isMissing };
	}
	return {
		kind: element.kind,
		production: element.production,
		start: element.start,
		end: element.end,
		children: element.children.map(shapeOf),
	};
}

function cstToken(token: TraceToken): CstToken {
	return {
		type: 'token',
		kind: token.kind,
		tokenClass: 'identifier',
		start: token.start,
		end: token.end,
		leading: [],
		isMissing: token.isMissing,
	};
}

function rangeOf(children: readonly CstElement[], fallback: number): { start: number; end: number } {
	const counted = children.filter((child) => child.type === 'token' || child.start !== child.end);
	return counted.length === 0
		? { start: fallback, end: fallback }
		: { start: counted[0].start, end: counted[counted.length - 1].end };
}

/** Builds the CST of each statement from the steps alone, with the list rule of the parser. */
function replay(tables: Tables, steps: readonly TraceStep[]): CstNode[] {
	const { splicePositions } = grammarOf(tables);
	const roots: CstNode[] = [];
	let elements: CstElement[] = [];
	let deleted: CstNode[] = [];
	let statement = -1;
	const finish = (root: CstNode): void => {
		placeDeletedNodes(root, deleted);
		roots.push(root);
	};
	for (const step of steps) {
		if (step.statement !== statement) {
			statement = step.statement;
			elements = [];
			deleted = [];
		}
		switch (step.kind) {
			case 'shift':
				elements.push(cstToken(step.token));
				break;
			case 'reduce': {
				const parts = elements.splice(elements.length - step.childCount, step.childCount);
				const splice = splicePositions[step.production];
				const children = splice === 1
					? [...(parts[0] as CstNode).children, ...parts.slice(1)]
					: splice === 2
					? [...parts.slice(0, -1), ...(parts[parts.length - 1] as CstNode).children]
					: parts;
				elements.push({
					type: 'node',
					kind: step.rule,
					production: step.production,
					start: step.start,
					end: step.end,
					children,
				});
				break;
			}
			case 'repair':
				if (step.deleted.length > 0) deleted.push(deletedNode(step.deleted.map(cstToken)));
				break;
			case 'accept':
				finish(elements[elements.length - 1] as CstNode);
				break;
			case 'stop': {
				const children = [...elements, ...step.skipped.map(cstToken)];
				finish({ type: 'node', kind: 'error', production: -1, ...rangeOf(children, step.offset), children });
				break;
			}
			case 'error':
				break;
		}
	}
	return roots;
}

function sample(): string[] {
	const entries = readJson<CorpusEntry[]>(corpusPath);
	const random = createRandom(7);
	const picked = new Set<number>();
	while (picked.size < 2000) picked.add(Math.floor(random() * entries.length));
	const handWritten = [
		'select a from t where b > 1',
		'select a from from t; select (1',
		'select , , , , , , , , , from from from where where',
		'',
		';;',
		'select 1; -- a comment\n select 2 /* end */',
		'create table t (a int, b text default now(), primary key (a))',
		'select x from t where',
		'insert into t values (1, 2',
		'select (((((((((1',
		'select 1 2, 3 4, 5 6, 7 8, 9 10, 11 12, 13 14',
		'select a from t order by ,',
		'select a from t group by (,), (,)',
		' CURRENT  INTO SUBSELECT_TBL VALUES (2, 2, 2)',
	];
	return [
		...[...picked].map((index) => entries[index].sql),
		...buildMutants(500, 11).map((mutant) => mutant.sql),
		...handWritten,
	];
}

test('a replay of the trace steps gives the CST of the normal parse, for a corpus sample with broken statements', () => {
	let statementCount = 0;
	let errorCount = 0;
	let repairCount = 0;
	let stopCount = 0;
	for (const sql of sample()) {
		const steps = tracePostgres(sql);
		const expected = parse(sql).statements.map((statement) => shapeOf(statement.cst));
		assert.deepEqual(replay(postgresDialect.tables, steps).map(shapeOf), expected, sql);
		statementCount += expected.length;
		errorCount += new Set(steps.filter((step) => step.kind === 'error').map((step) => step.statement)).size;
		repairCount += steps.filter((step) => step.kind === 'repair').length;
		stopCount += steps.filter((step) => step.kind === 'stop').length;
	}
	assert.ok(statementCount >= 2500, `${statementCount} statements`);
	assert.ok(
		errorCount >= 300 && repairCount >= 300 && stopCount >= 1,
		`${errorCount} statements with errors, ${repairCount} repairs, ${stopCount} stops`,
	);
});

test('a trace with a dialect without recovery stops at the first error and gives the CST of its normal parse', () => {
	const runner = new ParseRunner(queryDialect);
	for (const sql of sample().slice(0, 600)) {
		const steps = trace(queryDialect, sql);
		assert.deepEqual(
			replay(queryDialect.tables, steps).map(shapeOf),
			runner.parse(sql).statements.map((statement) => shapeOf(statement.cst)),
			sql,
		);
		assert.equal(steps.filter((step) => step.kind === 'repair').length, 0);
	}
});

test('the steps name the tokens, the rules, the errors and the stack', () => {
	const steps = tracePostgres('select a from t where b > 1');
	const first = steps[0];
	assert.ok(first.kind === 'shift');
	assert.deepEqual(first.token, { kind: 'SELECT', text: 'select', start: 0, end: 6, isMissing: false });
	const targetElement = steps.find((step) => step.kind === 'reduce' && step.rule === 'target_el');
	assert.ok(targetElement?.kind === 'reduce');
	assert.deepEqual([
		targetElement.childCount,
		targetElement.start,
		targetElement.end,
		productionText(postgresDialect.tables, targetElement.production),
	], [1, 7, 8, 'target_el: a_expr']);
	assert.deepEqual(stackSymbols(targetElement.stack), ['SELECT', 'opt_all_clause', 'target_el']);
	assert.equal(steps[steps.length - 1].kind, 'accept');

	const broken = tracePostgres('select a from from t');
	const error = broken.find((step) => step.kind === 'error');
	assert.ok(error?.kind === 'error');
	assert.equal(error.token?.text, 'from');
	assert.ok(error.expected.includes('IDENT') && !error.expected.includes('FROM'));
	const repair = broken.find((step) => step.kind === 'repair');
	assert.ok(repair?.kind === 'repair');
	assert.deepEqual([repair.deleted.map((token) => token.start), repair.inserted], [[14], []]);
});

test('the text form explains the actions and shows the rules in progress', () => {
	const text = formatPostgres(tracePostgres('select a from t where b > 1'));
	assert.match(text, /^The parser keeps a stack/);
	assert.match(text, /\n {2}read SELECT "select" +in: simple_select: SELECT \. opt_all_clause/);
	assert.match(text, /\n {6}built target_el from 1 part: a_expr {2}\(alternative 3, text 7-8\)\n/);
	assert.match(text, /read WHERE "where" +in: where_clause: WHERE \. a_expr\n/);
	assert.match(text, /\n {2}accept: the statement is complete$/);
	assert.match(formatPostgres(tracePostgres('select 1 from')), /error at the end: the grammar expects /);
});

test('the text form shows a keyword as a person writes it, and the step data keeps the terminal name', () => {
	const steps = tracePostgres('abort; select a from from t');
	const text = formatPostgres(steps);
	assert.match(text, /read ABORT "abort"/);
	assert.match(text, /error at FROM "from": the grammar expects IDENT, ABORT, ABSENT, ABSOLUTE, /);
	assert.doesNotMatch(text, /ABORT_P|ABSOLUTE_P/);
	const error = steps.find((step) => step.kind === 'error');
	assert.ok(error?.kind === 'error' && error.expected.includes('ABORT_P'));
	const shift = steps.find((step) => step.kind === 'shift');
	assert.equal(shift?.kind === 'shift' && shift.token.kind, 'ABORT_P');
	assert.equal(stepText(shift as TraceStep, postgresDialect.tables, terminalTexts), 'read ABORT "abort"');
});

test('itemsInProgress gives the rules in progress as data, and rulesInProgress gives the same as text', () => {
	const tables = postgresDialect.tables;
	const steps = tracePostgres('select a from t where b > 1');
	for (const step of steps) {
		const items = itemsInProgress(tables, step.stack);
		assert.deepEqual(
			rulesInProgress(tables, step.stack),
			items.map((item) => productionText(tables, item.production, item.dot)),
		);
	}
	const where = steps.find((step) => step.kind === 'shift' && step.token.kind === 'WHERE') as TraceStep;
	assert.deepEqual(
		itemsInProgress(tables, where.stack).map((item) => productionText(tables, item.production, item.dot)),
		['where_clause: WHERE . a_expr'],
	);
});

/** A stack that reaches each state, from a walk over the shifts and gotos of the tables. */
function pathsToStates(tables: Tables): (TraceStackEntry | undefined)[] {
	const paths: (TraceStackEntry | undefined)[] = new Array(tables.stateCount);
	paths[0] = { state: 0, symbol: '', below: null };
	const pending = [0];
	while (pending.length > 0) {
		const state = pending.shift()!;
		const visit = (target: number, symbol: number): void => {
			if (paths[target] !== undefined) return;
			paths[target] = { state: target, symbol: tables.symbolNames[symbol], below: paths[state]! };
			pending.push(target);
		};
		for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
			const action = actionFor(tables, state, terminal);
			if (action === acceptAction) visit(tables.finalState, terminal);
			else if (action > 0) visit(action, terminal);
		}
		for (const nonterminal of nonterminalsWithGoto(tables, state)) {
			visit(gotoFor(tables, state, nonterminal), nonterminal);
		}
	}
	return paths;
}

test('the rules in progress are the kernel items of the state, for every state of the full and the query grammar', async () => {
	const automatonOf = async (file: string) => buildTables(compileGrammar(await loadDefinition(file)).grammar).automaton;
	for (
		const [tables, automaton] of [
			[postgresDialect.tables, await automatonOf('dialects/postgres/grammar/index.ts')],
			[queryDialect.tables, await automatonOf('dialects/postgres/grammar/query.ts')],
		] as const
	) {
		const paths = pathsToStates(tables);
		const cache = new Map<number, readonly string[]>();
		const mismatches: string[] = [];
		for (let state = 0; state < tables.stateCount; state++) {
			const path = paths[state];
			assert.ok(path !== undefined, `No path reaches state ${state}.`);
			const kernel = [...automaton.states[state].kernel].map((item) => {
				const rule = automaton.itemRules[item];
				return productionText(tables, rule, item - automaton.ruleItemStarts[rule]);
			});
			const items = rulesInProgress(tables, path, cache);
			if ([...items].sort().join('\n') !== kernel.sort().join('\n') && mismatches.length < 5) {
				mismatches.push(`state ${state}: ${items.join(' | ')} against ${kernel.join(' | ')}`);
			}
		}
		assert.deepEqual(mismatches, []);
	}
});

test('the trace stays out of the other entry points', () => {
	const importPattern = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g;
	const reach = (entry: string): string[] => {
		const reached = new Set<string>();
		const pending = [join(repositoryDir, entry)];
		while (pending.length > 0) {
			const file = pending.pop()!;
			if (reached.has(file)) continue;
			reached.add(file);
			for (const match of readFileSync(file, 'utf8').matchAll(importPattern)) {
				pending.push(join(dirname(file), match[1]));
			}
		}
		return [...reached].map((file) => relative(repositoryDir, file));
	};
	const isTraceFile = (file: string): boolean => file === 'shared/parser/trace.ts';
	for (
		const entry of [
			'shared/parser/index.ts',
			'dialects/postgres/src/index.ts',
			'dialects/postgres/src/query/index.ts',
			'dialects/sqlite/src/index.ts',
			'dialects/libsql/src/index.ts',
			'dialects/mysql/src/index.ts',
		]
	) {
		const reached = reach(entry);
		assert.ok(reached.includes('shared/parser/parser.ts'), entry);
		assert.deepEqual(reached.filter(isTraceFile), [], entry);
	}
});

test('the package exports the trace from its own entry point', async () => {
	const packageJson = JSON.parse(readFileSync(join(repositoryDir, 'package.json'), 'utf8')) as {
		exports: Record<string, { default: string; types: string }>;
	};
	assert.deepEqual(packageJson.exports['./trace'], {
		types: './dist/shared/parser/trace.d.ts',
		default: './dist/shared/parser/trace.js',
	});
	const entry = await import('../../../shared/parser/trace.ts');
	assert.deepEqual([
		typeof entry.trace,
		typeof entry.formatTrace,
		typeof entry.rulesInProgress,
		typeof entry.stackSymbols,
	], ['function', 'function', 'function', 'function']);
});

test('an esbuild bundle of the Postgres entry point holds no trace code', (context) => {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-trace-'));
	try {
		const inputsOf = (entry: string): string[] => {
			const metafile = join(dir, 'meta.json');
			execFileSync('npx', [
				'--yes',
				'esbuild',
				join(repositoryDir, entry),
				'--bundle',
				'--format=esm',
				`--metafile=${metafile}`,
				`--outfile=${join(dir, 'out.js')}`,
				'--log-level=error',
			], { cwd: dir, stdio: 'pipe' });
			return Object.keys((JSON.parse(readFileSync(metafile, 'utf8')) as { inputs: Record<string, unknown> }).inputs);
		};
		let postgresInputs: string[];
		try {
			postgresInputs = inputsOf('dialects/postgres/src/index.ts');
		} catch {
			context.skip('esbuild is not available through npx.');
			return;
		}
		assert.ok(postgresInputs.some((input) => input.endsWith('shared/parser/parser.ts')));
		assert.deepEqual(postgresInputs.filter((input) => input.endsWith('shared/parser/trace.ts')), []);
		assert.ok(inputsOf('shared/parser/trace.ts').some((input) => input.endsWith('shared/parser/trace.ts')));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
