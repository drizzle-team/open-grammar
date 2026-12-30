// Compares the name problems of the MySQL dialect with a MySQL server on the queries and writes of the corpus.
// See "Name problems" in tests/mysql/conformance/README.md for the method.
//
// node tests/mysql/conformance/names.ts --oracle   asks the server and writes tests/mysql/conformance/names-oracle.json
// node tests/mysql/conformance/names.ts            prints the counts and every difference
// node tests/mysql/conformance/names.ts --write    writes the false problems to tests/mysql/conformance/name-differences.json,
//                                             with the reasons of the entries that the file already has

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	type AstNode,
	createDocument,
	type SchemaDescription,
	type Statement,
	utils,
} from '../../../dialects/mysql/src/index.ts';
import { problemRules } from '../../../dialects/mysql/src/names.ts';
import { dataDir } from './conformance.ts';
import { servers, startServer } from './servers.ts';

export const nameOraclePath = join(dataDir, 'names-oracle.json');
export const nameDifferencesPath = join(dataDir, 'name-differences.json');

/** The server version of the answers. */
export const nameServerVersion = '9.7.4';

/** The default database of the session, which holds the tables of an unqualified name. */
const currentDatabase = 'sql_names';

/** The column of a table that the statement names without a column. No statement of the corpus names it. */
const fillerColumn = 'sql_names_filler';

const corpusFiles = ['ported.json', 'extra.sql.json', 'definition.sql.json', 'programs.sql.json', 'names.sql.json'];

/** The statements of names.sql.json ask about the rules of names, so they share these tables, with columns that two tables have. */
const ownTables: Tables = {
	[currentDatabase]: { t: ['a', 'b', 'c'], u: ['a', 'd'], T: ['z'], n1: ['k', 'x'], n2: ['k', 'y'] },
	q: { t: ['a', 'e'] },
};

/** The statements that PREPARE resolves without running them. */
const queryKinds: ReadonlySet<string> = new Set([
	'select',
	'values',
	'setOperation',
	'parenthesizedQuery',
	'insert',
	'update',
	'delete',
	'createTableAs',
]);

/**
 * The statements that name tables or columns outside a query, and that do no harm when they run in the empty databases of
 * the tool. GRANT changes the accounts of the server and CALL needs a procedure, so they are left out.
 */
const runKinds: ReadonlySet<string> = new Set([
	'createView',
	'alterView',
	'alterTable',
	'createIndex',
	'createTable',
	'createTableLike',
	'createTrigger',
	'renameTables',
	'truncate',
	'drop',
	'dropIndex',
	'lockTables',
	'handlerOpen',
	'loadData',
	'maintenance',
	'show',
	'showCreate',
	'describe',
	'flushTables',
	'cacheIndex',
	'loadIndex',
	'setVariables',
	'doExpressions',
]);

/** A statement that runs only when it names no system database, sets only user variables, and locks or drops only tables. */
function isHarmless(statement: Statement, sql: string): boolean {
	if (
		/\b(?:mysql|sys|performance_schema|information_schema)\s*\.|`(?:mysql|sys|performance_schema|information_schema)`/i
			.test(sql)
	) return false;
	if (statement.kind === 'setVariables') {
		return statement.assignments.every((item) =>
			item.kind === 'variableSetting' && item.variable.kind === 'userVariable'
		);
	}
	if (statement.kind === 'drop') return statement.objectType === 'table' || statement.objectType === 'view';
	if (statement.kind === 'flushTables') return statement.tables.length > 0;
	return true;
}

const systemDatabases: ReadonlySet<string> = new Set(['information_schema', 'mysql', 'performance_schema', 'sys']);

/**
 * The errors of names that the name problems cover: 1054 unknown column, 1052 ambiguous column, 1146 missing table, 1051
 * unknown table, 1091 a column of DROP COLUMN, 1072 a column of an index and 1824 the table of a foreign key.
 */
const nameCodes: ReadonlySet<number> = new Set([1054, 1052, 1146, 1051, 1091, 1072, 1824]);

/** The tables of a statement: database name, then table name, then the column names. */
export type Tables = Record<string, Record<string, string[]>>;

