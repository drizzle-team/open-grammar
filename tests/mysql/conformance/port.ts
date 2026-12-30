// Ports the input statements of the parser tests of Dolt, TiDB and Vitess
// into tests/mysql/conformance/ported.json, without their expected results.
// A statement that also appears in mysql-test is removed, because mysql-test
// is GPL-2.0.
//
// Usage: node tests/mysql/conformance/port.ts [directory]
// The directory holds the downloads, outside of the repository. The default
// is ~/.cache/open-grammar-mysql-test.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadMysqlTest, normalizeStatement, outsideRepository, readMysqlTestStatements } from './mysql-test.ts';

interface Upstream {
	readonly suite: 'dolt' | 'tidb' | 'vitess';
	readonly repository: string;
	readonly commit: string;
	readonly path: string;
	readonly copyright: string;
	// The Go lists whose cases the suite runs with a non-default sql_mode.
	readonly sqlModes: Readonly<Record<string, string>>;
	// The []string lists whose elements are whole statements.
	readonly statementLists: readonly string[];
}

const upstreams: readonly Upstream[] = [
	{
		suite: 'dolt',
		repository: 'dolthub/vitess',
		commit: 'fab100f61921ebc64586b07dcf68a3384713e026',
		path: 'go/vt/sqlparser/parse_test.go',
		copyright: 'Copyright 2019 The Vitess Authors.',
		sqlModes: {
			validAnsiQuotesSQL: 'ANSI_QUOTES',
			invalidAnsiQuotesSQL: 'ANSI_QUOTES',
			validPipesAsConcatSQL: 'PIPES_AS_CONCAT',
		},
		statementLists: ['queries'],
	},
	{
		suite: 'tidb',
		repository: 'pingcap/tidb',
		commit: '66b8c14d1487a54c6d647ad7b8f4021f2cb9143c',
		path: 'pkg/parser/parser_test.go',
		copyright: 'Copyright 2015 PingCAP, Inc.',
		sqlModes: {},
		statementLists: [],
	},
	{
		suite: 'vitess',
		repository: 'vitessio/vitess',
		commit: '08b60b625e34897a9783f196c6bc826e56fdbe14',
		path: 'go/vt/sqlparser/parse_test.go',
		copyright: 'Copyright 2019 The Vitess Authors.',
		sqlModes: {},
		statementLists: ['validSQL'],
	},
];

// A statement of at most this many characters after normalization stays
// even if mysql-test has it, because such statements are too generic to
// come from one source, for example "select 1" or "drop table t1".
const longestGenericStatement = 20;

type Token = { kind: 'string'; value: string; line: number } | {
	kind: 'word' | 'punctuation';
	value: string;
	line: number;
};

