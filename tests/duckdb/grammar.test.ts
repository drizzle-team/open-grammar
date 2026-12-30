import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
	assembleGrammar,
	importedFile,
	importGrammar,
	readGrammarFiles,
	readScanText,
} from '../../dialects/duckdb/import/import.ts';
import { tables } from '../../dialects/duckdb/src/generated/tables.ts';
import { bisonPath, readReport, runBison, symbolNameOf } from '../../generator/bison/bison.ts';
import {
	compareWithBisonReport,
	findChangedProductions,
	renderBisonGrammar,
	reportProductions,
} from '../../generator/bison/compare.ts';
import { skipBraces, skipComment, skipQuoted } from '../../generator/c-text.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables, loadDefinition } from '../../generator/main.ts';
import { isEmptyMarker, repositoryDir, tokenPartStart } from '../../generator/writer.ts';

const skip = existsSync(bisonPath)
	? false
	: `Bison is not installed at ${bisonPath}. Set BISON to the path of Bison 3.8.2.`;

test('the committed imported files are the files that the import writes, so nobody edited them by hand', () => {
	const files = importGrammar(readGrammarFiles(), readScanText());
	assert.ok(files.has(importedFile));
	for (const [path, text] of files) {
		assert.ok(
			readFileSync(join(repositoryDir, path), 'utf8') === text,
			`${path} differs from the import. Run bun run grammar:import:duckdb, and put your own changes into dialects/duckdb/grammar/.`,
		);
	}
});

const compiled = compileGrammar(await loadDefinition('dialects/duckdb/grammar/index.ts'));
/** The rules that a change set of the DuckDB dialect touches. Only the other rules must equal the assembled grammar. */
const changedRules = new Set([...compiled.changedRules.keys(), ...compiled.addedRules, ...compiled.removedRules]);
let assembledReport: string | undefined;

/** The Bison report of the assembled upstream grammar. Bison stops with an error on a conflict, because the grammar declares %expect 0. */
function bisonReport(): string {
	if (assembledReport !== undefined) return assembledReport;
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-duckdb-bison-'));
	try {
		const path = join(dir, 'grammar.y');
		writeFileSync(path, assembleGrammar(readGrammarFiles()).text);
		assembledReport = runBison(path).report;
		return assembledReport;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

test('Bison builds the assembled grammar with 2,280 rules, 3,835 states and no conflict', { skip }, () => {
	const report = bisonReport();
	// The count of Bison includes rule 0 and the 17 rules that the start rule does not reach.
	assert.equal([...report.matchAll(/<rule number="/g)].length, 2280);
	assert.equal(readReport(report).states.length, 3835);
});

test(
	'every rule that no change touches has the productions that Bison reads from the assembled grammar, and every token keeps its number',
	{ skip },
	() => {
		const report = readReport(bisonReport());
		assert.deepEqual(findChangedProductions(compiled.grammar, reportProductions(bisonReport()), changedRules), []);
		const duckdbTokens = report.symbolNames.slice(3, report.symbolNames.indexOf('$accept')).map(symbolNameOf);
		assert.deepEqual(tables.symbolNames.slice(3, 3 + duckdbTokens.length), duckdbTokens);
	},
);

test('the tables equal the parser that Bison builds from the rules of the dialect, changes included', { skip }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-duckdb-dialect-bison-'));
	try {
		const path = join(dir, 'grammar.y');
		writeFileSync(path, renderBisonGrammar(compiled.grammar));
		assert.deepEqual(
			compareWithBisonReport(buildTables(compiled.grammar).automaton, tables, runBison(path).report),
			[],
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

/** The comments of the assembled grammar from the token part to the end of the rules, without the comments in C actions. */
function grammarComments(source: string): string[] {
	const end = source.indexOf('\n%%', source.indexOf('\n%%\n') + 1);
	const comments: string[] = [];
	for (let index = tokenPartStart(source); index < end;) {
		const character = source[index];
		if (character === '{') index = skipBraces(source, index);
		else if (character === "'" || character === '"') index = skipQuoted(source, index);
		else if (source.startsWith('/*', index) || source.startsWith('//', index)) {
			const commentEnd = skipComment(source, index);
			comments.push(source.slice(index, commentEnd));
			index = commentEnd;
		} else index++;
	}
	return comments.filter((comment) => !isEmptyMarker(comment));
}

test('the imported file keeps every comment of the token part, the precedence part and the rules, in their order', () => {
	const withoutIndentation = (text: string): string =>
		text
			.split('\n')
			.map((line) => line.trim())
			.join('\n');
	const comments = grammarComments(assembleGrammar(readGrammarFiles()).text);
	const text = withoutIndentation(readFileSync(join(repositoryDir, importedFile), 'utf8'));
	let position = 0;
	for (const comment of comments) {
		const found = text.indexOf(withoutIndentation(comment), position);
		assert.ok(
			found >= 0,
			`The comment ${JSON.stringify(comment.slice(0, 80))} is missing after offset ${position} of ${importedFile}.`,
		);
		position = found + 1;
	}
	assert.ok(comments.length > 150, `Only ${comments.length} comments were found in the grammar.`);
});
