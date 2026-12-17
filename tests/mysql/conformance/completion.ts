// Checks the names that the MySQL completion offers against a MySQL server, with answers that the server gave before.
// See "Completion" in tests/mysql/conformance/README.md.
//
// node tests/mysql/conformance/completion.ts --oracle   asks the servers and writes tests/mysql/conformance/completion-oracle.json
//
// tests/mysql/conformance/completion.test.ts reads the answers. It needs an answer for each statement that it asks about, so a
// change of the completion that offers other names needs a new run of the oracle.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDocument, type SchemaDescription } from '../../../dialects/mysql/src/index.ts';
import { keywords } from '../../../dialects/mysql/src/keywords.ts';
import { dataDir } from './conformance.ts';
import { servers, startServer } from './servers.ts';

export const completionOraclePath = join(dataDir, 'completion-oracle.json');

/** The tables of the generated joins. */
export const joinTables: Readonly<Record<string, readonly string[]>> = { ta: ['id', 'a1', 'a2'], tb: ['id', 'b1', 'b2'], tc: ['id', 'c1', 'c2'], td: ['id', 'd1', 'd2'] };
const database = 'sql_completion';
export const joinSchema: SchemaDescription = {
	schemas: [{ name: database, relations: Object.entries(joinTables).map(([name, columns]) => ({ name, kind: 'table', columns: columns.map((column) => ({ name: column })) })) }],
	searchPath: [database],
};

