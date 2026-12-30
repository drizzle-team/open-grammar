import { skipBraces, skipComment } from './c-text.ts';

export type Associativity = 'left' | 'right' | 'nonassoc' | 'precedence';

export interface Precedence {
	/** The level counts from 1 for the first precedence declaration. A higher level binds tighter. */
	readonly level: number;
	readonly associativity: Associativity;
}

export interface Production {
	readonly ruleName: string;
	/** The index of the alternative among all alternatives of `ruleName`, in the order of the file. */
	readonly alternativeIndex: number;
	/** The right-hand symbols as the grammar names them. A character token keeps its quotes, for example `';'`. */
	readonly symbols: readonly string[];
	/** The symbol of `%prec`, if the alternative has one. */
	readonly precedenceSymbol: string | undefined;
	/** The action block with its braces, or the empty string. */
	readonly actionText: string;
	/** The source line where the alternative starts. */
	readonly line: number;
	/** The rule in one line, for example `a_expr: a_expr '+' a_expr`. */
	readonly text: string;
	/** The file of the grammar change that adds the production. Absent for a production of the base grammar. */
	readonly fileName?: string;
}

/**
 * How the table builder gives rules a precedence and resolves conflicts.
 * - `bison`: a rule takes the precedence of its last terminal. A reduce/reduce conflict stays a conflict.
 * - `lemon`: a rule takes the precedence of its left-most terminal that has one, as lemon.c does. A reduce/reduce conflict
 *   goes to the rule with the higher precedence, and it is a conflict only when the rules have the same precedence or one has none.
 * `%prec` gives the precedence in both. Shift/reduce conflicts and `%nonassoc` work the same in both.
 */
export type ConflictRules = 'bison' | 'lemon';

/** A keyword that a `%keyword name TOKEN category bare-label|as-label` line declares. */
export interface KeywordDeclaration {
	/** The keyword in lower case, as the lexer matches it. */
	readonly name: string;
	readonly token: string;
	readonly category: string;
	readonly isBareLabel: boolean;
	/** The source line of the `%keyword` line. */
	readonly line?: number;
}

export interface Grammar {
	/** The terminals in the order of their first appearance as a token, without `$end`, `error` and `$undefined`. */
	readonly terminals: readonly string[];
	/** The nonterminals in the order in which Bison numbers them, without `$accept`. */
	readonly nonterminals: readonly string[];
	readonly precedences: ReadonlyMap<string, Precedence>;
	readonly startSymbol: string;
	/** The number of `%expect`, or undefined without the declaration. */
	readonly expectedConflicts: number | undefined;
	readonly expectedReduceConflicts: number | undefined;
	/** False when the grammar declares `%no-default-prec`: then only `%prec` gives a rule a precedence. */
	readonly usesDefaultPrecedence: boolean;
	readonly productions: readonly Production[];
	/** For each terminal of a `%fallback TARGET TOKEN...` line: the target terminal. */
	readonly fallbacks: ReadonlyMap<string, string>;
	/** The terminal that matches any other terminal without an action, as the Lemon `%wildcard` does. */
	readonly wildcard?: string;
	/** Absent means `bison`. */
	readonly conflictRules?: ConflictRules;
	/** The keywords of the `%keyword` lines, in the order of the file. */
	readonly keywords: readonly KeywordDeclaration[];
	/** The text of all `%{ %}` blocks, one after the other. */
	readonly prologue: string;
	/** The text after the second `%%`. */
	readonly epilogue: string;
	/** The source line of the first line of the epilogue. */
	readonly epilogueLine: number;
	/** The file that a message names for a production without `fileName`. */
	readonly sourceName?: string;
}

type TokenKind =
	| 'identifier'
	| 'character'
	| 'string'
	| 'directive'
	| 'tag'
	| 'code'
	| 'number'
	| 'punctuation'
	| 'separator'
	| 'end';

interface Token {
	readonly kind: TokenKind;
	readonly text: string;
	readonly line: number;
	/** True for an identifier that a `:` follows, which starts a rule. */
	readonly isRuleStart: boolean;
}

/** Declarations whose only effect is on the generated C code. */
const ignoredDirectives = new Set([
	'%pure-parser',
	'%pure_parser',
	'%locations',
	'%defines',
	'%header',
	'%debug',
	'%verbose',
	'%token-table',
	'%token_table',
	'%no-lines',
	'%no_lines',
	'%error-verbose',
	'%error_verbose',
	'%yacc',
	'%fixed-output-files',
	'%name-prefix',
	'%file-prefix',
	'%output',
	'%skeleton',
	'%language',
	'%require',
	'%parse-param',
	'%lex-param',
	'%param',
	'%union',
	'%code',
	'%printer',
	'%destructor',
	'%initial-action',
	'%type',
	'%define',
]);

