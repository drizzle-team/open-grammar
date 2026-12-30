// Writes the corpus of SQL Server text: the batches of the test scripts of
// ScriptDOM, of the Microsoft SQL Server samples, of the T-SQL tests of
// Babelfish and of own.sql, each with the answers of ScriptDOM. The full set
// goes next to the download, and the repository keeps a part of it.
// tests/mssql/conformance/README.md states the rules.
//
// Usage: node tests/mssql/conformance/port.ts [download directory]
// The default download directory is ~/.cache/open-grammar-mssql-tests.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	type Answer,
	baseParser,
	isTree,
	type Judge,
	type Parser,
	parsers,
	scriptDom,
	type Tree,
	withJudge,
} from './servers.ts';

export interface Entry {
	readonly source: string;
	readonly file: string;
	readonly line: number;
	readonly sql: string;
}
export interface OracleEntry {
	answer: Answer;
	quotedIdentifierOff?: Answer;
	parsers?: Partial<Record<Parser, boolean>>;
}
interface Repository {
	readonly name: string;
	readonly repository: string;
	readonly revision: string;
	readonly paths: readonly string[];
	readonly license: string;
	readonly licenseFile: string;
	readonly copyright: string;
}

export const repositories: readonly Repository[] = [
	{
		name: 'scriptdom',
		repository: 'microsoft/SqlScriptDOM',
		revision: scriptDom.sourceCommit,
		license: 'MIT',
		licenseFile: 'LICENSE',
		copyright: 'Copyright (c) Microsoft Corporation',
		paths: [
			'/LICENSE',
			'/Test/SqlDom/TestScripts/*.sql',
			'/Test/SqlDom/*.cs',
			'/SqlScriptDom/Parser/TSql/TSql180.g',
			'/SqlScriptDom/Parser/TSql/TSqlTokenTypes.g',
		],
	},
	{
		name: 'samples',
		repository: 'microsoft/sql-server-samples',
		revision: 'f0c567a6bd948c94685f3b7fbe6fedbebfe1c883',
		license: 'MIT',
		licenseFile: 'license.txt',
		copyright: 'Copyright (c) Microsoft Corporation',
		paths: ['/license.txt', '*.sql', 'LICENSE*', 'license*', 'License*', 'LICENCE*', 'COPYING*'],
	},
	{
		name: 'babelfish',
		repository: 'babelfish-for-postgresql/babelfish_extensions',
		revision: 'BABEL_6_1_0',
		license: 'Apache-2.0 OR PostgreSQL',
		licenseFile: 'LICENSE.Apache2',
		copyright: 'Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.',
		paths: ['/LICENSE.Apache2', '/LICENSE.PostgreSQL', '/NOTICE', '/test/JDBC/input/**/*.sql'],
	},
	// The docs give names only: the reserved words, the built-in functions, the hints and the SET statements.
	{
		name: 'sql-docs',
		repository: 'MicrosoftDocs/sql-docs',
		revision: '1ce625b50c4d681ec420e1136ba4ab10d21a4b05',
		license: 'CC-BY-4.0',
		licenseFile: 'LICENSE',
		copyright: 'Copyright (c) Microsoft Corporation',
		paths: [
			'/LICENSE',
			'/LICENSE-CODE',
			'/docs/t-sql/functions/*.md',
			'/docs/t-sql/queries/hints-*.md',
			'/docs/t-sql/statements/set-statements-transact-sql.md',
			'/docs/t-sql/language-elements/reserved-keywords-transact-sql.md',
			'/docs/t-sql/language-elements/sql-server-utilities-statements-go.md',
			'/docs/t-sql/language-elements/operator-precedence-transact-sql.md',
			'/docs/t-sql/language-elements/coalesce-transact-sql.md',
			'/docs/t-sql/language-elements/nullif-transact-sql.md',
		],
	},
];

// A file above this size holds data rows, such as the load scripts of the sample databases.
const maximumFileSize = 300 * 1024;

function git(directory: string, ...args: string[]): string {
	return execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
		.trim();
}

