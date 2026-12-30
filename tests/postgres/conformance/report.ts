// Compares the parser with the Postgres oracle on the conformance corpus and prints the differences.
//
// Usage: node tests/postgres/conformance/report.ts [corpus.json] [oracle.json]
// The defaults are tests/postgres/conformance/corpus.json and tests/postgres/conformance/oracle.json.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../../../dialects/postgres/src/dialect.ts';

export interface CorpusEntry {
	readonly sql: string;
	readonly file?: string;
	readonly line?: number;
	readonly kind?: string;
}

export type OracleEntry =
	| { readonly accepted: true }
	| {
		readonly accepted: false;
		readonly message: string;
		readonly code: string | null;
		readonly position: number | null;
	};

export interface OurResult {
	readonly accepted: boolean;
	readonly message?: string;
	readonly position?: number;
	readonly kind?: string;
}

export interface Example {
	readonly index: number;
	readonly entry: CorpusEntry;
	readonly ours: OurResult;
	readonly oracle: OracleEntry;
}

export interface Comparison {
	readonly total: number;
	readonly agree: number;
	/** We accept, Postgres rejects with a syntax error (42601) that is no grammar check. */
	readonly weAcceptSyntax: Example[];
	/** We accept, Postgres rejects with another error, mostly from grammar checks. Keyed by SQLSTATE. */
	readonly weAcceptOther: Map<string, Example[]>;
	readonly weReject: Example[];
	readonly bothRejectDiffer: Example[];
}

/** Our result for a statement: the first error of the first statement that has one. */
export function ourResult(sql: string): OurResult {
	const result = parse(sql);
	const error = result.errors[0];
	if (error === undefined) return { accepted: true };
	return { accepted: false, message: error.message, position: error.start, kind: error.kind };
}

/** Postgres messages of the plain syntax error. Other 42601 messages come from grammar checks or the lexer. */
function isPlainSyntaxError(message: string): boolean {
	return message.startsWith('syntax error at or near') || message === 'syntax error at end of input';
}

export function compare(entries: readonly CorpusEntry[], oracle: readonly OracleEntry[]): Comparison {
	if (entries.length !== oracle.length) {
		throw new Error(
			`The corpus has ${entries.length} entries and the oracle has ${oracle.length}. Regenerate the oracle.`,
		);
	}
	const comparison: Comparison = {
		total: entries.length,
		agree: 0,
		weAcceptSyntax: [],
		weAcceptOther: new Map(),
		weReject: [],
		bothRejectDiffer: [],
	};
	let agree = 0;
	for (let index = 0; index < entries.length; index++) {
		const entry = entries[index];
		const expected = oracle[index];
		const ours = ourResult(entry.sql);
		const example: Example = { index, entry, ours, oracle: expected };
		if (ours.accepted && expected.accepted) {
			agree++;
		} else if (ours.accepted && !expected.accepted) {
			if (expected.code === '42601' && isPlainSyntaxError(expected.message)) {
				comparison.weAcceptSyntax.push(example);
			} else {
				const code = expected.code ?? 'none';
				let list = comparison.weAcceptOther.get(code);
				if (list === undefined) {
					list = [];
					comparison.weAcceptOther.set(code, list);
				}
				list.push(example);
			}
		} else if (!ours.accepted && expected.accepted) {
			comparison.weReject.push(example);
		} else if (!expected.accepted && (ours.message !== expected.message || ours.position !== expected.position)) {
			comparison.bothRejectDiffer.push(example);
		} else {
			agree++;
		}
	}
	return { ...comparison, agree };
}

function shorten(text: string, length = 160): string {
	const flat = text.replace(/\s+/g, ' ');
	return flat.length > length ? `${flat.slice(0, length)}...` : flat;
}

function describe(example: Example): string {
	const place = example.entry.file !== undefined ? `${example.entry.file}:${example.entry.line}` : `#${example.index}`;
	const oracle = example.oracle.accepted ? 'accepted' : `${example.oracle.message} @${example.oracle.position}`;
	const ours = example.ours.accepted ? 'accepted' : `${example.ours.message} @${example.ours.position}`;
	return `    ${place}\n      sql:      ${
		shorten(example.entry.sql)
	}\n      postgres: ${oracle}\n      ours:     ${ours}`;
}

function countBy(examples: readonly Example[], key: (example: Example) => string): [string, number][] {
	const counts = new Map<string, number>();
	for (const example of examples) counts.set(key(example), (counts.get(key(example)) ?? 0) + 1);
	return [...counts].sort((left, right) => right[1] - left[1]);
}

const exampleCount = 15;

export function formatReport(title: string, comparison: Comparison): string {
	const lines: string[] = [];
	const percent = comparison.total === 0 ? 0 : (comparison.agree / comparison.total) * 100;
	lines.push(
		`${title}: ${comparison.agree} of ${comparison.total} agree (${percent.toFixed(2)}%), ${
			comparison.total - comparison.agree
		} disagree`,
	);

	const section = (name: string, examples: readonly Example[], isByMessage: boolean): void => {
		lines.push(`  ${name}: ${examples.length}`);
		if (isByMessage) {
			for (
				const [message, count] of countBy(
					examples,
					(example) => (example.oracle.accepted ? '' : example.oracle.message.replace(/"[^"]*"/g, '"..."')),
				).slice(0, 10)
			) {
				lines.push(`    ${count}  ${shorten(message, 100)}`);
			}
		}
		for (const example of examples.slice(0, exampleCount)) lines.push(describe(example));
	};

	section('We accept, Postgres rejects with a syntax error', comparison.weAcceptSyntax, false);
	const otherTotal = [...comparison.weAcceptOther.values()].reduce((sum, list) => sum + list.length, 0);
	lines.push(
		`  We accept, Postgres rejects with another error (grammar checks and lexer checks, not ported yet): ${otherTotal}`,
	);
	for (
		const [code, examples] of [...comparison.weAcceptOther].sort((left, right) => right[1].length - left[1].length)
	) {
		section(`SQLSTATE ${code}`, examples, true);
	}
	section('We reject, Postgres accepts', comparison.weReject, false);
	section('Both reject with a different message or position', comparison.bothRejectDiffer, false);
	return lines.join('\n');
}

const dir = dirname(fileURLToPath(import.meta.url));
export const corpusPath = join(dir, 'corpus.json');
export const oraclePath = join(dir, 'oracle.json');
export const extraCorpusPath = join(dir, 'extra.sql.json');
export const extraOraclePath = join(dir, 'extra-oracle.json');

export function readJson<T>(path: string): T {
	return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function main(): void {
	const pairs: [string, string, string][] = process.argv[2] !== undefined
		? [[resolve(process.argv[2]), resolve(process.argv[3] ?? oraclePath), 'corpus']]
		: [
			[corpusPath, oraclePath, 'corpus'],
			[extraCorpusPath, extraOraclePath, 'extra'],
		];
	for (const [inputPath, outputPath, title] of pairs) {
		if (!existsSync(inputPath) || !existsSync(outputPath)) {
			console.log(`${title}: ${inputPath} or ${outputPath} does not exist.`);
			continue;
		}
		console.log(formatReport(title, compare(readJson<CorpusEntry[]>(inputPath), readJson<OracleEntry[]>(outputPath))));
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
