// Checks the names that the ClickHouse completion offers against the server, with answers that the server gave before.
// See "Completion" in tests/clickhouse/conformance/README.md.
//
// node tests/clickhouse/conformance/completion.ts --oracle   asks the server and writes completion-oracle.json
//
// tests/clickhouse/conformance/completion.test.ts reads the answers. It needs an answer for each statement that it asks
// about, so a change of the completion that offers other names needs a new run of the oracle.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keywords } from '../../../dialects/clickhouse/src/generated/keywords.ts';
import { createDocument, type SchemaDescription } from '../../../dialects/clickhouse/src/index.ts';
import { createRandom } from '../../kit/random.ts';
import { startServer } from './servers.ts';

export const completionOraclePath = join(import.meta.dirname, 'completion-oracle.json');

/** The tables of the generated joins. */
export const joinTables: Readonly<Record<string, readonly string[]>> = {
	ta: ['id', 'a1'],
	tb: ['id', 'b1'],
	tc: ['id', 'c1'],
};
const database = 'sql_completion';
export const joinSchema: SchemaDescription = {
	schemas: [{
		name: database,
		relations: Object.entries(joinTables).map(([name, columns]) => ({
			name,
			kind: 'table',
			columns: columns.map((column) => ({ name: column })),
		})),
	}],
	searchPath: [database],
};

/** A FROM clause of joins with ON and USING, commas, subqueries with an alias and ARRAY JOIN, with `@` in ON and WHERE. */
function generateJoin(random: () => number): { readonly text: string; readonly aliases: ReadonlyMap<string, string> } {
	const aliases = new Map<string, string>();
	const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
	const table = (): string => {
		const name = pick(Object.keys(joinTables));
		const alias = `r${aliases.size}`;
		aliases.set(alias, name);
		return `${name} AS ${alias}`;
	};
	let text = `SELECT 1 FROM ${
		random() < 0.3 ? `(SELECT 1 AS x FROM ${table()} WHERE @) AS r${aliases.size}` : table()
	}`;
	if (text.includes('(SELECT')) aliases.set(`r${aliases.size}`, '');
	for (let count = Math.floor(random() * 3) + 1; count > 0; count--) {
		const kind = pick(['JOIN', 'LEFT JOIN', 'INNER JOIN', 'CROSS JOIN', 'USING', 'COMMA', 'ARRAY']);
		// The parser reads `USING (id), t` as two items of USING, and the server as a comma join after USING.
		if (kind === 'COMMA') text += text.includes(' USING ') ? ` CROSS JOIN ${table()}` : `, ${table()}`;
		else if (kind === 'CROSS JOIN') text += ` CROSS JOIN ${table()}`;
		else if (kind === 'USING') text += ` JOIN ${table()} USING (id)`;
		else if (kind === 'ARRAY') text += ' ARRAY JOIN [1, 2] AS e';
		else {
			const left = `r${aliases.size - 1}`;
			const right = table();
			text += ` ${kind} ${right} ON ${
				aliases.get(left) === '' ? '1 = 1' : `${left}.id = ${right.split(' AS ')[1]}.id`
			} AND @`;
		}
	}
	return { text: `${text} WHERE @`, aliases };
}

export interface JoinCase {
	readonly text: string;
	readonly offset: number;
	/** The statement with `1` in place of the cursor, which the server must accept for the case to count. */
	readonly valid: string;
	/** For each alias and column: the statement with `alias.column = 1` at the cursor. */
	readonly references: readonly { readonly alias: string; readonly sql: string }[];
	/** For each column that the completion offers: the statement with its insert text at the cursor. */
	readonly suggestions: readonly { readonly inserted: string; readonly sql: string }[];
	/** The aliases that the scope at the cursor sees. */
	readonly visible: ReadonlySet<string>;
}

/** The generated joins, each with one cursor, and the statements that ask the server about them. */
export function joinCases(): JoinCase[] {
	const random = createRandom(13);
	const cases: JoinCase[] = [];
	for (let count = 0; count < 200; count++) {
		const join = generateJoin(random);
		const slots = join.text.split('@').length - 1;
		const chosen = Math.floor(random() * slots);
		let slot = 0;
		const text = join.text.replace(/@/g, () => (slot++ === chosen ? '@' : '1'));
		const offset = text.indexOf('@');
		const withCursor = (condition: string): string => `${text.slice(0, offset)}${condition}${text.slice(offset + 1)}`;
		const document = createDocument(withCursor('1'), { schema: joinSchema });
		const visible = new Set(document.scopeAt(offset).relations.map((relation) => relation.alias ?? ''));
		const references: { alias: string; sql: string }[] = [];
		for (const [alias, name] of join.aliases) {
			for (const column of name === '' ? ['x'] : joinTables[name]) {
				references.push({ alias, sql: withCursor(`${alias}.${column} = 1`) });
			}
		}
		const suggestions = document
			.suggest(offset)
			.suggestions.filter((entry) => entry.kind === 'column')
			.map((entry) => entry.insertText ?? entry.label)
			.map((inserted) => ({ inserted, sql: withCursor(`${inserted} = 1`) }));
		cases.push({ text: withCursor('|'), offset, valid: withCursor('1'), references, suggestions, visible });
	}
	return cases;
}

