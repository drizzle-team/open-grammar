import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitFunctions } from '../../../generator/c-text.ts';
import { readGrammar } from '../../../generator/grammar-reader.ts';
import {
	compareText,
	readOperatorTexts,
	renderBisonGrammarFile,
	renderChecks,
	renderHashes,
	repositoryDir,
	writeAtomically,
} from '../../../generator/writer.ts';
import {
	keywordCategories,
	keywordListFiles,
	type KeywordLists,
	readKeywords,
	readList,
	sortLists,
} from './keywords.ts';

/**
 * The import assembles the grammar of the legacy parser of DuckDB as scripts/generate_grammar.py of DuckDB 1.5.6 does, and
 * writes its rules as one TypeScript file, the production hashes and the report of the grammar checks. It is the only part
 * of the generator that reads the upstream snapshot.
 */

/**
 * SHA-256 hash of the script that the assembly ports, after `normalizeSource` in generator/upstream-hash.ts. The path is
 * relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v1.5.6/scripts/generate_grammar.py': 'c778e4e8d0576c22e128b8fc2d8ecfd3db12fcd0a3a7468937b5518aa07008fc',
} as const;

/** The directory of the upstream snapshots of DuckDB, which the paths of `upstreamFiles` of the hand ports start from. */
export const upstreamRoot = new URL('../upstream/', import.meta.url);
export const upstreamName = 'dialects/duckdb/upstream/legacy-parser-bcdf276132fe';
export const upstreamDir = new URL('../upstream/legacy-parser-bcdf276132fe/', import.meta.url);
/** The directory of the parser in the snapshot, as generate_grammar.py names it in the `#line` lines. */
const parserDir = 'third_party/libpg_query';
export const importedFile = 'dialects/duckdb/grammar/duckdb.ts';
const hashesFile = 'dialects/duckdb/import/production-hashes.ts';
const checksFile = 'dialects/duckdb/import/checks.md';
const command = 'npm run grammar:import:duckdb';

/** The files of `third_party/libpg_query/grammar` that the assembly reads, keyed by their path in that directory. */
export type GrammarFiles = ReadonlyMap<string, string>;

/** A part of the assembled text, and the place in the upstream files where it comes from. */
interface Piece {
	readonly text: string;
	/** The file of the text, relative to `third_party/libpg_query/grammar`, or a description of the lists that it is built from. */
	readonly origin: string;
	/** The line in `origin` of the first line of the text, or undefined for a text that the script builds. */
	readonly line: number | undefined;
}

export interface AssembledGrammar {
	readonly text: string;
	/** The place of a line of the text in the upstream files, for example `statements/select.y line 12`. */
	where(line: number): string;
}

function lineCount(text: string): number {
	let count = 0;
	for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) count++;
	return count;
}

/** The lists of the keyword directory. */
export function keywordListsOf(files: GrammarFiles): KeywordLists {
	const read = (name: string): string[] => readList(files.get(`keywords/${name}`) ?? '');
	return {
		unreserved: read(keywordListFiles.unreserved),
		columnName: read(keywordListFiles.columnName),
		functionName: read(keywordListFiles.functionName),
		typeName: read(keywordListFiles.typeName),
		reserved: read(keywordListFiles.reserved),
	};
}

/**
 * The grammar file that generate_grammar.py writes, from the template `grammar.y`. The script concatenates the type files
 * and the rule files in the order of `os.listdir`, which no platform fixes. This assembly takes them in the order of
 * their names. The order changes the numbers of the rules, but not the language.
 */
