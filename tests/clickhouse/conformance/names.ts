// Compares the name problems of the ClickHouse dialect with the server. See "Name problems" in
// tests/clickhouse/conformance/README.md for the method.
//
// node tests/clickhouse/conformance/names.ts --oracle [directory]   replays the test files on the server and writes names-oracle.json
// node tests/clickhouse/conformance/names.ts                        prints the counts and every difference
// node tests/clickhouse/conformance/names.ts --write                writes the false problems to name-differences.json,
//                                                                   with the reasons of the entries that the file already has

import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
	type AstNode,
	createDocument,
	type SchemaDescription,
	type Statement,
	utils,
} from '../../../dialects/clickhouse/src/index.ts';
import { problemRules } from '../../../dialects/clickhouse/src/names.ts';
import { writesOf } from '../../../dialects/clickhouse/src/summary.ts';
import { type RunningServer, startServer } from './servers.ts';

const directory = import.meta.dirname;
export const nameOraclePath = join(directory, 'names-oracle.json');
export const nameDifferencesPath = join(directory, 'name-differences.json');

/** The current database of the replay. The test files name it through the query parameter CLICKHOUSE_DATABASE. */
export const currentDatabase = 'sql_names';
const namesUser = 'sql_oracle_names';

/** The tables of a statement: database name, then table name, then the columns. A database without tables exists without them. */
export type Tables = Record<string, Record<string, string[]>>;

export type NameAnswer = { readonly accepted: true } | {
	readonly accepted: false;
	readonly code: number;
	readonly message: string;
};

export interface NameOracleEntry {
	/** The test file, or undefined for a statement of names.json. */
	readonly file?: string;
	readonly sql: string;
	readonly tables: Tables;
	/** The tables of `tables` that are views, as `database.table`. */
	readonly views: readonly string[];
	readonly answer: NameAnswer;
}

/** A statement where the name problems and the server differ, with its reason. */
export interface NameDifference {
	readonly sql: string;
	/** The message of the server, or the empty text when the server resolves the statement. */
	readonly server: string;
	/** The messages of our name problems, joined by `; `. */
	readonly ours: string;
	readonly reason: string;
}

export interface NameComparison {
	readonly resolved: number;
	readonly rejectedForName: number;
	readonly falseProblems: readonly NameDifference[];
	readonly misses: readonly NameDifference[];
	/** Statements that the server rejects for a name, where our first problem has another code. */
	readonly otherCodes: readonly NameDifference[];
}

/**
 * The errors of names that the name problems cover: 47 an unknown identifier, 60 an unknown table, 207 an ambiguous
 * identifier, 81 an unknown database, 16 and 10 a column of INSERT or ALTER, and 390 the table of AS or SHOW CREATE.
 */
const nameCodes: ReadonlySet<number> = new Set([47, 60, 207, 81, 16, 10, 390]);

/** The engines that keep their data on the server and connect nowhere when they are created or read. */
const localEngines =
	/^(?:\w*MergeTree|Memory|Log|TinyLog|StripeLog|Null|Set|Join|Buffer|Merge|Distributed|Dictionary|File|GenerateRandom|EmbeddedRocksDB|Alias|View|MaterializedView)$/;

/** The statements of a test file that build the tables of the later statements. */
const setupKinds: ReadonlySet<string> = new Set([
	'createTable',
	'createTableAs',
	'createView',
	'createDictionary',
	'createDatabase',
	'drop',
	'detach',
	'renameObjects',
	'exchange',
	'alterTable',
]);

/** The actions of ALTER TABLE that change the columns and no data. */
const columnActions: ReadonlySet<string> = new Set([
	'addElement',
	'modifyElement',
	'alterElement',
	'renameColumn',
	'commentColumn',
	'removeColumnProperty',
	'alterColumnType',
]);

const queryKinds: ReadonlySet<string> = new Set(['select', 'setOperation']);

/** The settings of a SET that the replay does not pass on: the judge needs the analyzer, and the user stays readonly. */
const fixedSettings =
	/^(?:enable_analyzer|allow_experimental_analyzer|readonly|max_execution_time|dialect|implicit_select)$/;