export type NameAnswer = { readonly accepted: true } | {
	readonly accepted: false;
	readonly code: number;
	readonly message: string;
};

export interface NameOracleEntry {
	readonly sql: string;
	readonly sqlMode?: string;
	/** True for a statement that the server runs, because PREPARE does not resolve its names. */
	readonly isRun?: boolean;
	readonly tables: Tables;
	readonly answer: NameAnswer;
	/** The answer when each table has only the filler column. */
	readonly fillerAnswer: NameAnswer;
}

/** A statement where the name problems and the server differ, with its reason. */
export interface NameDifference {
	readonly sql: string;
	readonly sqlMode?: string;
	/** True for the tables with only the filler column. */
	readonly withFiller?: boolean;
	/** The message of the server, or the empty text when the server resolves the statement. */
	readonly server: string;
	/** The messages of our name problems, joined by `; `. */
	readonly ours: string;
	readonly reason: string;
}

export interface NameComparison {
	/** The statements that the server resolves. */
	readonly resolved: number;
	/** The statements that the server rejects for a name. */
	readonly rejectedForName: number;
	/** Statements that the server rejects for another reason. They count in neither group. */
	readonly rejectedOtherwise: number;
	/** Name problems on a statement that the server resolves. */
	readonly falseProblems: readonly NameDifference[];
	/** Statements that the server rejects for a name, where we give no problem. */
	readonly misses: readonly NameDifference[];
	/** Statements that the server rejects for a name, where our first message is another one. */
	readonly otherMessages: readonly NameDifference[];
}

/**
 * The queries and writes of the corpus files that parse without errors and have an AST, each text with a sql_mode once,
 * with the tables that the server gets for them.
 */
export function readNameCorpus(): {
	readonly sql: string;
	readonly sqlMode?: string;
	readonly isRun?: boolean;
	readonly tables: Tables;
}[] {
	const seen = new Set<string>();
	const statements: { sql: string; sqlMode?: string; isRun?: boolean; tables: Tables }[] = [];
	for (const file of corpusFiles) {
		for (const entry of JSON.parse(readFileSync(join(dataDir, file), 'utf8')) as { sql: string; sqlMode?: string }[]) {
			const key = JSON.stringify([entry.sql, entry.sqlMode ?? '']);
			if (seen.has(key)) continue;
			seen.add(key);
			const document = createDocument(entry.sql, entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode });
			if (document.statements.length !== 1 || document.errors.length > 0) continue;
			let ast: Statement;
			try {
				ast = document.ast(0);
			} catch {
				continue;
			}
			const isRun = runKinds.has(ast.kind) && isHarmless(ast, entry.sql);
			if (queryKinds.has(ast.kind) || isRun) {
				statements.push({
					sql: entry.sql,
					...(entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode }),
					...(isRun ? { isRun } : {}),
					tables: file === 'names.sql.json' ? ownTables : tablesOf(ast),
				});
			}
		}
	}
	return statements;
}

/**
 * The tables that a statement names, each with the columns that the statement gives it: a column with a qualifier goes to
 * the table of that qualifier, a column without one goes to the first table of the statement, unless the statement itself
 * defines that name (an alias of a select list, a column of a CTE, of a derived table, of JSON_TABLE or of a row alias).
 * The names of USING go to the first table of each side. A CTE name is no table, and neither is a name of a system database.
 */
