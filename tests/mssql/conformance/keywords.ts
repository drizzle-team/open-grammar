// Writes tests/mssql/conformance/keywords.json: the reserved words of the
// docs, the keyword tokens of ScriptDOM, and for each of these words whether
// ScriptDOM and the server take it as a name.
//
// Usage: node tests/mssql/conformance/keywords.ts [download directory]
// The download is the one of port.ts.

import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { download } from './port.ts';
import { baseParser, type Judge, withJudge } from './servers.ts';

/** The words of the three lists of the page: reserved, ODBC and future keywords. */
export function readReservedWords(page: string): { reserved: string[]; odbc: string[]; future: string[] } {
	const sections = page.split(/^## /m);
	const words = (section: string) =>
		[
			...new Set(
				section.split('\n').map((line) => line.trim().replace(/^\*\*(.*)\*\*$/, '$1')).filter((line) =>
					/^[A-Z][A-Z_0-9]*$/.test(line)
				),
			),
		].sort();
	return {
		reserved: words(sections[0]),
		odbc: words(sections.find((section) => section.startsWith('ODBC Reserved Keywords')) ?? ''),
		future: words(sections.find((section) => section.startsWith('Future Keywords')) ?? ''),
	};
}

/** The texts of the tokens that TSqlTokenTypes.g declares with a text, in upper case. */
export function readTokenWords(grammar: string): string[] {
	return [
		...new Set([...grammar.matchAll(/^\s*\w+\s*=\s*"([a-z_0-9]+)"\s*;/gm)].map((match) => match[1].toUpperCase())),
	].sort();
}

/** Whether a word is accepted as a table and column name, and as a column alias without quotes. */
async function asName(judge: Judge, word: string) {
	const texts = [`CREATE TABLE ${word} (${word} int)`, `SELECT 1 AS ${word}`];
	const scriptDom: boolean[] = [];
	const server: boolean[] = [];
	for (const text of texts) {
		scriptDom.push((await judge.parse(text, { parsers: [baseParser] }))[baseParser]!.accepted);
		const answer = await judge.server(text, { mode: 'parseonly' });
		server.push('accepted' in answer && answer.accepted);
	}
	return { scriptDom, server };
}

const checkout = resolve(process.argv[2] ?? join(homedir(), '.cache', 'open-grammar-mssql-tests'));
download(checkout);
const lists = readReservedWords(
	readFileSync(
		join(checkout, 'sql-docs', 'docs', 't-sql', 'language-elements', 'reserved-keywords-transact-sql.md'),
		'utf8',
	),
);
const tokens = readTokenWords(
	readFileSync(join(checkout, 'scriptdom', 'SqlScriptDom', 'Parser', 'TSql', 'TSqlTokenTypes.g'), 'utf8'),
);
const words = [...new Set([...lists.reserved, ...lists.odbc, ...lists.future, ...tokens])].sort();
const names: Array<
	{ word: string; table: { scriptDom: boolean; server: boolean }; alias: { scriptDom: boolean; server: boolean } }
> = [];
await withJudge(
	async (judge) => {
		for (const word of words) {
			const result = await asName(judge, word);
			names.push({
				word,
				table: { scriptDom: result.scriptDom[0], server: result.server[0] },
				alias: { scriptDom: result.scriptDom[1], server: result.server[1] },
			});
		}
	},
	{ server: true },
);
writeFileSync(
	join(import.meta.dirname, 'keywords.json'),
	JSON.stringify({ ...lists, scriptDomTokens: tokens }, null, '\t').replace(
		/\n\}$/,
		',\n\t"names": [\n' + names.map((name) => '\t\t' + JSON.stringify(name)).join(',\n') + '\n\t]\n}',
	) + '\n',
);
const onlyReservedInDocs = lists.reserved.filter((word) => !tokens.includes(word));
const onlyTokens = tokens.filter((word) => !lists.reserved.includes(word));
console.log(
	`${lists.reserved.length} reserved, ${lists.odbc.length} ODBC, ${lists.future.length} future words in the docs, ${tokens.length} keyword tokens in ScriptDOM.`,
);
console.log(`Reserved in the docs and no token of ScriptDOM: ${onlyReservedInDocs.join(', ') || 'none'}`);
console.log(`Tokens of ScriptDOM that the docs do not reserve: ${onlyTokens.join(', ') || 'none'}`);
const differ = names.filter((name) =>
	name.table.scriptDom !== name.table.server || name.alias.scriptDom !== name.alias.server
);
console.log(
	`Words where ScriptDOM and the server differ: ${
		differ.map((name) =>
			`${name.word} (table ${name.table.scriptDom}/${name.table.server}, alias ${name.alias.scriptDom}/${name.alias.server})`
		).join(', ') || 'none'
	}`,
);
