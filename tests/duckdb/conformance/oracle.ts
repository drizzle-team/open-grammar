// Builds the DuckDB conformance corpus with the answers of both parsers of DuckDB 2.0.1, and compares the parser with them.
//
// node tests/duckdb/conformance/oracle.ts <DuckDB checkout> <full file>   writes the full set to <full file> and the stored corpus
// node tests/duckdb/conformance/oracle.ts --report [<full file>]          prints the differences, and the counts of what only the PEG parser accepts
//
// The statements come from the sqllogictest files `test/sql/**/*.test` and `*.test_slow` of the tag v2.0.1, as README.md describes.

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { format, parse, tokenize } from '../../../dialects/duckdb/src/index.ts';
import { filterTokens } from '../../../dialects/duckdb/src/token-filter.ts';
import { corpusFormatOptions } from '../../kit/format.ts';

export const duckdbVersion = 'v2.0.1';
/** The commit of duckdb/duckdb-legacy-parser that the extension legacy_parser of DuckDB 2.0.1 is built from. */
export const legacyParserVersion = 'bcdf276132';

export const conformanceDir = dirname(fileURLToPath(import.meta.url));
export const corpusPath = join(conformanceDir, 'corpus.json');
export const differencesPath = join(conformanceDir, 'differences.json');
/** Statements that we wrote for the grammar checks and the lexer, which the test files of DuckDB lack. */
export const extraPath = join(conformanceDir, 'extra.sql.json');
const extraFile = 'tests/duckdb/conformance/extra.sql.json';

/**
 * The answer of a parser of DuckDB: true when it accepts the statement, else its error. `at` is the offset of the error in
 * code points, which DuckDB gives for a syntax error. A syntax error comes from the grammar, the lexer or the C code of
 * the grammar actions. Any other error comes from the transformer, which runs after the parse.
 */
export type Answer = true | { readonly syntax: string; readonly at?: number } | { readonly other: string };

export interface Statement {
	/** The line of the first line of the statement in the test file, from 1. */
	readonly line: number;
	readonly sql: string;
}

interface Loop {
	readonly names: readonly string[];
	readonly values: readonly (readonly string[])[];
}

/** The column names of the table of all types, as `<all_types_columns>` of sqllogic_command.cpp lists them. */
const allTypesColumns =
	'bool tinyint smallint int bigint hugeint uhugeint utinyint usmallint uint ubigint date time timestamp timestamp_s timestamp_ms timestamp_ns time_tz timestamp_tz float double dec_4_1 dec_9_4 dec_18_6 dec38_10 uuid interval varchar blob bit small_enum medium_enum large_enum int_array double_array date_array timestamp_array timestamptz_array varchar_array nested_int_array struct struct_of_arrays array_of_structs map union fixed_int_array fixed_varchar_array fixed_nested_int_array fixed_nested_varchar_array fixed_struct_array struct_of_fixed_array fixed_array_of_int_list list_of_fixed_int_array'
		.split(' ');

/**
 * The values of a `foreach` line, as `ForEachTokenReplace` of sqllogic_command.cpp expands its tokens in order: a group
 * such as `<integral>` gives its type names, `!value` removes a value that an earlier token gave, and any other token is
 * a value.
 */
function foreachValues(tokens: readonly string[]): string[] {
	const signed = ['tinyint', 'smallint', 'integer', 'bigint', 'hugeint'];
	const unsigned = ['utinyint', 'usmallint', 'uinteger', 'ubigint', 'uhugeint'];
	const values: string[] = [];
	for (const token of tokens) {
		const name = token.toLowerCase().trim();
		if (name.startsWith('!') && values.includes(token.slice(1))) {
			values.splice(values.indexOf(token.slice(1)), 1);
			continue;
		}
		const isAll = name === '<alltypes>';
		const isNumeric = isAll || name === '<numeric>';
		const isIntegral = isNumeric || name === '<integral>';
		const group = [
			...(isIntegral || name === '<signed>' ? signed : []),
			...(isIntegral || name === '<unsigned>' ? unsigned : []),
			...(isNumeric ? ['float', 'double'] : []),
			...(isAll ? ['bool', 'interval', 'varchar'] : []),
			...(name === '<compression>'
				? ['none', 'uncompressed', 'rle', 'bitpacking', 'dictionary', 'fsst', 'dict_fsst', 'alp', 'alprd']
				: []),
			...(name === '<all_types_columns>' ? allTypesColumns : []),
		];
		values.push(...(group.length > 0 ? group : [token]));
	}
	return values;
}

