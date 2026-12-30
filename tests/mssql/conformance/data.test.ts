import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const directory = import.meta.dirname;
const readJson = <T>(name: string): T => JSON.parse(readFileSync(join(directory, name), 'utf8'));

type ParseError = { number: number; message: string; offset: number; line: number; column: number };
type Batch = { start: number; end: number; statements: Array<{ type: string; start: number; end: number }> };
type Answer = { accepted: true; batches: Batch[] } | { accepted: false; errors: ParseError[] };
type OracleEntry = { answer: Answer; quotedIdentifierOff?: Answer; parsers?: Record<string, boolean> };
type Entry = { source: string; file: string; line: number; sql: string };
type Source = {
	name: string;
	repository: string;
	commit: string;
	license: string;
	copyright: string;
	licenseSha256: string;
};

const parsers = ['130', '140', '150', '160', '170', '180', '170 azure', '180 azure'];
const permittedLicenses = ['MIT', 'Apache-2.0 OR PostgreSQL', 'CC-BY-4.0', 'own'];

function checkAnswer(answer: Answer, sql: string, label: string) {
	if (!answer.accepted) {
		assert.ok(answer.errors.length > 0, label);
		for (const error of answer.errors) {
			assert.ok(error.number > 0 && error.message.length > 0, label);
			assert.ok(error.offset >= 0 && error.offset <= sql.length, `${label}: the error lies in the text.`);
		}
		return;
	}
	let end = 0;
	for (const batch of answer.batches) {
		assert.ok(
			batch.start >= end && batch.end <= sql.length && batch.start <= batch.end,
			`${label}: the batches are in order inside the text.`,
		);
		let statementEnd = batch.start;
		for (const statement of batch.statements) {
			assert.match(statement.type, /^[A-Z][A-Za-z]+Statement$/, label);
			assert.ok(
				statement.start >= statementEnd && statement.end <= batch.end && statement.start < statement.end,
				`${label}: the statements are in order inside the batch.`,
			);
			statementEnd = statement.end;
		}
		end = batch.end;
	}
}

test('each source names its commit and a license that permits the use', () => {
	const sources = readJson<Source[]>('sources.json');
	assert.ok(sources.length >= 3);
	for (const source of sources) {
		assert.ok(permittedLicenses.includes(source.license), `${source.name} has the license ${source.license}.`);
		if (source.license === 'own') continue;
		assert.match(source.commit, /^[0-9a-f]{40}$/, source.name);
		assert.match(source.licenseSha256, /^[0-9a-f]{64}$/, source.name);
		assert.ok(source.copyright.length > 0, source.name);
	}
});

test('each text of the corpus names its source and has the answer of each parser', () => {
	const entries = readJson<Entry[]>('corpus.json');
	const oracle = readJson<OracleEntry[]>('corpus-oracle.json');
	const sources = new Set(readJson<Source[]>('sources.json').map((source) => source.name));
	assert.ok(entries.length > 2000);
	assert.equal(oracle.length, entries.length, 'Each text has one answer.');
	entries.forEach((entry, index) => {
		const label = `${entry.file}:${entry.line}`;
		assert.ok(sources.has(entry.source), label);
		assert.ok(Number.isInteger(entry.line) && entry.line > 0, label);
		assert.equal(entry.sql, entry.sql.trim(), `${label}: a text has no white space at its ends.`);
		assert.ok(entry.sql.length > 0 && !entry.sql.includes('\r'), label);
		const answers = oracle[index];
		checkAnswer(answers.answer, entry.sql, label);
		if (answers.quotedIdentifierOff) {
			checkAnswer(answers.quotedIdentifierOff, entry.sql, label);
			assert.notDeepEqual(
				answers.quotedIdentifierOff,
				answers.answer,
				`${label}: an answer without quoted identifiers is stored only when it differs.`,
			);
		}
		for (const [parser, isAccepted] of Object.entries(answers.parsers ?? {})) {
			assert.ok(parsers.includes(parser) && parser !== '170', `${label}: ${parser}`);
			assert.notEqual(
				isAccepted,
				answers.answer.accepted,
				`${label}: a verdict of another parser is stored only when it differs.`,
			);
		}
	});
	assert.equal(new Set(entries.map((entry) => entry.sql)).size, entries.length, 'Each text appears once.');
	assert.ok(
		oracle.some((answers) =>
			answers.answer.accepted && answers.answer.batches.some((batch) => batch.statements.length > 1)
		),
		'Some texts hold statements without a semicolon between them.',
	);
	assert.ok(oracle.some((answers) => answers.quotedIdentifierOff !== undefined));
	assert.ok(oracle.some((answers) => answers.parsers?.['130'] === false), 'Some texts are new after SQL Server 2016.');
});

