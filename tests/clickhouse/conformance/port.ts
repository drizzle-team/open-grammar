// Reads the stateless tests of ClickHouse at the pinned tag, splits each
// file into statements as clickhouse-client does, asks the judge about each
// distinct statement and writes the full set next to the download. Then it
// picks the part of the set that the repository keeps, by the rule of
// tests/clickhouse/conformance/README.md.
//
// Usage: node tests/clickhouse/conformance/port.ts [download directory]
// The default directory is ~/.cache/open-grammar-clickhouse-tests. It must be
// outside of the repository.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { upstreamHash } from '../../../generator/upstream-hash.ts';
import {
	type Answer,
	checkAll,
	type Parse,
	type ParseJudge,
	parseSettings,
	printCounts,
	type Tree,
	withJudge,
	writeJsonLines,
} from './oracle.ts';
import { server } from './servers.ts';

/** SHA-256 hashes of the upstream files that the split ports, after `normalizeSource` in generator/upstream-hash.ts. */
const upstreamFiles = {
	'src/Client/ClientBase.cpp': '22ddb30fda2339668a3cefb49713af66281061d0d8cdb119e19ae107e4efc269',
	'src/Client/TestHint.cpp': 'dc7ecdc79db8e97aba670768a941a8f8c386f48ebd6e198e924e4278d0240051',
	'src/Client/TestTags.cpp': '760b1dd80e4bc82cec091b9268abddfccc979981e2904cc0a269a0402cebc8c1',
	'src/Parsers/Lexer.cpp': '2ae32c1c9a671d0494c1d193a34f19e1b0d0d83f14a90198301055706c1dd22f',
	'src/Parsers/ParserInsertQuery.cpp': 'ce2825ac3462628d463d5bcf80ee015f01a4da8ec2ac268518056dba9f6b4c49',
	'src/Processors/Formats/Impl/ValuesBlockInputFormat.cpp':
		'ebd95be0d423f3118fc0c60a31a52343afc073a1106c8096e118665e5cb3469a',
	'src/IO/ReadHelpers.cpp': '991accab9e69df69d1bed3b4d087dc47deb9a3490159e029d8dfefb4a69e31e3',
};

const testsPath = 'tests/queries/0_stateless';
const repositoryDirectory = resolve(import.meta.dirname, '..', '..', '..');
export function download(directory: string) {
	if (!relative(repositoryDirectory, directory).startsWith('..')) {
		throw new Error(`The download directory ${directory} is inside the repository.`);
	}
	const checkout = join(directory, 'ClickHouse');
	if (existsSync(join(checkout, testsPath))) return checkout;
	execFileSync('git', ['init', '-q', checkout]);
	execFileSync('git', ['-C', checkout, 'remote', 'add', 'origin', 'https://github.com/ClickHouse/ClickHouse']);
	execFileSync('git', [
		'-C',
		checkout,
		'sparse-checkout',
		'set',
		'--no-cone',
		`/${testsPath}/*.sql`,
		'/LICENSE',
		'/src/Parsers/CommonParsers.h',
		...Object.keys(upstreamFiles).map((path) => `/${path}`),
	]);
	execFileSync('git', ['-C', checkout, 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', server.commit], {
		stdio: 'inherit',
	});
	execFileSync('git', ['-C', checkout, 'checkout', '-q', 'FETCH_HEAD']);
	return checkout;
}

// ---- The lexer of src/Parsers/Lexer.cpp, as far as the split needs it ----

type TokenType =
	| 'whitespace'
	| 'comment'
	| 'semicolon'
	| 'word'
	| 'string'
	| 'quoted'
	| 'open'
	| 'close'
	| 'error'
	| 'other';

interface Token {
	readonly type: TokenType;
	readonly start: number;
	readonly end: number;
}

const isWordChar = (char: string | undefined) => char !== undefined && /[A-Za-z0-9_]/.test(char);
const isAsciiWhitespace = (char: string | undefined) =>
	char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f' || char === '\v';

function quotedEnd(text: string, start: number, quote: string): number {
	for (let index = start + 1; index < text.length; index++) {
		if (text[index] === '\\') index++;
		else if (text[index] === quote) {
			if (text[index + 1] !== quote) return index + 1;
			index++;
		}
	}
	return -1;
}