function replaceLoopNames(text: string, loops: readonly Loop[], indexes: readonly number[]): string {
	let result = text;
	loops.forEach((loop, depth) => {
		const values = loop.values[indexes[depth]];
		loop.names.forEach((name, index) => {
			result = result.split(`\${${name}}`).join(values[index]).split(`{${name}}`).join(values[index]);
		});
	});
	return result;
}

/** Each combination of the values of the loops, from the outer loop to the inner one. */
function combinations(loops: readonly Loop[]): number[][] {
	let result: number[][] = [[]];
	for (const loop of loops) result = result.flatMap((indexes) => loop.values.map((_, index) => [...indexes, index]));
	return result;
}

/**
 * The SQL statements of a sqllogictest file, as the parser of sqllogic_parser.cpp reads them: the lines after `statement`
 * and `query` up to an empty line, a line that starts with `#`, or `----`. A `loop` takes its first value, because
 * its values are numbers, which do not change the syntax. A `foreach` takes each of its values.
 */
export function readTestFile(text: string): Statement[] {
	const lines = text.replace(/\r/g, '').split('\n');
	const statements: Statement[] = [];
	const loops: Loop[] = [];
	const isEnd = (line: string | undefined): boolean => line === undefined || line === '' || line.startsWith('#');
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		if (isEnd(line)) continue;
		const words = line.trim().split(/\s+/);
		const command = words[0];
		if (command === 'loop' || command === 'concurrentloop') {
			loops.push({ names: [words[1]], values: [[words[2]]] });
		} else if (command === 'foreach' || command === 'concurrentforeach') {
			const names = words[1].split(',');
			const values = foreachValues(words.slice(2)).map((value) => (names.length > 1 ? value.split(',') : [value]));
			loops.push({ names, values });
		} else if (command === 'endloop') {
			loops.pop();
		} else if (command === 'statement' || command === 'query') {
			const start = index + 1;
			let end = start;
			while (!isEnd(lines[end]) && lines[end] !== '----') end++;
			if (end > start) {
				const sql = lines.slice(start, end).join('\n');
				for (const indexes of combinations(loops)) {
					statements.push({ line: start + 1, sql: replaceLoopNames(sql, loops, indexes) });
				}
			}
			// The expected result or error after `----` runs to the end of the record.
			index = end;
			if (lines[end] === '----') { while (!isEnd(lines[index + 1])) index++; }
		}
	}
	return statements;
}

/** The test files of a DuckDB checkout, as paths relative to it, in the order of their names. */
export function findTestFiles(checkoutDir: string): string[] {
	const root = join(checkoutDir, 'test', 'sql');
	const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => /\.test(_slow)?$/.test(name));
	return files.map((name) => relative(checkoutDir, join(root, name)).split('\\').join('/')).sort();
}

/** A parser of DuckDB that answers whether it accepts a statement. It runs no statement. */
export interface Judge {
	answer(sql: string): Promise<Answer>;
	/** The result of `json_serialize_sql` as text: the tree of the statement, or the error. */
	serialize(sql: string): Promise<string>;
	close(): void;
}

/** Reads the result of `json_serialize_sql`, which parses the text with the parser of the database and runs nothing. */
export function readAnswer(json: string): Answer {
	const result = JSON.parse(json) as {
		error: boolean;
		error_type?: string;
		error_message?: string;
		error_subtype?: string;
		position?: string;
	};
	if (!result.error) return true;
	const message = result.error_message ?? '';
	// A statement that is not a query parses, and only the serialization rejects it.
	if (result.error_type === 'not implemented' && message === 'Only SELECT statements can be serialized to json!') {
		return true;
	}
	if (result.error_subtype === 'SYNTAX_ERROR') {
		return result.position === undefined
			? { syntax: message }
			: { syntax: message, at: Number(result.position) };
	}
	return { other: message };
}