/** The names of the read-back check: each keyword, and names that need quotes for another reason. */
export const quotedNames: readonly string[] = [
	...keywords.map((keyword) => keyword.name.toLowerCase()),
	'count',
	'now',
	'1a',
	'1e5',
	'0x1f',
	'123',
	'a b',
	'a-b',
	'ümlaut',
	'$x',
	'Upper',
];

/** The statement of the read-back check of a column name as the completion inserts it. The column with the index `index` holds `index + 1`. */
export function readBackStatement(inserted: string): string {
	return `SELECT ${inserted} AS v FROM t`;
}

/** The answers. A join statement is accepted or rejected, and a read-back statement has its value as text, or null when the server rejects it. */
export interface CompletionOracle {
	readonly joins: Readonly<Record<string, boolean>>;
	readonly readBack: Readonly<Record<string, string | null>>;
}

export function readCompletionOracle(): CompletionOracle {
	return JSON.parse(readFileSync(completionOraclePath, 'utf8')) as CompletionOracle;
}

/** The text that the completion inserts for each column of the read-back table. */
export function insertedNames(): Map<string, string> {
	const description: SchemaDescription = {
		schemas: [{ name: 'd', relations: [{ name: 't', kind: 'table', columns: quotedNames.map((name) => ({ name })) }] }],
		searchPath: ['d'],
	};
	return new Map(
		createDocument('SELECT  FROM t', { schema: description })
			.suggest(7)
			.suggestions.filter((suggestion) => suggestion.kind === 'column')
			.map((suggestion) => [suggestion.label, suggestion.insertText ?? suggestion.label]),
	);
}

async function askServer(): Promise<void> {
	const running = await startServer();
	const user = 'sql_oracle_completion';
	const run = async (sql: string, asUser = false): Promise<{ status: number; text: string }> =>
		running.query(sql, { ...(asUser ? { user } : {}), settings: { database } });
	const answers: { joins: Record<string, boolean>; readBack: Record<string, string | null> } = {
		joins: {},
		readBack: {},
	};
	try {
		await running.query(`CREATE DATABASE ${database}`);
		await running.query(`CREATE USER IF NOT EXISTS ${user} IDENTIFIED WITH no_password SETTINGS readonly = 2`);
		await running.query(`GRANT SELECT ON ${database}.* TO ${user}`);
		for (const [name, columns] of Object.entries(joinTables)) {
			await run(`CREATE TABLE ${name} (${columns.map((column) => `${column} Int32`).join(', ')}) ENGINE = Memory`);
		}
		const quote = (name: string): string => `\`${name.replaceAll('`', '\\`')}\``;
		await run(`CREATE TABLE t (${quotedNames.map((name) => `${quote(name)} Int32`).join(', ')}) ENGINE = Memory`);
		await run(`INSERT INTO t VALUES (${quotedNames.map((_, index) => index + 1).join(', ')})`);
		const joins = new Set<string>();
		for (const item of joinCases()) {
			for (
				const sql of [
					item.valid,
					...item.references.map((entry) => entry.sql),
					...item.suggestions.map((entry) => entry.sql),
				]
			) joins.add(sql);
		}
		for (const sql of joins) answers.joins[sql] = (await run(`EXPLAIN QUERY TREE ${sql}`, true)).status === 200;
		for (const inserted of insertedNames().values()) {
			const result = await run(`${readBackStatement(inserted)} FORMAT TSV`, true);
			answers.readBack[readBackStatement(inserted)] = result.status === 200 ? result.text.trim() : null;
		}
	} finally {
		await running.query(`DROP DATABASE IF EXISTS ${database} SYNC`);
		await running.query(`DROP USER IF EXISTS ${user}`);
		running.stop();
	}
	writeFileSync(completionOraclePath, `${JSON.stringify(answers, null, '\t')}\n`);
	console.log(
		`${Object.keys(answers.joins).length} join statements, ${
			Object.keys(answers.readBack).length
		} read-back statements`,
	);
}

if (import.meta.main && process.argv[2] === '--oracle') await askServer();
