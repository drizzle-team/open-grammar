import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const directory = import.meta.dirname;
const readJson = <T>(name: string): T => JSON.parse(readFileSync(join(directory, name), 'utf8'));

type Answer = { accepted: true } | { accepted: false; code: number; message: string; position: number | null };
type Entry = { file: string; line: number; sql: string; settings?: Record<string, string>; hint?: string };
type Source = { repository: string; tag: string; commit: string; path: string; license: string; copyright: string };
type StructureCase = { expression: string; tree: string };
type Catalog = {
	version: string;
	functions: Array<{ name: string; caseInsensitive: boolean; isAggregate: boolean }>;
	combinators: string[];
	tableFunctions: string[];
	engines: string[];
	dataTypes: Array<{ name: string; caseInsensitive: boolean }>;
	settings: string[];
	formats: Array<{ name: string; isInput: boolean; isOutput: boolean }>;
	codecs: string[];
	virtualColumns: string[];
};

const parseSettings = [
	'allow_settings_after_format_in_insert',
	'implicit_select',
	'max_parser_depth',
	'max_parser_backtracks',
];

function checkAnswers(entries: ReadonlyArray<{ sql: string }>, answers: readonly Answer[]) {
	assert.equal(answers.length, entries.length, 'Each statement has one answer.');
	answers.forEach((answer, index) => {
		if (answer.accepted) {
			assert.deepEqual(answer, { accepted: true });
			return;
		}
		assert.ok(Number.isInteger(answer.code) && answer.code > 0);
		assert.equal(typeof answer.message, 'string');
		const position = answer.position;
		assert.ok(
			position === null || (Number.isInteger(position) && position >= 0 && position <= entries[index].sql.length),
			`The position of statement ${index} lies in its text.`,
		);
	});
}

test('the source names the release tag, the commit and the license', () => {
	const source = readJson<Source>('sources.json');
	assert.match(source.tag, /^v\d+\.\d+\.\d+\.\d+-(stable|lts)$/);
	assert.match(source.commit, /^[0-9a-f]{40}$/);
	assert.equal(source.license, 'Apache-2.0');
	assert.equal(source.path, 'tests/queries/0_stateless');
	assert.ok(source.copyright.length > 0);
	assert.equal(readJson<Catalog>('catalog.json').version, /^v([\d.]+)-/.exec(source.tag)![1]);
});

test('each statement of the corpus names its file and line and has an answer', () => {
	const entries = readJson<Entry[]>('corpus.json');
	const answers = readJson<Answer[]>('corpus-oracle.json');
	assert.ok(entries.length > 1000);
	for (const entry of entries) {
		assert.match(entry.file, /^tests\/queries\/0_stateless\/[^/]+\.sql$/);
		assert.ok(Number.isInteger(entry.line) && entry.line > 0);
		assert.ok(entry.sql.trim().length > 0);
		assert.equal(entry.sql, entry.sql.trim(), 'A statement has no white space at its ends.');
		for (const name of Object.keys(entry.settings ?? {})) {
			assert.ok(parseSettings.includes(name), `${name} is a setting that the parser reads.`);
		}
		assert.ok(entry.hint === undefined || entry.hint.length > 0);
	}
	checkAnswers(entries, answers);
	assert.ok(answers.some((answer) => answer.accepted));
	assert.ok(answers.some((answer) => !answer.accepted && answer.code === 62 && answer.position !== null));
	assert.equal(
		new Set(entries.map((entry) => JSON.stringify([entry.sql, entry.settings ?? {}]))).size,
		entries.length,
		'Each statement appears once.',
	);
});

test('the structure cases show the grouping of the operator table', () => {
	const cases = readJson<StructureCase[]>('structure.json');
	const trees = new Map(cases.map((structureCase) => [structureCase.expression, structureCase.tree]));
	assert.equal(trees.size, cases.length, 'Each expression appears once.');
	for (const structureCase of cases) assert.ok(structureCase.tree.length > 0, structureCase.expression);
	// Levels 11 and 12 of ExpressionListParsers.cpp: * binds tighter than +, and both are left-associative.
	assert.equal(trees.get('a + b * c'), 'plus(a, multiply(b, c))');
	assert.equal(trees.get('a - b - c'), 'minus(minus(a, b), c)');
	// Levels 3 and 4: AND binds tighter than OR, and a chain of OR is one function.
	assert.equal(trees.get('a or b and c'), 'or(a, and(b, c))');
	assert.equal(trees.get('a or b or c'), 'or(a, b, c)');
});

test('the keyword list holds the words and phrases of the parser', () => {
	const keywords = readJson<string[]>('keywords.json');
	assert.ok(keywords.length > 500);
	assert.deepEqual(keywords, [...new Set(keywords)].sort(), 'The list is sorted and has no duplicates.');
	for (const keyword of keywords) assert.match(keyword, /^[A-Za-z_0-9]+( [A-Za-z_0-9]+)*$/);
	for (const keyword of ['SELECT', 'ADD COLUMN', 'GLOBAL NOT IN', 'IS NOT DISTINCT FROM']) {
		assert.ok(keywords.includes(keyword), keyword);
	}
});

test('the catalog of the server holds names only', () => {
	const catalog = readJson<Catalog>('catalog.json');
	const functions = new Map(catalog.functions.map((entry) => [entry.name, entry.caseInsensitive]));
	assert.equal(functions.get('count'), true);
	assert.equal(functions.get('toDateTime'), false);
	assert.equal(new Map(catalog.dataTypes.map((entry) => [entry.name, entry.caseInsensitive])).get('UInt8'), false);
	assert.ok(catalog.tableFunctions.includes('numbers'));
	assert.ok(catalog.engines.includes('MergeTree'));
	assert.ok(catalog.settings.includes('max_threads'));
	assert.ok(catalog.formats.some((format) => format.name === 'CSV' && format.isInput && format.isOutput));
	assert.equal(catalog.functions.find((entry) => entry.name === 'sum')?.isAggregate, true);
	assert.ok(catalog.combinators.includes('If'));
	assert.ok(catalog.codecs.includes('ZSTD'));
	assert.ok(catalog.virtualColumns.includes('_part') && catalog.virtualColumns.includes('_shard_num'));
	for (
		const list of [
			catalog.tableFunctions,
			catalog.engines,
			catalog.settings,
			catalog.combinators,
			catalog.codecs,
			catalog.virtualColumns,
		]
	) assert.deepEqual(list, [...new Set(list)].sort());
});

test('the data stays below 8 MB', () => {
	const size = readdirSync(directory).reduce((total, name) => total + statSync(join(directory, name)).size, 0);
	assert.ok(size < 8 * 1024 * 1024, `The directory holds ${size} bytes.`);
});