/**
 * Opens DuckDB with the old parser, the extension legacy_parser in strict mode, or with the new PEG parser. The extension
 * comes from the extension repository of DuckDB into `extensionDir`. Each parser needs its own database, because
 * `enable_legacy_parser` is a setting of the database.
 */
export async function openJudge(parser: 'legacy' | 'peg', extensionDir: string): Promise<Judge> {
	const { DuckDBInstance } = await import('@duckdb/node-api');
	const instance = await DuckDBInstance.create(':memory:', {
		extension_directory: extensionDir,
		autoinstall_known_extensions: 'false',
		autoload_known_extensions: 'false',
	});
	const connection = await instance.connect();
	const value = async (sql: string): Promise<string> => String((await connection.runAndReadAll(sql)).getRows()[0]?.[0]);
	const version = await value('select version()');
	if (version !== duckdbVersion) {
		throw new Error(`The package @duckdb/node-api has DuckDB ${version}, and the corpus needs ${duckdbVersion}.`);
	}
	if (parser === 'legacy') {
		await connection.run('INSTALL legacy_parser');
		await connection.run('LOAD legacy_parser');
		const extension = await value(
			"select extension_version from duckdb_extensions() where extension_name = 'legacy_parser'",
		);
		if (extension !== legacyParserVersion) {
			throw new Error(
				`The extension legacy_parser has the version ${extension}, and the corpus needs ${legacyParserVersion}.`,
			);
		}
		await connection.run('SET enable_legacy_parser = true');
		if ((await value("select current_setting('allow_parser_override_extension')")) !== 'strict') {
			throw new Error('The legacy parser is not in strict mode.');
		}
	}
	const prepared = await connection.prepare('select json_serialize_sql($1)');
	const serialize = async (sql: string): Promise<string> => {
		prepared.bindVarchar(1, sql);
		return String((await prepared.runAndReadAll()).getRows()[0][0]);
	};
	return {
		serialize,
		async answer(sql: string): Promise<Answer> {
			return readAnswer(await serialize(sql));
		},
		close(): void {
			connection.closeSync();
			instance.closeSync();
		},
	};
}

/**
 * A parser of DuckDB in a child process. DuckDB stops the process on some statements, such as an expression nested
 * 1,000 levels deep. Then the answer is undefined, and the next statement starts a new process.
 */
class JudgeProcess {
	private readonly parser: 'legacy' | 'peg';
	private readonly extensionDir: string;
	private child: ChildProcessWithoutNullStreams | undefined;
	private lines: AsyncIterator<string> | undefined;

	constructor(parser: 'legacy' | 'peg', extensionDir: string) {
		this.parser = parser;
		this.extensionDir = extensionDir;
	}

	async answer(sql: string): Promise<Answer | undefined> {
		const json = await this.serialize(sql);
		return json === undefined ? undefined : readAnswer(json);
	}

	/** The result of `json_serialize_sql`, or undefined when DuckDB stopped the process. */
	async serialize(sql: string): Promise<string | undefined> {
		if (this.child === undefined || this.lines === undefined) {
			this.child = spawn(
				process.execPath,
				[fileURLToPath(import.meta.url), '--serve', this.parser, this.extensionDir],
				{ stdio: 'pipe' },
			);
			this.child.stderr.pipe(process.stderr);
			this.lines = createInterface({ input: this.child.stdout })[Symbol.asyncIterator]();
		}
		this.child.stdin.write(`${JSON.stringify(sql)}\n`);
		const line = await this.lines.next();
		if (line.done === true) {
			this.child = undefined;
			this.lines = undefined;
			return undefined;
		}
		return JSON.parse(line.value) as string;
	}

