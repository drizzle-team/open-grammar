import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skipBraces, skipComment, skipQuoted } from '../../../generator/c-text.ts';
import {
	type Alternative,
	type AlternativeComments,
	commentLines,
	compareText,
	placeComments,
	printCode,
	quote,
	repositoryDir,
	ruleBody,
	type SourceComment,
	trailingText,
	writeAtomically,
} from '../../../generator/writer.ts';

/**
 * The import of the SQLite grammar. It reads the Lemon grammar parse.y for the default build options and writes it as one
 * TypeScript file in the order of parse.y, with the comments outside the C code. It is the only part of the generator
 * that reads parse.y.
 */

/** The SQLite version of the grammar, of the upstream files, of the test files and of the package that the tests compare with. */
export const sqliteVersion = '3.55.0';
export const sqliteUpstreamName = `dialects/sqlite/upstream/version-${sqliteVersion}`;
export const sqliteUpstreamDir = new URL(`../upstream/version-${sqliteVersion}/`, import.meta.url);
export const sqliteImportedFile = 'dialects/sqlite/grammar/sqlite.ts';
const command = 'npm run grammar:import:sqlite';
const namespaceName = 'sqlite';
const grammarName = 'sqliteGrammar';
const helperNames = [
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
	'token',
	'fallback',
	'baseGrammar',
];
const reservedWords = new Set(
	'await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield'
		.split(' '),
);

/** The macros that the default build defines for parse.y: none. Each `%ifdef` block of an option is out, and each `%ifndef` block is in. */
export const defaultBuildDefines: ReadonlySet<string> = new Set();

