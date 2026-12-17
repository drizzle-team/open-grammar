// Runs buildAst on every statement of the conformance corpus that Postgres accepts and reports the result.
// Usage: node dialects/postgres/tools/ast-coverage.ts [--kinds]
import { readFileSync } from 'node:fs';
import { rightSideOfRule } from '../../../shared/parser/tables.ts';
import { AstNotImplementedError, buildAst, hasStatementBuilder } from '../src/ast/index.ts';
import { tables } from '../src/generated/tables.ts';
import { parse } from '../src/parse.ts';
import type { CstNode, ParsedStatement } from '../../../shared/parser/types.ts';

interface OracleResult {
	readonly accepted: boolean;
}

const directory = new URL('../../../tests/postgres/conformance/', import.meta.url);

function readJson<T>(name: string): T {
	return JSON.parse(readFileSync(new URL(name, directory), 'utf8')) as T;
}

function acceptedStatements(): string[] {
	const statements: string[] = [];
	const corpus = readJson<{ sql: string }[]>('corpus.json');
	const oracle = readJson<OracleResult[]>('oracle.json');
	const extra = readJson<{ sql: string }[]>('extra.sql.json');
	const extraOracle = readJson<OracleResult[]>('extra-oracle.json');
	corpus.forEach((entry, index) => {
		if (oracle[index].accepted) statements.push(entry.sql);
	});
	extra.forEach((entry, index) => {
		if (extraOracle[index].accepted) statements.push(entry.sql);
	});
	return statements;
}

/** The statement node of a parsed statement: the child of `stmt`, or `TransactionStmtLegacy`. Null for an empty statement. */
function statementNode(statement: ParsedStatement): CstNode | null {
	const statementList = statement.cst.children[0] as CstNode;
	const topLevel = statementList.children[0] as CstNode;
	const first = topLevel.children[0] as CstNode;
	if (first.kind !== 'stmt') return first;
	return first.children.length === 0 ? null : (first.children[0] as CstNode);
}

/** The statement kinds of the grammar: every child kind of `stmt`, and `TransactionStmtLegacy`. */
function grammarStatementKinds(): string[] {
	const kinds = new Set<string>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.symbolNames[tables.r1[rule]];
		if (left !== 'stmt' && left !== 'toplevel_stmt') continue;
		const right = rightSideOfRule(tables, rule);
		if (right.length === 1 && tables.symbolNames[right[0]] !== 'stmt') kinds.add(tables.symbolNames[right[0]]);
	}
	return [...kinds].sort();
}

function sortedCounts(counts: Map<string, number>): [string, number][] {
	return [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
}

const statements = acceptedStatements();

if (process.argv.includes('--kinds')) {
	const counts = new Map<string, number>();
	for (const sql of statements) {
		for (const statement of parse(sql).statements) {
			const node = statementNode(statement);
			if (node !== null) counts.set(node.kind, (counts.get(node.kind) ?? 0) + 1);
		}
	}
	for (const kind of grammarStatementKinds()) {
		console.log(`${kind}\t${counts.get(kind) ?? 0}\t${hasStatementBuilder(kind) ? 'built' : 'missing'}`);
	}
} else {
	let total = 0;
	let built = 0;
	let rejected = 0;
	const notImplemented = new Map<string, number>();
	const failures = new Map<string, string[]>();
	for (const sql of statements) {
		const result = parse(sql);
		for (const statement of result.statements) {
			if (statementNode(statement) === null) continue;
			total++;
			if (statement.errors.length > 0 || statement.hasRepair) {
				rejected++;
				continue;
			}
			try {
				buildAst(sql, statement);
				built++;
			} catch (error) {
				if (error instanceof AstNotImplementedError) {
					notImplemented.set(error.cstKind, (notImplemented.get(error.cstKind) ?? 0) + 1);
				} else {
					const message = error instanceof Error ? error.message : String(error);
					const examples = failures.get(message) ?? [];
					examples.push(sql);
					failures.set(message, examples);
				}
			}
		}
	}
	const notImplementedCount = [...notImplemented.values()].reduce((sum, count) => sum + count, 0);
	const failureCount = [...failures.values()].reduce((sum, examples) => sum + examples.length, 0);
	console.log(`total: ${total}`);
	console.log(`built: ${built}`);
	console.log(`rejected by the parser: ${rejected}`);
	console.log(`not implemented: ${notImplementedCount}`);
	for (const [kind, count] of sortedCounts(notImplemented)) console.log(`  ${kind}: ${count}`);
	console.log(`exceptions: ${failureCount}`);
	const failureGroups = [...failures].sort((left, right) => right[1].length - left[1].length);
	for (const [message, examples] of failureGroups) {
		console.log(`  ${examples.length} x ${message}`);
		for (const example of examples.slice(0, 5)) console.log(`    ${example.replace(/\s+/g, ' ').slice(0, 200)}`);
	}
}