	close(): void {
		this.child?.stdin.end();
	}
}

/** A statement of the full set: its text, the place of its first copy, and the answers of both parsers. */
export interface FullEntry {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
	readonly legacy: Answer;
	readonly peg: Answer;
}

/**
 * Reads each test file, keeps the first copy of each statement text, and asks both parsers about it. A statement on
 * which a parser of DuckDB stops the process has no answer, so it is left out and listed in `crashes`.
 */
export async function buildFullSet(
	checkoutDir: string,
	extensionDir: string,
): Promise<{ entries: FullEntry[]; crashes: (Statement & { readonly file: string })[] }> {
	const legacy = new JudgeProcess('legacy', extensionDir);
	const peg = new JudgeProcess('peg', extensionDir);
	const seen = new Set<string>();
	const entries: FullEntry[] = [];
	const crashes: (Statement & { readonly file: string })[] = [];
	try {
		for (const file of findTestFiles(checkoutDir)) {
			for (const { line, sql } of readTestFile(readFileSync(join(checkoutDir, file), 'utf8'))) {
				if (seen.has(sql)) continue;
				seen.add(sql);
				const legacyAnswer = await legacy.answer(sql);
				const pegAnswer = await peg.answer(sql);
				if (legacyAnswer === undefined || pegAnswer === undefined) crashes.push({ file, line, sql });
				else entries.push({ file, line, sql, legacy: legacyAnswer, peg: pegAnswer });
			}
		}
	} finally {
		legacy.close();
		peg.close();
	}
	return { entries, crashes };
}

/** Answers the statements of the input, one JSON string per line, with the result of `json_serialize_sql` as one JSON string per line. */
async function serve(parser: 'legacy' | 'peg', extensionDir: string): Promise<void> {
	const judge = await openJudge(parser, extensionDir);
	for await (const line of createInterface({ input: process.stdin })) {
		process.stdout.write(`${JSON.stringify(await judge.serialize(JSON.parse(line) as string))}\n`);
	}
	judge.close();
}

/** A difference between the parser and the parsers of DuckDB that is known, with its reason. */
export interface KnownDifference {
	readonly sql: string;
	/** The message of the old parser when both parsers of DuckDB have a syntax error, else the empty text. */
	readonly duckdb: string;
	/** Our first message, or the empty text for an accept. */
	readonly ours: string;
	readonly reason: string;
}

/**
 * The position that DuckDB gives for a UTF-16 offset: the number of code points before it. DuckDB replaces each byte of a
 * Unicode space outside quotes with an ASCII space before the parse, so such a space counts with its UTF-8 length.
 */
function duckdbPosition(text: string, offset: number): number {
	let count = 0;
	for (const token of tokenize(text).tokens) {
		if (token.start >= offset) break;
		for (let index = token.start; index < Math.min(token.end, offset); index++) {
			const code = text.charCodeAt(index);
			if (code >= 0xd800 && code <= 0xdbff) index++;
			count += token.kind === 'whitespace' && code >= 0x80 ? (code < 0x800 ? 2 : 3) : 1;
		}
	}
	return count;
}

/** Our first message for a statement, with the position in code points, or undefined for an accept. */
function ourError(sql: string): { readonly message: string; readonly at: number } | undefined {
	const error = parse(sql).errors[0];
	return error === undefined ? undefined : { message: error.message, at: duckdbPosition(sql, error.start) };
}

/** True when a parser of DuckDB parsed the statement: it accepted it, or only its transformer rejected it after the parse. */
export function isParsed(answer: Answer): boolean {
	return answer === true || 'other' in answer;
}

/** True when our error has the message and the position of the syntax error of a parser of DuckDB, which may give no position. */
function isSameError(ours: { readonly message: string; readonly at: number } | undefined, answer: Answer): boolean {
	return ours !== undefined && answer !== true && 'syntax' in answer && ours.message === answer.syntax
		&& (answer.at === undefined || answer.at === ours.at);
}