export function nextToken(text: string, start: number): Token {
	const char = text[start];
	const token = (type: TokenType, end: number): Token => ({ type, start, end });
	const lineEnd = () => {
		const newline = text.indexOf('\n', start);
		return newline < 0 ? text.length : newline;
	};
	if (isAsciiWhitespace(char)) {
		let end = start + 1;
		while (isAsciiWhitespace(text[end])) end++;
		return token('whitespace', end);
	}
	if (char === "'" || char === '"' || char === '`') {
		const end = quotedEnd(text, start, char);
		return end < 0 ? token('error', text.length) : token(char === "'" ? 'string' : 'quoted', end);
	}
	if ((char === '-' && text[start + 1] === '-') || (char === '/' && text[start + 1] === '/')) {
		return token('comment', lineEnd());
	}
	if (char === '#' && (text[start + 1] === ' ' || text[start + 1] === '!')) return token('comment', lineEnd());
	if (char === '/' && text[start + 1] === '*') {
		// Block comments nest.
		let level = 1;
		let index = start + 2;
		while (index + 2 <= text.length) {
			if (text.startsWith('/*', index)) {
				level++;
				index += 2;
			} else if (text.startsWith('*/', index)) {
				index += 2;
				if (--level === 0) return token('comment', index);
			} else index++;
		}
		return token('error', text.length);
	}
	if (char === ';') return token('semicolon', start + 1);
	if (char === '(' || char === '[' || char === '{') return token('open', start + 1);
	if (char === ')' || char === ']' || char === '}') return token('close', start + 1);
	if (char === '‘' || char === '“') {
		const end = text.indexOf(char === '‘' ? '’' : '”', start + 1);
		return end < 0 ? token('error', text.length) : token(char === '‘' ? 'string' : 'quoted', end + 1);
	}
	if (char === '$') {
		const tagEnd = text.indexOf('$', start + 1);
		if (tagEnd > 0 && /^[A-Za-z0-9_]*$/.test(text.slice(start + 1, tagEnd))) {
			const close = text.indexOf(text.slice(start, tagEnd + 1), tagEnd + 1);
			if (close > 0) return token('string', close + tagEnd + 1 - start);
		}
	}
	if (/[xXbB]/.test(char) && text[start + 1] === "'") {
		const close = text.indexOf("'", start + 2);
		return close < 0 ? token('error', text.length) : token('string', close + 1);
	}
	if (isWordChar(char) || char === '$') {
		let end = start + 1;
		while (isWordChar(text[end]) || text[end] === '$') end++;
		return token('word', end);
	}
	if (/\s/u.test(char)) return token('whitespace', start + 1);
	return token('other', start + char.length);
}

function* tokens(text: string, start = 0, end = text.length): Generator<Token> {
	const part = text.slice(0, end);
	for (let index = start; index < end;) {
		const token = nextToken(part, index);
		yield token;
		index = token.end;
	}
}

function nextSignificant(text: string, start: number): Token | null {
	for (const token of tokens(text, start)) if (token.type !== 'whitespace' && token.type !== 'comment') return token;
	return null;
}

// ---- The rules of src/Client ----

// getTestTagsLength of TestTags.cpp: the first lines "-- Tags:" and the
// "--" lines after them.
function testTagsLength(text: string): number {
	let position = 0;
	let isFirstLine = true;
	for (;;) {
		const lineStart = position;
		while (text[position] === ' ' || text[position] === '\t') position++;
		if (!text.startsWith('--', position)) return lineStart;
		position += 2;
		if (isFirstLine) {
			while (text[position] === ' ' || text[position] === '\t') position++;
			if (!text.startsWith('Tags:', position)) return 0;
			isFirstLine = false;
		}
		const eol = /[\r\n]/.exec(text.slice(position));
		if (!eol) return text.length;
		const eolPosition = position + eol.index;
		const next = text[eolPosition + 1];
		position = eolPosition + ((next === '\r' || next === '\n') && next !== text[eolPosition] ? 2 : 1);
	}
}

// The error hints of TestHint.cpp: the content of `{...}` in a comment
// after the first significant token, when it names serverError,
// clientError or error.
function errorHint(text: string): string | undefined {
	let isLeading = true;
	const hints: string[] = [];
	for (const token of tokens(text)) {
		if (token.type !== 'comment' && token.type !== 'whitespace') isLeading = false;
		else if (token.type === 'comment' && !isLeading) {
			const comment = text.slice(token.start, token.end);
			const open = comment.indexOf('{');
			const close = open < 0 ? -1 : comment.indexOf('}', open);
			if (close < 0) continue;
			const content = comment.slice(open + 1, close).trim().replace(/\s+/g, ' ');
			if (/(^|\s)(serverError|clientError|error)(\s|$)/.test(content)) hints.push(content);
		}
	}
	return hints.length ? hints.join('; ') : undefined;
}

