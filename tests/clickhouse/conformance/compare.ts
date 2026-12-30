// Compares the answers of the parser with the answers of the judge.
//
// Usage: node tests/clickhouse/conformance/compare.ts [corpus.json oracle.json [differences.json]]
// The default is the full set that port.ts writes to ~/.cache/open-grammar-clickhouse-tests. The tool prints the
// differences by the leading words of the statement and writes them to the given file.

import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ClickhouseOptions, parse } from '../../../dialects/clickhouse/src/index.ts';

export type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };
export interface Entry {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
	readonly settings?: Readonly<Record<string, string>>;
	readonly hint?: string;
}

/** A statement where the parser and the judge differ: in the acceptance, or in the position of the error. */
export interface Difference {
	readonly sql: string;
	readonly settings?: Readonly<Record<string, string>>;
	readonly kind: 'accepted by the judge only' | 'accepted by the parser only' | 'other error position';
	/** The position of the error of the judge, and of the parser. */
	readonly judge?: number | null;
	readonly parser?: number;
	/** The message of the judge, for a statement that only the parser accepts. */
	readonly message?: string;
}

export function optionsOf(settings: Readonly<Record<string, string>> | undefined): ClickhouseOptions {
	return {
		...(settings?.allow_settings_after_format_in_insert === '1' ? { settingsAfterFormatInInsert: true } : {}),
		...(settings?.implicit_select === '1' ? { implicitSelect: true } : {}),
	};
}

/**
 * The answer of the parser as the judge would give it: the judge parses one statement, so a second statement is an
 * error at its start.
 */
export function parserAnswer(
	sql: string,
	settings?: Readonly<Record<string, string>>,
): { accepted: boolean; position: number } {
	const result = parse(sql, optionsOf(settings));
	const statements = result.statements.filter((statement) => statement.start < statement.end);
	if (result.errors.length > 0) return { accepted: false, position: result.errors[0].start };
	if (statements.length > 1) return { accepted: false, position: statements[1].start };
	return { accepted: true, position: -1 };
}

export function compareEntry(entry: Entry, answer: Answer): Difference | null {
	const ours = parserAnswer(entry.sql, entry.settings);
	const settings = entry.settings === undefined ? {} : { settings: entry.settings };
	if (answer.accepted && ours.accepted) return null;
	if (answer.accepted) {
		return { sql: entry.sql, ...settings, kind: 'accepted by the judge only', parser: ours.position };
	}
	if (ours.accepted) {
		return {
			sql: entry.sql,
			...settings,
			kind: 'accepted by the parser only',
			judge: answer.position,
			message: answer.message,
		};
	}
	if (answer.position !== null && answer.position !== ours.position) {
		return { sql: entry.sql, ...settings, kind: 'other error position', judge: answer.position, parser: ours.position };
	}
	return null;
}

export function readJson<T>(path: string): T {
	return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function leadingWords(sql: string): string {
	const text = sql.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*/, '');
	const match = /^[A-Za-z_]+(\s+[A-Za-z_]+)?/.exec(text);
	return match === null ? text.slice(0, 1) : match[0].toUpperCase().replace(/\s+/g, ' ');
}

async function main() {
	const directory = join(homedir(), '.cache', 'open-grammar-clickhouse-tests');
	const [
		corpusPath = join(directory, 'corpus-full.json'),
		oraclePath = join(directory, 'corpus-full-oracle.json'),
		outputPath,
	] = process.argv.slice(2);
	const entries = readJson<Entry[]>(corpusPath);
	const answers = readJson<Answer[]>(oraclePath);
	const started = performance.now();
	const differences: Difference[] = [];
	for (let index = 0; index < entries.length; index++) {
		const difference = compareEntry(entries[index], answers[index]);
		if (difference !== null) differences.push(difference);
	}
	const seconds = (performance.now() - started) / 1000;
	const accepted = answers.filter((answer) => answer.accepted).length;
	const groups = new Map<string, Difference[]>();
	for (const difference of differences) {
		const key = `${difference.kind}: ${leadingWords(difference.sql)}`;
		groups.set(key, [...(groups.get(key) ?? []), difference]);
	}
	for (const [key, items] of [...groups].sort((left, right) => right[1].length - left[1].length).slice(0, 60)) {
		console.log(`${items.length}\t${key}`);
		for (const item of items.slice(0, 2)) {
			console.log(
				`\t\t${item.sql.slice(0, 160).replace(/\s+/g, ' ')}${item.parser !== undefined ? ` @${item.parser}` : ''}${
					item.judge !== undefined ? ` judge @${item.judge}` : ''
				}`,
			);
		}
	}
	const byKind = new Map<string, number>();
	for (const difference of differences) byKind.set(difference.kind, (byKind.get(difference.kind) ?? 0) + 1);
	console.log(
		`${entries.length} statements, ${accepted} accepted by the judge, ${seconds.toFixed(1)} s.`,
		Object.fromEntries(byKind),
	);
	if (outputPath !== undefined) writeFileSync(outputPath, JSON.stringify(differences, null, '\t'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