/**
 * The statements where the parser differs from the two parsers of DuckDB 2.0.1:
 * - one of them parses the statement and we reject it;
 * - both have a syntax error, and we accept, or give another message or position than both. The legacy parser stops at the
 *   start of a syntax that only the PEG parser has, and we stop where the PEG parser stops.
 */
export function findDifferences(
	entries: readonly { readonly sql: string; readonly legacy: Answer; readonly peg: Answer }[],
): KnownDifference[] {
	const differences: KnownDifference[] = [];
	for (const { sql, legacy, peg } of entries) {
		const ours = ourError(sql);
		const isAccepted = isParsed(legacy) || isParsed(peg);
		const duckdb = !isAccepted && legacy !== true && 'syntax' in legacy ? legacy.syntax : '';
		const isSame = isAccepted ? ours === undefined : isSameError(ours, legacy) || isSameError(ours, peg);
		if (!isSame) {
			differences.push({ sql, duckdb, ours: ours === undefined ? '' : `${ours.message} (at ${ours.at})`, reason: '' });
		}
	}
	return differences;
}

/** The text of an answer for a key: the message without its position. */
function answerText(answer: Answer): string {
	return answer === true ? '' : 'syntax' in answer ? answer.syntax : answer.other;
}

/**
 * The statements of the stored corpus: the first statement of each sequence of token kinds with the same answers of both
 * parsers. The kinds are those after the token filter, which reads the text of some tokens. The parser sees only these
 * kinds, so the statements of one sequence take the same path through the tables. The answers in the key keep each statement whose answer depends on the text of a token, such as a grammar check.
 */