export function tablesOf(statement: Statement): Tables {
	const node = statement as AstNode;
	const commonTableExpressions = new Set(
		utils.ast.findAll(node, 'commonTableExpression').map((definition) => definition.name),
	);
	const ownNames = new Set<string>();
	for (const definition of utils.ast.findAll(node, 'commonTableExpression')) {
		for (const column of definition.columns) ownNames.add(column.toLowerCase());
	}
	for (const target of utils.ast.findAll(node, 'target')) {
		if (target.alias !== null) ownNames.add(target.alias.toLowerCase());
	}
	for (const alias of utils.ast.findAll(node, 'alias')) {
		for (const column of alias.columns) ownNames.add(column.toLowerCase());
	}
	for (const kind of ['ordinalityColumn', 'jsonTableValueColumn', 'jsonTableExistsColumn'] as const) {
		for (const column of utils.ast.findAll(node, kind)) {
			ownNames.add(column.name.toLowerCase());
		}
	}
	for (const alias of utils.ast.findAll(node, 'rowAlias')) {
		for (const column of alias.columns) ownNames.add(column.toLowerCase());
	}
	const tables: { database: string; name: string; alias: string | null; columns: Set<string> }[] = [];
	const tableOf = (name: readonly string[], alias: string | null): (typeof tables)[number] | undefined => {
		if (name.length === 1 && commonTableExpressions.has(name[0])) return undefined;
		const database = name.length === 2 ? name[0] : currentDatabase;
		if (systemDatabases.has(database.toLowerCase())) return undefined;
		const table = { database, name: name[name.length - 1], alias, columns: new Set<string>() };
		tables.push(table);
		return table;
	};
	const relationTables = new Map<AstNode, (typeof tables)[number]>();
	// The tables and columns that the statement names outside a query.
	const outsideColumns = new Map<(typeof tables)[number], string[]>();
	for (const relation of problemRules.statementNames(statement).relations) {
		// CREATE TABLE checks the keys of the new table, which the server must not have before.
		if (statement.kind === 'createTable' && relation.name.join('.') === statement.name.join('.')) continue;
		const table = tableOf(relation.name, null);
		if (table !== undefined) outsideColumns.set(table, (relation.columns ?? []).map((column) => column.name));
	}
	utils.ast.walk(node, {
		enter(child) {
			if (child.kind === 'relation') {
				const table = tableOf(child.name, child.alias?.name ?? null);
				if (table !== undefined) relationTables.set(child, table);
			} else if (child.kind === 'insertTarget') {
				tableOf(child.name, null);
			}
		},
	});
	const byQualifier = (qualifier: readonly string[]): (typeof tables)[number] | undefined => {
		const name = qualifier[qualifier.length - 1];
		if (qualifier.length === 2) {
			return tables.find((table) => table.database === qualifier[0] && table.name === name && table.alias === null);
		}
		return tables.find((table) => table.alias === name)
			?? tables.find((table) => table.alias === null && table.name === name);
	};
	const add = (qualifier: readonly string[], column: string): void => {
		if (qualifier.length === 0) {
			if (!ownNames.has(column.toLowerCase())) tables[0]?.columns.add(column);
		} else {
			byQualifier(qualifier)?.columns.add(column);
		}
	};
	const firstTable = (item: AstNode): (typeof tables)[number] | undefined => {
		const relation = utils.ast.find(item, 'relation');
		return relation === null ? undefined : relationTables.get(relation);
	};
	utils.ast.walk(node, {
		enter(child) {
			if (child.kind === 'columnReference' && child.name.length <= 3) {
				add(child.name.slice(0, -1), child.name[child.name.length - 1]);
			} else if (child.kind === 'assignmentTarget') add(child.qualifier, child.name);
			else if (child.kind === 'join') {
				for (const name of child.using) {
					for (const side of [child.left, child.right]) firstTable(side)?.columns.add(name);
				}
			}
		},
	});
	for (const [table, columns] of outsideColumns) for (const column of columns) table.columns.add(column);
	const result: Tables = {};
	for (const table of tables) {
		const database = (result[table.database] ??= {});
		const columns = (database[table.name] ??= []);
		for (const column of table.columns) {
			if (!columns.some((known) => known.toLowerCase() === column.toLowerCase())) columns.push(column);
		}
	}
	return result;
}

/** The schema description of the tables, with the current database as the search path. */
export function describeTables(tables: Tables): SchemaDescription {
	const databases = new Set([currentDatabase, ...Object.keys(tables)]);
	return {
		schemas: [...databases].map((name) => ({
			name,
			relations: Object.entries(tables[name] ?? {}).map(([table, columns]) => ({
				name: table,
				kind: 'table' as const,
				columns: (columns.length === 0 ? [fillerColumn] : columns).map((column) => ({ name: column })),
			})),
		})),
		searchPath: [currentDatabase],
	};
}

function quoted(name: string): string {
	return `\`${name.replaceAll('`', '``')}\``;
}

