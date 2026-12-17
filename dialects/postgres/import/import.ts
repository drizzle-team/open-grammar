import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findCalls, skipBraces, skipComment, skipQuoted, splitFunctions, type CFunction } from '../../../generator/c-text.ts';
import { readGrammar, type Grammar, type KeywordDeclaration, type Production } from '../../../generator/grammar-reader.ts';
import { bareLabelRule, keywordCategories, readKeywords } from './keywords.ts';
import { punctuationWords } from '../../../generator/rules.ts';
import { upstreamHash } from '../../../generator/upstream-hash.ts';
import {
	commentLines,
	compareText,
	placeComments,
	printCode,
	quote,
	repositoryDir,
	ruleBody,
	trailingText,
	writeAtomically,
	type AlternativeComments,
	type Code,
	type RuleComments,
	type SourceComment,
} from '../../../generator/writer.ts';

/**
 * The import writes the rules of gram.y and kwlist.h as one TypeScript file in the order of gram.y, the production hashes
 * and the report of the grammar checks. It is the only part of the generator that reads the upstream snapshot.
 */

export const upstreamName = 'dialects/postgres/upstream/REL_19_0';
export const upstreamDir = new URL('../upstream/REL_19_0/', import.meta.url);
export const importedFile = 'dialects/postgres/grammar/postgres.ts';
const hashesFile = 'dialects/postgres/import/production-hashes.ts';
const checksFile = 'dialects/postgres/import/checks.md';
const command = 'npm run grammar:import';
const fileHeader = `// This file is written by \`${command}\` from ${upstreamName}/gram.y, kwlist.h and scan.l. Do not edit it.`;
const namespaceName = 'postgres';
const ownNames = ['precedence', 'postgresGrammar', namespaceName];
const helperNames = ['rule', 'sequence', 'choice', 'optional', 'list', 'nothing', 'bindsLike', 'left', 'right', 'nonAssociative', 'keyword', 'token', 'precedenceName', 'baseGrammar', 'BaseGrammar'];
const reservedWords = new Set(
	'await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'.split(' '),
);

/**
 * The text of each token that scan.l returns for one fixed string, for example `::` for TYPECAST.
 * A token that several rules return gets the text of the first rule, so NOT_EQUALS gets `<>` and not `!=`.
 */