// adjustQueryEnd of ClientBase.cpp: the semicolons after a statement, then
// the rest of its line if the next statement starts on a later line.
function adjustQueryEnd(text: string, queryEnd: number): number {
	let end = queryEnd;
	let next: Token | null = null;
	for (const token of tokens(text, queryEnd)) {
		if (token.type === 'whitespace' || token.type === 'comment') continue;
		if (token.type !== 'semicolon') {
			next = token;
			break;
		}
		end = token.end;
	}
	const newline = text.indexOf('\n', end);
	const newlineOrEnd = newline < 0 ? text.length : newline;
	return newlineOrEnd <= (next?.start ?? text.length) ? newlineOrEnd : end;
}

// skipWhitespaceAndSQLComments of ReadHelpers.cpp.
function skipWhitespaceAndComments(text: string, start: number): number {
	let position = start;
	for (;;) {
		while (isAsciiWhitespace(text[position])) position++;
		if (text.startsWith('--', position)) {
			const newline = text.indexOf('\n', position);
			position = newline < 0 ? text.length : newline + 1;
		} else if (text.startsWith('/*', position)) {
			const close = text.indexOf('*/', position + 2);
			position = close < 0 ? text.length : close + 2;
		} else return position;
	}
}

// ValuesBlockInputFormat::skipToNextRow with a minimum chunk of 1 byte and
// a balance of 0. It returns the position after the row, or -1 at the end.
function skipValuesRow(text: string, start: number): number {
	let position = start;
	while (isAsciiWhitespace(text[position])) position++;
	if (position >= text.length || text[position] === ';') return -1;
	let isQuoted = false;
	let balance = 0;
	const chunkStart = position;
	while (position < text.length && (balance !== 0 || position - chunkStart < 1)) {
		const char = text[position++];
		if (char === '\\') position++;
		else if (char === "'") isQuoted = !isQuoted;
		else if (char === ')' && !isQuoted) balance--;
		else if (char === '(' && !isQuoted) balance++;
	}
	if (text[position] === ',') position++;
	return Math.min(position, text.length);
}

// The start of the inline data and the format of an INSERT, by the rules of
// ParserInsertQuery.cpp: after VALUES before any SELECT, or after the name
// that follows the first FORMAT, at the level of no brackets.
function insertData(text: string, start: number, end: number): { start: number; format: string } {
	let depth = 0;
	let previous: Token | null = null;
	let hasSelect = false;
	let isAfterInto = false;
	const word = (
		token: Token | null,
	) => (token?.type === 'word' ? text.slice(token.start, token.end).toUpperCase() : '');
	for (const token of tokens(text, start, end)) {
		if (token.type === 'whitespace' || token.type === 'comment') continue;
		if (token.type === 'open') depth++;
		else if (token.type === 'close') depth--;
		else if (depth === 0 && word(previous) === 'FORMAT' && (token.type === 'word' || token.type === 'quoted')) {
			let data = token.end;
			while (text[data] === ' ' || text[data] === '\t' || text[data] === '\f') data++;
			if (text[data] === '\r') data++;
			if (text[data] === '\n') data++;
			const name = text.slice(token.start, token.end);
			return { start: data, format: token.type === 'quoted' ? name.slice(1, -1) : name };
		} else if (depth === 0 && isAfterInto) {
			const current = word(token);
			if (current === 'VALUES' && !hasSelect) {
				const next = nextSignificant(text, token.end);
				return { start: next?.start ?? text.length, format: 'Values' };
			}
			if (
				current === 'SELECT' || current === 'WITH'
				|| (current === 'FROM' && word(nextSignificant(text, token.end)) !== 'INFILE')
			) hasSelect = true;
		}
		if (depth === 0 && word(token) === 'INTO') isAfterInto = true;
		previous = token;
	}
	throw new Error(`No inline data found in: ${text.slice(start, end)}`);
}