/** Asks the server: each statement gets its tables in empty databases, and PREPARE resolves its names without running it. */
async function askServer(): Promise<void> {
	const server = servers.find((item) => item.version === nameServerVersion);
	if (server === undefined) throw new Error(`No server ${nameServerVersion} in servers.ts.`);
	const running = await startServer(server);
	let connection = await running.connect();
	const entries: NameOracleEntry[] = [];
	try {
		const ask = async (
			statement: { readonly sql: string; readonly sqlMode?: string; readonly isRun?: boolean },
			tables: Tables,
		): Promise<NameAnswer> => {
			const databases = [...new Set([currentDatabase, ...Object.keys(tables)])];
			await connection.query("SET SESSION sql_mode = ''");
			for (const database of databases) {
				await connection.query(`DROP DATABASE IF EXISTS ${quoted(database)}`);
				await connection.query(`CREATE DATABASE ${quoted(database)}`);
				for (const [table, columns] of Object.entries(tables[database] ?? {})) {
					const definitions = (columns.length === 0 ? [fillerColumn] : columns).map((column) =>
						`${quoted(column)} varchar(64)`
					);
					await connection.query(`CREATE TABLE ${quoted(database)}.${quoted(table)} (${definitions.join(', ')})`);
				}
			}
			await connection.query(`USE ${quoted(currentDatabase)}`);
			await connection.query('SET SESSION sql_mode = ?', [
				statement.sqlMode
					?? 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION',
			]);
			let answer: NameAnswer;
			try {
				if (statement.isRun === true) {
					const [rows] = await connection.query(statement.sql);
					// ANALYZE, CHECK, OPTIMIZE and REPAIR TABLE, CACHE INDEX and LOAD INDEX report a missing table in a row.
					const missing = Array.isArray(rows)
						? (rows as Record<string, unknown>[]).find((row) =>
							String(row.Msg_type).toLowerCase() === 'error' && /^Table '.*' doesn't exist$/.test(String(row.Msg_text))
						)
						: undefined;
					answer = missing === undefined
						? { accepted: true }
						: { accepted: false, code: 1146, message: String(missing.Msg_text) };
				} else {
					await connection.query(
						`SET @sql_names_text = CONVERT(X'${Buffer.from(statement.sql, 'utf8').toString('hex')}' USING utf8mb4)`,
					);
					await connection.query('PREPARE sql_names_statement FROM @sql_names_text');
					await connection.query('DEALLOCATE PREPARE sql_names_statement');
					answer = { accepted: true };
				}
			} catch (error) {
				const { errno, sqlMessage } = error as { errno: number; sqlMessage: string };
				answer = { accepted: false, code: errno, message: sqlMessage };
			}
			if (statement.isRun === true) {
				// A statement that runs can leave a transaction, a lock or a handler open, which the next session does not have.
				await connection.end();
				connection = await running.connect();
			}
			await connection.query("SET SESSION sql_mode = ''");
			for (const database of databases) await connection.query(`DROP DATABASE IF EXISTS ${quoted(database)}`);
			return answer;
		};
		for (const statement of readNameCorpus()) {
			const answer = await ask(statement, statement.tables);
			const fillerAnswer = await ask(statement, fillerTablesOf(statement.tables));
			entries.push({
				sql: statement.sql,
				...(statement.sqlMode === undefined ? {} : { sqlMode: statement.sqlMode }),
				...(statement.isRun === true ? { isRun: true } : {}),
				tables: statement.tables,
				answer,
				fillerAnswer,
			});
		}
	} finally {
		await connection.end();
		running.stop();
	}
	writeFileSync(nameOraclePath, `[\n${entries.map((entry) => `\t${JSON.stringify(entry)}`).join(',\n')}\n]\n`);
	console.log(`${entries.length} statements written to ${nameOraclePath}.`);
}

export function readNameOracle(): NameOracleEntry[] {
	return JSON.parse(readFileSync(nameOraclePath, 'utf8')) as NameOracleEntry[];
}

/**
 * The same tables with only the filler column. The columns of `tablesOf` come from the AST, so a name that the AST takes
 * for a column by mistake gets a column there. Without them, the server alone decides which names are columns.
 */
