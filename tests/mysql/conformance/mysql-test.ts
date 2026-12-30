// Downloads the mysql-test suite of a pinned MySQL tag, extracts its SQL
// statements and asks the oracle about them. The suite is GPL-2.0, so the
// download, the statements and the answers stay outside of the repository.
//
// Usage: node tests/mysql/conformance/mysql-test.ts [directory]
// The default directory is ~/.cache/open-grammar-mysql-test.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAll, mysqlTarget, type OracleTarget, printReports } from './oracle.ts';

/** A tag of a server repository whose mysql-test directory holds the suite. */
export interface MysqlTestSource {
	readonly repository: string;
	readonly tag: string;
}

export const mysqlTestSource: MysqlTestSource = {
	repository: 'https://github.com/mysql/mysql-server.git',
	tag: 'mysql-9.7.4',
};
const repositoryRoot = resolve(import.meta.dirname, '..', '..', '..');

export interface MysqlTestStatement {
	readonly file: string;
	readonly line: number;
	readonly sql: string;
	// The delimiter of the mysql client that ends the statement, when it is not ";".
	readonly delimiter?: string;
	// The reason why the oracle does not check the statement, if there is one.
	readonly skip?: 'expected error' | 'unresolved variable';
}

// Refuses a directory inside the repository, so that no GPL-2.0 text can be
// committed by mistake.
export function outsideRepository(directory: string): string {
	const absolute = resolve(directory);
	const path = relative(repositoryRoot, absolute);
	if (path === '' || (!path.startsWith('..') && !path.startsWith(sep))) {
		throw new Error(
			`${absolute} is inside the repository. Choose a directory outside of ${repositoryRoot}, because mysql-test is GPL-2.0.`,
		);
	}
	return absolute;
}

export function downloadMysqlTest(directory: string, from: MysqlTestSource = mysqlTestSource): string {
	const source = join(outsideRepository(directory), from.tag);
	if (existsSync(join(source, 'mysql-test'))) return join(source, 'mysql-test');
	mkdirSync(source, { recursive: true });
	const git = (...args: string[]) => execFileSync('git', ['-C', source, ...args], { stdio: 'inherit' });
	git('init', '--quiet');
	git('remote', 'add', 'origin', from.repository);
	git('sparse-checkout', 'set', '--no-cone', '/mysql-test/**/*.test', '/mysql-test/**/*.inc');
	git('fetch', '--quiet', '--depth', '1', '--filter=blob:none', 'origin', 'tag', from.tag);
	git('-c', 'advice.detachedHead=false', 'checkout', '--quiet', from.tag);
	return join(source, 'mysql-test');
}

// The commands of the mysqltest language, from the mysqltest manual. A
// command that starts with one of these words is not SQL.
const commands = new Set(
	(
		'append_file assert cat_file change_user character_set chmod connect connection copy_file copy_files_wildcard dec delimiter die '
		+ 'diff_files dirty_close disconnect echo end end_timer error eval exec exec_in_background execw exit expr file_exists force-cpdir '
		+ 'force-rmdir horizontal_results if inc let list_files list_files_append_file list_files_write_file lowercase_result mkdir '
		+ 'move_file output partially_sorted_result perl ping query query_attributes query_get_value query_horizontal query_vertical '
		+ 'real_sleep reap remove_file remove_files_wildcard replace_column replace_numeric_round replace_regex replace_result '
		+ 'reset_connection result_format rmdir save_master_pos send send_eval send_quit send_shutdown shutdown_server skip '
		+ 'skip_if_hypergraph sleep sorted_result source start_timer sync_slave_with_master sync_with_master system vertical_results '
		+ 'wait_for_slave_to_stop while write_file'
	).split(' '),
);
// The commands that send their argument to the server as SQL.
const sqlCommands = new Set(['eval', 'send', 'send_eval', 'query', 'query_horizontal', 'query_vertical']);
const blockCommands = new Set(['perl', 'write_file', 'append_file']);