/** True for a statement of a test file that builds tables, reaches no other system and runs no program. */
function isSetup(statement: Statement, sql: string): boolean {
	if (!setupKinds.has(statement.kind)) return false;
	if (statement.kind === 'alterTable' && !statement.actions.every((action) => columnActions.has(action.kind))) {
		return false;
	}
	if (statement.kind === 'createDictionary' && /\bSOURCE\s*\(\s*(?!CLICKHOUSE\b|NULL\b)/i.test(sql)) return false;
	if (utils.ast.findAll(statement as AstNode, 'engine').some((engine) => !localEngines.test(engine.name))) return false;
	return writesOf(statement).every((node) => node === (statement as AstNode));
}

/** The query that the judge asks about, or null: a query, also with FORMAT or SETTINGS, without INTO OUTFILE, that reaches no other system. */
function judgedQuery(statement: Statement): Statement | null {
	const query = statement.kind === 'queryOutput' && statement.outfile === null ? statement.statement : statement;
	if (!queryKinds.has(query.kind) || writesOf(statement).length > 0) return null;
	return statement;
}

/** The names of the relations that the statement names, as database and table. */
function namedRelations(statement: Statement): [string, string][] {
	const names: string[][] = [];
	utils.ast.walk(statement as AstNode, {
		enter(node) {
			if (node.kind === 'relation' || node.kind === 'insertTarget') names.push([...node.name]);
			else if (node.kind === 'inExpression' && node.set.kind === 'columnReference' && node.set.name.length <= 2) {
				names.push([...node.set.name]);
			} else if (node.kind === 'columnReference' && node.name.length >= 3) names.push(node.name.slice(0, 2));
		},
	});
	for (const relation of problemRules.statementNames(statement).relations) names.push([...relation.name]);
	return names.filter((name) => name.length <= 2).map((
		name,
	) => (name.length === 1 ? [currentDatabase, name[0]] : [name[0], name[1]]));
}

function quoted(text: string): string {
	return `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

async function rows(running: RunningServer, sql: string): Promise<Record<string, string>[]> {
	const result = await running.query(`${sql} FORMAT JSONEachRow`);
	if (result.status !== 200) throw new Error(result.text);
	return result.text.split('\n').filter((line) => line !== '').map((line) =>
		JSON.parse(line) as Record<string, string>
	);
}

/** The tables that the statement names, as the server has them now. EPHEMERAL columns cannot be read, so they are left out. */
async function tablesOf(running: RunningServer, statement: Statement): Promise<{ tables: Tables; views: string[] }> {
	const names = namedRelations(statement);
	const databases = [...new Set([currentDatabase, ...names.map(([database]) => database)])];
	const existing = new Set(
		(await rows(running, `SELECT name FROM system.databases WHERE name IN (${databases.map(quoted).join(', ')})`)).map((
			row,
		) => row.name),
	);
	const tables: Tables = {};
	const views: string[] = [];
	for (const database of databases) if (existing.has(database)) tables[database] = {};
	const pairs = names.filter(([database]) => existing.has(database));
	if (pairs.length === 0) return { tables, views };
	const condition = pairs.map(([database, table]) => `(database = ${quoted(database)} AND table = ${quoted(table)})`)
		.join(' OR ');
	for (
		const row of await rows(
			running,
			`SELECT database, name, engine FROM system.tables WHERE ${condition.replaceAll('table =', 'name =')}`,
		)
	) {
		(tables[row.database] as Record<string, string[]>)[row.name] = [];
		if (row.engine.endsWith('View')) views.push(`${row.database}.${row.name}`);
	}
	for (
		const row of await rows(
			running,
			`SELECT database, table, name FROM system.columns WHERE (${condition}) AND default_kind != 'EPHEMERAL' ORDER BY database, table, position`,
		)
	) tables[row.database]?.[row.table]?.push(row.name);
	return { tables, views };
}

function answerOf(status: number, text: string): NameAnswer {
	if (status === 200) return { accepted: true };
	const match = /^Code: (\d+)\. DB::Exception: ([\s\S]*?)(?: In scope [\s\S]*)?\. \(\w+\)/.exec(text);
	return {
		accepted: false,
		code: match === null ? -1 : Number(match[1]),
		message: match === null ? text.trim() : match[2],
	};
}

/** Replays the test files of the stored corpus and asks the server about each of its queries in the state of that point. */
async function writeOracle(checkout: string): Promise<void> {
	const corpus = JSON.parse(readFileSync(join(directory, 'corpus.json'), 'utf8')) as { file: string; sql: string }[];
	const wanted = new Map<string, Set<string>>();
	for (const entry of corpus) {
		const list = wanted.get(entry.file) ?? new Set<string>();
		list.add(entry.sql);
		wanted.set(entry.file, list);
	}
	const running = await startServer();
	const entries: NameOracleEntry[] = [];
	await running.query(`DROP DATABASE IF EXISTS ${currentDatabase} SYNC`);
	const ownDatabases = new Set((await rows(running, 'SELECT name FROM system.databases')).map((row) => row.name));
	const ownTables = new Set(
		(await rows(running, "SELECT name FROM system.tables WHERE database = 'default'")).map((row) => row.name),
	);
	const run = (sql: string, settings: Record<string, string>, user?: string) =>
		running.query(sql, {
			...(user === undefined ? {} : { user }),
			settings: {
				database: currentDatabase,
				param_CLICKHOUSE_DATABASE: currentDatabase,
				param_CLICKHOUSE_DATABASE_1: `${currentDatabase}_1`,
				max_execution_time: '5',
				...settings,
			},
		});
	const cleanUp = async (): Promise<void> => {
		for (const row of await rows(running, 'SELECT name FROM system.databases')) {
			if (!ownDatabases.has(row.name)) await running.query(`DROP DATABASE IF EXISTS \`${row.name}\` SYNC`);
		}
		for (const row of await rows(running, "SELECT name FROM system.tables WHERE database = 'default'")) {
			if (!ownTables.has(row.name)) await running.query(`DROP TABLE IF EXISTS default.\`${row.name}\` SYNC`);
		}
	};
	try {
		await running.query(`CREATE USER IF NOT EXISTS ${namesUser} IDENTIFIED WITH no_password SETTINGS readonly = 2`);
		await running.query(`GRANT SELECT, SHOW ON *.* TO ${namesUser}`);
		let fileCount = 0;
		for (const [file, sqls] of wanted) {
			if (++fileCount % 200 === 0) console.log(`${fileCount} of ${wanted.size} files, ${entries.length} statements`);
			await cleanUp();
			await running.query(`CREATE DATABASE ${currentDatabase}`);
			const text = readFileSync(join(checkout, file), 'utf8');
			const document = createDocument(text);
			const settings: Record<string, string> = {};
			for (const parsed of document.statements) {
				const sql = text.slice(parsed.start, parsed.end);
				let statement: Statement;
				try {
					statement = document.ast(parsed);
				} catch {
					continue;
				}
				// After USE, the unqualified names of the file mean another database.
				if (statement.kind === 'use') break;
				if (statement.kind === 'setSettings') {
					for (const setting of statement.settings) {
						if (
							setting.value !== null && setting.value.kind !== 'settingDefault' && setting.value.kind !== 'mapLiteral'
							&& !fixedSettings.test(setting.name)
						) {
							settings[setting.name] = setting.value.kind === 'stringLiteral'
								? setting.value.value
								: text.slice(setting.value.start, setting.value.end);
						}
					}
					continue;
				}
				if (sqls.has(sql) && judgedQuery(statement) !== null) {
					const result = await run(`EXPLAIN QUERY TREE ${sql}`, settings, namesUser);
					entries.push({
						file,
						sql,
						...(await tablesOf(running, statement)),
						answer: answerOf(result.status, result.text),
					});
				} else if (isSetup(statement, sql)) {
					await run(sql, settings);
				}
			}
		}
		await cleanUp();
	} finally {
		await running.query(`DROP USER IF EXISTS ${namesUser}`);
		running.stop();
	}
	writeFileSync(nameOraclePath, `[\n${entries.map((entry) => JSON.stringify(entry)).join(',\n')}\n]\n`);
	console.log(`${entries.length} statements of ${wanted.size} files`);
}