/** Checks out the pinned revision of each repository with a sparse checkout, and gives the commits. */
export function download(directory: string): Map<string, string> {
	const commits = new Map<string, string>();
	for (const repository of repositories) {
		const checkout = join(directory, repository.name);
		if (!existsSync(checkout)) {
			mkdirSync(directory, { recursive: true });
			execFileSync('git', [
				'clone',
				'--quiet',
				'--filter=blob:none',
				'--no-checkout',
				`https://github.com/${repository.repository}`,
				checkout,
			], { stdio: 'inherit' });
		}
		git(checkout, 'sparse-checkout', 'set', '--no-cone', ...repository.paths);
		if (git(checkout, 'rev-parse', 'HEAD^{commit}') !== git(checkout, 'rev-parse', `${repository.revision}^{commit}`)) {
			git(checkout, 'checkout', '--quiet', repository.revision);
		}
		commits.set(repository.name, git(checkout, 'rev-parse', 'HEAD^{commit}'));
	}
	return commits;
}

function filesBelow(directory: string, pattern: RegExp): string[] {
	return readdirSync(directory, { recursive: true, encoding: 'utf8' })
		.filter((name) => pattern.test(name) && !name.split('/').includes('.git'))
		.sort();
}

/** The text of a file, or null if it is no text in UTF-8 or UTF-16 with a byte order mark. Line ends become \n. */
export function decode(bytes: Buffer): string | null {
	let text: string;
	try {
		if (bytes[0] === 0xff && bytes[1] === 0xfe) {
			text = new TextDecoder('utf-16le', { fatal: true }).decode(bytes.subarray(2));
		} else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
			text = new TextDecoder('utf-16be', { fatal: true }).decode(bytes.subarray(2));
		} else text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
	} catch {
		return null;
	}
	return text.replace(/\r\n?/g, '\n');
}

/** A part of a file between lines that are no T-SQL, with the number of its first line. */
interface Part {
	readonly line: number;
	readonly text: string;
}

// Lines that the runner of a test reads and that are no T-SQL. They end a batch.
// - samples: the commands of sqlcmd, such as `:setvar` and `:r`.
// - babelfish: the commands of the JDBC runner, such as `prepst#!#`, and the sections after `-- psql`, up to `-- tsql`.
export function partsOf(source: string, text: string): Part[] {
	const parts: Part[] = [];
	let current: string[] = [];
	let start = 1;
	let isPostgres = false;
	const lines = text.split('\n');
	const flush = (next: number) => {
		if (current.length > 0) parts.push({ line: start, text: current.join('\n') });
		current = [];
		start = next;
	};
	lines.forEach((line, index) => {
		let isOther = false;
		if (source === 'samples') isOther = /^\s*:[A-Za-z]+(\s|$)/.test(line);
		if (source === 'babelfish') {
			if (/^-- psql\b/.test(line)) isPostgres = true;
			else if (/^-- tsql\b/.test(line)) isPostgres = false;
			isOther = isPostgres || /^-- tsql\b/.test(line) || /^[a-z_]+#!#/.test(line);
		}
		if (isOther) flush(index + 2);
		else current.push(line);
	});
	flush(lines.length + 1);
	return parts;
}

/** Cuts a part at each GO token. The rest of the line of a GO, such as a count, belongs to the GO. */
export function batchesOf(
	part: Part,
	goTokens: ReadonlyArray<readonly [number, number]>,
): Array<{ line: number; sql: string }> {
	const batches: Array<{ line: number; sql: string }> = [];
	const lineAt = (offset: number) => part.line + (part.text.slice(0, offset).match(/\n/g)?.length ?? 0);
	let position = 0;
	const add = (end: number) => {
		const text = part.text.slice(position, end);
		const sql = text.trim();
		if (sql.length > 0) batches.push({ line: lineAt(position + text.length - text.trimStart().length), sql });
	};
	for (const [start, end] of goTokens) {
		add(start);
		const lineEnd = part.text.indexOf('\n', end);
		position = lineEnd === -1 ? part.text.length : lineEnd + 1;
	}
	add(part.text.length);
	return batches;
}