// Scans Go source into identifiers, punctuation and string literals. The
// value of a string literal is its decoded text. Comments, numbers and runes
// are dropped.
export function scanGo(source: string): Token[] {
	const tokens: Token[] = [];
	let line = 1;
	let index = 0;
	while (index < source.length) {
		const character = source[index];
		if (character === '\n') {
			line++;
			index++;
		} else if (/\s/.test(character)) {
			index++;
		} else if (source.startsWith('//', index)) {
			index = source.indexOf('\n', index);
			if (index === -1) index = source.length;
		} else if (source.startsWith('/*', index)) {
			const end = source.indexOf('*/', index + 2);
			line += source.slice(index, end).split('\n').length - 1;
			index = end + 2;
		} else if (character === '`') {
			const end = source.indexOf('`', index + 1);
			const value = source.slice(index + 1, end).replaceAll('\r', '');
			tokens.push({ kind: 'string', value, line });
			line += value.split('\n').length - 1;
			index = end + 1;
		} else if (character === '"' || character === "'") {
			const bytes: number[] = [];
			let position = index + 1;
			while (source[position] !== character) {
				if (source[position] !== '\\') {
					bytes.push(...Buffer.from(String.fromCodePoint(source.codePointAt(position)!), 'utf8'));
					position += source.codePointAt(position)! > 0xffff ? 2 : 1;
					continue;
				}
				const escape = source[position + 1];
				const simple: Record<string, number> = {
					a: 7,
					b: 8,
					f: 12,
					n: 10,
					r: 13,
					t: 9,
					v: 11,
					'\\': 92,
					"'": 39,
					'"': 34,
				};
				if (escape in simple) {
					bytes.push(simple[escape]);
					position += 2;
				} else if (escape === 'x') {
					bytes.push(parseInt(source.slice(position + 2, position + 4), 16));
					position += 4;
				} else if (escape === 'u' || escape === 'U') {
					const length = escape === 'u' ? 4 : 8;
					bytes.push(
						...Buffer.from(
							String.fromCodePoint(parseInt(source.slice(position + 2, position + 2 + length), 16)),
							'utf8',
						),
					);
					position += 2 + length;
				} else {
					bytes.push(parseInt(source.slice(position + 1, position + 4), 8));
					position += 4;
				}
			}
			if (character === '"') tokens.push({ kind: 'string', value: Buffer.from(bytes).toString('utf8'), line });
			index = position + 1;
		} else if (/[A-Za-z_]/.test(character)) {
			const word = /^[A-Za-z_0-9]+/.exec(source.slice(index, index + 200))![0];
			tokens.push({ kind: 'word', value: word, line });
			index += word.length;
		} else if (/[0-9]/.test(character)) {
			index += /^[0-9A-Za-z_.]+/.exec(source.slice(index, index + 100))![0].length;
		} else {
			const punctuation = source.startsWith(':=', index) ? ':=' : character;
			tokens.push({ kind: 'punctuation', value: punctuation, line });
			index += punctuation.length;
		}
	}
	return tokens;
}

export interface PortedStatement {
	readonly line: number;
	readonly sql: string;
	readonly sqlMode?: string;
}

// Takes the input texts of the test cases: the values of "input:" and
// "query:" fields, the first string of a TiDB case such as
// {"select 1", true, "SELECT 1"}, and the elements of the named lists of
// whole statements. A value that is not made only of string literals is
// skipped.
export function extractCases(source: string, upstream: Upstream): PortedStatement[] {
	const tokens = scanGo(source);
	const statements: PortedStatement[] = [];
	// The list name of each open brace, inherited by the braces inside it.
	const braceNames: Array<{ name: string | null; isStringList: boolean }> = [];
	let assignedName: string | null = null;

	// Reads "a" + "b" + ... from tokens[start]. Returns the text and the
	// index after it, or null if a part is not a string literal.
	const readString = (start: number): { text: string; next: number } | null => {
		let text = '';
		let position = start;
		for (;;) {
			const token = tokens[position];
			if (token?.kind !== 'string') return null;
			text += token.value;
			position++;
			if (tokens[position]?.value !== '+') break;
			position++;
		}
		const after = tokens[position]?.value;
		return after === ',' || after === '}' ? { text, next: position } : null;
	};
	const add = (start: number) => {
		const read = readString(start);
		if (!read) return;
		const name = [...braceNames].reverse().find((brace) => brace.name !== null)?.name;
		const sqlMode = name ? upstream.sqlModes[name] : undefined;
		statements.push(
			sqlMode ? { line: tokens[start].line, sql: read.text, sqlMode } : { line: tokens[start].line, sql: read.text },
		);
	};

	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		const next = tokens[index + 1];
		if (token.kind === 'word' && (next?.value === '=' || next?.value === ':=')) assignedName = token.value;
		if (token.value === '{' && token.kind === 'punctuation') {
			if (tokens[index - 1]?.value === 'struct') {
				braceNames.push({ name: null, isStringList: false });
				continue;
			}
			const isStringList = tokens[index - 1]?.value === 'string' && tokens[index - 2]?.value === ']';
			braceNames.push({
				name: assignedName,
				isStringList: isStringList && assignedName !== null && upstream.statementLists.includes(assignedName),
			});
			assignedName = null;
			if (upstream.suite === 'tidb' && next?.kind === 'string') {
				const read = readString(index + 1);
				const flag = read ? tokens[read.next + 1]?.value : undefined;
				if (read && tokens[read.next].value === ',' && (flag === 'true' || flag === 'false')) add(index + 1);
			}
			continue;
		}
		if (token.value === '}' && token.kind === 'punctuation') {
			braceNames.pop();
			continue;
		}
		if (
			token.kind === 'word' && (token.value === 'input' || token.value === 'query') && next?.value === ':'
			&& upstream.suite !== 'tidb'
		) {
			add(index + 2);
			continue;
		}
		const brace = braceNames.at(-1);
		if (
			brace?.isStringList && token.kind === 'string'
			&& (tokens[index - 1]?.value === '{' || tokens[index - 1]?.value === ',')
		) add(index);
	}
	return statements;
}