export function readNameOracle(): NameOracleEntry[] {
	return JSON.parse(readFileSync(nameOraclePath, 'utf8')) as NameOracleEntry[];
}

/** The schema description of the tables of an entry. Each database that the server has is complete for the names of the statement. */
export function schemaOf(entry: NameOracleEntry): SchemaDescription {
	const views = new Set(entry.views);
	return {
		schemas: Object.entries(entry.tables).map(([database, tables]) => ({
			name: database,
			relations: Object.entries(tables).map(([name, columns]) => ({
				name,
				kind: views.has(`${database}.${name}`) ? ('view' as const) : ('table' as const),
				columns: columns.map((column) => ({ name: column })),
			})),
		})),
		searchPath: [currentDatabase],
	};
}

export function compareNames(entries: readonly NameOracleEntry[]): NameComparison {
	const falseProblems: NameDifference[] = [];
	const misses: NameDifference[] = [];
	const otherCodes: NameDifference[] = [];
	let resolved = 0;
	let rejectedForName = 0;
	for (const entry of entries) {
		const answer = entry.answer;
		if (!answer.accepted && !nameCodes.has(answer.code)) continue;
		const problems = createDocument(entry.sql, { schema: schemaOf(entry) }).nameProblems();
		const ours = problems.map((problem) => problem.message).join('; ');
		const server = answer.accepted ? '' : `${answer.code}: ${answer.message}`;
		if (answer.accepted) {
			resolved++;
			if (problems.length > 0) falseProblems.push({ sql: entry.sql, server, ours, reason: '' });
		} else {
			rejectedForName++;
			if (problems.length === 0) misses.push({ sql: entry.sql, server, ours, reason: '' });
			else if (problems[0].code !== String(answer.code)) otherCodes.push({ sql: entry.sql, server, ours, reason: '' });
		}
	}
	return { resolved, rejectedForName, falseProblems, misses, otherCodes };
}