/** `%define` variables that change the tables. Only their default values are supported. */
const tableDefines = new Map([
	['lr.type', 'lalr'],
	['lr.default-reduction', 'most'],
	['lr.keep-unreachable-state', 'false'],
]);

function createTokenizer(source: string, startOffset: number) {
	let offset = startOffset;
	let line = source.slice(0, startOffset).split('\n').length;

	const fail = (message: string): never => {
		throw new Error(`Line ${line} of the grammar: ${message}`);
	};

	const advanceTo = (end: number): void => {
		for (let index = offset; index < end; index++) {
			if (source.charCodeAt(index) === 10) {
				line++;
			}
		}
		offset = end;
	};

	const skipSpace = (): void => {
		for (;;) {
			while (offset < source.length && /\s/.test(source[offset])) {
				advanceTo(offset + 1);
			}
			// Bison reads a `#line` directive at the start of a line as a source position for its messages.
			if (source.startsWith('#line', offset) && (offset === 0 || source[offset - 1] === '\n')) {
				const lineEnd = source.indexOf('\n', offset);
				advanceTo(lineEnd < 0 ? source.length : lineEnd);
				continue;
			}
			const afterComment = skipComment(source, offset);
			if (afterComment === offset) {
				return;
			}
			advanceTo(afterComment);
		}
	};

	const isColonNext = (): boolean => {
		const savedOffset = offset;
		const savedLine = line;
		skipSpace();
		const isColon = source[offset] === ':';
		offset = savedOffset;
		line = savedLine;
		return isColon;
	};

	const next = (): Token => {
		skipSpace();
		const start = offset;
		const tokenLine = line;
		const make = (kind: TokenKind, end: number, isRuleStart = false): Token => {
			const text = source.slice(start, end);
			advanceTo(end);
			return { kind, text, line: tokenLine, isRuleStart: isRuleStart || (kind === 'identifier' && isColonNext()) };
		};
		if (offset >= source.length) {
			return { kind: 'end', text: '', line, isRuleStart: false };
		}
		const character = source[offset];
		const rest = source.slice(offset, offset + 64);
		if (rest.startsWith('%%')) {
			return make('separator', offset + 2);
		}
		if (rest.startsWith('%{')) {
			const end = source.indexOf('%}', offset);
			if (end < 0) {
				fail('The %{ block has no closing %}.');
			}
			return make('code', end + 2);
		}
		if (character === '%') {
			const match = /^%[A-Za-z][A-Za-z0-9_-]*/.exec(rest);
			if (!match) {
				fail(`The directive at "${rest.slice(0, 10)}" is unknown.`);
			}
			return make('directive', offset + match![0].length);
		}
		if (/[A-Za-z_.]/.test(character)) {
			const match = /^[A-Za-z_.][A-Za-z0-9_.-]*/.exec(source.slice(offset, offset + 256))!;
			return make('identifier', offset + match[0].length);
		}
		if (/[0-9]/.test(character)) {
			const match = /^(0x[0-9A-Fa-f]+|[0-9]+)/.exec(rest)!;
			return make('number', offset + match[0].length);
		}
		if (character === "'" || character === '"') {
			let end = offset + 1;
			while (end < source.length && source[end] !== character) {
				if (source[end] === '\n') {
					fail('A quoted literal has no closing quote on its line.');
				}
				end += source[end] === '\\' ? 2 : 1;
			}
			return make(character === "'" ? 'character' : 'string', end + 1);
		}
		if (character === '<') {
			const end = source.indexOf('>', offset);
			return make('tag', end + 1);
		}
		if (character === '{') {
			return make('code', skipBraces(source, offset));
		}
		if (':;|=,'.includes(character)) {
			return make('punctuation', offset + 1);
		}
		if (character === '[') {
			fail('Named references such as [name] are not supported.');
		}
		return fail(`The character ${JSON.stringify(character)} is unexpected.`);
	};

	return { next, fail, offset: (): number => offset };
}