function isCommandWord(word: string): boolean {
	return commands.has(word) || word.startsWith('disable_') || word.startsWith('enable_');
}

// Splits one .test file into statements the way mysqltest reads it. Lines
// that start with "#" are comments, lines that start with "--" are
// commands, and everything else is a command or SQL that ends at the
// current delimiter outside of quotes and comments.
export function extractStatements(file: string, text: string): MysqlTestStatement[] {
	const statements: MysqlTestStatement[] = [];
	const variables = new Map<string, string>();
	const lines = text.split('\n');
	let delimiter = ';';
	let isErrorExpected = false;
	let pending = '';
	let pendingLine = 0;
	let blockEnd: string | null = null;

	const variablePattern = /\$([A-Za-z_][A-Za-z0-9_]*)|\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
	const setVariable = (assignment: string) => {
		const match = /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]*)$/.exec(assignment.trim());
		if (!match) return;
		const value = match[2].trim();
		if (value.includes('`') || value.includes('$')) variables.delete(match[1]);
		else variables.set(match[1], value);
	};
	const expand = (sql: string): string | null => {
		let isResolved = true;
		const expanded = sql.replace(variablePattern, (whole, name: string | undefined, braced: string | undefined) => {
			const value = variables.get((name ?? braced)!);
			if (value === undefined) isResolved = false;
			return value ?? whole;
		});
		return isResolved ? expanded : null;
	};
	const addSql = (sql: string, line: number, shouldExpand: boolean) => {
		const trimmed = sql.trim();
		if (trimmed === '') return;
		let skip: MysqlTestStatement['skip'];
		let text = trimmed;
		if (shouldExpand) {
			const expanded = expand(trimmed);
			if (expanded === null) skip = 'unresolved variable';
			else text = expanded;
		}
		if (isErrorExpected) skip = 'expected error';
		isErrorExpected = false;
		statements.push({ file, line, sql: text, ...(delimiter === ';' ? {} : { delimiter }), ...(skip ? { skip } : {}) });
	};
	const handleCommand = (command: string, line: number, isLineCommand: boolean) => {
		const trimmed = command.trim();
		const word = /^[A-Za-z_-]*/.exec(trimmed)![0].toLowerCase();
		const argument = trimmed.slice(word.length).trim();
		if (word === 'delimiter') {
			delimiter = isLineCommand ? argument : argument.split(/\s/)[0];
			return;
		}
		if (word === 'error') {
			isErrorExpected = true;
			return;
		}
		if (word === 'let') {
			setVariable(argument);
			return;
		}
		if (blockCommands.has(word)) {
			// "perl [terminator]" and "write_file file [terminator]".
			const parts = argument.split(/\s+/).filter((part) => part !== '');
			blockEnd = (word === 'perl' ? parts[0] : parts[1]) ?? 'EOF';
			return;
		}
		if (sqlCommands.has(word) && argument !== '') addSql(argument, line, word.includes('eval'));
	};

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		const trimmedLine = line.trim();
		if (blockEnd !== null) {
			if (trimmedLine === blockEnd || trimmedLine === `${blockEnd};`) blockEnd = null;
			continue;
		}
		if (pending === '') {
			if (trimmedLine === '' || trimmedLine.startsWith('#')) continue;
			if (trimmedLine.startsWith('--')) {
				handleCommand(trimmedLine.slice(2), index + 1, true);
				continue;
			}
			const word = /^[A-Za-z_-]*/.exec(trimmedLine)![0].toLowerCase();
			if (trimmedLine === '}' || trimmedLine === '{' || trimmedLine.startsWith('} ')) continue;
			if ((word === 'if' || word === 'while') && /^\w+\s*\(/.test(trimmedLine)) {
				// The block opens with "{" on this line or the next one.
				if (!trimmedLine.endsWith('{') && lines[index + 1]?.trim() === '{') index++;
				continue;
			}
			pendingLine = index + 1;
		}
		pending += (pending === '' ? '' : '\n') + line;
		for (let end = findDelimiter(pending, delimiter); end !== -1; end = findDelimiter(pending, delimiter)) {
			const command = pending.slice(0, end);
			pending = pending.slice(end + delimiter.length);
			const word = /^\s*([A-Za-z_-]*)/.exec(command)![1].toLowerCase();
			if (isCommandWord(word)) handleCommand(command, pendingLine, false);
			else addSql(command, pendingLine, false);
			if (blockEnd !== null || pending.trim() === '' || pending.trim().startsWith('#')) {
				pending = '';
				break;
			}
			pendingLine = index + 1;
		}
	}
	return statements;
}

