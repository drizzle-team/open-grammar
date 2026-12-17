// Compares the parser with the Postgres oracle on broken statements. It takes a seeded random sample of the
// accepted corpus statements, changes one token of each, and checks that both reject the mutant with the same
// message, code and position, or that both accept it.
//
// Usage: node tests/postgres/conformance/mutate.ts [--count 20000] [--seed 1] [--output tests/postgres/conformance/mutation-disagreements.json]

import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { keywords } from '../../../dialects/postgres/src/generated/keywords.ts';
import { parse, tokenize } from '../../../dialects/postgres/src/parse.ts';
import { Oracle, writeJsonList, type OracleResult } from './oracle.ts';
import { corpusPath, oraclePath, readJson, type CorpusEntry, type OracleEntry } from './report.ts';

const maxStatementLength = 2000;
const healthCheckInterval = 500;

export const editKinds = ['delete', 'duplicate', 'swap', 'replace', 'truncate'] as const;
export type EditKind = (typeof editKinds)[number];

export interface Mutant {
	/** The index of the original statement in the corpus. */
	readonly index: number;
	readonly edit: EditKind;
	readonly sql: string;
}

export interface Disagreement extends Mutant {
	readonly category: string;
	readonly postgres: OracleResult;
	readonly ours: OracleResult;
}

export interface MutationResult {
	readonly total: number;
	readonly agree: number;
	readonly disagreements: Disagreement[];
}

/** The mulberry32 generator: a small seeded generator of numbers in [0, 1). */
export function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

const replacements = [...keywords.map((keyword) => keyword.name.toUpperCase()), '(', ')', ','];

/** Makes one mutant of the statement, or returns undefined if the statement has too few tokens for the edit. */
export function mutate(sql: string, edit: EditKind, random: () => number): string | undefined {
	const tokens = tokenize(sql).tokens.filter((token) => !token.isTrivia);
	if (tokens.length === 0) return undefined;
	const pick = (count: number): number => Math.floor(random() * count);
	const at = pick(tokens.length);
	const token = tokens[at];
	const text = sql.slice(token.start, token.end);
	// A space around new text keeps it from merging with the tokens next to it.
	switch (edit) {
		case 'delete':
			return sql.slice(0, token.start) + ' ' + sql.slice(token.end);
		case 'duplicate':
			return sql.slice(0, token.end) + ' ' + text + ' ' + sql.slice(token.end);
		case 'swap': {
			if (tokens.length < 2) return undefined;
			const first = tokens[Math.min(at, tokens.length - 2)];
			const second = tokens[Math.min(at, tokens.length - 2) + 1];
			const between = sql.slice(first.end, second.start);
			return sql.slice(0, first.start) + sql.slice(second.start, second.end) + (between === '' ? ' ' : between) + sql.slice(first.start, first.end) + sql.slice(second.end);
		}
		case 'replace':
			return sql.slice(0, token.start) + ' ' + replacements[pick(replacements.length)] + ' ' + sql.slice(token.end);
		case 'truncate':
			return sql.slice(0, token.end);
	}
}

/** Picks mutants from the accepted corpus statements, with the same result for the same seed. */
export function buildMutants(count: number, seed: number): Mutant[] {
	const entries = readJson<CorpusEntry[]>(corpusPath);
	const oracle = readJson<OracleEntry[]>(oraclePath);
	const candidates: number[] = [];
	for (let index = 0; index < entries.length; index++) {
		if (oracle[index].accepted && entries[index].sql.length < maxStatementLength) candidates.push(index);
	}
	const random = createRandom(seed);
	const mutants: Mutant[] = [];
	while (mutants.length < count) {
		const index = candidates[Math.floor(random() * candidates.length)];
		const edit = editKinds[Math.floor(random() * editKinds.length)];
		const sql = mutate(entries[index].sql, edit, random);
		if (sql !== undefined) mutants.push({ index, edit, sql });
	}
	return mutants;
}