export function readOperatorTexts(scanText: string): Map<string, string> {
	const patterns = new Map<string, string>();
	for (const match of scanText.matchAll(/^([a-z_]+)\s+("[^"\\\n]+"|(?:\\[^\s\\])+)[ \t]*$/gm)) {
		patterns.set(match[1], match[2].startsWith('"') ? match[2].slice(1, -1) : match[2].replace(/\\(.)/g, '$1'));
	}
	const texts = new Map<string, string>();
	for (const match of scanText.matchAll(/^\{([a-z_]+)\}\s*\{(?:\s*\/\*(?:(?!\*\/)[^])*\*\/)?\s*SET_YYLLOC\(\);\s*return ([A-Z_]+);\s*\}/gm)) {
		const text = patterns.get(match[1]);
		if (text !== undefined && !texts.has(match[2])) texts.set(match[2], text);
	}
	return texts;
}

/** A comment of gram.y outside the C code. */
interface ScanItem {
	readonly kind: 'comment' | 'action' | 'quoted' | 'directive' | 'tag' | 'word' | 'number' | 'punctuation';
	readonly text: string;
	readonly start: number;
	readonly hasBlankLineBefore: boolean;
}

const blankLine = /\n[ \t]*\n/;

/** Splits a part of a Bison file into comments, C actions and grammar tokens. */
function scanItems(source: string, start: number, end: number): ScanItem[] {
	const items: ScanItem[] = [];
	let offset = start;
	let previousEnd = start;
	while (offset < end) {
		const character = source[offset];
		if (/\s/.test(character)) {
			offset++;
			continue;
		}
		let kind: ScanItem['kind'];
		let itemEnd: number;
		if (source.startsWith('/*', offset)) {
			kind = 'comment';
			itemEnd = skipComment(source, offset);
		} else if (character === '{') {
			kind = 'action';
			itemEnd = skipBraces(source, offset);
		} else if (character === "'" || character === '"') {
			kind = 'quoted';
			itemEnd = skipQuoted(source, offset);
		} else if (character === '%') {
			kind = 'directive';
			itemEnd = offset + /^%[A-Za-z][A-Za-z0-9_-]*/.exec(source.slice(offset, offset + 64))![0].length;
		} else if (character === '<') {
			kind = 'tag';
			itemEnd = source.indexOf('>', offset) + 1;
		} else if (/[A-Za-z_]/.test(character)) {
			kind = 'word';
			itemEnd = offset + /^[A-Za-z_.][A-Za-z0-9_.]*/.exec(source.slice(offset, offset + 256))![0].length;
		} else if (/[0-9]/.test(character)) {
			kind = 'number';
			itemEnd = offset + /^[0-9]+/.exec(source.slice(offset, offset + 32))![0].length;
		} else {
			kind = 'punctuation';
			itemEnd = offset + 1;
		}
		items.push({ kind, text: source.slice(offset, itemEnd), start: offset, hasBlankLineBefore: blankLine.test(source.slice(previousEnd, offset)) });
		previousEnd = itemEnd;
		offset = itemEnd;
	}
	return items;
}

function commentOf(source: string, item: ScanItem): SourceComment {
	const before = source.slice(source.lastIndexOf('\n', item.start - 1) + 1, item.start);
	const isTrailing = before.trim() !== '';
	return { text: item.text, isTrailing, hasBlankLineBefore: item.hasBlankLineBefore, indent: isTrailing ? '' : before };
}

/** True for the comment that marks an empty alternative in gram.y. The words `optional` and `nothing` say the same. */
export function isEmptyMarker(text: string): boolean {
	return /^\/\*\s*empty\s*\*\/$/i.test(text);
}

/**
 * The start of the token part of gram.y: the comments directly above the first `%token` line belong to it.
 * The part ends at the `%%` line, so it holds the token and the precedence declarations.
 */
export function tokenPartStart(source: string): number {
	let start = source.search(/^%token\b/m);
	for (;;) {
		const before = source.slice(0, start).trimEnd();
		if (!before.endsWith('*/')) return start;
		start = before.lastIndexOf('/*');
	}
}

interface DeclaredSymbol {
	readonly name: string;
	readonly leading: SourceComment[];
	readonly trailing: SourceComment[];
}

interface Declaration {
	readonly directive: string;
	readonly symbols: DeclaredSymbol[];
}

/** The token and precedence declarations, with the comments next to each symbol, and the comments after the last one. */
function readDeclarations(source: string): { declarations: Declaration[]; after: SourceComment[] } {
	const start = tokenPartStart(source);
	const end = source.indexOf('\n%%', start) + 1;
	const declarations: Declaration[] = [];
	let pending: SourceComment[] = [];
	for (const item of scanItems(source, start, end)) {
		const current = declarations.at(-1);
		if (item.kind === 'comment') {
			const comment = commentOf(source, item);
			const last = current?.symbols.at(-1);
			if (comment.isTrailing && last !== undefined) last.trailing.push(comment);
			else pending.push(comment);
		} else if (item.kind === 'directive') {
			if (!['%token', '%left', '%right', '%nonassoc'].includes(item.text)) throw new Error(`The token part of gram.y has the declaration ${item.text}, which the import cannot write.`);
			declarations.push({ directive: item.text, symbols: [] });
		} else if (item.kind === 'word' || item.kind === 'quoted') {
			if (current === undefined) throw new Error(`The token part of gram.y has the symbol ${item.text} before any declaration.`);
			current.symbols.push({ name: item.text, leading: pending, trailing: [] });
			pending = [];
		} else if (item.kind !== 'tag' && item.kind !== 'number') {
			throw new Error(`The token part of gram.y has the unexpected text ${item.text}.`);
		}
	}
	return { declarations, after: pending };
}

/**
 * The comments of the rules part of gram.y, outside the C actions. A comment between two rules belongs above the next rule.
 * Inside a rule, a comment after code on its line belongs to the alternative of that code, and a comment on its own line
 * belongs to the next alternative.
 */
function readRuleComments(source: string): { rules: Map<string, RuleComments>; after: SourceComment[] } {
	const start = source.indexOf('\n%%\n') + 4;
	const end = source.indexOf('\n%%', start) + 1;
	const rules = new Map<string, RuleComments>();
	let current: RuleComments | undefined;
	let pending: SourceComment[] = [];
	let hasContent = false;
	const alternative = (): AlternativeComments => current!.alternatives.at(-1)!;
	for (const item of scanItems(source, start, end)) {
		if (item.kind === 'comment') {
			const comment = commentOf(source, item);
			if (isEmptyMarker(comment.text)) continue;
			if (current === undefined || (!comment.isTrailing && hasContent)) pending.push(comment);
			else if (comment.isTrailing) alternative().trailing.push(comment);
			else alternative().leading.push(comment);
		} else if (item.kind === 'word' && /^\s*:/.test(source.slice(item.start + item.text.length, item.start + item.text.length + 64))) {
			if (rules.has(item.text)) throw new Error(`The rule ${item.text} of gram.y has two definitions.`);
			current = { above: pending, hasBlankLineBefore: pending.length > 0 && item.hasBlankLineBefore, alternatives: [{ leading: [], trailing: [] }], after: [] };
			rules.set(item.text, current);
			pending = [];
			hasContent = false;
		} else if (current === undefined) {
			continue;
		} else if (item.kind === 'punctuation' && item.text === ':' && !hasContent) {
			continue;
		} else if (item.kind === 'punctuation' && item.text === '|') {
			current.alternatives.push({ leading: pending, trailing: [] });
			pending = [];
			hasContent = false;
		} else if (item.kind === 'punctuation' && item.text === ';') {
			current.after.push(...pending);
			pending = [];
			current = undefined;
		} else {
			hasContent = true;
		}
	}
	if (current !== undefined) current.after.push(...pending);
	return { rules, after: current === undefined ? pending : [] };
}

/** The constant name of each token. A keyword is named by its text, a token without text by its gram.y name. */
function tokenExportNames(grammar: Grammar, keywords: readonly KeywordDeclaration[], operatorTexts: ReadonlyMap<string, string>): Map<string, string> {
	const keywordOf = new Map(keywords.map((keyword) => [keyword.token, keyword]));
	const taken = new Set([...grammar.nonterminals, ...helperNames, ...ownNames]);
	for (const name of grammar.nonterminals) {
		if (reservedWords.has(name) || helperNames.includes(name) || ownNames.includes(name)) throw new Error(`The rule ${name} has a name that the file cannot export. Rename the import of the helper or the constant in dialects/postgres/import/import.ts.`);
	}
	const result = new Map<string, string>();
	for (const terminal of grammar.terminals) {
		if (terminal.startsWith("'")) continue;
		const keyword = keywordOf.get(terminal);
		// A keyword whose text is taken falls back to its gram.y name, which is unique among the tokens.
		const textName = keyword?.name.toUpperCase();
		const name = textName !== undefined && !taken.has(textName) && !reservedWords.has(textName) ? textName : terminal;
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || taken.has(name) || reservedWords.has(name)) {
			throw new Error(`The token ${terminal} gets the constant name ${name}, which is not free. Rename the rule, the helper or the constant in dialects/postgres/import/import.ts.`);
		}
		taken.add(name);
		result.set(terminal, name);
	}
	for (const keyword of keywords) {
		if (!result.has(keyword.token)) throw new Error(`The keyword ${keyword.name} of kwlist.h has the token ${keyword.token}, which gram.y does not declare.`);
	}
	for (const terminal of operatorTexts.keys()) {
		if (grammar.terminals.includes(terminal) && keywordOf.has(terminal)) throw new Error(`The keyword token ${terminal} has a fixed text in scan.l.`);
	}
	return result;
}