function readKnown(): NameDifference[] {
	try {
		return JSON.parse(readFileSync(nameDifferencesPath, 'utf8')) as NameDifference[];
	} catch {
		return [];
	}
}

export function differenceKey(item: NameDifference): string {
	return JSON.stringify([item.sql, item.server, item.ours]);
}

if (import.meta.main) {
	if (process.argv[2] === '--oracle') {
		await writeOracle(
			join(resolve(process.argv[3] ?? join(homedir(), '.cache', 'open-grammar-clickhouse-tests')), 'ClickHouse'),
		);
	} else {
		const result = compareNames(readNameOracle());
		const percent = (count: number, total: number): string =>
			`${count} of ${total} (${((count / total) * 100).toFixed(2)}%)`;
		console.log(
			`False problems: ${percent(result.falseProblems.length, result.resolved)} statements that the server resolves.`,
		);
		console.log(
			`Misses: ${percent(result.misses.length, result.rejectedForName)} statements that the server rejects for a name.`,
		);
		console.log(`Other codes: ${result.otherCodes.length}.`);
		if (process.argv[2] === '--write') {
			const reasons = new Map(readKnown().map((item) => [differenceKey(item), item.reason]));
			const items = result.falseProblems.map((item) => ({ ...item, reason: reasons.get(differenceKey(item)) ?? '' }));
			writeFileSync(nameDifferencesPath, `[\n${items.map((item) => `\t${JSON.stringify(item)}`).join(',\n')}\n]\n`);
		} else {
			for (const item of result.falseProblems) console.log(`false problem: ${JSON.stringify(item)}`);
			for (const item of result.misses) console.log(`miss: ${JSON.stringify(item)}`);
			for (const item of result.otherCodes) console.log(`other code: ${JSON.stringify(item)}`);
		}
	}
}