test('the server answers each text of the corpus', () => {
	type Verdict = true | Array<[number, number]> | 'skipped';
	const answers = readJson<Array<{ parseonly: Verdict; noexec: Verdict; parseonlyOff?: Verdict }>>(
		'server-oracle.json',
	);
	const oracle = readJson<OracleEntry[]>('corpus-oracle.json');
	assert.equal(answers.length, oracle.length, 'Each text has one answer of the server.');
	const isVerdict = (verdict: Verdict) =>
		verdict === true || verdict === 'skipped'
		|| (verdict.length > 0 && verdict.every(([number, line]) => number > 0 && line >= 0));
	answers.forEach((answer, index) => {
		assert.ok(isVerdict(answer.parseonly) && isVerdict(answer.noexec), `text ${index}`);
		assert.equal(
			answer.parseonlyOff !== undefined,
			oracle[index].quotedIdentifierOff !== undefined,
			`text ${index}: the server answers without quoted identifiers where ScriptDOM differs.`,
		);
	});
	const same =
		answers.filter((answer, index) =>
			answer.parseonly !== 'skipped' && (answer.parseonly === true) === oracle[index].answer.accepted
		).length;
	assert.ok(same > answers.length * 0.8, `${same} of ${answers.length} texts have the same verdict.`);
});

test('the structure cases show the grouping of ScriptDOM, and the server values decide where they differ', () => {
	const structure = readJson<
		{
			cases: Array<{ kind: string; expression: string; tree: string; server: string }>;
			values: Array<{ query: string; value: string }>;
		}
	>('structure.json');
	const trees = new Map(structure.cases.map((item) => [`${item.kind} ${item.expression}`, item.tree]));
	const values = new Map(structure.values.map((item) => [item.query, item.value]));
	assert.equal(trees.size, structure.cases.length, 'Each expression appears once.');
	for (const item of structure.cases) assert.ok(item.tree.length > 0 && item.server.length > 0, item.expression);
	// The levels of "Operator precedence" in the docs: * above +, comparisons above NOT, NOT above AND, AND above OR, BETWEEN takes its own AND.
	assert.equal(trees.get('scalar a + b * c'), '(a + (b * c))');
	assert.equal(trees.get('scalar a - b - c'), '((a - b) - c)');
	assert.equal(trees.get('scalar a & b + c'), '((a & b) + c)');
	assert.equal(trees.get('boolean NOT a = 1 AND b = 2'), '((NOT (a = 1)) AND (b = 2))');
	assert.equal(trees.get('boolean a = 1 OR b = 2 AND c = 3'), '((a = 1) OR ((b = 2) AND (c = 3)))');
	assert.equal(trees.get('boolean a BETWEEN 1 AND 2 AND b = 3'), '((a BETWEEN 1 AND 2) AND (b = 3))');
	assert.equal(values.get('SELECT 2 + 3 & 1'), '1', '+ and & are one level, from left to right.');
	assert.equal(values.get('SELECT CASE WHEN NOT 1 = 0 AND 1 = 0 THEN 1 ELSE 0 END'), '0');
	// The server puts << and >> on the level of + and &, below *. ScriptDOM puts them on the level of *.
	assert.equal(values.get('SELECT 1 + 1 << 2'), '8');
	assert.equal(values.get('SELECT 1 << 1 * 3'), '8');
	assert.equal(trees.get('scalar a + b << c'), '(a + (b << c))');
});