export function fillerTablesOf(tables: Tables): Tables {
	return Object.fromEntries(
		Object.entries(tables).map((
			[database, relations],
		) => [database, Object.fromEntries(Object.keys(relations).map((table) => [table, []]))]),
	);
}

/**
 * Compares the problems of a document with the description of the tables, and lower_case_table_names 0 as on the server.
 * `withFiller` compares the tables with only the filler column and their answers.
 */
export function compareNames(entries: readonly NameOracleEntry[], withFiller = false): NameComparison {
	const falseProblems: NameDifference[] = [];
	const misses: NameDifference[] = [];
	const otherMessages: NameDifference[] = [];
	let resolved = 0;
	let rejectedForName = 0;
	let rejectedOtherwise = 0;
	for (const entry of entries) {
		const tables = withFiller ? fillerTablesOf(entry.tables) : entry.tables;
		const answer = withFiller ? entry.fillerAnswer : entry.answer;
		const document = createDocument(entry.sql, {
			...(entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode }),
			schema: describeTables(tables),
			lowerCaseTableNames: 0,
		});
		const messages = document.nameProblems().map((problem) => problem.message);
		const ours = messages.join('; ');
		const base = {
			sql: entry.sql,
			...(entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode }),
			...(withFiller ? { withFiller } : {}),
			ours,
			reason: '',
		};
		if (answer.accepted) {
			resolved++;
			if (ours !== '') falseProblems.push({ ...base, server: '' });
		} else if (nameCodes.has(answer.code)) {
			rejectedForName++;
			if (ours === '') misses.push({ ...base, server: answer.message });
			else if (!messages.includes(answer.message)) otherMessages.push({ ...base, server: answer.message });
		} else {
			rejectedOtherwise++;
		}
	}
	return { resolved, rejectedForName, rejectedOtherwise, falseProblems, misses, otherMessages };
}

function readKnown(): NameDifference[] {
	try {
		return JSON.parse(readFileSync(nameDifferencesPath, 'utf8')) as NameDifference[];
	} catch {
		return [];
	}
}

export function differenceKey(item: NameDifference): string {
	return JSON.stringify([item.sql, item.sqlMode ?? '', item.withFiller === true, item.server, item.ours]);
}

if (import.meta.main) {
	if (process.argv[2] === '--oracle') {
		await askServer();
	} else {
		const entries = readNameOracle();
		const results = [compareNames(entries), compareNames(entries, true)];
		const percent = (count: number, total: number): string =>
			`${count} of ${total} (${((count / total) * 100).toFixed(2)}%)`;
		for (const [index, result] of results.entries()) {
			console.log(index === 0 ? 'With the columns of the statements:' : 'With only the filler column:');
			console.log(
				`  False problems: ${
					percent(result.falseProblems.length, result.resolved)
				} statements that the server resolves.`,
			);
			console.log(
				`  Misses: ${
					percent(result.misses.length, result.rejectedForName)
				} statements that the server rejects for a name.`,
			);
			console.log(
				`  Other messages: ${
					percent(result.otherMessages.length, result.rejectedForName)
				} statements that the server rejects for a name.`,
			);
			console.log(`  Rejected for another reason: ${result.rejectedOtherwise}.`);
		}
		const falseProblems = results.flatMap((result) => result.falseProblems);
		if (process.argv[2] === '--write') {
			const reasons = new Map(readKnown().map((item) => [differenceKey(item), item.reason]));
			const items = falseProblems.map((item) => ({ ...item, reason: reasons.get(differenceKey(item)) ?? '' }));
			writeFileSync(
				nameDifferencesPath,
				items.length === 0 ? '[]\n' : `[\n${items.map((item) => `\t${JSON.stringify(item)}`).join(',\n')}\n]\n`,
			);
		} else {
			for (const item of falseProblems) console.log(`false problem: ${JSON.stringify(item)}`);
			for (const result of results) for (const item of result.misses) console.log(`miss: ${JSON.stringify(item)}`);
			for (const result of results) {
				for (const item of result.otherMessages) console.log(`other message: ${JSON.stringify(item)}`);
			}
		}
	}
}