function collectHelpers(code: Code, found: Set<string>): void {
	if (typeof code === 'string') {
		if (code === 'nothing') found.add(code);
		return;
	}
	found.add(code.call);
	for (const arg of code.args) collectHelpers(arg, found);
}

interface FileParts {
	readonly grammar: Grammar;
	readonly source: string;
	readonly keywords: readonly KeywordDeclaration[];
	readonly operatorTexts: ReadonlyMap<string, string>;
}

function renderGrammarFile({ grammar, source, keywords, operatorTexts }: FileParts): string {
	const exportNames = tokenExportNames(grammar, keywords, operatorTexts);
	const keywordOf = new Map(keywords.map((keyword) => [keyword.token, keyword]));
	const alternativesOf = new Map<string, Production[]>();
	for (const production of grammar.productions) {
		const list = alternativesOf.get(production.ruleName) ?? [];
		list.push(production);
		alternativesOf.set(production.ruleName, list);
	}
	const isTerminal = (name: string): boolean => !alternativesOf.has(name);
	const statementRules = ['toplevel_stmt', 'stmt'].filter((name) => alternativesOf.has(name));
	// The modes of the parse are the alternatives of the start rule that begin with a token, such as MODE_TYPE_NAME.
	const modes = [...new Set((alternativesOf.get(grammar.startSymbol) ?? []).map((production) => production.symbols[0]).filter((name) => name !== undefined && isTerminal(name)))];
	const usedHelpers = new Set<string>(['rule', 'baseGrammar']);
	const symbol = (name: string): string => {
		if (!isTerminal(name)) return name;
		const text = name.startsWith("'") ? name.slice(1, -1) : operatorTexts.get(name);
		if (text !== undefined) {
			if (!Object.hasOwn(punctuationWords, text)) throw new Error(`The token ${name} has the text ${text}, which punctuationWords in generator/rules.ts does not list. Add a word for it.`);
			return quote(text);
		}
		return exportNames.get(name)!;
	};

	const { declarations, after: afterDeclarations } = readDeclarations(source);
	const declared = new Set(declarations.filter((item) => item.directive === '%token').flatMap((item) => item.symbols.map((entry) => entry.name)));
	const declaredOrder = grammar.terminals.filter((name) => declared.has(name));
	const writtenOrder = declarations.filter((item) => item.directive === '%token').flatMap((item) => item.symbols.map((entry) => entry.name));
	if (writtenOrder.join(' ') !== declaredOrder.join(' ')) throw new Error('The %token lines of gram.y declare a token twice or in an order that the import does not expect.');

	const tokenLines: string[] = [];
	for (const entry of declarations.filter((item) => item.directive === '%token').flatMap((item) => item.symbols)) {
		const name = exportNames.get(entry.name)!;
		const keyword = keywordOf.get(entry.name);
		let call: string;
		if (keyword !== undefined) {
			usedHelpers.add('keyword');
			const tokenName = keyword.token === keyword.name.toUpperCase() ? '' : `, ${quote(keyword.token)}`;
			call = `keyword(${quote(keyword.name)}, '${keyword.category}', '${keyword.isBareLabel ? 'bare label' : 'as label'}'${tokenName})`;
		} else {
			usedHelpers.add('token');
			const text = operatorTexts.get(entry.name);
			call = `token(${quote(entry.name)}${text === undefined ? '' : `, ${quote(text)}`})`;
		}
		tokenLines.push(...commentLines(entry.leading, '', true), `export const ${name} = ${call};${trailingText(entry.trailing, '')}`);
	}

	const levels = declarations.filter((item) => item.directive !== '%token');
	const associativityHelpers: Record<string, string> = { '%left': 'left', '%right': 'right', '%nonassoc': 'nonAssociative' };
	const precedenceNames = levels.flatMap((level) => level.symbols.map((entry) => entry.name)).filter((name) => !name.startsWith("'") && !declared.has(name) && !operatorTexts.has(name));
	const levelLines: string[] = [];
	levels.forEach((level, index) => {
		const helper = associativityHelpers[level.directive];
		usedHelpers.add(helper);
		const [first, ...others] = level.symbols;
		const trailing = [...level.symbols.flatMap((entry) => entry.trailing), ...others.flatMap((entry) => entry.leading)];
		if (index > 0) levelLines.push(...commentLines(first.leading, '\t', true));
		levelLines.push(`\t${helper}(${level.symbols.map((entry) => symbol(entry.name)).join(', ')}),${trailingText(trailing, '\t')}`);
	});
	if (precedenceNames.length > 0) usedHelpers.add('precedenceName');

	const ruleLines = findRuleLines(source);
	const { rules: ruleComments, after: afterRules } = readRuleComments(source);
	const ruleBlocks: string[] = [];
	for (const name of grammar.nonterminals) {
		const comments = ruleComments.get(name);
		if (comments === undefined) throw new Error(`The import found no definition of the rule ${name} in gram.y.`);
		const placed = placeComments(ruleBody(name, alternativesOf.get(name)!, symbol, isTerminal), comments);
		collectHelpers(placed.code, usedHelpers);
		const prefix = `export const ${name} = rule(() => `;
		ruleBlocks.push(
			'',
			...commentLines(comments.above, ''),
			...(comments.hasBlankLineBefore ? [''] : []),
			...commentLines(placed.above, ''),
			`// gram.y line ${ruleLines.get(name)}`,
			`${prefix}${printCode(placed.code, 0, prefix.length)});`,
			...commentLines(comments.after, ''),
		);
	}

	const imported = [...usedHelpers].filter((name) => helperNames.includes(name)).sort(compareText);
	return [
		fileHeader,
		`import { ${imported.join(', ')}, type BaseGrammar } from '../../../generator/rules.ts';`,
		`import * as ${namespaceName} from './postgres.ts';`,
		'',
		...tokenLines,
		'',
		...precedenceNames.map((name) => `export const ${exportNames.get(name)} = precedenceName(${quote(name)});`),
		...commentLines(levels[0]?.symbols[0]?.leading ?? [], '', true),
		'export const precedence = [',
		...levelLines,
		'];',
		...commentLines(afterDeclarations, '', true),
		...ruleBlocks,
		...(afterRules.length > 0 ? ['', ...commentLines(afterRules, '')] : []),
		'',
		'/** The Postgres grammar as gram.y defines it. The places of the declarations in this file give the numbers of the tokens and the rules. */',
		`export const postgresGrammar: BaseGrammar = baseGrammar({`,
		`\tmodules: [${namespaceName}],`,
		`\tstart: ${grammar.startSymbol},`,
		'\tprecedence,',
		`\texpectedConflicts: ${grammar.expectedConflicts ?? 0},`,
		'\tkeywordCategories: {',
		...Object.values(keywordCategories).map(({ name, rule }) => {
			const ruleName = exportNames.get(rule) ?? rule;
			return `\t\t${name}: { 'bare label': [${ruleName}, ${exportNames.get(bareLabelRule) ?? bareLabelRule}], 'as label': [${ruleName}] },`;
		}),
		'\t},',
		`\tstatementRules: [${statementRules.map((name) => exportNames.get(name) ?? name).join(', ')}],`,
		`\tmodes: [${modes.map((name) => exportNames.get(name) ?? name).join(', ')}],`,
		'});',
		'',
	].join('\n');
}