// The end of an INSERT with inline data, by analyzeMultiQueryText of
// ClientBase.cpp.
function insertDataEnd(text: string, data: { start: number; format: string }): number {
	if (data.format === 'Values') {
		let position = text.startsWith('﻿', data.start) ? data.start + 1 : data.start;
		for (;;) {
			position = skipWhitespaceAndComments(text, position);
			if (position >= text.length || text[position] === ';') break;
			const next = skipValuesRow(text, position);
			if (next < 0) break;
			position = next;
		}
		const newline = text.indexOf('\n', position);
		if (newline > position && errorHint(text.slice(position, newline))) return newline;
		return position;
	}
	const blank = text.indexOf('\n\n', data.start);
	return blank < 0 ? text.length : blank;
}

export interface SplitStatement {
	readonly line: number;
	readonly sql: string;
	readonly settings?: Readonly<Record<string, string>>;
	readonly hint?: string;
}

export interface SplitReport {
	readonly statements: SplitStatement[];
	// Statements that the client gives to the parser of another dialect.
	otherDialect: number;
	// INSERT statements with inline data, and how many of them the probe of
	// the start of the data confirms.
	inlineData: number;
	inlineDataConfirmed: number;
	readonly unconfirmedInlineData: string[];
}

const lineOf = (text: string, offset: number) => text.slice(0, offset).split('\n').length;

// Splits one file as executeMultiQuery of ClientBase.cpp does. The judge
// finds the end of each statement: it parses the text up to the next
// semicolon, and a semicolon can only end a statement or stand in inline
// data.
export async function splitFile(text: string, judge: ParseJudge): Promise<SplitReport> {
	const report: SplitReport = {
		statements: [],
		otherDialect: 0,
		inlineData: 0,
		inlineDataConfirmed: 0,
		unconfirmedInlineData: [],
	};
	const settings: Record<string, string> = {};
	let dialect = 'clickhouse';
	let begin = testTagsLength(text);
	for (;;) {
		while (isAsciiWhitespace(text[begin])) begin++;
		if (begin >= text.length || nextSignificant(text, begin) === null) break;
		let candidateEnd = text.length;
		for (const token of tokens(text, begin)) {
			if (token.type === 'semicolon') {
				candidateEnd = token.start;
				break;
			}
		}
		if (dialect !== 'clickhouse') {
			report.otherDialect++;
			if (/^set\s+dialect\s*=\s*'clickhouse'\s*$/i.test(text.slice(begin, candidateEnd).trim())) dialect = 'clickhouse';
			begin = adjustQueryEnd(text, candidateEnd);
			continue;
		}
		const parse: Parse = await judge.parse(text.slice(begin, candidateEnd), parseSettings(settings));
		if (!parse.accepted) {
			// The client goes on after the line of the furthest token that the
			// parser read, which is the token of the error, and looks for the
			// hint up to there.
			const errorStart = begin + (parse.position ?? 0);
			const errorEnd = errorStart < candidateEnd ? nextToken(text, errorStart).end : errorStart;
			const newline = text.indexOf('\n', errorEnd);
			const lineEnd = newline < 0 ? text.length : newline;
			report.statements.push({
				line: lineOf(text, begin),
				sql: text.slice(begin, candidateEnd).trim(),
				settings: parseSettings(settings),
				hint: errorHint(text.slice(begin, lineEnd)),
			});
			begin = lineEnd;
			continue;
		}
		let statementEnd = candidateEnd;
		if (parse.hasInlineData) {
			const data = insertData(text, begin, candidateEnd);
			report.inlineData++;
			// The head without its data is a complete INSERT, which the judge
			// gives as a tree.
			const head = await judge.parse(text.slice(begin, data.start), parseSettings(settings));
			if (head.accepted && head.tree !== null) report.inlineDataConfirmed++;
			else report.unconfirmedInlineData.push(text.slice(begin, data.start));
			statementEnd = insertDataEnd(text, data);
		}
		const queryEnd = adjustQueryEnd(text, statementEnd);
		const sql = text.slice(begin, statementEnd).trim();
		const hint = errorHint(text.slice(begin, queryEnd));
		report.statements.push({ line: lineOf(text, begin), sql, settings: parseSettings(settings), hint });
		if (parse.tree?.type === 'SetQuery' && !hint) {
			for (const change of (parse.tree.changes as Array<{ name: string; value: { value: unknown } }>) ?? []) {
				if (change.name === 'dialect') dialect = String(change.value.value);
				else settings[change.name] = String(change.value.value);
			}
			for (const name of (parse.tree.default_settings as string[] | undefined) ?? []) {
				if (name === 'dialect') dialect = 'clickhouse';
				delete settings[name];
			}
		}
		begin = queryEnd;
	}
	return report;
}