async function download(upstream: Upstream, directory: string): Promise<string> {
	const path = join(directory, upstream.repository.replace('/', '-'), upstream.commit, upstream.path);
	if (!existsSync(path)) {
		const response = await fetch(
			`https://raw.githubusercontent.com/${upstream.repository}/${upstream.commit}/${upstream.path}`,
		);
		if (!response.ok) {
			throw new Error(`The download of ${upstream.repository}/${upstream.path} failed with HTTP ${response.status}.`);
		}
		mkdirSync(join(path, '..'), { recursive: true });
		writeFileSync(path, Buffer.from(await response.arrayBuffer()));
	}
	return readFileSync(path, 'utf8');
}

async function main() {
	const directory = outsideRepository(process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-mysql-test'));
	const mysqlTest = new Set(
		readMysqlTestStatements(downloadMysqlTest(directory), ['.test', '.inc']).map((statement) =>
			normalizeStatement(statement.sql)
		),
	);
	const output = import.meta.dirname;
	const sources: unknown[] = [];
	const ported: unknown[] = [];
	for (const upstream of upstreams) {
		const source = await download(upstream, directory);
		const file = `${upstream.repository}/${upstream.path}`;
		const cases = extractCases(source, upstream);
		const seen = new Set<string>();
		const distinct = cases.filter((statement) => {
			const key = `${statement.sqlMode ?? ''}\n${statement.sql}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
		const inMysqlTest = distinct.filter((statement) => mysqlTest.has(normalizeStatement(statement.sql)));
		const generic = inMysqlTest.filter((statement) =>
			normalizeStatement(statement.sql).length <= longestGenericStatement
		);
		const kept = distinct.filter((statement) => !inMysqlTest.includes(statement) || generic.includes(statement));
		for (const statement of kept) ported.push({ file, ...statement });
		sources.push({
			suite: upstream.suite,
			repository: upstream.repository,
			commit: upstream.commit,
			path: upstream.path,
			sha256: createHash('sha256').update(source).digest('hex'),
			license: 'Apache-2.0',
			copyright: upstream.copyright,
			cases: cases.length,
			distinct: distinct.length,
			alsoInMysqlTest: inMysqlTest.length,
			keptAsGeneric: generic.length,
			kept: kept.length,
		});
		console.log(
			`${upstream.suite}: ${cases.length} cases, ${distinct.length} distinct, ${inMysqlTest.length} also in mysql-test, ${generic.length} of them kept as generic, ${kept.length} kept`,
		);
	}
	writeFileSync(join(output, 'sources.json'), JSON.stringify(sources, null, '\t') + '\n');
	writeFileSync(
		join(output, 'ported.json'),
		'[\n' + ported.map((statement) => JSON.stringify(statement)).join(',\n') + '\n]\n',
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