/** Evaluates the condition of `%if`, as `eval_preprocessor_boolean` of lemon.c does: from the left, a name is true when it is defined. */
function evaluateCondition(text: string, defines: ReadonlySet<string>): boolean {
	const parts = text.match(/!|&&|\|\||\(|\)|[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
	let position = 0;
	const term = (): boolean => {
		let isNegated = false;
		while (parts[position] === '!') {
			isNegated = !isNegated;
			position++;
		}
		let value: boolean;
		if (parts[position] === '(') {
			position++;
			value = expression();
			position++;
		} else {
			value = defines.has(parts[position++]);
		}
		return isNegated ? !value : value;
	};
	const expression = (): boolean => {
		let value = term();
		while (parts[position] === '&&' || parts[position] === '||') {
			const operator = parts[position++];
			const right = term();
			value = operator === '&&' ? value && right : value || right;
		}
		return value;
	};
	return expression();
}

/**
 * Blanks the text that `%ifdef`, `%ifndef`, `%if` and `%else` leave out, and the directive lines themselves, as `preprocess_input`
 * of lemon.c does. The lines and the offsets stay.
 */
export function preprocessLemon(source: string, defines: ReadonlySet<string>): string {
	const text = source.split('');
	const blank = (from: number, to: number): void => {
		for (let index = from; index < to; index++) if (text[index] !== '\n') text[index] = ' ';
	};
	const lineEnd = (from: number): number => {
		const end = source.indexOf('\n', from);
		return end < 0 ? source.length : end;
	};
	let exclude = 0;
	let start = 0;
	for (let index = 0; index < source.length; index++) {
		if (source[index] !== '%' || (index > 0 && source[index - 1] !== '\n')) continue;
		const rest = source.slice(index, index + 9);
		const end = lineEnd(index);
		if (/^%endif\s/.test(rest)) {
			if (exclude > 0) {
				exclude--;
				if (exclude === 0) blank(start, index);
			}
			blank(index, end);
		} else if (/^%else\s/.test(rest)) {
			if (exclude === 1) {
				exclude = 0;
				blank(start, index);
			} else if (exclude === 0) {
				exclude = 1;
				start = index;
			}
			blank(index, end);
		} else if (/^%(ifdef|ifndef|if) /.test(rest)) {
			if (exclude > 0) {
				exclude++;
			} else {
				const [directive] = /^%\w+/.exec(rest)!;
				const value = evaluateCondition(source.slice(index + directive.length, end), defines);
				exclude = (directive === '%ifndef' ? value : !value) ? 1 : 0;
				if (exclude > 0) start = index;
			}
			blank(index, end);
		}
	}
	if (exclude > 0) throw new Error('parse.y has an %ifdef without %endif.');
	return text.join('');
}

type ItemKind = 'comment' | 'code' | 'word' | 'directive' | 'punctuation' | 'string';

interface Item {
	readonly kind: ItemKind;
	readonly text: string;
	readonly start: number;
	readonly line: number;
}

/** Splits a preprocessed Lemon grammar into comments, code blocks, words, directives and punctuation. */
function scanLemon(source: string): Item[] {
	const items: Item[] = [];
	let line = 1;
	let offset = 0;
	const lineAt = (end: number): void => {
		for (let index = offset; index < end; index++) if (source.charCodeAt(index) === 10) line++;
	};
	while (offset < source.length) {
		const character = source[offset];
		let kind: ItemKind;
		let end: number;
		if (/\s/.test(character)) {
			lineAt(offset + 1);
			offset++;
			continue;
		}
		if (source.startsWith('//', offset)) {
			kind = 'comment';
			end = source.indexOf('\n', offset);
			if (end < 0) end = source.length;
		} else if (source.startsWith('/*', offset)) {
			kind = 'comment';
			end = skipComment(source, offset);
		} else if (character === '{') {
			kind = 'code';
			end = skipBraces(source, offset);
		} else if (character === '"') {
			kind = 'string';
			end = skipQuoted(source, offset);
		} else if (source.startsWith('::=', offset)) {
			kind = 'punctuation';
			end = offset + 3;
		} else if (character === '%' || /[A-Za-z0-9_]/.test(character)) {
			kind = character === '%' ? 'directive' : 'word';
			end = offset + /^%?[A-Za-z0-9_]+/.exec(source.slice(offset, offset + 128))![0].length;
		} else if ('.|()[]'.includes(character)) {
			kind = 'punctuation';
			end = offset + 1;
		} else {
			throw new Error(`Line ${line} of parse.y: the character ${JSON.stringify(character)} is unexpected.`);
		}
		items.push({ kind, text: source.slice(offset, end), start: offset, line });
		lineAt(end);
		offset = end;
	}
	return items;
}

const listDirectives = new Set(['%token', '%left', '%right', '%nonassoc', '%fallback', '%wildcard', '%token_class']);
const twoArgumentDirectives = new Set(['%type', '%destructor']);
const oneArgumentDirectives = new Set([
	'%include',
	'%code',
	'%name',
	'%token_prefix',
	'%token_type',
	'%default_type',
	'%extra_argument',
	'%extra_context',
	'%syntax_error',
	'%stack_overflow',
	'%parse_accept',
	'%parse_failure',
	'%stack_size',
	'%stack_size_limit',
	'%realloc',
	'%free',
	'%token_destructor',
	'%default_destructor',
]);

interface ListSymbol {
	readonly name: string;
	readonly trailing: SourceComment[];
	readonly leading: SourceComment[];
}

/** A part of parse.y that the file shows, in the order of parse.y. */
type Statement =
	| { readonly kind: 'comment'; readonly comment: SourceComment }
	| { readonly kind: 'list'; readonly directive: string; readonly symbols: ListSymbol[]; readonly line: number }
	| {
		readonly kind: 'production';
		readonly left: string;
		/** A multiterminal is written `A|B`. */
		readonly symbols: readonly string[];
		readonly precedenceSymbol: string | undefined;
		readonly line: number;
		readonly trailing: SourceComment[];
	};

function commentOf(source: string, item: Item, previousEnd: number): SourceComment {
	const lineStart = source.lastIndexOf('\n', item.start - 1) + 1;
	const before = source.slice(lineStart, item.start);
	const isTrailing = before.trim() !== '';
	return {
		text: item.text,
		isTrailing,
		hasBlankLineBefore: /\n[ \t]*\n/.test(source.slice(previousEnd, item.start)),
		indent: isTrailing ? '' : before,
	};
}

/** Reads the declarations, productions and comments of a preprocessed Lemon grammar. Code blocks and the directives of C code are dropped. */
export function readLemonStatements(source: string): Statement[] {
	const items = scanLemon(source);
	const statements: Statement[] = [];
	let position = 0;
	let previousEnd = 0;
	const next = (): Item => {
		const item = items[position++];
		previousEnd = item.start + item.text.length;
		return item;
	};
	const peek = (): Item | undefined => items[position];
	const fail = (item: Item | undefined, message: string): never => {
		throw new Error(`Line ${item?.line ?? 'end'} of parse.y: ${message}`);
	};
	/** A comment directly after the last item on its line. */
	const takeTrailing = (into: SourceComment[]): void => {
		while (peek()?.kind === 'comment') {
			const item = peek()!;
			const comment = commentOf(source, item, previousEnd);
			if (!comment.isTrailing) return;
			into.push(comment);
			next();
		}
	};
	const skipAlias = (): void => {
		if (peek()?.text !== '(') return;
		next();
		next();
		if (next().text !== ')') fail(peek(), 'an alias needs ")".');
	};
	const readSymbol = (): string => {
		let name = next().text;
		while (peek()?.text === '|') {
			next();
			name += `|${next().text}`;
		}
		return name;
	};
	while (position < items.length) {
		const item = next();
		if (item.kind === 'comment') {
			statements.push({ kind: 'comment', comment: commentOf(source, item, sourceEndBefore(items, position - 1)) });
			continue;
		}
		if (item.kind === 'directive') {
			if (listDirectives.has(item.text)) {
				const symbols: ListSymbol[] = [];
				let leading: SourceComment[] = [];
				while (peek() !== undefined && peek()!.text !== '.') {
					const current = peek()!;
					if (current.kind === 'comment') {
						const comment = commentOf(source, current, previousEnd);
						next();
						if (comment.isTrailing && symbols.length > 0) symbols.at(-1)!.trailing.push(comment);
						else leading.push(comment);
					} else if (current.kind === 'word') {
						symbols.push({ name: readSymbol(), trailing: [], leading });
						leading = [];
					} else {
						fail(current, `${current.text} is unexpected in ${item.text}.`);
					}
				}
				next();
				if (leading.length > 0) symbols.push({ name: '', trailing: [], leading });
				statements.push({ kind: 'list', directive: item.text, symbols, line: item.line });
			} else if (twoArgumentDirectives.has(item.text)) {
				next();
				next();
			} else if (oneArgumentDirectives.has(item.text)) {
				next();
			} else {
				fail(item, `the declaration ${item.text} is not supported.`);
			}
			continue;
		}
		if (item.kind !== 'word') fail(item, `a rule or a declaration is expected, but "${item.text}" was found.`);
		skipAlias();
		if (next().text !== '::=') fail(item, `a rule needs "::=" after ${item.text}.`);
		const symbols: string[] = [];
		while (peek() !== undefined && peek()!.text !== '.') {
			if (peek()!.kind !== 'word') fail(peek(), `the symbol "${peek()!.text}" is unexpected.`);
			symbols.push(readSymbol());
			skipAlias();
		}
		next();
		let precedenceSymbol: string | undefined;
		if (peek()?.text === '[') {
			next();
			precedenceSymbol = next().text;
			if (next().text !== ']') fail(peek(), 'a precedence mark needs "]".');
		}
		const trailing: SourceComment[] = [];
		takeTrailing(trailing);
		if (peek()?.kind === 'code') {
			next();
			takeTrailing(trailing);
		}
		statements.push({ kind: 'production', left: item.text, symbols, precedenceSymbol, line: item.line, trailing });
	}
	return statements;
}

function sourceEndBefore(items: readonly Item[], index: number): number {
	const previous = items[index - 1];
	return previous === undefined ? 0 : previous.start + previous.text.length;
}

function isPrecedence(statement: Statement | undefined): statement is Extract<Statement, { kind: 'list' }> {
	return statement?.kind === 'list' && ['%left', '%right', '%nonassoc'].includes(statement.directive);
}

function isTerminal(name: string): boolean {
	return /^[A-Z]/.test(name);
}

interface Group {
	readonly left: string;
	readonly productions: Extract<Statement, { kind: 'production' }>[];
	readonly above: SourceComment[];
	readonly alternatives: AlternativeComments[];
}

/** The text of dialects/sqlite/grammar/sqlite.ts from the text of parse.y. */
export function renderSqliteGrammar(parseText: string): string {
	const statements = readLemonStatements(preprocessLemon(parseText, defaultBuildDefines));
	const precedences = new Map<string, number>();
	let level = 0;
	for (const statement of statements) {
		if (statement.kind !== 'list') continue;
		if (['%left', '%right', '%nonassoc'].includes(statement.directive)) {
			level++;
			for (const symbol of statement.symbols) if (symbol.name !== '') precedences.set(symbol.name, level);
		}
	}
	const nonterminals = new Set(
		statements.flatMap((statement) => (statement.kind === 'production' ? [statement.left] : [])),
	);
	const exportNames = new Map<string, string>();
	for (const name of nonterminals) {
		const exportName = reservedWords.has(name) || helperNames.includes(name) ? `${name}_` : name;
		if (
			exportName === namespaceName || exportName === grammarName || exportName === 'precedence'
			|| exportName === 'fallbacks'
		) throw new Error(`The rule ${name} has a name that the file uses itself.`);
		exportNames.set(name, exportName);
	}
	const declared = new Set<string>();
	const lines: string[] = [];
	const declare = (name: string, trailing: readonly SourceComment[] = []): void => {
		if (declared.has(name)) {
			lines.push(...commentLines(trailing.map((comment) => ({ ...comment, isTrailing: false, indent: '' })), ''));
			return;
		}
		if (!isTerminal(name)) throw new Error(`The symbol ${name} of a declaration is not a token.`);
		declared.add(name);
		lines.push(`export const ${name} = token(${quote(name)});${trailingText(trailing, '')}`);
	};
	const declareSymbols = (symbols: readonly string[]): void => {
		for (const symbol of symbols) {
			for (const member of symbol.split('|')) if (isTerminal(member) && !declared.has(member)) declare(member);
		}
	};
	const symbolCode = (name: string): string => {
		if (name.includes('|')) {
			const members = name.split('|');
			const levels = new Set(members.map((member) => precedences.get(member) ?? 0));
			if (levels.size > 1) {
				throw new Error(`The members of ${name} have different precedences, which the rule format cannot express.`);
			}
			return `choice(${members.join(', ')})`;
		}
		return exportNames.get(name) ?? name;
	};
	const partCounts = new Map<string, number>();
	let pending: SourceComment[] = [];
	let hasPrecedence = false;
	let fallbackLine: string | undefined;
	let wildcard: string | undefined;
	const flushComments = (): void => {
		lines.push(
			...commentLines(
				pending.map((comment) => ({ ...comment, isTrailing: false, indent: comment.isTrailing ? '' : comment.indent })),
				'',
				true,
			),
		);
		pending = [];
	};

	for (let index = 0; index < statements.length; index++) {
		const statement = statements[index];
		if (statement.kind === 'comment') {
			pending.push(statement.comment);
			continue;
		}
		if (statement.kind === 'list') {
			flushComments();
			const { directive, symbols } = statement;
			const names = symbols.filter((symbol) => symbol.name !== '');
			if (isPrecedence(statement)) {
				if (hasPrecedence) throw new Error('The precedence declarations of parse.y are not next to each other.');
				hasPrecedence = true;
				const entries: string[] = [];
				for (;;) {
					const current = statements[index] as Extract<Statement, { kind: 'list' }>;
					const helper = current.directive === '%left'
						? 'left'
						: current.directive === '%right'
						? 'right'
						: 'nonAssociative';
					const levelSymbols = current.symbols.filter((symbol) => symbol.name !== '');
					for (const symbol of levelSymbols) if (!declared.has(symbol.name)) declare(symbol.name);
					entries.push(
						`\t${helper}(${levelSymbols.map((symbol) => symbol.name).join(', ')}),${
							trailingText(levelSymbols.flatMap((symbol) => symbol.trailing), '\t')
						}`,
					);
					let lookahead = index + 1;
					const between: SourceComment[] = [];
					while (statements[lookahead + between.length]?.kind === 'comment') {
						between.push((statements[lookahead + between.length] as { comment: SourceComment }).comment);
					}
					if (!isPrecedence(statements[lookahead + between.length])) break;
					entries.push(...commentLines(between, '\t'));
					index = lookahead + between.length;
				}
				lines.push('export const precedence = [', ...entries, '];');
				continue;
			}
			if (directive === '%token_class') {
				const [className, members] = names;
				declareSymbols([members.name]);
				lines.push(`export const ${className.name} = ${symbolCode(members.name)};`);
				continue;
			}
			for (const symbol of symbols) {
				lines.push(...commentLines(symbol.leading, '', true));
				if (symbol.name !== '') declare(symbol.name, symbol.trailing);
			}
			if (directive === '%fallback') {
				if (fallbackLine !== undefined) {
					throw new Error('parse.y has two %fallback lines, which the import cannot write.');
				}
				const [target, ...members] = names.map((symbol) => symbol.name);
				const prefix = 'export const fallbacks = ';
				fallbackLine = `${prefix}${
					printCode({ call: 'fallback', args: [target, ...members], isFilled: true }, 0, prefix.length)
				};`;
				lines.push(fallbackLine);
			} else if (directive === '%wildcard') {
				wildcard = names[0].name;
			}
			continue;
		}
		const group: Group = {
			left: statement.left,
			productions: [statement],
			above: pending,
			alternatives: [{ leading: [], trailing: statement.trailing }],
		};
		pending = [];
		let comments: SourceComment[] = [];
		while (index + 1 < statements.length) {
			const following = statements[index + 1];
			if (following.kind === 'comment') {
				// A comment after an empty line starts a new section of parse.y, so the rule continues in a new part.
				if (following.comment.hasBlankLineBefore) break;
				comments.push(following.comment);
				index++;
				continue;
			}
			if (following.kind !== 'production' || following.left !== group.left) break;
			group.productions.push(following);
			group.alternatives.push({ leading: comments, trailing: following.trailing });
			comments = [];
			index++;
		}
		pending = comments;
		lines.push('', ...commentLines(group.above, '', false));
		declareSymbols(
			group.productions.flatMap((
				production,
			) => [
				...production.symbols,
				...(production.precedenceSymbol === undefined ? [] : [production.precedenceSymbol]),
			]),
		);
		const isOnlyPart = !statements.some((other) =>
			other.kind === 'production' && other.left === group.left && !group.productions.includes(other)
		);
		const alternatives: Alternative[] = group.productions.map((production) => ({
			symbols: production.symbols,
			precedenceSymbol: production.precedenceSymbol,
		}));
		const code = ruleBody(group.left, alternatives, symbolCode, isTerminal, isOnlyPart);
		const placed = placeComments(code, {
			above: [],
			hasBlankLineBefore: false,
			alternatives: group.alternatives,
			after: [],
		});
		const exportName = exportNames.get(group.left)!;
		const count = (partCounts.get(group.left) ?? 0) + 1;
		partCounts.set(group.left, count);
		const prefix = count === 1
			? `export const ${exportName} = rule(() => `
			: `export const ${exportName}_${count} = continueRule(${exportName}, () => `;
		const suffix = count === 1 && exportName !== group.left ? `, ${quote(group.left)})` : ')';
		lines.push(
			...commentLines(placed.above, ''),
			`// parse.y line ${group.productions[0].line}`,
			`${prefix}${printCode(placed.code, 0, prefix.length)}${suffix};`,
		);
	}
	flushComments();
	if (!hasPrecedence || fallbackLine === undefined || wildcard === undefined) {
		throw new Error('parse.y has no precedence, %fallback or %wildcard declaration.');
	}
	const start = statements.find((statement) => statement.kind === 'production') as Extract<
		Statement,
		{ kind: 'production' }
	>;
	const body = [
		...lines,
		'',
		'/** The SQLite grammar as parse.y defines it for the default build options. The places of the declarations in this file give the numbers of the tokens and the rules. */',
		`export const ${grammarName}: BaseGrammar = baseGrammar({`,
		`\tmodules: [${namespaceName}],`,
		`\tstart: ${exportNames.get(start.left)},`,
		'\tprecedence,',
		'\texpectedConflicts: 0,',
		'\tfallbacks,',
		`\twildcard: ${wildcard},`,
		"\tconflictRules: 'lemon',",
		// A keyword that can be a name falls back to ID, as the %fallback line of parse.y does it for the keywords of SQLite.
		'\tkeywordCategories: {',
		`\t\tunreserved: { 'bare label': [ID], 'as label': [ID] },`,
		"\t\treserved: { 'bare label': [], 'as label': [] },",
		'\t},',
		'});',
		'',
	].join('\n');
	const used = helperNames.filter((name) =>
		new RegExp(`\\b${name}\\(`).test(body) || (name === 'nothing' && /\bnothing\b/.test(body))
	);
	return [
		`// This file is written by \`${command}\` from ${sqliteUpstreamName}/parse.y. Do not edit it.`,
		`import { ${[...used].sort(compareText).join(', ')}, type BaseGrammar } from '../../../generator/rules.ts';`,
		`import * as ${namespaceName} from './sqlite.ts';`,
		body,
	].join('\n');
}

export function readSqliteUpstream(name: string): string {
	return readFileSync(join(repositoryDir, sqliteUpstreamName, name), 'utf8');
}

if (import.meta.main) {
	writeAtomically(join(repositoryDir, sqliteImportedFile), renderSqliteGrammar(readSqliteUpstream('parse.y')));
	console.log(`Wrote ${sqliteImportedFile}.`);
}