/** Reads a Bison grammar file. */
export function readGrammar(source: string): Grammar {
	const tokenizer = createTokenizer(source, 0);
	const terminals: string[] = [];
	const terminalSet = new Set<string>(['$end', 'error', '$undefined']);
	const nonterminals: string[] = [];
	const nonterminalSet = new Set<string>();
	const aliases = new Map<string, string>();
	const precedences = new Map<string, Precedence>();
	const prologueParts: string[] = [];
	const fallbacks = new Map<string, string>();
	const keywords: KeywordDeclaration[] = [];
	let startSymbol: string | undefined;
	let expectedConflicts: number | undefined;
	let expectedReduceConflicts: number | undefined;
	let usesDefaultPrecedence = true;
	let precedenceLevel = 0;

	const addTerminal = (name: string): void => {
		if (nonterminalSet.has(name)) {
			tokenizer.fail(`The symbol ${name} is used as a token and as a nonterminal.`);
		}
		if (!terminalSet.has(name)) {
			terminalSet.add(name);
			terminals.push(name);
		}
	};
	const addNonterminal = (name: string): void => {
		if (terminalSet.has(name)) {
			tokenizer.fail(`The symbol ${name} is a token, but it is also the left side of a rule.`);
		}
		if (!nonterminalSet.has(name)) {
			nonterminalSet.add(name);
			nonterminals.push(name);
		}
	};
	const symbolName = (token: Token): string => {
		if (token.kind === 'string') {
			const name = aliases.get(token.text);
			if (name === undefined) {
				tokenizer.fail(`The string ${token.text} is not the alias of a token.`);
			}
			return name!;
		}
		if (token.kind === 'character') {
			addTerminal(token.text);
		}
		return token.text;
	};

	let token = tokenizer.next();
	const advance = (): Token => (token = tokenizer.next());
	const isArgument = (): boolean => token.kind !== 'directive' && token.kind !== 'separator' && token.kind !== 'end';

	while (token.kind !== 'separator') {
		if (token.kind === 'end') {
			tokenizer.fail('The grammar has no %% line.');
		}
		if (token.kind === 'code' && token.text.startsWith('%{')) {
			prologueParts.push(token.text.slice(2, -2));
			advance();
			continue;
		}
		if (token.kind !== 'directive') {
			tokenizer.fail(`A declaration is expected, but "${token.text}" was found.`);
		}
		const directive = token.text;
		advance();
		if (directive === '%token') {
			let lastName: string | undefined;
			while (isArgument()) {
				if (token.kind === 'identifier' || token.kind === 'character') {
					lastName = symbolName(token);
					addTerminal(lastName);
				} else if (token.kind === 'string' && lastName !== undefined) {
					aliases.set(token.text, lastName);
				} else if (token.kind !== 'tag' && token.kind !== 'number') {
					tokenizer.fail(`The token "${token.text}" is unexpected in %token.`);
				}
				advance();
			}
		} else if (
			directive === '%left' || directive === '%right' || directive === '%nonassoc' || directive === '%precedence'
		) {
			precedenceLevel++;
			const associativity = directive.slice(1) as Associativity;
			while (isArgument()) {
				if (token.kind === 'identifier' || token.kind === 'character' || token.kind === 'string') {
					const name = symbolName(token);
					if (precedences.has(name)) {
						tokenizer.fail(`The precedence of ${name} is declared twice.`);
					}
					precedences.set(name, { level: precedenceLevel, associativity });
					addTerminal(name);
				} else if (token.kind !== 'tag' && token.kind !== 'number') {
					tokenizer.fail(`The token "${token.text}" is unexpected in ${directive}.`);
				}
				advance();
			}
		} else if (directive === '%fallback') {
			const names: string[] = [];
			while (isArgument()) {
				if (token.kind !== 'identifier' && token.kind !== 'character') {
					tokenizer.fail(`The token "${token.text}" is unexpected in %fallback.`);
				}
				names.push(symbolName(token));
				addTerminal(names[names.length - 1]);
				advance();
			}
			if (names.length < 2) {
				tokenizer.fail('A %fallback line needs the target token and at least one token that falls back to it.');
			}
			for (const name of names.slice(1)) {
				if (fallbacks.has(name) || name === names[0]) {
					tokenizer.fail(`The fallback of ${name} is declared twice or is the token itself.`);
				}
				fallbacks.set(name, names[0]);
			}
		} else if (directive === '%keyword') {
			const line = token.line;
			const parts: string[] = [];
			while (isArgument()) {
				parts.push(token.text);
				advance();
			}
			const [name, keywordToken, category, label] = parts;
			if (
				parts.length !== 4 || !/^[a-z_]+$/.test(name) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(keywordToken)
				|| !/^[a-z_]+$/.test(category)
			) {
				tokenizer.fail(
					'A %keyword line must be "%keyword name TOKEN category bare-label|as-label", with the name and the category in lower case.',
				);
			}
			if (label !== 'bare-label' && label !== 'as-label') {
				tokenizer.fail(`The keyword label ${label} is unknown. Use bare-label or as-label.`);
			}
			addTerminal(keywordToken);
			keywords.push({ name, token: keywordToken, category, isBareLabel: label === 'bare-label', line });
		} else if (directive === '%nterm') {
			while (isArgument()) {
				if (token.kind === 'identifier') {
					addNonterminal(token.text);
				}
				advance();
			}
		} else if (directive === '%start') {
			startSymbol = token.text;
			advance();
		} else if (directive === '%expect' || directive === '%expect-rr') {
			const count = Number(token.text);
			if (directive === '%expect') {
				expectedConflicts = count;
			} else {
				expectedReduceConflicts = count;
			}
			advance();
		} else if (directive === '%no-default-prec') {
			usesDefaultPrecedence = false;
		} else if (directive === '%default-prec') {
			usesDefaultPrecedence = true;
		} else if (directive === '%glr-parser') {
			tokenizer.fail('GLR parsers are not supported.');
		} else if (ignoredDirectives.has(directive)) {
			if (directive === '%define') {
				const variable = token.text;
				const supportedValue = tableDefines.get(variable);
				advance();
				if (supportedValue !== undefined && isArgument() && token.text.replace(/^["{]|["}]$/g, '') !== supportedValue) {
					tokenizer.fail(`%define ${variable} ${token.text} is not supported.`);
				}
			}
			while (isArgument() && !(token.kind === 'code' && token.text.startsWith('%{'))) {
				// Character literals in any declaration are tokens for Bison, for example in %type.
				if (token.kind === 'character') {
					symbolName(token);
				}
				advance();
			}
		} else {
			tokenizer.fail(`The declaration ${directive} is not supported.`);
		}
	}

	const productions: Production[] = [];
	const alternativeCounts = new Map<string, number>();
	advance();
	while (token.kind !== 'separator' && token.kind !== 'end') {
		if (token.kind === 'punctuation' && token.text === ';') {
			advance();
			continue;
		}
		if (token.kind !== 'identifier' || !token.isRuleStart) {
			tokenizer.fail(`A rule is expected, but "${token.text}" was found.`);
		}
		const ruleName = token.text;
		addNonterminal(ruleName);
		advance();
		advance();
		for (;;) {
			const symbols: string[] = [];
			let precedenceSymbol: string | undefined;
			let actionText = '';
			let line = token.line;
			let isEmptyMarked = false;
			let isLineSet = false;
			while (
				!(token.kind === 'punctuation' && (token.text === '|' || token.text === ';')) && token.kind !== 'separator'
				&& token.kind !== 'end' && !token.isRuleStart
			) {
				if (!isLineSet) {
					line = token.line;
					isLineSet = true;
				}
				if (actionText !== '') {
					tokenizer.fail(`The rule ${ruleName} has an action in the middle of an alternative, which is not supported.`);
				}
				if (token.kind === 'identifier' || token.kind === 'character' || token.kind === 'string') {
					symbols.push(symbolName(token));
				} else if (token.kind === 'code') {
					actionText = token.text;
				} else if (token.kind === 'directive' && token.text === '%prec') {
					advance();
					precedenceSymbol = symbolName(token);
					addTerminal(precedenceSymbol);
				} else if (token.kind === 'directive' && token.text === '%empty') {
					isEmptyMarked = true;
				} else {
					tokenizer.fail(`The token "${token.text}" is unexpected in the rule ${ruleName}.`);
				}
				advance();
			}
			if (isEmptyMarked && symbols.length > 0) {
				tokenizer.fail(`An alternative of ${ruleName} has %empty and symbols.`);
			}
			const alternativeIndex = alternativeCounts.get(ruleName) ?? 0;
			alternativeCounts.set(ruleName, alternativeIndex + 1);
			const rightSide = [...symbols, ...(precedenceSymbol === undefined ? [] : ['%prec', precedenceSymbol])].join(' ');
			productions.push({
				ruleName,
				alternativeIndex,
				symbols,
				precedenceSymbol,
				actionText,
				line,
				text: `${ruleName}: ${rightSide === '' ? '%empty' : rightSide}`,
			});
			if (token.kind === 'punctuation' && token.text === '|') {
				advance();
				continue;
			}
			break;
		}
	}
	if (productions.length === 0) {
		tokenizer.fail('The grammar has no rules.');
	}

	let epilogue = '';
	let epilogueLine = token.line;
	if (token.kind === 'separator') {
		const offset = tokenizer.offset();
		epilogue = source.slice(offset);
		epilogueLine = source.slice(0, offset).split('\n').length;
	}

	return {
		terminals,
		nonterminals,
		precedences,
		startSymbol: startSymbol ?? productions[0].ruleName,
		expectedConflicts,
		expectedReduceConflicts,
		usesDefaultPrecedence,
		productions,
		fallbacks,
		keywords,
		prologue: prologueParts.join('\n'),
		epilogue,
		epilogueLine,
	};
}