export function assembleGrammar(files: GrammarFiles): AssembledGrammar {
	const file = (name: string): string => {
		const text = files.get(name);
		if (text === undefined) throw new Error(`The grammar directory has no file ${name}.`);
		return text;
	};
	const lists = sortLists(keywordListsOf(files));
	const keywords = readKeywords(keywordListsOf(files));
	const statements = readList(file('statements.list')).sort(compareText);
	const namesIn = (directory: string, extension: string): string[] =>
		[...files.keys()].filter((name) => name.startsWith(`${directory}/`) && name.endsWith(extension)).sort(compareText);
	const withLineNumbers = (name: string): Piece[] => [
		{ text: `#line 1 "${parserDir}/grammar/${name}"\n`, origin: name, line: undefined },
		{ text: file(name), origin: name, line: 1 },
	];
	const listsText = (rules: readonly [string, readonly string[], string][]): Piece[] =>
		rules.map(([rule, list, origin]) => ({ text: `${rule}: ${list.join(' | ')}\n`, origin, line: undefined }));
	const unique = (...parts: (readonly string[])[]): string[] => [...new Set(parts.flat())].sort(compareText);
	const listNames = (...names: (keyof KeywordLists)[]): string =>
		names.map((name) => `keywords/${keywordListFiles[name]}`).join(', ');
	const replacements: Readonly<Record<string, readonly Piece[]>> = {
		'{{{ GRAMMAR_HEADER }}}': withLineNumbers('grammar.hpp'),
		'{{{ GRAMMAR_SOURCE }}}': withLineNumbers('grammar.cpp'),
		'{{{ KEYWORDS }}}': [{
			text: `%token <keyword> ${keywords.map((keyword) => keyword.token).join(' ')}`,
			origin: listNames('unreserved', 'columnName', 'functionName', 'typeName', 'reserved'),
			line: undefined,
		}],
		'{{{ STATEMENTS }}}': [{
			text: `stmt: ${statements.join('\n\t| ')}\n\t| /*EMPTY*/\n\t{ $$ = NULL; }\n`,
			origin: 'statements.list',
			line: undefined,
		}],
		'{{{ KEYWORD_DEFINITIONS }}}': listsText([
			['unreserved_keyword', lists.unreserved, listNames('unreserved')],
			['col_name_keyword', lists.columnName, listNames('columnName')],
			['func_name_keyword', lists.functionName, listNames('functionName')],
			['type_name_keyword', lists.typeName, listNames('typeName')],
			[
				'other_keyword',
				unique(lists.columnName, lists.typeName, lists.functionName),
				listNames('columnName', 'functionName', 'typeName'),
			],
			['type_func_name_keyword', unique(lists.typeName, lists.functionName), listNames('functionName', 'typeName')],
			['reserved_keyword', lists.reserved, listNames('reserved')],
		]),
		'{{{ TYPES }}}': [
			...namesIn('types', '.yh').map((name) => ({ text: file(name), origin: name, line: 1 })),
			{ text: statements.map((name) => `%type <node> ${name}\n`).join(''), origin: 'statements.list', line: undefined },
		],
		'{{{ GRAMMAR RULES }}}': namesIn('statements', '.y').flatMap(withLineNumbers),
	};
	const template = file('grammar.y');
	const placeholders = [...template.matchAll(/\{\{\{ [A-Z_ ]+ \}\}\}/g)];
	const pieces: Piece[] = [];
	let offset = 0;
	for (const match of placeholders) {
		const replacement = replacements[match[0]];
		if (replacement === undefined) throw new Error(`The template grammar.y has the unknown placeholder ${match[0]}.`);
		pieces.push({
			text: template.slice(offset, match.index),
			origin: 'grammar.y',
			line: lineCount(template.slice(0, offset)) + 1,
		}, ...replacement);
		offset = match.index + match[0].length;
	}
	pieces.push({ text: template.slice(offset), origin: 'grammar.y', line: lineCount(template.slice(0, offset)) + 1 });
	if (placeholders.length !== Object.keys(replacements).length) {
		throw new Error('The template grammar.y does not have each placeholder one time.');
	}

	const starts: number[] = [];
	let line = 1;
	for (const piece of pieces) {
		starts.push(line);
		line += lineCount(piece.text);
	}
	return {
		text: pieces.map((piece) => piece.text).join(''),
		where(target: number): string {
			let index = starts.length - 1;
			while (index > 0 && (starts[index] > target || pieces[index].text === '')) index--;
			const piece = pieces[index];
			return piece.line === undefined ? piece.origin : `${piece.origin} line ${piece.line + target - starts[index]}`;
		},
	};
}