/** A pseudo-random generator with a fixed seed, so that the generated set is the same in every run. */
function seededRandom(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let value = Math.imul(state ^ (state >>> 15), 1 | state);
		value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
		return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * A FROM clause of comma items, joins with and without ON, NATURAL and STRAIGHT_JOIN, lists in parentheses, derived tables
 * with and without LATERAL and subqueries in ON, with `@` in each ON condition and in each derived table.
 */
function generateJoin(random: () => number): { readonly text: string; readonly aliases: ReadonlyMap<string, string> } {
	const aliases = new Map<string, string>();
	const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
	const table = (): string => {
		const name = pick(Object.keys(joinTables));
		const alias = `r${aliases.size}`;
		aliases.set(alias, name);
		return `${name} ${alias}`;
	};
	const item = (depth: number): string => {
		const roll = random();
		if (depth > 1 || roll < 0.4) return table();
		if (roll < 0.5) {
			const alias = `r${aliases.size}`;
			aliases.set(alias, '');
			return `${random() < 0.5 ? 'lateral ' : ''}(select 1 as x from ${table()} where @) ${alias}`;
		}
		const left = item(depth + 1);
		const right = item(depth + 1);
		const kind = pick(['join', 'inner join', 'left join', 'right join', 'cross join', 'straight_join', 'natural join', 'using', 'plain', 'comma']);
		const wrapped = right.includes(' join ') || right.includes(',') ? `(${right})` : right;
		if (kind === 'natural join' || kind === 'plain') return `${left} ${kind === 'plain' ? 'join' : 'natural join'} ${wrapped}`;
		if (kind === 'comma') return `(${left}, ${wrapped})`;
		if (kind === 'using') return `${left} join ${wrapped} using (id)`;
		const condition = random() < 0.2 ? `exists (select 1 from ${table()} where @)` : '@';
		return `${left} ${kind} ${wrapped} on ${condition}`;
	};
	const items = Array.from({ length: 1 + Math.floor(random() * 3) }, () => item(0));
	return { text: `select 1 from ${items.join(', ')}`, aliases };
}

export interface JoinCase {
	/** The statement with `|` at the cursor. */
	readonly text: string;
	readonly offset: number;
	/** The statement with `true` in place of the cursor, which the server must accept for the case to count. */
	readonly valid: string;
	/** For each alias and column: the statement with `alias.column is not null` at the cursor. */
	readonly references: readonly { readonly alias: string; readonly sql: string }[];
	/** For each column that the completion offers: the statement with its insert text at the cursor. */
	readonly suggestions: readonly { readonly inserted: string; readonly sql: string }[];
	/** The aliases that the scope at the cursor sees. */
	readonly visible: ReadonlySet<string>;
}

/** The generated joins, each with one cursor, and the statements that ask the server about them. */
export function joinCases(): JoinCase[] {
	const random = seededRandom(11);
	const cases: JoinCase[] = [];
	for (let count = 0; count < 200; count++) {
		const join = generateJoin(random);
		const slots = join.text.split('@').length - 1;
		if (slots === 0) continue;
		const chosen = Math.floor(random() * slots);
		let slot = 0;
		const text = join.text.replace(/@/g, () => (slot++ === chosen ? '@' : 'true'));
		const offset = text.indexOf('@');
		const withCursor = (condition: string): string => `${text.slice(0, offset)}${condition}${text.slice(offset + 1)}`;
		const document = createDocument(withCursor('true'), { schema: joinSchema });
		const visible = new Set(document.scopeAt(offset).relations.map((relation) => relation.alias ?? ''));
		const references: { alias: string; sql: string }[] = [];
		for (const [alias, name] of join.aliases) for (const column of name === '' ? ['x'] : joinTables[name]) references.push({ alias, sql: withCursor(`${alias}.${column} is not null`) });
		const suggestions = document
			.suggest(offset)
			.suggestions.filter((entry) => entry.kind === 'column')
			.map((entry) => entry.insertText ?? entry.label)
			.map((inserted) => ({ inserted, sql: withCursor(`${inserted} is not null`) }));
		cases.push({ text: withCursor('|'), offset, valid: withCursor('true'), references, suggestions, visible });
	}
	return cases;
}

/** The names of the read-back check: each keyword, and names that need backticks for another reason. */
export const quotedNames: readonly string[] = [...[...keywords].map((word) => word.toLowerCase()), 'count', 'now', 'subdate', '1a', '1e5', '1e', '0x1f', '0b1', '123', '1.5', 'a b', 'a-b', 'ümlaut', '$x', 'a$'];

/**
 * The statements of the read-back check of a column name as the completion inserts it, and as it is written without backticks.
 * The column with the index `index` in `quotedNames` holds the value `index + 1` in the one row of the table.
 */
export function readBackStatements(inserted: string, index: number): readonly string[] {
	return [`select ${inserted} as v from t`, `select v from (select ${inserted} as v from t where ${inserted} = ${index + 1}) d`];
}

/** The answers. A read-back statement has the rows that it gives as JSON, or null when the server rejects it. */
export interface CompletionOracle {
	readonly joins: Readonly<Record<string, boolean>>;
	readonly readBack: Readonly<Record<string, Readonly<Record<string, string | null>>>>;
}

export function readCompletionOracle(): CompletionOracle {
	return JSON.parse(readFileSync(completionOraclePath, 'utf8')) as CompletionOracle;
}

async function askServers(): Promise<void> {
	const joinStatements = new Set<string>();
	for (const item of joinCases()) {
		joinStatements.add(item.valid);
		for (const reference of item.references) joinStatements.add(reference.sql);
		for (const suggestion of item.suggestions) joinStatements.add(suggestion.sql);
	}
	const readBack = new Set<string>();
	for (const [index, name] of quotedNames.entries()) {
		for (const written of [name, `\`${name.replaceAll('`', '``')}\``]) for (const sql of readBackStatements(written, index)) readBack.add(sql);
	}
	const answers: { joins: Record<string, boolean>; readBack: Record<string, Record<string, string | null>> } = { joins: {}, readBack: {} };
	for (const server of servers) {
		const running = await startServer(server);
		const connection = await running.connect();
		try {
			await connection.query(`DROP DATABASE IF EXISTS ${database}`);
			await connection.query(`CREATE DATABASE ${database}`);
			await connection.query(`USE ${database}`);
			for (const [name, columns] of Object.entries(joinTables)) await connection.query(`CREATE TABLE ${name} (${columns.map((column) => `${column} int`).join(', ')})`);
			await connection.query(`CREATE TABLE t (${quotedNames.map((name) => `\`${name.replaceAll('`', '``')}\` int`).join(', ')})`);
			await connection.query(`INSERT INTO t VALUES (${quotedNames.map((_, index) => index + 1).join(', ')})`);
			const accepts = async (sql: string): Promise<boolean> => {
				try {
					await connection.query('PREPARE sql_completion_statement FROM ?', [sql]);
					await connection.query('DEALLOCATE PREPARE sql_completion_statement');
					return true;
				} catch {
					return false;
				}
			};
			const versionAnswers: Record<string, string | null> = {};
			for (const sql of readBack) {
				try {
					const [rows] = await connection.query(sql);
					versionAnswers[sql] = JSON.stringify(rows);
				} catch {
					versionAnswers[sql] = null;
				}
			}
			answers.readBack[server.version] = versionAnswers;
			if (server.version === '9.7.4') for (const sql of joinStatements) answers.joins[sql] = await accepts(sql);
			await connection.query(`DROP DATABASE ${database}`);
		} finally {
			await connection.end();
			running.stop();
		}
	}
	writeFileSync(completionOraclePath, `${JSON.stringify(answers, null, '\t')}\n`);
}

if (process.argv.includes('--oracle')) await askServers();