export function productionHash(production: Production): string {
	return upstreamHash(`${production.text} ${production.actionText}`);
}

export function helperHash(helper: CFunction): string {
	return upstreamHash(helper.text);
}

function propertyName(name: string): string {
	return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

function renderHashes(grammar: Grammar, helpers: readonly CFunction[], header: string): string {
	const productionHashes = new Map<string, string[]>();
	for (const production of grammar.productions) {
		const hashes = productionHashes.get(production.ruleName) ?? [];
		hashes[production.alternativeIndex] = productionHash(production);
		productionHashes.set(production.ruleName, hashes);
	}
	const lines = [
		header,
		'',
		'/**',
		' * The SHA-256 hash of each production, keyed by rule name and indexed by the alternative.',
		' * A hash is `upstreamHash` of the rule text and the action text, so whitespace and C comments do not count.',
		' */',
		'export const productionHashes: Readonly<Record<string, readonly string[]>> = {',
		...[...productionHashes].map(([ruleName, hashes]) => `\t${propertyName(ruleName)}: [${hashes.map((hash) => `'${hash}'`).join(', ')}],`),
		'};',
		'',
		'/** The `upstreamHash` of each C helper function in the epilogue of the grammar. */',
		'export const helperHashes: Readonly<Record<string, string>> = {',
		...helpers.map((helper) => `\t${propertyName(helper.name)}: '${helperHash(helper)}',`),
		'};',
		'',
	];
	return lines.join('\n');
}

const checkCalls = ['ereport', 'parser_yyerror', 'strcmp', 'pg_strcasecmp'];
const errorCalls = ['ereport', 'parser_yyerror'];

/** The helpers that report an error themselves or call a helper that does. */
export function findCheckingHelpers(helpers: readonly CFunction[]): Map<string, string[]> {
	const callsOf = new Map(helpers.map((helper) => [helper.name, findCalls(helper.text)]));
	const reasons = new Map<string, string[]>();
	for (let isChanged = true; isChanged; ) {
		isChanged = false;
		for (const [name, calls] of callsOf) {
			const triggers = [...calls].filter((call) => errorCalls.includes(call) || (call !== name && reasons.has(call))).sort();
			if (triggers.length > (reasons.get(name)?.length ?? 0)) {
				reasons.set(name, triggers);
				isChanged = true;
			}
		}
	}
	return reasons;
}

function dedent(text: string): string {
	const lines = text.split('\n');
	const indents = lines.slice(1).filter((line) => line.trim() !== '').map((line) => /^[\t ]*/.exec(line)![0]);
	const common = indents.reduce((shortest, indent) => (indent.length < shortest.length ? indent : shortest), indents[0] ?? '');
	return lines.map((line, index) => (index > 0 && line.startsWith(common) ? line.slice(common.length) : line)).join('\n');
}

function renderChecks(grammar: Grammar, helpers: readonly CFunction[], sourceName: string): string {
	const checkingHelpers = findCheckingHelpers(helpers);
	const entries: string[] = [];
	for (const production of grammar.productions) {
		const calls = findCalls(production.actionText);
		const triggers = [...calls].filter((call) => checkCalls.includes(call) || checkingHelpers.has(call)).sort();
		if (triggers.length === 0) continue;
		entries.push(
			[
				`### ${entries.length + 1}. \`${production.ruleName}\`, alternative ${production.alternativeIndex}, line ${production.line}`,
				'',
				`Checks: ${triggers.map((trigger) => `\`${trigger}\``).join(', ')}`,
				'',
				'```',
				production.text,
				'```',
				'',
				'```c',
				dedent(production.actionText),
				'```',
				'',
			].join('\n'),
		);
	}
	const helperRows = helpers
		.filter((helper) => checkingHelpers.has(helper.name))
		.map((helper) => `| \`${helper.name}\` | ${grammar.epilogueLine + helper.line - 1} | ${checkingHelpers.get(helper.name)!.map((call) => `\`${call}\``).join(', ')} |`);
	return [
		'# Grammar checks in the actions of gram.y',
		'',
		`This file is written by \`${command}\` from ${sourceName}. Do not edit it.`,
		'',
		`It lists the ${entries.length} productions whose action calls \`ereport\`, \`parser_yyerror\`, \`strcmp\` or \`pg_strcasecmp\`, ` +
			'or a helper function of the epilogue that reports an error. A helper counts when it calls `ereport` or `parser_yyerror`, ' +
			'or when it calls another helper that counts.',
		'',
		'The alternative index counts from 0 over all alternatives of the rule, in the order of the file.',
		'',
		'## Helper functions that report errors',
		'',
		'| Helper | Line | Calls |',
		'| --- | --- | --- |',
		...helperRows,
		'',
		'## Productions',
		'',
		...entries,
	].join('\n');
}