/** The files of the grammar directory of the snapshot. */
export function readGrammarFiles(dir: URL = upstreamDir): Map<string, string> {
	const grammarDir = new URL(`${parserDir}/grammar/`, dir);
	const files = new Map<string, string>();
	for (const name of readdirSync(grammarDir, { recursive: true, encoding: 'utf8' }).sort(compareText)) {
		if (/\.(y|yh|list|hpp|cpp)$/.test(name)) {
			files.set(name.split('\\').join('/'), readFileSync(new URL(name, grammarDir), 'utf8'));
		}
	}
	return files;
}

/** All files that the import writes, keyed by their path relative to the repository. */
export function importGrammar(files: GrammarFiles, scanText: string): Map<string, string> {
	const assembled = assembleGrammar(files);
	const grammar = readGrammar(assembled.text);
	if (
		grammar.expectedReduceConflicts !== undefined || !grammar.usesDefaultPrecedence || grammar.fallbacks.size > 0
		|| grammar.keywords.length > 0
	) {
		throw new Error(
			'The grammar uses %expect-rr, %no-default-prec, %fallback or %keyword, which the rule file cannot express yet.',
		);
	}
	// The epilogue is C++, so a function can have overloads. Each overload after the first gets its number.
	const helpers = splitFunctions(grammar.epilogue).map((helper, index, all) => {
		const overload = all.slice(0, index).filter((other) => other.name === helper.name).length;
		return overload === 0 ? helper : { ...helper, name: `${helper.name} ${overload + 1}` };
	});
	const sourceName = `${upstreamName}/${parserDir}/grammar`;
	const writtenBy =
		`This file is written by \`${command}\` from ${sourceName}, assembled as scripts/generate_grammar.py of DuckDB 1.5.6 does. Do not edit it.`;
	const result = new Map<string, string>();
	result.set(
		importedFile,
		renderBisonGrammarFile({
			grammar,
			source: assembled.text,
			sourceName: 'the assembled grammar',
			importFile: 'dialects/duckdb/import/import.ts',
			keywords: readKeywords(keywordListsOf(files)),
			operatorTexts: readOperatorTexts(scanText),
			header: `// ${writtenBy}`,
			moduleName: 'duckdb',
			grammarName: 'duckdbGrammar',
			grammarComment:
				'The grammar of the legacy parser of DuckDB. The places of the declarations in this file give the numbers of the tokens and the rules.',
			ruleLocation: (line) => assembled.where(line),
			keywordCategories: keywordCategories.map(({ category, rules }) => ({
				category,
				bareLabel: rules,
				asLabel: rules,
			})),
			statementRules: ['stmt'],
		}),
	);
	result.set(hashesFile, renderHashes(grammar, helpers, `// ${writtenBy}`));
	result.set(
		checksFile,
		renderChecks(grammar, helpers, {
			fileName: 'the grammar of DuckDB',
			writtenBy,
			location: (production) => assembled.where(production.line),
			helperLine: (line) => assembled.where(line),
		}),
	);
	return new Map([...result].sort((left, right) => compareText(left[0], right[0])));
}

export function readScanText(dir: URL = upstreamDir): string {
	return readFileSync(new URL(`${parserDir}/scan.l`, dir), 'utf8');
}

if (import.meta.main) {
	const files = importGrammar(readGrammarFiles(), readScanText());
	for (const [path, text] of files) writeAtomically(join(repositoryDir, path), text);
	console.log(`Wrote ${[...files.keys()].join(', ')}.`);
}