test('the keywords hold the reserved words of the docs and the tokens of ScriptDOM', () => {
	const keywords = readJson<
		{
			reserved: string[];
			odbc: string[];
			future: string[];
			scriptDomTokens: string[];
			names: Array<
				{ word: string; table: { scriptDom: boolean; server: boolean }; alias: { scriptDom: boolean; server: boolean } }
			>;
		}
	>('keywords.json');
	for (const list of [keywords.reserved, keywords.odbc, keywords.future, keywords.scriptDomTokens]) {
		assert.deepEqual(list, [...new Set(list)].sort(), 'A list is sorted and has no duplicates.');
		for (const word of list) assert.match(word, /^[A-Z][A-Z_0-9]*$/);
	}
	assert.ok(
		keywords.reserved.length > 150 && keywords.reserved.includes('SELECT') && keywords.reserved.includes('MERGE'),
	);
	assert.ok(
		keywords.scriptDomTokens.includes('SELECT') && !keywords.scriptDomTokens.includes('MERGE'),
		'ScriptDOM reads MERGE as an identifier.',
	);
	const names = new Map(keywords.names.map((name) => [name.word, name]));
	assert.deepEqual(names.get('SELECT')?.table, { scriptDom: false, server: false });
	assert.deepEqual(
		names.get('MERGE')?.table,
		{ scriptDom: false, server: false },
		'MERGE is reserved without a token.',
	);
	assert.deepEqual(
		names.get('LABEL')?.table,
		{ scriptDom: true, server: true },
		'The docs reserve LABEL, and both judges take it as a name.',
	);
});

test('the catalog holds names only', () => {
	const catalog = readJson<{
		version: string;
		functions: Array<{ name: string; isKnownToServer: boolean }>;
		globalVariables: Array<{ name: string; isKnownToServer: boolean }>;
		dataTypes: string[];
		systemProcedures: string[];
		systemFunctions: string[];
		tableHints: string[];
		queryHints: string[];
		setStatements: string[];
		scriptDomEnums: Record<string, string[]>;
	}>('catalog.json');
	const functions = new Map(catalog.functions.map((entry) => [entry.name, entry.isKnownToServer]));
	assert.equal(functions.get('ABS'), true);
	assert.equal(functions.get('GENERATE_SERIES'), true, 'A function that returns rows is known too.');
	assert.equal(
		functions.get('AI_CLASSIFY'),
		false,
		'The docs name functions of Azure SQL and Fabric that the server does not have.',
	);
	assert.ok(catalog.globalVariables.some((entry) => entry.name === '@@ROWCOUNT' && entry.isKnownToServer));
	for (
		const [list, name] of [
			[catalog.dataTypes, 'int'],
			[catalog.systemProcedures, 'sp_executesql'],
			[catalog.systemFunctions, 'fn_listextendedproperty'],
			[catalog.tableHints, 'NOLOCK'],
			[catalog.queryHints, 'OPTIMIZE FOR UNKNOWN'],
			[catalog.setStatements, 'QUOTED_IDENTIFIER'],
		] as const
	) {
		assert.ok(list.includes(name), name);
		assert.deepEqual(list, [...new Set(list)].sort());
	}
	assert.ok(catalog.scriptDomEnums.TableHintKind.includes('NoLock'));
});

test('the data stays below 8 MB', () => {
	const size = readdirSync(directory, { recursive: true, encoding: 'utf8' }).reduce(
		(total, name) => total + statSync(join(directory, name)).size,
		0,
	);
	assert.ok(size < 8 * 1024 * 1024, `The directory holds ${size} bytes.`);
});
