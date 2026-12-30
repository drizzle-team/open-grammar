// Writes tests/mssql/conformance/catalog.json: the names of the built-in
// functions, the global variables, the data types, the table hints, the query
// hints, the SET statements and the system stored procedures. It stores names only.
//
// Usage: node tests/mssql/conformance/catalog.ts [download directory]
// The download is the one of port.ts.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { download } from './port.ts';
import { sqlServer, withJudge } from './servers.ts';

/** The names that the first headings of the pages in docs/t-sql/functions name, such as `ABS` and `@@ROWCOUNT`. The titles of some pages lack the `@@`. */
export function readFunctionTitles(files: readonly string[]): { names: string[]; dropped: string[] } {
	const names = new Set<string>();
	const dropped: string[] = [];
	for (const file of files) {
		const title = /^# (.+)$/m.exec(readFileSync(file, 'utf8'))?.[1].replaceAll('&#x40;', '@').replaceAll('\\@', '@');
		// Some headings name the group first, such as "Logical functions - IIF", or the kind after the name, such as "IDENTITY (Function)".
		const subject = title?.replace(/\s*\(Transact-SQL\)\s*$/i, '').replace(/^.* - (?=[A-Z][A-Z_0-9]*$)/, '').replace(
			/\s*\(Function\)$/,
			'',
		);
		if (subject === undefined) continue;
		// A title such as "CAST and CONVERT" names two functions. A title in other words names a group of functions.
		const parts = subject.split(/\s+and\s+|,\s*/);
		if (parts.every((part) => /^@@[A-Z_]+$|^[A-Z][A-Z_0-9]*$/.test(part))) {
			for (const part of parts) names.add(part);
		} else dropped.push(subject);
	}
	return { names: [...names].sort(), dropped: dropped.sort() };
}

/** Expands the first group `{ A | B }` of a line of a syntax block, recursively. */
function expand(line: string): string[] {
	const match = /\{([^{}]*)\}/.exec(line);
	if (!match) return [line];
	return match[1].split('|').flatMap((choice) =>
		expand(line.slice(0, match.index) + choice.trim() + line.slice(match.index + match[0].length))
	);
}

/** The words that start each alternative of the rule `<name> ::=` in the first syntax block of a page. */
export function readSyntaxAlternatives(page: string, rule: string): string[] {
	const block = new RegExp(`<${rule}> ::=\\s*\\{([\\s\\S]*?)\\n\\}`).exec(page)?.[1] ?? '';
	const alternatives = new Set<string>();
	for (const line of block.split(/\n\s*\|/)) {
		for (const choice of expand(line.trim())) {
			// A word directly before a quote is a prefix of the literal, such as N in N'<xml_plan>'.
			const words = /^[A-Z][A-Z_]*(?: [A-Z][A-Z_]*)*(?![A-Z_'])/.exec(choice.trim())?.[0];
			if (words) alternatives.add(words);
		}
	}
	return [...alternatives].sort();
}

const checkout = resolve(process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-mssql-tests'));
download(checkout);
const docs = join(checkout, 'sql-docs', 'docs', 't-sql');
// COALESCE and NULLIF have their pages among the language elements.
const functionPages = [
	...readdirSync(join(docs, 'functions')).filter((file) => file.endsWith('.md')).map((file) =>
		join(docs, 'functions', file)
	),
	join(docs, 'language-elements', 'coalesce-transact-sql.md'),
	join(docs, 'language-elements', 'nullif-transact-sql.md'),
];
const { names: titles, dropped } = readFunctionTitles(functionPages);
const tableHints = readSyntaxAlternatives(
	readFileSync(join(docs, 'queries', 'hints-transact-sql-table.md'), 'utf8'),
	'table_hint',
);
const queryHints = readSyntaxAlternatives(
	readFileSync(join(docs, 'queries', 'hints-transact-sql-query.md'), 'utf8'),
	'query_hint',
);
// A link text can spell the name with spaces where the page spells it with "_", as RESULT SET CACHING and RESULT_SET_CACHING.
const setPage = readFileSync(join(docs, 'statements', 'set-statements-transact-sql.md'), 'utf8');
const setStatements = [
	...new Set(
		[...setPage.matchAll(/\[SET ([A-Z_]+(?: [A-Z_]+)*)\]/g)].map((
			match,
		) => (setPage.includes(`SET ${match[1].replaceAll(' ', '_')}`) ? match[1].replaceAll(' ', '_') : match[1])),
	),
].sort();

const sorted = (rows: Array<Array<string | null>>) => [...new Set(rows.map((row) => String(row[0])))].sort();
const catalog = await withJudge(
	async (judge) => {
		// The server knows a built-in function when a call is no error 195 ("is not a recognized built-in function name").
		// A function that returns rows is called in FROM. There NOEXEC defers the names of unknown objects and accepts the call,
		// and a built-in function rejects the empty list of arguments.
		const functions: Array<{ name: string; isKnownToServer: boolean }> = [];
		const hasError = (answer: Awaited<ReturnType<typeof judge.server>>, number: number) =>
			'errors' in answer && answer.errors.some((error) => error.number === number);
		for (const name of titles.filter((title) => !title.startsWith('@@'))) {
			let isKnownToServer = !hasError(await judge.server(`SELECT ${name}()`, { mode: 'noexec' }), 195);
			if (!isKnownToServer) {
				isKnownToServer = 'errors' in (await judge.server(`SELECT * FROM ${name}()`, { mode: 'noexec' }));
			}
			functions.push({ name, isKnownToServer });
		}
		// An unknown global variable is error 137, as an undeclared variable is.
		const globalVariables: Array<{ name: string; isKnownToServer: boolean }> = [];
		for (const name of titles.filter((title) => title.startsWith('@@'))) {
			const answer = await judge.server(`SELECT ${name}`, { mode: 'parseonly' });
			globalVariables.push({ name, isKnownToServer: 'accepted' in answer && answer.accepted });
		}
		const scriptDom = await judge.catalog();
		return {
			version: sqlServer.version,
			functions,
			globalVariables,
			dataTypes: sorted(await judge.query('SELECT name FROM sys.types WHERE is_user_defined = 0')),
			systemProcedures: sorted(
				await judge.query(
					"SELECT name FROM sys.all_objects WHERE schema_id = SCHEMA_ID('sys') AND type IN ('P', 'X', 'PC')",
				),
			),
			systemFunctions: sorted(
				await judge.query(
					"SELECT name FROM sys.all_objects WHERE schema_id = SCHEMA_ID('sys') AND type IN ('FN', 'IF', 'TF', 'FS', 'FT', 'AF')",
				),
			),
			tableHints,
			queryHints,
			setStatements,
			scriptDomEnums: scriptDom.enums,
		};
	},
	{ server: true },
);
writeFileSync(join(import.meta.dirname, 'catalog.json'), JSON.stringify(catalog, null, '\t') + '\n');
console.log(`Headings of the pages that name no function: ${dropped.join('; ')}`);
for (const [key, value] of Object.entries(catalog)) if (Array.isArray(value)) console.log(`${key}: ${value.length}`);
console.log(
	`Functions of the docs that the server does not know: ${
		catalog.functions.filter((entry) => !entry.isKnownToServer).map((entry) => entry.name).join(', ')
	}`,
);
console.log(
	`Global variables of the docs that the server does not know: ${
		catalog.globalVariables.filter((entry) => !entry.isKnownToServer).map((entry) => entry.name).join(', ')
	}`,
);