// ---- The part of the full set that the repository keeps ----

// The constructs of a statement: each node type of its tree with the field
// that holds it and the type of its parent, each enum value and each flag
// that is true, each operator, and each keyword and symbol of the text with
// the one before it. A rejected statement is a construct of its own.
export function features(
	entry: SplitStatement,
	answer: Answer,
	tree: Tree | null,
	keywords: ReadonlySet<string>,
): Set<string> {
	const result = new Set<string>();
	const words: string[] = [];
	for (const token of tokens(entry.sql)) {
		if (token.type === 'whitespace' || token.type === 'comment') continue;
		const text = entry.sql.slice(token.start, token.end).toUpperCase();
		words.push(
			token.type === 'word'
				? (keywords.has(text) ? text : 'name')
				: token.type === 'other' || token.type === 'semicolon' || token.type === 'open' || token.type === 'close'
				? text
				: token.type,
		);
	}
	const prefix = answer.accepted ? '' : 'rejected ';
	words.forEach((word, index) => {
		result.add(`${prefix}word ${word}`);
		if (index > 0) result.add(`${prefix}pair ${words[index - 1]} ${word}`);
	});
	if (!answer.accepted) {
		// Each rejected statement is kept, because each shows an error position.
		result.add(`rejected statement ${entry.sql}`);
		return result;
	}
	const visit = (node: unknown, parent: string, field: string) => {
		if (Array.isArray(node)) {
			for (const item of node) visit(item, parent, field);
			return;
		}
		if (node === null || typeof node !== 'object') return;
		const object = node as Record<string, unknown>;
		const type = typeof object.type === 'string' ? object.type : 'value';
		result.add(`node ${parent}.${field} ${type}`);
		if (type === 'Function' && object.is_operator === true) result.add(`operator ${object.name}`);
		for (const [key, value] of Object.entries(object)) {
			if (value === true) result.add(`flag ${type}.${key}`);
			else if (typeof value === 'string' && key !== 'type' && /^[A-Z][A-Z_]+$/.test(value)) {
				result.add(`enum ${type}.${key} ${value}`);
			} else if (typeof value === 'object') visit(value, type, key);
		}
	};
	if (tree) visit(tree, '', '');
	return result;
}

// Keeps a statement if it has a construct that no statement before it has,
// with the shortest statements first.
export function choose<T extends { sql: string }>(items: readonly T[], featuresOf: (item: T) => Set<string>): T[] {
	const order = items.map((item, index) => ({ item, index })).sort((left, right) =>
		left.item.sql.length - right.item.sql.length || left.index - right.index
	);
	const seen = new Set<string>();
	const kept: Array<{ item: T; index: number }> = [];
	for (const candidate of order) {
		let isNew = false;
		for (const feature of featuresOf(candidate.item)) {
			if (!seen.has(feature)) {
				seen.add(feature);
				isNew = true;
			}
		}
		if (isNew) kept.push(candidate);
	}
	return kept.sort((left, right) => left.index - right.index).map((candidate) => candidate.item);
}