// Returns the index of the delimiter outside of quotes and comments, or -1.
function findDelimiter(text: string, delimiter: string): number {
	let quote: string | null = null;
	for (let index = 0; index < text.length; index++) {
		const character = text[index];
		if (quote !== null) {
			if (character === '\\' && quote !== '`') index++;
			else if (character === quote) quote = null;
			continue;
		}
		if (character === "'" || character === '"' || character === '`') {
			quote = character;
			continue;
		}
		if (text.startsWith('/*', index) && !text.startsWith('/*!', index)) {
			const close = text.indexOf('*/', index + 2);
			if (close === -1) return -1;
			index = close + 1;
			continue;
		}
		if (text.startsWith(delimiter, index)) return index;
	}
	return -1;
}

function findFiles(directory: string, extensions: readonly string[]): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(directory, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && extensions.some((extension) => entry.name.endsWith(extension))) {
			files.push(join(entry.parentPath, entry.name));
		}
	}
	return files.sort();
}

// mysqltest sends the bytes of a file as they are. Most files are UTF-8,
// and the others are read as latin1.
function readText(path: string): string {
	const bytes = readFileSync(path);
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return bytes.toString('latin1');
	}
}

// The .test files are the tests. The .inc files are parts that the tests
// include, and they count only when a ported statement is compared.
export function readMysqlTestStatements(
	mysqlTestDirectory: string,
	extensions: readonly string[] = ['.test'],
): MysqlTestStatement[] {
	const statements: MysqlTestStatement[] = [];
	for (const path of findFiles(mysqlTestDirectory, extensions)) {
		statements.push(...extractStatements(relative(mysqlTestDirectory, path), readText(path)));
	}
	return statements;
}

// Two statements count as the same when they differ only in white space,
// letter case and a final semicolon.
export function normalizeStatement(sql: string): string {
	return sql.replace(/\s+/g, ' ').trim().replace(/\s*;$/, '').toLowerCase();
}

/** Downloads the suite into the directory, extracts its statements, asks the servers of the target and writes the answers. */
export async function runMysqlTest(from: MysqlTestSource, target: OracleTarget, directory: string) {
	const mysqlTestDirectory = downloadMysqlTest(outsideRepository(directory), from);
	const statements = readMysqlTestStatements(mysqlTestDirectory);
	const skipped = new Map<string, number>();
	for (const statement of statements) {
		if (statement.skip) skipped.set(statement.skip, (skipped.get(statement.skip) ?? 0) + 1);
	}
	const unique = new Map<string, MysqlTestStatement>();
	for (const statement of statements) {
		if (!statement.skip && !unique.has(statement.sql)) unique.set(statement.sql, statement);
	}
	console.log(`Statements: ${statements.length}`);
	for (const [reason, count] of skipped) console.log(`  skipped for ${reason}: ${count}`);
	console.log(`Distinct statements that the oracle checks: ${unique.size}`);
	const checked = [...unique.values()];
	const { answers, reports } = await checkAll(checked, target);
	const outputPath = join(directory, `${from.tag}-answers.json`);
	writeFileSync(
		outputPath,
		'[\n' + checked.map((statement, index) => JSON.stringify({ ...statement, answers: answers[index] })).join(',\n')
			+ '\n]\n',
	);
	printReports(answers, reports, target.title);
	console.log(`The answers are in ${outputPath}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	await runMysqlTest(
		mysqlTestSource,
		mysqlTarget,
		process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-mysql-test'),
	);
}