export function selectCorpus(entries: readonly FullEntry[]): FullEntry[] {
	const seen = new Set<string>();
	return entries.filter((entry) => {
		const kinds = filterTokens(entry.sql, tokenize(entry.sql).tokens.filter((token) => !token.isTrivia)).tokens.map((
			token,
		) => token.kind);
		const key = `${kinds.join(' ')}\n${answerText(entry.legacy)}\n${answerText(entry.peg)}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** The stored corpus: the versions of DuckDB, and the statements of each test file as `[line, sql, legacy, peg]`. */
interface CorpusFile {
	readonly duckdb: string;
	readonly legacyParser: string;
	readonly files: Readonly<Record<string, readonly (readonly [number, string, Answer, Answer])[]>>;
}

function renderCorpus(entries: readonly FullEntry[]): string {
	const files = new Map<string, FullEntry[]>();
	for (const entry of entries) files.set(entry.file, [...(files.get(entry.file) ?? []), entry]);
	const lines = [...files].map(([file, list]) =>
		`\t${JSON.stringify(file)}: ${
			JSON.stringify(list.map((entry) => [entry.line, entry.sql, entry.legacy, entry.peg]))
		}`
	);
	return `{"duckdb": ${JSON.stringify(duckdbVersion)}, "legacyParser": ${
		JSON.stringify(legacyParserVersion)
	}, "files": {\n${lines.join(',\n')}\n}}\n`;
}

export function readCorpus(): FullEntry[] {
	const corpus = JSON.parse(readFileSync(corpusPath, 'utf8')) as CorpusFile;
	if (corpus.duckdb !== duckdbVersion || corpus.legacyParser !== legacyParserVersion) {
		throw new Error(
			`The corpus has the answers of DuckDB ${corpus.duckdb} with legacy_parser ${corpus.legacyParser}. Build it again for ${duckdbVersion} and ${legacyParserVersion}.`,
		);
	}
	return Object.entries(corpus.files).flatMap(([file, list]) =>
		list.map(([line, sql, legacy, peg]) => ({ file, line, sql, legacy, peg }))
	);
}

/**
 * The kinds of syntax that the PEG parser of DuckDB 2.0 parses and the old parser rejects. Each pattern is tested on the
 * test file, the statement and the message of the old parser, one per line. The first pattern that matches gives the kind.
 */
const pegOnlyKinds: readonly (readonly [string, RegExp])[] = [
	['CREATE TRIGGER', /^\s*create\s+(or\s+replace\s+)?(temp\w*\s+)?trigger\b/im],
	['joins with JOIN BY (TYPE ...)', /\bjoin\s+by\s*\(/i],
	['NEAREST joins', /\bnearest\b/i],
	[
		'external resources: CREATE, REGISTER, DESTROY, SHOW, ATTACH TO, CONNECT and DISCONNECT',
		/\bexternal\s+resources?\b|^\s*(connect|disconnect)\b/im,
	],
	['extension repositories', /\bextension\s+repositor/i],
	['CREATE SECURE', /^\s*create\s+(or\s+replace\s+)?(temp\w*\s+)?secure\b/im],
	[
		'names with more than three parts, and schemas in schemas',
		/(NameListToString NOT IMPLEMENTED|CREATE SCHEMA too many dots)/,
	],
	['temporary schemas and indexes', /^\s*create\s+(or\s+replace\s+)?temp(orary)?\s+(schema|index)\b/im],
	[
		'options of schemas: CREATE SCHEMA WITH, ALTER SCHEMA SET and RESET',
		/^\s*(create\s+(or\s+replace\s+)?schema\b.*\bwith\s*\(|alter\s+schema\b)/im,
	],
	['EXPLAIN with options in parentheses', /^\s*explain\s+(analyze\s+)?\(/im],
	['backtick identifiers', /`/],
	['keywords as column aliases without AS', /^test\/sql\/parser\/bare_column_alias/m],
	[
		'COPY options: ORDER_BY, PARTITION BY with modifiers, and file names with dots',
		/^\s*(explain\s+)?(with\b[\s\S]*?\(\s*)?copy\b/im,
	],
	['LOAD with AS or FROM, and INSTALL FROM a host name', /^\s*(force\s+)?(load|install)\b/im],
	['EXCEPT after *', /\*\s*except\b/i],
	['method calls on an expression with DISTINCT, ORDER BY or IGNORE NULLS', /\)\.\w+\s*\(/],
	[
		'chains of comparisons, such as 1 < 2 < 3',
		/^test\/sql\/(function\/operator\/test_comparison|peg_parser\/transformer\/is_predicate_operators)/m,
	],
	[
		'qualified type names in casts',
		/(::|\bas\s+)(\w+\.)+(text|char|boolean|varchar|smallint|integer|bigint|float|double|decimal|time|timestamp)\b/i,
	],
	['enum types with array suffixes, and enums with NULL or numbers', /^\s*create\s+type\b.*\benum\b/im],
	['empty lists and calls: COUNT(DISTINCT), GROUPING(), CUBE (), IN (), (), {}, (42,)', /at or near "[)}]"$/m],
	[
		'types: STRUCT without fields, ARRAY suffixes, type literals, subscripts after a cast, array sizes',
		/^test\/sql\/(types|peg_parser\/parser\/type|parser\/deeply_nested_types|function\/string\/test_(string_slice|subscript))/m,
	],
	['ALTER TABLE ALTER COLUMN of a nested field', /\balter\s+(column\s+)?\w+\.\w+/i],
	['DML and DDL in a CTE', /\bas\s*\(\s*(create|drop|alter)\b/i],
	['ATTACH with an expression, or OR REPLACE with IF NOT EXISTS', /^\s*attach\b/im],
	['secrets: IN or FROM a storage, TEMP, OR REPLACE with IF NOT EXISTS, CASCADE', /\bsecret\b/i],
	[
		'window frames that the old grammar checks reject, and frame keywords as window names',
		/^frame |^test\/sql\/window\//m,
	],
	['CREATE SEQUENCE with NULL or a string', /^\s*create\s+sequence\b/im],
	['DEFAULT VALUES with a column list or OVERRIDING', /\bdefault\s+values\b/i],
	['NOT GLOB, which the token filter of the old parser does not join', /\bnot\s+glob\b/i],
	[
		'grammar checks of the old parser that the PEG parser leaves to the transformer',
		/^(for a generated column|precision for type float|multiple COLLATE|cannot use (multiple ORDER BY|DISTINCT) .*WITHIN GROUP|unrecognized VACUUM option|exprLocation NOT IMPLEMENTED|pg_verifymbstr NOT IMPLEMENTED)/m,
	],
];

/** The kind of a statement that only the PEG parser parses. */
function pegOnlyKind(entry: FullEntry): string {
	const text = `${entry.file}\n${entry.sql}\n${answerText(entry.legacy)}`;
	return pegOnlyKinds.find(([, pattern]) => pattern.test(text))?.[0] ?? 'other';
}

/**
 * The statements that the old parser rejects with a syntax error and that the PEG parser parses, counted by kind, with
 * examples and the number that the PEG parser rejects later, in its transformer.
 */
export function formatPegOnly(entries: readonly FullEntry[]): string {
	const groups = new Map<string, FullEntry[]>();
	for (const entry of entries) {
		if (entry.legacy === true || !('syntax' in entry.legacy) || (entry.peg !== true && 'syntax' in entry.peg)) continue;
		const kind = pegOnlyKind(entry);
		groups.set(kind, [...(groups.get(kind) ?? []), entry]);
	}
	const total = [...groups.values()].reduce((count, list) => count + list.length, 0);
	const lines = [
		`${total} statements of ${entries.length} parse only with the PEG parser. The second count is the part that its transformer rejects.`,
	];
	for (const [kind, list] of [...groups].sort((left, right) => right[1].length - left[1].length)) {
		lines.push(`${list.length} (${list.filter((entry) => entry.peg !== true).length}) ${kind}`);
		const examples = kind === 'other' ? list : list.slice(0, 2);
		for (const entry of examples) {
			lines.push(
				`    ${entry.file}:${entry.line} ${
					JSON.stringify(entry.sql.length > 140 ? `${entry.sql.slice(0, 140)}...` : entry.sql)
				} | ${answerText(entry.legacy)}`,
			);
		}
	}
	return lines.join('\n');
}

/** Asks both parsers about the statements of extra.sql.json. */
async function buildExtra(extensionDir: string): Promise<FullEntry[]> {
	const legacy = new JudgeProcess('legacy', extensionDir);
	const peg = new JudgeProcess('peg', extensionDir);
	const entries: FullEntry[] = [];
	try {
		const statements = JSON.parse(readFileSync(extraPath, 'utf8')) as string[];
		for (const [index, sql] of statements.entries()) {
			const legacyAnswer = await legacy.answer(sql);
			const pegAnswer = await peg.answer(sql);
			if (legacyAnswer === undefined || pegAnswer === undefined) {
				throw new Error(`DuckDB stopped on the extra statement ${JSON.stringify(sql)}.`);
			}
			entries.push({ file: extraFile, line: index + 1, sql, legacy: legacyAnswer, peg: pegAnswer });
		}
	} finally {
		legacy.close();
		peg.close();
	}
	return entries;
}

/** The tree of a result of `json_serialize_sql` without the positions, or undefined for an error. */
function treeOf(json: string): string | undefined {
	const result = JSON.parse(
		json,
		(key, value: unknown) => (key === 'query_location' || key === 'query_location_length' ? undefined : value),
	) as { readonly error: boolean };
	return result.error ? undefined : JSON.stringify(result);
}

/** An answer without the position of its syntax error and in lower case, because a format moves the tokens and can change the case of the keyword that the message quotes. */
function withoutPosition(answer: Answer | undefined): Answer | undefined {
	return answer === undefined || answer === true || !('syntax' in answer)
		? answer
		: { syntax: answer.syntax.toLowerCase() };
}

/** The option sets of the corpus check of the format, and lower case keywords, because the corpus is mostly in upper case. */
const formatCheckOptions = [...corpusFormatOptions, { keywordCase: 'lower' } as const];

/**
 * Formats each statement that a parser of DuckDB parses with each option set of `formatCheckOptions`. A format
 * differs when the PEG parser gives its source a tree and the format another tree, or, for a source without a tree, when a
 * parser gives the format another answer than the source. A format on which DuckDB stops the process has no answer and is
 * only counted.
 */
async function findFormatDifferences(
	entries: readonly FullEntry[],
	extensionDir: string,
): Promise<
	{ readonly formats: number; readonly trees: number; readonly stopped: number; readonly differences: string[] }
> {
	const legacy = new JudgeProcess('legacy', extensionDir);
	const peg = new JudgeProcess('peg', extensionDir);
	const differences: string[] = [];
	let formats = 0;
	let trees = 0;
	let stopped = 0;
	try {
		for (const entry of entries) {
			if (!(isParsed(entry.legacy) || isParsed(entry.peg)) || parse(entry.sql).errors.length > 0) continue;
			const sourceJson = await peg.serialize(entry.sql);
			const sourceTree = sourceJson === undefined ? undefined : treeOf(sourceJson);
			for (const options of formatCheckOptions) {
				const text = format(entry.sql, options);
				if (text === entry.sql) continue;
				formats++;
				const json = await peg.serialize(text);
				if (sourceTree !== undefined) {
					trees++;
					if (json === undefined) stopped++;
					else if (treeOf(json) !== sourceTree) {
						differences.push(`tree: ${JSON.stringify(entry.sql)} => ${JSON.stringify(text)}`);
					}
					continue;
				}
				const answers = [await legacy.answer(text), json === undefined ? undefined : readAnswer(json)];
				if (answers.includes(undefined)) stopped++;
				else if (
					JSON.stringify(answers.map(withoutPosition))
						!== JSON.stringify([entry.legacy, entry.peg].map(withoutPosition))
				) {
					differences.push(
						`answer: ${JSON.stringify(entry.sql)} => ${JSON.stringify(text)}: ${JSON.stringify(answers)}`,
					);
				}
			}
		}
	} finally {
		legacy.close();
		peg.close();
	}
	return { formats, trees, stopped, differences };
}

if (import.meta.main) {
	const [first, ...rest] = process.argv.slice(2);
	if (first === '--serve') {
		await serve(rest[0] === 'legacy' ? 'legacy' : 'peg', rest[1]);
	} else if (first === '--report') {
		const entries = rest[0] === undefined ? readCorpus() : (JSON.parse(readFileSync(rest[0], 'utf8')) as FullEntry[]);
		const found = findDifferences(entries);
		for (const item of found) console.log(JSON.stringify(item));
		console.log(`${found.length} differences in ${entries.length} statements.`);
	} else if (first === '--format') {
		const entries = rest[1] === undefined ? readCorpus() : (JSON.parse(readFileSync(rest[1], 'utf8')) as FullEntry[]);
		const { formats, trees, stopped, differences } = await findFormatDifferences(entries, rest[0]);
		for (const line of differences) console.log(line);
		console.log(
			`${differences.length} differences in ${formats} formats that change the text, ${trees} of them compared by their tree. DuckDB stopped on ${stopped} formats.`,
		);
	} else if (first === '--peg-only') {
		const entries = rest[0] === undefined ? readCorpus() : (JSON.parse(readFileSync(rest[0], 'utf8')) as FullEntry[]);
		console.log(formatPegOnly(entries));
	} else {
		const fullPath = rest[0];
		if (first === undefined || fullPath === undefined) {
			throw new Error('Give the directory of a DuckDB checkout and the path of the full set.');
		}
		const extensionDir = join(dirname(fullPath), 'duckdb-extensions');
		const { entries, crashes } = await buildFullSet(first, extensionDir);
		writeFileSync(fullPath, `${JSON.stringify(entries)}\n`);
		const stored = [...selectCorpus(entries), ...(await buildExtra(extensionDir))];
		writeFileSync(corpusPath, renderCorpus(stored));
		console.log(
			`Wrote ${entries.length} statements to ${fullPath}, and ${stored.length} of them and the extra statements to ${corpusPath}.`,
		);
		console.log(`DuckDB stopped on ${crashes.length} statements, which have no answer:`);
		for (const crash of crashes) console.log(`  ${crash.file}:${crash.line}`);
	}
}