export function readKeywords(checkout: string): string[] {
	const header = readFileSync(join(checkout, 'src/Parsers/CommonParsers.h'), 'utf8');
	return [...new Set([...header.matchAll(/^\s*MR_MACROS\(\w+, "([^"]+)"\)/gm)].map((match) => match[1]))].sort();
}

type Entry = SplitStatement & { file: string };

async function main() {
	const directory = resolve(process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-clickhouse-tests'));
	const checkout = download(directory);
	for (const [path, hash] of Object.entries(upstreamFiles)) {
		const actual = upstreamHash(readFileSync(join(checkout, path), 'utf8'));
		if (actual !== hash) {
			throw new Error(
				`The code of ${path} changed (${actual}). Check the port of its rules in port.ts, then update the hash.`,
			);
		}
	}
	const files = readdirSync(join(checkout, testsPath)).filter((name) => name.endsWith('.sql')).sort();
	const decoder = new TextDecoder('utf-8', { fatal: true });
	const keywords = new Set(readKeywords(checkout).flatMap((keyword) => keyword.toUpperCase().split(' ')));
	await withJudge(async ({ judge }) => {
		const entries: Entry[] = [];
		const unconfirmed: string[] = [];
		const totals = {
			files: files.length,
			notUtf8: 0,
			statements: 0,
			otherDialect: 0,
			inlineData: 0,
			inlineDataConfirmed: 0,
		};
		let next = 0;
		await Promise.all(
			Array.from({ length: 16 }, async () => {
				while (next < files.length) {
					const name = files[next++];
					let text: string;
					try {
						text = decoder.decode(readFileSync(join(checkout, testsPath, name)));
					} catch {
						totals.notUtf8++;
						continue;
					}
					const report = await splitFile(text, judge);
					for (const statement of report.statements) entries.push({ file: `${testsPath}/${name}`, ...statement });
					totals.statements += report.statements.length;
					totals.otherDialect += report.otherDialect;
					totals.inlineData += report.inlineData;
					totals.inlineDataConfirmed += report.inlineDataConfirmed;
					unconfirmed.push(...report.unconfirmedInlineData.map((head) => `${name}: ${head}`));
				}
			}),
		);
		entries.sort((left, right) => (left.file < right.file ? -1 : left.file > right.file ? 1 : left.line - right.line));
		const distinct = new Map<string, Entry>();
		for (const entry of entries) {
			const key = JSON.stringify([entry.sql, entry.settings ?? {}]);
			if (!distinct.has(key)) distinct.set(key, entry);
		}
		const all = [...distinct.values()];
		judge.counts.clear();
		const answers = await checkAll(judge, all);
		const counts = new Map(judge.counts);
		const trees: Array<Tree | null> = new Array(all.length).fill(null);
		let index = 0;
		await Promise.all(
			Array.from({ length: 16 }, async () => {
				while (index < all.length) {
					const current = index++;
					if (!answers[current].accepted) continue;
					const parse = await judge.parse(all[current].sql, all[current].settings);
					trees[current] = parse.accepted ? parse.tree : null;
				}
			}),
		);
		for (const [key, value] of counts) judge.counts.set(key, value);
		const expectsSyntaxError = (hint: string | undefined) =>
			hint !== undefined && /\b(clientError|error)\b[^;]*\b(SYNTAX_ERROR|62)\b/.test(hint);
		const mismatches = all.flatMap((entry, current) => {
			const answer = answers[current];
			if (!answer.accepted && answer.code === 62 && !expectsSyntaxError(entry.hint)) {
				return [{ ...entry, answer, reason: 'rejected without a hint for a syntax error' }];
			}
			if (answer.accepted && expectsSyntaxError(entry.hint)) {
				return [{ ...entry, reason: 'accepted with a hint for a syntax error' }];
			}
			return [];
		});
		writeJsonLines(join(directory, 'corpus-full.json'), all);
		writeJsonLines(join(directory, 'corpus-full-oracle.json'), answers);
		writeJsonLines(join(directory, 'hint-mismatches.json'), mismatches);
		writeJsonLines(join(directory, 'unconfirmed-inline-data.json'), unconfirmed);
		const numbered = all.map((entry, current) => ({ entry, answer: answers[current], sql: entry.sql, current }));
		const kept = choose(numbered, (item) => features(item.entry, item.answer, trees[item.current], keywords));
		writeJsonLines(join(import.meta.dirname, 'corpus.json'), kept.map((item) => item.entry));
		writeJsonLines(join(import.meta.dirname, 'corpus-oracle.json'), kept.map((item) => item.answer));
		const license = readFileSync(join(checkout, 'LICENSE'), 'utf8');
		writeFileSync(
			join(import.meta.dirname, 'sources.json'),
			JSON.stringify(
				{
					repository: 'ClickHouse/ClickHouse',
					tag: server.tag,
					commit: server.commit,
					path: testsPath,
					license: 'Apache-2.0',
					copyright: license.split('\n')[0].trim(),
					licenseSha256: createHash('sha256').update(license).digest('hex'),
					...totals,
					distinct: all.length,
					accepted: answers.filter((answer) => answer.accepted).length,
					kept: kept.length,
					keptAccepted: kept.filter((item) => item.answer.accepted).length,
					hintMismatches: mismatches.length,
				},
				null,
				'\t',
			) + '\n',
		);
		console.log(totals, { distinct: all.length, kept: kept.length, mismatches: mismatches.length });
		printCounts(answers, judge);
	});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
