import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { sqliteGrammar } from '../../dialects/sqlite/grammar/sqlite.ts';
import {
	defaultBuildDefines,
	preprocessLemon,
	readSqliteUpstream,
	renderSqliteGrammar,
	sqliteImportedFile,
} from '../../dialects/sqlite/import/import.ts';
import { skipBraces, skipComment } from '../../generator/c-text.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { buildAutomaton, numberGrammar } from '../../generator/lalr.ts';
import { repositoryDir } from '../../generator/writer.ts';

const parseText = readSqliteUpstream('parse.y');
const importedText = readFileSync(join(repositoryDir, sqliteImportedFile), 'utf8');

test('the committed SQLite rules are the rules that the import writes, so nobody edited them by hand', () => {
	assert.ok(
		renderSqliteGrammar(parseText) === importedText,
		`${sqliteImportedFile} differs from the import. Run npm run grammar:import:sqlite, and put your own changes into a change set.`,
	);
});

/** The comments of parse.y that Lemon reads for the default build, without the comments in C code. */
function grammarComments(source: string): string[] {
	const comments: string[] = [];
	for (let index = 0; index < source.length;) {
		if (source[index] === '{') index = skipBraces(source, index);
		else if (source.startsWith('//', index)) {
			const end = source.indexOf('\n', index);
			comments.push(source.slice(index, end).trim());
			index = end;
		} else if (source.startsWith('/*', index)) {
			const end = skipComment(source, index);
			comments.push(source.slice(index, end));
			index = end;
		} else index++;
	}
	return comments;
}

const withoutIndentation = (text: string): string =>
	text
		.split('\n')
		.map((line) => line.trim())
		.join('\n');

test('the imported file keeps every comment of parse.y outside the C code, in its order', () => {
	const comments = grammarComments(preprocessLemon(parseText, defaultBuildDefines));
	const text = withoutIndentation(importedText);
	let position = 0;
	for (const comment of comments) {
		const found = text.indexOf(withoutIndentation(comment), position);
		assert.ok(
			found >= 0,
			`The comment ${
				JSON.stringify(comment.slice(0, 80))
			} is missing after offset ${position} of ${sqliteImportedFile}.`,
		);
		position = found + 1;
	}
	assert.ok(comments.length > 150, `Only ${comments.length} comments were found in parse.y.`);
});

/** dialects/sqlite/import/lemon.txt, which dialects/sqlite/import/lemon.ts writes from the output of Lemon. */
function readLemonReport(): { statistics: Map<string, number>; symbols: string[]; rules: string[] } {
	const text = readFileSync(join(repositoryDir, 'dialects', 'sqlite', 'import', 'lemon.txt'), 'utf8');
	const section = (name: string): string[] => {
		const start = text.indexOf(`## ${name}\n`) + name.length + 4;
		const end = text.indexOf('\n\n', start);
		return text.slice(start, end < 0 ? undefined : end).split('\n').filter((line) => line !== '');
	};
	const statistics = new Map(
		section('Statistics').map((line) => [line.replace(/ \d+$/, ''), Number(/\d+$/.exec(line)![0])]),
	);
	return { statistics, symbols: section('Symbols').map((line) => line.replace(/^\d+ /, '')), rules: section('Rules') };
}

const lemon = readLemonReport();
const compiled = compileGrammar(sqliteGrammar).grammar;
const numbered = numberGrammar(compiled);
const terminalCount = lemon.statistics.get('terminal symbols')!;

test('the imported rules have the terminals of Lemon in the order of Lemon', () => {
	// Lemon numbers the end of the input 0. The tables number it 0 too, then `error` and `$undefined`.
	assert.deepEqual(compiled.terminals, lemon.symbols.slice(1, terminalCount));
});

test('the imported rules have the nonterminals of Lemon', () => {
	// Lemon also counts `part_opt`, which parse.y names only in %type and %destructor. No rule has it, so the tables cannot have it.
	const ruleSymbols = new Set(lemon.rules.flatMap((line) => line.replace(/\.( \[\w+\])?$/, '').split(/::=|\s+|\|/)));
	const lemonNonterminals = lemon.symbols.slice(terminalCount);
	assert.equal(lemonNonterminals.length, lemon.statistics.get('non-terminal symbols'));
	assert.deepEqual(lemonNonterminals.filter((name) => !ruleSymbols.has(name)), ['part_opt']);
	assert.deepEqual([...compiled.nonterminals].sort(), lemonNonterminals.filter((name) => ruleSymbols.has(name)).sort());
});

test('the imported rules have the rules of Lemon, each with the precedence that Lemon gives it', () => {
	const levelOf = (
		name: string | undefined,
	): number => (name === undefined ? 0 : (compiled.precedences.get(name)?.level ?? 0));
	const expected: string[] = [];
	for (const line of lemon.rules) {
		const match = /^(\S+) ::=(.*?)\.(?: \[(\w+)\])?$/.exec(line)!;
		let expansions: string[][] = [[]];
		for (const symbol of match[2].trim().split(/\s+/).filter((item) => item !== '')) {
			expansions = expansions.flatMap((prefix) => symbol.split('|').map((member) => [...prefix, member]));
		}
		for (const symbols of expansions) {
			expected.push(`${match[1]}: ${symbols.length === 0 ? '%empty' : symbols.join(' ')} [${levelOf(match[3])}]`);
		}
	}
	const ours = compiled.productions.map((production, index) =>
		`${production.ruleName}: ${production.symbols.join(' ') || '%empty'} [${numbered.rulePrecedences[index + 2]}]`
	);
	assert.deepEqual(ours.sort(), expected.sort());
	assert.equal(lemon.statistics.get('rules'), 412);
});

test('the imported rules have no conflict that precedence does not resolve, as Lemon reports', () => {
	const automaton = buildAutomaton(numbered);
	assert.equal(lemon.statistics.get('conflicts'), 0);
	assert.equal(automaton.shiftReduceConflictCount + automaton.reduceReduceConflictCount, 0);
});