/** Reads the literal that starts at `index`: C# strings "…" and @"…", joined by `+`. Gives null for any other form. */
export function readCSharpString(text: string, index: number): { value: string; end: number } | null {
	let value = '';
	let position = index;
	for (;;) {
		while (/\s/.test(text[position] ?? '')) position++;
		if (text.startsWith('@"', position)) {
			position += 2;
			for (;;) {
				const quote = text.indexOf('"', position);
				if (quote === -1) return null;
				value += text.slice(position, quote);
				if (text[quote + 1] === '"') {
					value += '"';
					position = quote + 2;
				} else {
					position = quote + 1;
					break;
				}
			}
		} else if (text[position] === '"' && !text.startsWith('"""', position)) {
			position++;
			for (;;) {
				const character = text[position];
				if (character === undefined || character === '\n') return null;
				if (character === '"') {
					position++;
					break;
				}
				if (character === '\\') {
					const escape = text[position + 1];
					const simple: Record<string, string> = {
						n: '\n',
						r: '\r',
						t: '\t',
						'\\': '\\',
						'"': '"',
						"'": "'",
						'0': '\0',
					};
					if (escape in simple) {
						value += simple[escape];
						position += 2;
					} else if (escape === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(position + 2, position + 6))) {
						value += String.fromCharCode(parseInt(text.slice(position + 2, position + 6), 16));
						position += 6;
					} else return null;
				} else {
					value += character;
					position++;
				}
			}
		} else return null;
		while (/\s/.test(text[position] ?? '')) position++;
		if (text[position] === '+') {
			position++;
			continue;
		}
		return text[position] === ',' || text[position] === ')' ? { value, end: position } : null;
	}
}

/** The parsers of ours that each error helper of the ScriptDOM tests runs, from Test/SqlDom/TestUtilities.cs. */
const errorHelperParsers: Record<string, readonly Parser[]> = {
	ErrorTestAllParsers: ['130', '140', '150', '160', '170'],
	ErrorTestAllParsersUntil150: ['130', '140'],
	ErrorTest90AndAbove: ['130', '140', '150', '160', '170'],
	ErrorTest90andAboveUntil150: ['130', '140'],
	ErrorTest100AndAbove: ['130', '140', '150', '160', '170'],
	ErrorTest130: ['130'],
	ErrorTest140: ['140'],
	ErrorTest150: ['150'],
	ErrorTest160: ['160'],
	ErrorTest170: ['170'],
	ErrorTest180: ['180'],
};

export interface ErrorTest {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
	readonly helper: string;
	/** The expected errors as number and offset, or null when an argument is no literal. */
	readonly expected: Array<{ number: number; offset: number }> | null;
}

