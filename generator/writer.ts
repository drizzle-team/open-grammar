import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type CFunction, findCalls, skipBraces, skipComment, skipQuoted } from './c-text.ts';
import type { Grammar, KeywordDeclaration, Production } from './grammar-reader.ts';
import { punctuationWords } from './rules.ts';
import { upstreamHash } from './upstream-hash.ts';

export const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');

export function compareText(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

export function quote(text: string): string {
	return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export interface SourceComment {
	readonly text: string;
	/** True when code stands before the comment on its first line. */
	readonly isTrailing: boolean;
	/** True when an empty line stands between the comment and the text before it. */
	readonly hasBlankLineBefore: boolean;
	/** The whitespace before a comment that starts its line. */
	readonly indent: string;
}

/** The comment with the indentation `tabs` for its first line. The other lines keep their place relative to the first one. */
function indentComment(comment: SourceComment, tabs: string): string {
	return comment.text
		.split('\n')
		.map((line, index) => {
			if (index === 0) return `${tabs}${line}`;
			if (line.trim() === '') return '';
			return !comment.isTrailing && line.startsWith(comment.indent)
				? `${tabs}${line.slice(comment.indent.length)}`
				: `${tabs} ${line.trimStart()}`;
		})
		.join('\n');
}

/** Comments on their own lines, with the empty lines of the source between them. */
export function commentLines(comments: readonly SourceComment[], tabs: string, isFirstSpaced = false): string[] {
	return comments.flatMap((
		comment,
		index,
	) => [...((index > 0 || isFirstSpaced) && comment.hasBlankLineBefore ? [''] : []), indentComment(comment, tabs)]);
}

export function trailingText(comments: readonly SourceComment[], tabs: string): string {
	return comments.map((comment) => ` ${indentComment(comment, tabs).slice(tabs.length)}`).join('');
}

export interface AlternativeComments {
	readonly leading: SourceComment[];
	readonly trailing: SourceComment[];
}

export interface RuleComments {
	readonly above: SourceComment[];
	/** True when an empty line stands between the comments above the rule and the rule. */
	readonly hasBlankLineBefore: boolean;
	readonly alternatives: AlternativeComments[];
	/** The comments on their own lines after the last alternative. */
	readonly after: SourceComment[];
}

/** A piece of TypeScript that the printer puts on one line or splits over several lines. */
export type Code =
	| {
		readonly call: string;
		readonly args: readonly Code[];
		readonly isFlat?: boolean;
		/** Several arguments per line, up to the line width. */
		readonly isFilled?: boolean;
		/** The comments of each argument. They put each argument on its own line. */
		readonly comments?: readonly AlternativeComments[];
	}
	| string;

const lineWidth = 120;

function flatText(code: Code): string {
	return typeof code === 'string' ? code : `${code.call}(${code.args.map(flatText).join(', ')})`;
}

function fillLines(items: readonly string[], tabs: string): string[] {
	const lines: string[] = [];
	let current = '';
	for (const item of items) {
		const next = current === '' ? `${item},` : `${current} ${item},`;
		if (tabs.length * 4 + next.length > lineWidth && current !== '') {
			lines.push(`${tabs}${current}`);
			current = `${item},`;
		} else {
			current = next;
		}
	}
	if (current !== '') lines.push(`${tabs}${current}`);
	return lines;
}

/** Prints the code that starts after `prefix` on a line with `indent` tabs. */
export function printCode(code: Code, indent: number, prefixLength: number): string {
	const flat = flatText(code);
	if (typeof code === 'string' || code.isFlat === true) return flat;
	if (code.comments === undefined && indent * 4 + prefixLength + flat.length <= lineWidth) return flat;
	if (code.comments === undefined && code.args.length === 1 && typeof code.args[0] !== 'string') {
		return `${code.call}(${printCode(code.args[0], indent, prefixLength + code.call.length + 1)})`;
	}
	const tabs = '\t'.repeat(indent + 1);
	const lines = code.isFilled === true
		? fillLines(code.args.map(flatText), tabs)
		: code.args.flatMap((arg, index) => {
			const comments = code.comments?.[index];
			const line = `${tabs}${printCode(arg, indent + 1, 0)},${trailingText(comments?.trailing ?? [], tabs)}`;
			return [...commentLines(comments?.leading ?? [], tabs), line];
		});
	return `${code.call}(\n${lines.join('\n')}\n${'\t'.repeat(indent)})`;
}

export interface Alternative {
	readonly symbols: readonly string[];
	readonly precedenceSymbol: string | undefined;
}

/**
 * Writes the alternatives of a rule with the helpers. The forms are
 * a list, an optional part with an empty last alternative, and a choice. Every form expands to the same alternatives in the same order.
 * Only a choice has one argument per alternative.
 */
export function ruleBody(
	ruleName: string,
	alternatives: readonly Alternative[],
	symbol: (name: string) => string,
	isTerminal: (name: string) => boolean,
	canUseShortForms = true,
): Code {
	const sequenceOf = (alternative: Alternative): Code => {
		const items = alternative.symbols.map(symbol);
		const plain: Code = items.length === 0
			? 'nothing'
			: items.length === 1
			? items[0]
			: { call: 'sequence', args: items, isFlat: true };
		return alternative.precedenceSymbol === undefined
			? plain
			: { call: 'bindsLike', args: [symbol(alternative.precedenceSymbol), plain] };
	};
	const choiceOf = (list: readonly Alternative[]): Code => {
		if (list.length === 1) return sequenceOf(list[0]);
		const args = list.map(sequenceOf);
		return { call: 'choice', args, isFilled: args.every((arg) => typeof arg === 'string' && arg !== 'nothing') };
	};
	const isPlain = alternatives.every((alternative) => alternative.precedenceSymbol === undefined);
	if (canUseShortForms && isPlain && alternatives.length === 2) {
		const [first, second] = alternatives;
		const repeated = second.symbols;
		const item = first.symbols[0];
		if (
			first.symbols.length === 1 && item !== ruleName && repeated[0] === ruleName
			&& repeated[repeated.length - 1] === item
		) {
			if (repeated.length === 2) return { call: 'list', args: [symbol(item)] };
			if (repeated.length === 3 && isTerminal(repeated[1])) {
				return { call: 'list', args: [symbol(item), `{ separator: ${symbol(repeated[1])} }`] };
			}
		}
	}
	const last = alternatives[alternatives.length - 1];
	const isOptional = canUseShortForms && alternatives.length >= 2 && last.symbols.length === 0
		&& last.precedenceSymbol === undefined
		&& alternatives.slice(0, -1).every((alternative) => alternative.symbols.length > 0);
	if (isOptional) return { call: 'optional', args: [choiceOf(alternatives.slice(0, -1))] };
	return choiceOf(alternatives);
}

/** Gives the comments of the alternatives to a choice. Any other form gets them above the rule. */
export function placeComments(code: Code, comments: RuleComments): { code: Code; above: SourceComment[] } {
	const hasComments = comments.alternatives.some((item) => item.leading.length > 0 || item.trailing.length > 0);
	if (!hasComments) return { code, above: [] };
	if (typeof code !== 'string' && code.call === 'choice' && code.args.length === comments.alternatives.length) {
		return { code: { ...code, isFilled: false, comments: comments.alternatives }, above: [] };
	}
	return { code, above: comments.alternatives.flatMap((item) => [...item.leading, ...item.trailing]) };
}

export function writeAtomically(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	const temporaryPath = `${path}.tmp-${process.pid}`;
	writeFileSync(temporaryPath, text);
	renameSync(temporaryPath, path);
}

/** An item of a Bison file outside the C code: a comment, an action, a quoted literal, a directive or a grammar token. */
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
		if (source.startsWith('/*', offset) || source.startsWith('//', offset)) {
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
		items.push({
			kind,
			text: source.slice(offset, itemEnd),
			start: offset,
			hasBlankLineBefore: blankLine.test(source.slice(previousEnd, offset)),
		});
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

/** True for the comment that marks an empty alternative in a Bison file. The words `optional` and `nothing` say the same. */
export function isEmptyMarker(text: string): boolean {
	return /^\/\*\s*empty\s*\*\/$/i.test(text);
}

/**
 * The start of the token part of a Bison file: the comments directly above the first `%token` line belong to it.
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
function readDeclarations(source: string, sourceName: string): { declarations: Declaration[]; after: SourceComment[] } {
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
			if (!['%token', '%left', '%right', '%nonassoc'].includes(item.text)) {
				throw new Error(
					`The token part of ${sourceName} has the declaration ${item.text}, which the import cannot write.`,
				);
			}
			declarations.push({ directive: item.text, symbols: [] });
		} else if (item.kind === 'word' || item.kind === 'quoted') {
			if (current === undefined) {
				throw new Error(`The token part of ${sourceName} has the symbol ${item.text} before any declaration.`);
			}
			current.symbols.push({ name: item.text, leading: pending, trailing: [] });
			pending = [];
		} else if (item.kind !== 'tag' && item.kind !== 'number') {
			throw new Error(`The token part of ${sourceName} has the unexpected text ${item.text}.`);
		}
	}
	return { declarations, after: pending };
}

/** A place where a Bison file defines alternatives of a rule. A rule can have several places, and Bison joins them in their order. */
interface RuleDefinition {
	readonly name: string;
	/** The line of the rule name. */
	readonly line: number;
	readonly comments: RuleComments;
}

/**
 * The definitions of the rules part of a Bison file, with their comments outside the C actions. A comment between two rules belongs above the next rule.
 * Inside a rule, a comment after code on its line belongs to the alternative of that code, and a comment on its own line
 * belongs to the next alternative.
 */
function readRuleComments(source: string): { definitions: RuleDefinition[]; after: SourceComment[] } {
	const start = source.indexOf('\n%%\n') + 4;
	const end = source.indexOf('\n%%', start) + 1;
	const definitions: RuleDefinition[] = [];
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
		} else if (
			item.kind === 'word'
			&& /^\s*:/.test(source.slice(item.start + item.text.length, item.start + item.text.length + 64))
		) {
			current = {
				above: pending,
				hasBlankLineBefore: pending.length > 0 && item.hasBlankLineBefore,
				alternatives: [{ leading: [], trailing: [] }],
				after: [],
			};
			definitions.push({ name: item.text, line: lineCount(source.slice(0, item.start)) + 1, comments: current });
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
	return { definitions, after: current === undefined ? pending : [] };
}

function lineCount(text: string): number {
	let count = 0;
	for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) count++;
	return count;
}

/**
 * The text of each token that scan.l returns for one fixed string of two or more characters, for example `::` for TYPECAST.
 * A token that several rules return gets the text of the first rule, so NOT_EQUALS gets `<>` and not `!=`. A token of one
 * character keeps its name, because the rules write a character in quotes for the character token itself.
 */
export function readOperatorTexts(scanText: string): Map<string, string> {
	const patterns = new Map<string, string>();
	for (const match of scanText.matchAll(/^([a-z_]+)\s+("[^"\\\n]+"|(?:\\[^\s\\])+)[ \t]*$/gm)) {
		patterns.set(match[1], match[2].startsWith('"') ? match[2].slice(1, -1) : match[2].replace(/\\(.)/g, '$1'));
	}
	const texts = new Map<string, string>();
	for (
		const match of scanText.matchAll(
			/^\{([a-z_]+)\}\s*\{(?:\s*\/\*(?:(?!\*\/)[^])*\*\/)?\s*SET_YYLLOC\(\);\s*return ([A-Z_]+);\s*\}/gm,
		)
	) {
		const text = patterns.get(match[1]);
		if (text !== undefined && text.length > 1 && !texts.has(match[2])) texts.set(match[2], text);
	}
	return texts;
}

const exportHelperNames = [
	'rule',
	'continueRule',
	'sequence',
	'choice',
	'optional',
	'list',
	'nothing',
	'bindsLike',
	'left',
	'right',
	'nonAssociative',
	'keyword',
	'token',
	'precedenceName',
	'baseGrammar',
	'BaseGrammar',
];
const reservedWords = new Set(
	'await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'
		.split(' '),
);

/** The places of the keywords of one category: the rules and tokens for a keyword that can be an alias without AS, and for one that cannot. */
export interface KeywordPlaces {
	readonly category: string;
	readonly bareLabel: readonly string[];
	readonly asLabel: readonly string[];
}

/** The parts of a rule file that the import of a Bison grammar writes. */
export interface BisonGrammarFile {
	readonly grammar: Grammar;
	/** The text of the Bison file. */
	readonly source: string;
	/** The name of the Bison file in the messages, for example `gram.y`. */
	readonly sourceName: string;
	/** The file of the import, which a message names when a name of the grammar does not fit. */
	readonly importFile: string;
	readonly keywords: readonly KeywordDeclaration[];
	readonly operatorTexts: ReadonlyMap<string, string>;
	/** The first line of the file. */
	readonly header: string;
	/** The name of the written file without `.ts`, which the file imports as the module of the grammar. */
	readonly moduleName: string;
	/** The name of the exported base grammar, and its doc comment. */
	readonly grammarName: string;
	readonly grammarComment: string;
	/** The comment above a definition of a rule that names its place in the upstream files, without `// `. `line` is the line of the rule name. */
	ruleLocation(line: number): string;
	readonly keywordCategories: readonly KeywordPlaces[];
	/** The rules whose alternatives are the statement kinds. */
	readonly statementRules: readonly string[];
}

/** The constant name of each token. A keyword is named by its text, a token without text by its grammar name. */
function tokenExportNames(file: BisonGrammarFile): Map<string, string> {
	const { grammar, keywords, operatorTexts, importFile, sourceName } = file;
	const ownNames = ['precedence', file.grammarName, file.moduleName];
	const keywordOf = new Map(keywords.map((keyword) => [keyword.token, keyword]));
	const taken = new Set([...grammar.nonterminals, ...exportHelperNames, ...ownNames]);
	for (const name of grammar.nonterminals) {
		if (reservedWords.has(name) || exportHelperNames.includes(name) || ownNames.includes(name)) {
			throw new Error(
				`The rule ${name} has a name that the file cannot export. Rename the import of the helper or the constant in ${importFile}.`,
			);
		}
	}
	const result = new Map<string, string>();
	for (const terminal of grammar.terminals) {
		if (terminal.startsWith("'")) continue;
		const keyword = keywordOf.get(terminal);
		// A keyword whose text is taken falls back to its grammar name, which is unique among the tokens.
		const textName = keyword?.name.toUpperCase();
		const name = textName !== undefined && !taken.has(textName) && !reservedWords.has(textName) ? textName : terminal;
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || taken.has(name) || reservedWords.has(name)) {
			throw new Error(
				`The token ${terminal} gets the constant name ${name}, which is not free. Rename the rule, the helper or the constant in ${importFile}.`,
			);
		}
		taken.add(name);
		result.set(terminal, name);
	}
	for (const keyword of keywords) {
		if (!result.has(keyword.token)) {
			throw new Error(
				`The keyword ${keyword.name} has the token ${keyword.token}, which ${sourceName} does not declare.`,
			);
		}
	}
	for (const terminal of operatorTexts.keys()) {
		if (grammar.terminals.includes(terminal) && keywordOf.has(terminal)) {
			throw new Error(`The keyword token ${terminal} has a fixed text in scan.l.`);
		}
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

/**
 * Writes the rules of a Bison grammar as one TypeScript file in the order of the Bison file: the token declarations,
 * the precedence levels, the rules with the comments outside the C actions, and the base grammar.
 */
export function renderBisonGrammarFile(file: BisonGrammarFile): string {
	const { grammar, source, sourceName, keywords, operatorTexts, moduleName } = file;
	const exportNames = tokenExportNames(file);
	const keywordOf = new Map(keywords.map((keyword) => [keyword.token, keyword]));
	const alternativesOf = new Map<string, Production[]>();
	for (const production of grammar.productions) {
		const list = alternativesOf.get(production.ruleName) ?? [];
		list.push(production);
		alternativesOf.set(production.ruleName, list);
	}
	const isTerminal = (name: string): boolean => !alternativesOf.has(name);
	const statementRules = file.statementRules.filter((name) => alternativesOf.has(name));
	// The modes of the parse are the alternatives of the start rule that begin with a token, such as MODE_TYPE_NAME.
	const modes = [
		...new Set(
			(alternativesOf.get(grammar.startSymbol) ?? []).map((production) => production.symbols[0]).filter((name) =>
				name !== undefined && isTerminal(name)
			),
		),
	];
	const usedHelpers = new Set<string>(['rule', 'baseGrammar']);
	const symbol = (name: string): string => {
		if (!isTerminal(name)) return name;
		const text = name.startsWith("'") ? name.slice(1, -1) : operatorTexts.get(name);
		if (text !== undefined) {
			if (!Object.hasOwn(punctuationWords, text)) {
				throw new Error(
					`The token ${name} has the text ${text}, which punctuationWords in generator/rules.ts does not list. Add a word for it.`,
				);
			}
			return quote(text);
		}
		return exportNames.get(name)!;
	};

	const { declarations, after: afterDeclarations } = readDeclarations(source, sourceName);
	const declared = new Set(
		declarations.filter((item) => item.directive === '%token').flatMap((item) =>
			item.symbols.map((entry) => entry.name)
		),
	);
	const declaredOrder = grammar.terminals.filter((name) => declared.has(name));
	const writtenOrder = declarations.filter((item) => item.directive === '%token').flatMap((item) =>
		item.symbols.map((entry) => entry.name)
	);
	if (writtenOrder.join(' ') !== declaredOrder.join(' ')) {
		throw new Error(
			`The %token lines of ${sourceName} declare a token twice or in an order that the import does not expect.`,
		);
	}

	const tokenLines: string[] = [];
	for (const entry of declarations.filter((item) => item.directive === '%token').flatMap((item) => item.symbols)) {
		const name = exportNames.get(entry.name)!;
		const keyword = keywordOf.get(entry.name);
		let call: string;
		if (keyword !== undefined) {
			usedHelpers.add('keyword');
			const tokenName = keyword.token === keyword.name.toUpperCase() ? '' : `, ${quote(keyword.token)}`;
			call = `keyword(${quote(keyword.name)}, '${keyword.category}', '${
				keyword.isBareLabel ? 'bare label' : 'as label'
			}'${tokenName})`;
		} else {
			usedHelpers.add('token');
			const text = operatorTexts.get(entry.name);
			call = `token(${quote(entry.name)}${text === undefined ? '' : `, ${quote(text)}`})`;
		}
		tokenLines.push(
			...commentLines(entry.leading, '', true),
			`export const ${name} = ${call};${trailingText(entry.trailing, '')}`,
		);
	}

	const levels = declarations.filter((item) => item.directive !== '%token');
	const associativityHelpers: Record<string, string> = {
		'%left': 'left',
		'%right': 'right',
		'%nonassoc': 'nonAssociative',
	};
	const precedenceNames = levels.flatMap((level) => level.symbols.map((entry) => entry.name)).filter((name) =>
		!name.startsWith("'") && !declared.has(name) && !operatorTexts.has(name)
	);
	const levelLines: string[] = [];
	levels.forEach((level, index) => {
		const helper = associativityHelpers[level.directive];
		usedHelpers.add(helper);
		const [first, ...others] = level.symbols;
		const trailing = [...level.symbols.flatMap((entry) => entry.trailing), ...others.flatMap((entry) => entry.leading)];
		if (index > 0) levelLines.push(...commentLines(first.leading, '\t', true));
		levelLines.push(
			`\t${helper}(${level.symbols.map((entry) => symbol(entry.name)).join(', ')}),${trailingText(trailing, '\t')}`,
		);
	});
	if (precedenceNames.length > 0) usedHelpers.add('precedenceName');

	const { definitions, after: afterRules } = readRuleComments(source);
	const definedRules = new Set(definitions.map((definition) => definition.name));
	const missing = grammar.nonterminals.find((name) => !definedRules.has(name));
	if (missing !== undefined) throw new Error(`The import found no definition of the rule ${missing} in ${sourceName}.`);
	const ruleBlocks: string[] = [];
	const partCounts = new Map<string, number>();
	for (const { name } of definitions) partCounts.set(name, (partCounts.get(name) ?? 0) + 1);
	// The part of each rule that the loop reached, and the number of its alternatives in the parts before.
	const written = new Map<string, { readonly part: number; readonly alternatives: number }>();
	for (const { name, line, comments } of definitions) {
		const done = written.get(name) ?? { part: 0, alternatives: 0 };
		const part = done.part + 1;
		const alternatives = alternativesOf.get(name)!.slice(
			done.alternatives,
			done.alternatives + comments.alternatives.length,
		);
		written.set(name, { part, alternatives: done.alternatives + comments.alternatives.length });
		// A short form makes the node of the whole rule, so a rule with several parts has a choice in each part.
		const placed = placeComments(
			ruleBody(name, alternatives, symbol, isTerminal, partCounts.get(name) === 1),
			comments,
		);
		collectHelpers(placed.code, usedHelpers);
		const partName = `${name}_${part}`;
		if (part > 1 && (definedRules.has(partName) || exportNames.has(partName))) {
			throw new Error(`The second definition of the rule ${name} gets the constant name ${partName}, which is taken.`);
		}
		if (part > 1) usedHelpers.add('continueRule');
		const prefix = part === 1
			? `export const ${name} = rule(() => `
			: `export const ${partName} = continueRule(${name}, () => `;
		ruleBlocks.push(
			'',
			...commentLines(comments.above, ''),
			...(comments.hasBlankLineBefore ? [''] : []),
			...commentLines(placed.above, ''),
			`// ${file.ruleLocation(line)}`,
			`${prefix}${printCode(placed.code, 0, prefix.length)});`,
			...commentLines(comments.after, ''),
		);
	}

	const imported = [...usedHelpers].filter((name) => exportHelperNames.includes(name)).sort(compareText);
	return [
		file.header,
		`import { ${imported.join(', ')}, type BaseGrammar } from '../../../generator/rules.ts';`,
		`import * as ${moduleName} from './${moduleName}.ts';`,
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
		`/** ${file.grammarComment} */`,
		`export const ${file.grammarName}: BaseGrammar = baseGrammar({`,
		`\tmodules: [${moduleName}],`,
		`\tstart: ${grammar.startSymbol},`,
		'\tprecedence,',
		`\texpectedConflicts: ${grammar.expectedConflicts ?? 0},`,
		'\tkeywordCategories: {',
		...file.keywordCategories.map(({ category, bareLabel, asLabel }) => {
			const names = (list: readonly string[]): string => list.map((name) => exportNames.get(name) ?? name).join(', ');
			return `\t\t${category}: { 'bare label': [${names(bareLabel)}], 'as label': [${names(asLabel)}] },`;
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

/** The production hashes of a Bison grammar and the hashes of the C helper functions of its epilogue, as a TypeScript file. */
export function renderHashes(grammar: Grammar, helpers: readonly CFunction[], header: string): string {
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
		...[...productionHashes].map(([ruleName, hashes]) =>
			`\t${propertyName(ruleName)}: [${hashes.map((hash) => `'${hash}'`).join(', ')}],`
		),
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
	for (let isChanged = true; isChanged;) {
		isChanged = false;
		for (const [name, calls] of callsOf) {
			const triggers = [...calls].filter((call) => errorCalls.includes(call) || (call !== name && reasons.has(call)))
				.sort();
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
	const common = indents.reduce(
		(shortest, indent) => (indent.length < shortest.length ? indent : shortest),
		indents[0] ?? '',
	);
	return lines.map((line, index) => (index > 0 && line.startsWith(common) ? line.slice(common.length) : line)).join(
		'\n',
	);
}

/**
 * The report of the grammar checks: the productions whose action calls `ereport`, `parser_yyerror`, `strcmp` or
 * `pg_strcasecmp`, or a helper of the epilogue that reports an error. `fileName` names the grammar in the title,
 * and `location` gives the place of a production in the upstream files.
 */
export function renderChecks(
	grammar: Grammar,
	helpers: readonly CFunction[],
	text: {
		readonly fileName: string;
		readonly writtenBy: string;
		readonly location: (production: Production) => string;
		readonly helperLine: (line: number) => string;
	},
): string {
	const checkingHelpers = findCheckingHelpers(helpers);
	const entries: string[] = [];
	for (const production of grammar.productions) {
		const calls = findCalls(production.actionText);
		const triggers = [...calls].filter((call) => checkCalls.includes(call) || checkingHelpers.has(call)).sort();
		if (triggers.length === 0) continue;
		entries.push(
			[
				`### ${entries.length + 1}. \`${production.ruleName}\`, alternative ${production.alternativeIndex}, ${
					text.location(production)
				}`,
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
		.map((helper) =>
			`| \`${helper.name}\` | ${text.helperLine(grammar.epilogueLine + helper.line - 1)} | ${
				checkingHelpers.get(helper.name)!.map((call) => `\`${call}\``).join(', ')
			} |`
		);
	return [
		`# Grammar checks in the actions of ${text.fileName}`,
		'',
		text.writtenBy,
		'',
		`It lists the ${entries.length} productions whose action calls \`ereport\`, \`parser_yyerror\`, \`strcmp\` or \`pg_strcasecmp\`, `
		+ 'or a helper function of the epilogue that reports an error. A helper counts when it calls `ereport` or `parser_yyerror`, '
		+ 'or when it calls another helper that counts.',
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