function ourResult(sql: string): OracleResult {
	const error = parse(sql).errors[0];
	if (error === undefined) return { accepted: true };
	const result: OracleResult = { accepted: false, message: error.message, code: error.code ?? null, position: error.start };
	if (error.detail !== undefined) result.detail = error.detail;
	if (error.hint !== undefined) result.hint = error.hint;
	return result;
}

function normalized(message: string): string {
	return message.replace(/"(?:[^"]|"")*"/g, '"..."');
}

/** The category of a disagreement, or undefined if both results agree. A null position of Postgres matches any position. */
function categoryOf(postgres: OracleResult, ours: OracleResult): string | undefined {
	if (postgres.accepted) return ours.accepted ? undefined : `we reject, Postgres accepts: ${normalized(ours.message)}`;
	if (ours.accepted) return `we accept, Postgres rejects: ${normalized(postgres.message)}`;
	if (postgres.message !== ours.message || postgres.code !== ours.code) return `different message: ${normalized(postgres.message)} / ${normalized(ours.message)}`;
	if (postgres.position !== null && postgres.position !== ours.position) return `different position: ${normalized(postgres.message)}`;
	return undefined;
}

export async function runMutations(count: number, seed: number): Promise<MutationResult> {
	const mutants = buildMutants(count, seed);
	const oracle = new Oracle();
	await oracle.start();
	const disagreements: Disagreement[] = [];
	try {
		for (let start = 0; start < mutants.length; start += healthCheckInterval) {
			const batch = mutants.slice(start, start + healthCheckInterval);
			let results: OracleResult[] = [];
			for (let attempt = 0; attempt < 2; attempt++) {
				results = [];
				for (const mutant of batch) results.push(await oracle.check(mutant.sql));
				if (await oracle.isHealthy()) break;
				await oracle.restart();
			}
			for (let index = 0; index < batch.length; index++) {
				const ours = ourResult(batch[index].sql);
				const category = categoryOf(results[index], ours);
				if (category !== undefined) disagreements.push({ ...batch[index], category, postgres: results[index], ours });
			}
		}
	} finally {
		await oracle.db?.close();
	}
	return { total: mutants.length, agree: mutants.length - disagreements.length, disagreements };
}

function shorten(text: string, length = 200): string {
	const flat = text.replace(/\s+/g, ' ');
	return flat.length > length ? `${flat.slice(0, length)}...` : flat;
}

function describe(result: OracleResult): string {
	return result.accepted ? 'accepted' : `${result.code} ${result.message} @${result.position}`;
}

export function formatMutationReport(result: MutationResult): string {
	const lines: string[] = [];
	const percent = result.total === 0 ? 0 : (result.agree / result.total) * 100;
	lines.push(`mutants: ${result.agree} of ${result.total} agree (${percent.toFixed(2)}%), ${result.total - result.agree} disagree`);
	const byCategory = new Map<string, Disagreement[]>();
	for (const disagreement of result.disagreements) {
		const list = byCategory.get(disagreement.category) ?? [];
		list.push(disagreement);
		byCategory.set(disagreement.category, list);
	}
	for (const [category, list] of [...byCategory].sort((left, right) => right[1].length - left[1].length)) {
		lines.push(`  ${list.length}  ${category}`);
		for (const example of list.slice(0, 3)) {
			lines.push(`      ${example.edit} of #${example.index}: ${shorten(example.sql)}`);
			lines.push(`        postgres: ${describe(example.postgres)}`);
			lines.push(`        ours:     ${describe(example.ours)}`);
		}
	}
	return lines.join('\n');
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		options: {
			count: { type: 'string', default: '20000' },
			seed: { type: 'string', default: '1' },
			output: { type: 'string', default: join('tests', 'postgres', 'conformance', 'mutation-disagreements.json') },
		},
	});
	const result = await runMutations(Number(values.count), Number(values.seed));
	console.log(formatMutationReport(result));
	const outputPath = resolve(values.output);
	writeJsonList(outputPath, result.disagreements);
	console.log(`Disagreements written to ${outputPath}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