/** The texts of the calls of ParserTestUtils.ErrorTest… in the C# tests of ScriptDOM. */
export function readErrorTests(checkout: string): { tests: ErrorTest[]; unreadable: number } {
	const tests: ErrorTest[] = [];
	let unreadable = 0;
	const directory = join(checkout, 'Test', 'SqlDom');
	for (const name of filesBelow(directory, /^[^/]+\.cs$/)) {
		const text = readFileSync(join(directory, name), 'utf8').replace(/\r\n?/g, '\n');
		for (const match of text.matchAll(/ParserTestUtils\.(ErrorTest[A-Za-z0-9]*)\s*\(/g)) {
			let start = match.index + match[0].length;
			// ErrorTest itself takes the parser as its first argument.
			const parserArgument = /^\s*[A-Za-z_][A-Za-z0-9_]*\s*,/.exec(text.slice(start));
			if (match[1] === 'ErrorTest' && parserArgument) start += parserArgument[0].length;
			const literal = readCSharpString(text, start);
			if (literal === null) {
				unreadable++;
				continue;
			}
			// The corpus holds the text with \n line ends and without white space at its ends, so the expected offsets move.
			const raw = literal.value;
			const sql = raw.replace(/\r\n?/g, '\n').trim();
			const shiftAt = (offset: number) =>
				offset - (raw.length - raw.trimStart().length) - (raw.slice(0, offset).match(/\r\n/g)?.length ?? 0);
			if (sql.length === 0) continue;
			// The arguments up to the closing bracket of the call: a list of `new ParserErrorInfo(offset, "SQLnnnnn", …)`.
			let depth = 1;
			let position = literal.end;
			while (depth > 0 && position < text.length) {
				const character = text[position++];
				if (character === '"') position = text.indexOf('"', position) + 1;
				else if (character === '(') depth++;
				else if (character === ')') depth--;
			}
			const argumentsText = text.slice(literal.end, position - 1);
			const expected = [...argumentsText.matchAll(/new ParserErrorInfo\(\s*(\d+)\s*,\s*"SQL(\d+)"/g)].map((error) => ({
				offset: shiftAt(Number(error[1])),
				number: Number(error[2]),
			}));
			const errorCount = argumentsText.match(/new ParserErrorInfo\(/g)?.length ?? 0;
			tests.push({
				file: `Test/SqlDom/${name}`,
				line: text.slice(0, match.index).split('\n').length,
				sql,
				helper: match[1],
				expected: errorCount === expected.length ? expected : null,
			});
		}
	}
	return { tests, unreadable };
}

function parserNamed(name: string): Parser {
	const parser = parsers.find((candidate) => candidate === name);
	if (parser === undefined) throw new Error(`${name} is no parser of the judge.`);
	return parser;
}

/** The error counts that the C# tests of ScriptDOM declare for each test script and parser of ours. */
export function readScriptExpectations(checkout: string): Map<string, Partial<Record<Parser, number>>> {
	const expectations = new Map<string, Partial<Record<Parser, number>>>();
	const directory = join(checkout, 'Test', 'SqlDom');
	for (const name of filesBelow(directory, /^[^/]+\.cs$/)) {
		const text = readFileSync(join(directory, name), 'utf8');
		for (const match of text.matchAll(/new ParserTest(1[3-8]0)\(\s*"([^"]+\.sql)"([^)]*)\)/g)) {
			const version = match[1];
			const counts: Partial<Record<Parser, number>> = { ...expectations.get(match[2]) };
			// The script parses without errors from the version of its class on.
			for (const parser of ['130', '140', '150', '160', '170', '180'] as const) {
				if (Number(parser) >= Number(version)) counts[parser] = 0;
			}
			for (const count of match[3].matchAll(/nErrors(1[3-7]0)\s*:\s*(\d+)/g)) {
				counts[parserNamed(count[1])] = Number(count[2]);
			}
			expectations.set(match[2], counts);
		}
	}
	return expectations;
}

/** The texts of a source, each with its file and line. */
function textsOf(
	checkout: string,
	source: string,
	judge: Judge,
	counts: Record<string, number>,
): AsyncGenerator<Entry> {
	return (async function*() {
		const patterns: Record<string, { directory: string; pattern: RegExp }> = {
			scriptdom: { directory: join(checkout, 'Test', 'SqlDom', 'TestScripts'), pattern: /^[^/]+\.sql$/i },
			samples: { directory: checkout, pattern: /\.sql$/i },
			babelfish: { directory: join(checkout, 'test', 'JDBC', 'input'), pattern: /\.sql$/i },
			own: { directory: checkout, pattern: /^own\.sql$/ },
		};
		const { directory, pattern } = patterns[source];
		// A folder with a license file of its own holds code of another project under that license.
		const licensed = filesBelow(directory, /(^|\/)(license|licence|copying)[^/]*$/i).map((name) =>
			name.split('/').slice(0, -1).join('/')
		).filter((folder) => folder !== '');
		for (const name of filesBelow(directory, pattern)) {
			if (licensed.some((folder) => name.startsWith(`${folder}/`))) {
				counts.otherLicense++;
				continue;
			}
			const path = join(directory, name);
			const bytes = readFileSync(path);
			if (bytes.length > maximumFileSize) {
				counts.tooLarge++;
				continue;
			}
			const text = decode(bytes);
			if (text === null) {
				counts.notText++;
				continue;
			}
			counts.files++;
			const file = source === 'own' ? 'own.sql' : relative(checkout, path);
			for (const part of partsOf(source, text)) {
				for (const batch of batchesOf(part, await judge.goTokens(part.text))) {
					// A variable of sqlcmd has no value outside of sqlcmd.
					if (source === 'samples' && batch.sql.includes('$(')) {
						counts.sqlcmdVariables++;
						continue;
					}
					yield { source, file, line: batch.line, sql: batch.sql };
				}
			}
		}
	})();
}

const sameAnswer = (left: Answer, right: Answer) => JSON.stringify(left) === JSON.stringify(right);

/** Asks ScriptDOM about a text: every parser with quoted identifiers on, and the base parser with them off. */
export async function judgeText(judge: Judge, sql: string): Promise<{ oracle: OracleEntry; tree: Tree | undefined }> {
	const base = (await judge.parse(sql, { parsers: [baseParser], tree: true }))[baseParser]!;
	const answers = {
		...(await judge.parse(sql, { parsers: parsers.filter((parser) => parser !== baseParser) })),
		[baseParser]: base,
	};
	const tree = base.accepted ? base.tree : undefined;
	const answer: Answer = base.accepted ? { accepted: true, batches: base.batches } : base;
	const oracle: OracleEntry = { answer };
	const off = (await judge.parse(sql, { parsers: [baseParser], quotedIdentifier: false }))[baseParser]!;
	if (!sameAnswer(off, answer)) oracle.quotedIdentifierOff = off;
	for (const parser of parsers) {
		if (parser !== baseParser && answers[parser]!.accepted !== answer.accepted) {
			(oracle.parsers ??= {})[parser] = answers[parser]!.accepted;
		}
	}
	return { oracle, tree };
}

/** The constructs of a text, by the rule of the README. */
export function constructsOf(entry: Entry, oracle: OracleEntry, tree: Tree | undefined): Set<string> {
	const constructs = new Set<string>();
	const verdicts = `${
		Object.entries(oracle.parsers ?? {}).map(([parser, isAccepted]) => `${parser}=${isAccepted}`).sort().join(',')
	}|off=${oracle.quotedIdentifierOff?.accepted ?? 'same'}`;
	if (!oracle.answer.accepted) {
		const error = oracle.answer.errors[0];
		const word = /^[\w@#$]+|^./.exec(entry.sql.slice(error.offset))?.[0]?.toUpperCase() ?? 'end';
		const first = /^[\w]+/.exec(entry.sql)?.[0]?.toUpperCase() ?? 'other';
		constructs.add(`error ${error.number} at ${word}`);
		constructs.add(`error ${error.number} in ${first}`);
		constructs.add(`rejected ${first} ${verdicts}`);
		return constructs;
	}
	const visit = (node: Tree, parent: string, property: string) => {
		constructs.add(`${parent}.${property}:${node.type}`);
		const enums = Array.isArray(node.enums) ? node.enums : [];
		for (const [name, value] of Object.entries(node)) {
			if (name === 'type' || name === 'start' || name === 'end' || name === 'enums') continue;
			// A flags value, such as the options of a SET statement, joins its names with ", ".
			if (enums.includes(name) && typeof value === 'string') {
				for (const item of value.split(', ')) constructs.add(`${node.type}.${name}=${item}`);
			}
			for (const item of Array.isArray(value) ? value : [value]) {
				if (isTree(item)) visit(item, node.type, name);
				else if (item === true) constructs.add(`${node.type}.${name}`);
			}
		}
	};
	if (tree) visit(tree, 'root', 'script');
	for (const batch of oracle.answer.batches) {
		for (const statement of batch.statements) constructs.add(`${statement.type} ${verdicts}`);
	}
	if (oracle.answer.batches.length > 1) constructs.add('batches');
	return constructs;
}

export function writeJsonLines(path: string, items: readonly unknown[]) {
	writeFileSync(
		path,
		items.length === 0 ? '[]\n' : '[\n' + items.map((item) => JSON.stringify(item)).join(',\n') + '\n]\n',
	);
}

interface Summary {
	errorTests?: Awaited<ReturnType<typeof checkErrorTests>>;
	testScripts?: Awaited<ReturnType<typeof checkTestScripts>>;
	statementTypes?: Record<string, number>;
	statementTypesWithoutText?: string[];
}

async function main() {
	const downloadDirectory = resolve(process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-mssql-tests'));
	const commits = download(downloadDirectory);
	const checkouts = new Map(
		repositories.map((repository) => [repository.name, join(downloadDirectory, repository.name)]),
	);
	checkouts.set('own', import.meta.dirname);
	const counts: Record<string, Record<string, number>> = {};
	const entries: Entry[] = [];
	const oracle: OracleEntry[] = [];
	const constructs: Array<Set<string>> = [];
	const seen = new Set<string>();
	const summary: Summary = {};
	await withJudge(async (judge) => {
		const add = async (entry: Entry) => {
			if (seen.has(entry.sql)) {
				counts[entry.source].duplicates++;
				return;
			}
			seen.add(entry.sql);
			const judged = await judgeText(judge, entry.sql);
			counts[entry.source].texts++;
			if (judged.oracle.answer.accepted) {
				counts[entry.source].accepted++;
				if (judged.oracle.answer.batches.every((batch) => batch.statements.length === 0)) {
					counts[entry.source].withoutStatements++;
					return;
				}
			}
			entries.push(entry);
			oracle.push(judged.oracle);
			constructs.push(constructsOf(entry, judged.oracle, judged.tree));
		};
		for (const source of ['scriptdom', 'samples', 'babelfish', 'own']) {
			counts[source] = {
				files: 0,
				otherLicense: 0,
				tooLarge: 0,
				notText: 0,
				sqlcmdVariables: 0,
				duplicates: 0,
				texts: 0,
				accepted: 0,
				withoutStatements: 0,
			};
			for await (const entry of textsOf(checkouts.get(source)!, source, judge, counts[source])) await add(entry);
			if (source === 'scriptdom') {
				const errorTests = readErrorTests(checkouts.get(source)!);
				counts.scriptdom.errorTests = errorTests.tests.length;
				counts.scriptdom.unreadableErrorTests = errorTests.unreadable;
				summary.errorTests = await checkErrorTests(judge, errorTests.tests);
				for (const test of errorTests.tests) await add({ source, file: test.file, line: test.line, sql: test.sql });
				summary.testScripts = await checkTestScripts(judge, checkouts.get(source)!);
			}
			console.log(source, JSON.stringify(counts[source]));
		}
		const catalog = await judge.catalog();
		// A statement inside a block or a module counts too, so the types come from the trees.
		const statementTypes = new Map<string, number>();
		for (const textConstructs of constructs) {
			const types = new Set(
				[...textConstructs].map((construct) => /:(\w+Statement)$/.exec(construct)?.[1]).filter((type) =>
					type !== undefined
				),
			);
			for (const type of types) statementTypes.set(type, (statementTypes.get(type) ?? 0) + 1);
		}
		summary.statementTypes = Object.fromEntries([...statementTypes].sort());
		summary.statementTypesWithoutText = catalog.statements.filter((name) => !statementTypes.has(name));
	});
	writeJsonLines(join(downloadDirectory, 'corpus-full.json'), entries);
	writeJsonLines(join(downloadDirectory, 'corpus-full-oracle.json'), oracle);
	writeFileSync(join(downloadDirectory, 'summary.json'), JSON.stringify(summary, null, '\t') + '\n');

	// The rule of the part in the repository: keep each text of own.sql and each text whose answer depends on QUOTED_IDENTIFIER.
	// Then, from the shortest text to the longest, keep a text with a construct that no kept text has.
	const order = entries.map((_, index) => index).sort((left, right) =>
		entries[left].sql.length - entries[right].sql.length || left - right
	);
	const known = new Set<string>();
	const kept: number[] = [];
	for (const index of order) {
		const added = [...constructs[index]].filter((construct) => !known.has(construct));
		const isAlwaysKept = entries[index].source === 'own' || oracle[index].quotedIdentifierOff !== undefined;
		if (added.length === 0 && !isAlwaysKept) continue;
		for (const construct of added) known.add(construct);
		kept.push(index);
	}
	kept.sort((left, right) => left - right);
	writeJsonLines(join(import.meta.dirname, 'corpus.json'), kept.map((index) => entries[index]));
	writeJsonLines(join(import.meta.dirname, 'corpus-oracle.json'), kept.map((index) => oracle[index]));

	const sources = [
		...repositories.map((repository) => {
			const checkout = checkouts.get(repository.name)!;
			return {
				name: repository.name,
				repository: repository.repository,
				revision: repository.revision,
				commit: commits.get(repository.name)!,
				license: repository.license,
				copyright: repository.copyright,
				licenseSha256: createHash('sha256').update(readFileSync(join(checkout, repository.licenseFile))).digest('hex'),
				...counts[repository.name],
				kept: kept.filter((index) => entries[index].source === repository.name).length,
				...(repository.name === 'scriptdom' ? { judgeCheck: judgeCheckOf(summary) } : {}),
			};
		}),
		{
			name: 'own',
			repository: 'tests/mssql/conformance/own.sql',
			revision: '',
			commit: '',
			license: 'own',
			copyright: '',
			licenseSha256: '',
			...counts.own,
			kept: kept.filter((index) => entries[index].source === 'own').length,
		},
	];
	writeFileSync(join(import.meta.dirname, 'sources.json'), JSON.stringify(sources, null, '\t') + '\n');
	console.log(
		`${entries.length} texts, ${kept.length} kept, ${
			kept.filter((index) => !oracle[index].answer.accepted).length
		} of them rejected`,
	);
	const { errorTests, testScripts } = summary;
	if (!errorTests || !testScripts) throw new Error('The check of the judge did not run.');
	console.log(
		`Error tests: ${errorTests.compared} compared, ${errorTests.sameCount} with the same count, ${errorTests.sameErrors} with the same errors.`,
	);
	console.log(`Test scripts: ${testScripts.compared} compared, ${testScripts.same} with the same count of errors.`);
	console.log(`Statement types without a text: ${summary.statementTypesWithoutText?.join(', ')}`);
}

// The agreement of the judge with the expectations of the C# tests of ScriptDOM.
function judgeCheckOf(summary: Summary) {
	const { errorTests, testScripts } = summary;
	if (!errorTests || !testScripts) throw new Error('The check of the judge did not run.');
	return {
		errorTestsCompared: errorTests.compared,
		errorTestsWithSameErrors: errorTests.sameErrors,
		testScriptsCompared: testScripts.compared,
		testScriptsWithSameErrorCount: testScripts.same,
	};
}

/** Compares the judge with the errors that the C# tests of ScriptDOM expect, for the parsers of ours that each test names. */
async function checkErrorTests(judge: Judge, tests: readonly ErrorTest[]) {
	const result = {
		compared: 0,
		sameErrors: 0,
		sameCount: 0,
		differences: [] as Array<{ file: string; line: number; parser: Parser; expected: string[]; actual: string[] }>,
	};
	for (const test of tests) {
		const testParsers = errorHelperParsers[test.helper];
		if (!testParsers || test.expected === null) continue;
		const answers = await judge.parse(test.sql, { parsers: testParsers });
		for (const parser of testParsers) {
			const answer = answers[parser]!;
			const actual = answer.accepted ? [] : answer.errors.map((error) => `${error.number}@${error.offset}`);
			const expected = test.expected.map((error) => `${error.number}@${error.offset}`);
			result.compared++;
			if (actual.length === expected.length) result.sameCount++;
			if (actual.join() === expected.join()) result.sameErrors++;
			else result.differences.push({ file: test.file, line: test.line, parser, expected, actual });
		}
	}
	return result;
}

/** Compares the judge with the error counts that the C# tests of ScriptDOM declare for each test script. */
async function checkTestScripts(judge: Judge, checkout: string) {
	const result = {
		compared: 0,
		same: 0,
		differences: [] as Array<{ file: string; parser: Parser; expected: number; actual: number }>,
	};
	const directory = join(checkout, 'Test', 'SqlDom', 'TestScripts');
	for (const [file, counts] of readScriptExpectations(checkout)) {
		if (!existsSync(join(directory, file))) continue;
		const text = decode(readFileSync(join(directory, file)));
		if (text === null) continue;
		const counted = parsers.filter((parser) => counts[parser] !== undefined);
		const answers = await judge.parse(text, { parsers: counted });
		for (const parser of counted) {
			const expected = counts[parser]!;
			const answer = answers[parser]!;
			const actual = answer.accepted ? 0 : answer.errors.length;
			result.compared++;
			if (actual === expected) result.same++;
			else result.differences.push({ file, parser, expected, actual });
		}
	}
	return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