/** The line of the first definition of each rule, from the rules part of a Bison file. */
function findRuleLines(source: string): Map<string, number> {
	const lines = source.split('\n');
	const result = new Map<string, number>();
	const first = lines.indexOf('%%');
	for (let index = first + 1; index < lines.length && lines[index] !== '%%'; index++) {
		const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(lines[index]);
		if (match !== null && !result.has(match[1])) result.set(match[1], index + 1);
	}
	return result;
}

/** All files that the import writes, keyed by their path relative to the repository, from the text of gram.y, kwlist.h and scan.l. */
export function importGrammar(gramText: string, kwlistText: string, scanText: string): Map<string, string> {
	const grammar = readGrammar(gramText);
	if (grammar.expectedReduceConflicts !== undefined || !grammar.usesDefaultPrecedence || grammar.fallbacks.size > 0 || grammar.keywords.length > 0) {
		throw new Error('gram.y uses %expect-rr, %no-default-prec, %fallback or %keyword, which the rule file cannot express yet.');
	}
	const helpers = splitFunctions(grammar.epilogue);
	const duplicate = helpers.find((helper, index) => helpers.findIndex((other) => other.name === helper.name) !== index);
	if (duplicate) throw new Error(`The epilogue defines the function ${duplicate.name} twice.`);
	const sourceName = `${upstreamName}/gram.y`;
	const files = new Map<string, string>();
	files.set(importedFile, renderGrammarFile({ grammar, source: gramText, keywords: readKeywords(kwlistText), operatorTexts: readOperatorTexts(scanText) }));
	files.set(hashesFile, renderHashes(grammar, helpers, `// This file is written by \`${command}\` from ${sourceName}. Do not edit it.`));
	files.set(checksFile, renderChecks(grammar, helpers, sourceName));
	return new Map([...files].sort((left, right) => compareText(left[0], right[0])));
}

export function readUpstream(): { readonly gramText: string; readonly kwlistText: string; readonly scanText: string } {
	const dir = join(repositoryDir, upstreamName);
	const read = (name: string): string => readFileSync(join(dir, name), 'utf8');
	return { gramText: read('gram.y'), kwlistText: read('kwlist.h'), scanText: read('scan.l') };
}

if (import.meta.main) {
	const { gramText, kwlistText, scanText } = readUpstream();
	const files = importGrammar(gramText, kwlistText, scanText);
	for (const [path, text] of files) writeAtomically(join(repositoryDir, path), text);
	console.log(`Wrote ${[...files.keys()].join(', ')}.`);
}
