import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Associativity, ConflictRules, KeywordCategory } from './grammar-reader.ts';

/**
 * The helpers in which the grammar rules are written. A rule is data: the generator expands it into
 * the productions that the table builder reads. The words follow the grammar DSL of tree-sitter.
 *
 * - `sequence(a, b)` matches `a`, then `b`. `choice(a, b)` matches `a` or `b`. `nothing` matches empty text.
 *   Both expand in place: they never make a node of their own.
 * - `optional(x)` and `list(x)` make a node. As the whole body of a rule, they make the rule itself:
 *   `optional(x)` has the alternatives of `x`, then an empty one, and `list(x, { separator: ',' })`
 *   has the alternatives `x` and `<the rule> ',' x`. Inside a sequence, they make a helper rule
 *   with a generated name, for example `PurgeStmt_optional_CASCADE`.
 * - `bindsLike(token, x)` gives each alternative of `x` the precedence of the token, as `%prec` does.
 */

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const thisFile = fileURLToPath(import.meta.url);

/** A place in a grammar file, with the path relative to the repository. */
export interface Location {
	readonly file: string;
	readonly line: number;
}

export type BareLabel = 'bare label' | 'as label';

export interface KeywordInfo {
	/** The keyword in lower case, as the lexer matches it. */
	readonly text: string;
	readonly category: KeywordCategory;
	readonly isBareLabel: boolean;
}

export interface Token {
	readonly kind: 'token';
	/** The name of the token in the tables, for example `NULL_P`. */
	readonly name: string;
	readonly keyword: KeywordInfo | undefined;
	/** The text that rules write for the token, for example `'::'` for `TYPECAST`. */
	readonly literal: Punctuation | undefined;
	/**
	 * True for a token that only names a precedence, as `UMINUS` does. No token declaration of gram.y lists it,
	 * so its number comes from its place in the precedence levels.
	 */
	readonly isPrecedenceName: boolean;
	readonly location: Location;
}

export interface Rule {
	readonly kind: 'rule';
	readonly body: () => Element;
	/** The name of the rule when its constant cannot have it, for example `with`, which is a reserved word. */
	readonly name: string | undefined;
	readonly location: Location;
}

/** More alternatives of a rule at a later place of the file. They follow the alternatives of the places above. */
export interface RulePart {
	readonly kind: 'rulePart';
	readonly rule: Rule;
	readonly body: () => Element;
	readonly location: Location;
}

export interface Sequence {
	readonly kind: 'sequence';
	readonly items: readonly Element[];
}

export interface Choice {
	readonly kind: 'choice';
	readonly alternatives: readonly Element[];
}

export interface Optional {
	readonly kind: 'optional';
	readonly content: Element;
}

export interface List {
	readonly kind: 'list';
	readonly item: Element;
	readonly separator: Element | undefined;
}

export interface Nothing {
	readonly kind: 'nothing';
}

export interface BindsLike {
	readonly kind: 'bindsLike';
	readonly token: Token | Punctuation;
	readonly content: Element;
}

/** The words that a generated rule name uses for punctuation. */
export const punctuationWords = {
	'<': 'less',
	'>': 'greater',
	'=': 'equals',
	'+': 'plus',
	'-': 'minus',
	'*': 'asterisk',
	'/': 'slash',
	'%': 'percent',
	'^': 'caret',
	'[': 'left_bracket',
	']': 'right_bracket',
	'(': 'left_parenthesis',
	')': 'right_parenthesis',
	'.': 'dot',
	';': 'semicolon',
	',': 'comma',
	':': 'colon',
	'::': 'cast',
	'..': 'dot_dot',
	':=': 'colon_equals',
	'=>': 'equals_greater',
	'<=': 'less_equals',
	'>=': 'greater_equals',
	'<>': 'not_equals',
} as const;

/**
 * The punctuation and operator tokens, written as they appear in SQL. A token of one character is named by itself in quotes,
 * for example `'('`. A longer one is named by the token that declares it as its text, for example `TYPECAST` for `'::'`.
 */
export type Punctuation = keyof typeof punctuationWords;

export type Element = Rule | Token | Punctuation | Sequence | Choice | Optional | List | Nothing | BindsLike;

export interface PrecedenceLevel {
	readonly associativity: Associativity;
	readonly tokens: readonly (Token | Punctuation)[];
}

/** The place of the code that called a function of this file. */
export function callerLocation(): Location {
	const frames = (new Error().stack ?? '').split('\n').slice(1);
	for (const frame of frames) {
		const match = /(file:\/\/[^\s)]+|\/[^\s):]+):(\d+):\d+\)?$/.exec(frame.trim());
		if (match === null) continue;
		const path = match[1].startsWith('file://') ? fileURLToPath(match[1]) : match[1];
		if (path === thisFile) continue;
		return { file: relative(repositoryDir, path).split('\\').join('/'), line: Number(match[2]) };
	}
	return { file: 'unknown', line: 0 };
}

/** A token. `literal` is its text, when rules write the token as that text. */
export function token(name: string, literal?: Punctuation): Token {
	return { kind: 'token', name, keyword: undefined, literal, isPrecedenceName: false, location: callerLocation() };
}

/** A token that no text has. It only gives a precedence to the alternatives that bind like it. */
export function precedenceName(name: string): Token {
	return { kind: 'token', name, keyword: undefined, literal: undefined, isPrecedenceName: true, location: callerLocation() };
}

/**
 * A keyword token. Its name in the tables is the keyword in upper case, unless `tokenName` gives another one,
 * for example `NULL_P` for `null`.
 */
export function keyword(text: string, category: KeywordCategory, label: BareLabel, tokenName = text.toUpperCase()): Token {
	return { kind: 'token', name: tokenName, keyword: { text, category, isBareLabel: label === 'bare label' }, literal: undefined, isPrecedenceName: false, location: callerLocation() };
}

/**
 * A grammar rule. The body is a function, so that rules can refer to each other in any order and across files.
 * The rule gets its name from the constant that a grammar module exports it as.
 */
export function rule(body: () => Element, name?: string): Rule {
	return { kind: 'rule', body, name, location: callerLocation() };
}

/**
 * Adds alternatives to a rule of the same grammar at the place of the call. A Lemon grammar can spread the lines of
 * one rule over the file, and the productions keep the order of the lines.
 */
export function continueRule(rule: Rule, body: () => Element): RulePart {
	return { kind: 'rulePart', rule, body, location: callerLocation() };
}

export function sequence(...items: Element[]): Sequence {
	return { kind: 'sequence', items };
}

export function choice(...alternatives: Element[]): Choice {
	return { kind: 'choice', alternatives };
}

export function optional(content: Element): Optional {
	return { kind: 'optional', content };
}

export function list(item: Element, options?: { readonly separator: Element }): List {
	return { kind: 'list', item, separator: options?.separator };
}

export const nothing: Nothing = { kind: 'nothing' };

export function bindsLike(token: Token | Punctuation, content: Element): BindsLike {
	return { kind: 'bindsLike', token, content };
}

/** The tokens that use the target token when the parser cannot shift them, as a Lemon `%fallback` line lists them. */
export function fallback(target: Token, ...tokens: Token[]): ReadonlyMap<Token, Token> {
	return new Map(tokens.map((item) => [item, target]));
}

export function left(...tokens: (Token | Punctuation)[]): PrecedenceLevel {
	return { associativity: 'left', tokens };
}

export function right(...tokens: (Token | Punctuation)[]): PrecedenceLevel {
	return { associativity: 'right', tokens };
}

/** A level whose operators cannot follow each other: `a < b < c` is a syntax error. */
export function nonAssociative(...tokens: (Token | Punctuation)[]): PrecedenceLevel {
	return { associativity: 'nonassoc', tokens };
}

/** A grammar module: the exported values of one file of rules. */
export type GrammarModule = Readonly<Record<string, unknown>>;

/** The imported Postgres grammar. */
export interface BaseGrammar {
	readonly kind: 'base';
	/**
	 * The modules of rules and tokens. A rule gets the name of its export. The tokens and the rules are numbered
	 * in the order of their places in the files, as Bison numbers them in the order of gram.y.
	 */
	readonly modules: readonly GrammarModule[];
	readonly start: Rule;
	/** The levels from the weakest to the strongest binding. */
	readonly precedence: readonly PrecedenceLevel[];
	/** The number of shift/reduce conflicts that the grammar has on purpose, as `%expect` gives it. */
	readonly expectedConflicts: number;
	/** For each token: the token to use when the parser cannot shift it, as the Lemon `%fallback` does. */
	readonly fallbacks?: ReadonlyMap<Token, Token>;
	/** The token that matches any other token when that token has no action, as the Lemon `%wildcard` does. */
	readonly wildcard?: Token;
	/** `lemon` resolves conflicts as Lemon does. The default is `bison`. See `ConflictRules` in grammar-reader.ts. */
	readonly conflictRules?: ConflictRules;
}

export function baseGrammar(definition: Omit<BaseGrammar, 'kind'>): BaseGrammar {
	return { kind: 'base', ...definition };
}

/** A grammar that changes a base grammar, keeps only some statement kinds, or both. */
export interface DerivedGrammar {
	readonly kind: 'derived';
	readonly base: BaseGrammar;
	/** The change sets. Each is a module whose exported changes, rules and keywords are added to the base. */
	readonly changes: readonly GrammarModule[];
	/** The alternatives of `stmt` to keep. Undefined keeps all. */
	readonly statements: readonly Rule[] | undefined;
	/** The `MODE_` tokens of `parse_toplevel` to keep, with `statements`. */
	readonly modes: readonly Token[] | undefined;
}

export interface GrammarOptions {
	readonly base: BaseGrammar | DerivedGrammar;
	readonly changes?: readonly GrammarModule[];
	readonly statements?: readonly Rule[];
	readonly modes?: readonly Token[];
}

/** The result does not depend on the order of the change sets. */
export function defineGrammar(options: GrammarOptions): DerivedGrammar {
	const { base } = options;
	if (base.kind === 'derived' && base.statements !== undefined) {
		throw new Error('The base of defineGrammar keeps only some statements. Give the statements in the last definition only.');
	}
	return {
		kind: 'derived',
		base: base.kind === 'base' ? base : base.base,
		changes: [...(base.kind === 'base' ? [] : base.changes), ...(options.changes ?? [])],
		statements: options.statements,
		modes: options.modes,
	};
}

export type Change =
	| { readonly kind: 'change'; readonly operation: 'addAlternatives'; readonly rule: Rule; readonly alternatives: readonly Element[]; readonly location: Location }
	| { readonly kind: 'change'; readonly operation: 'removeAlternatives'; readonly rule: Rule; readonly alternatives: readonly Element[]; readonly location: Location }
	| { readonly kind: 'change'; readonly operation: 'replaceRule'; readonly rule: Rule; readonly expected: Element; readonly replacement: Element; readonly location: Location }
	| { readonly kind: 'change'; readonly operation: 'removeRule'; readonly rule: Rule; readonly expected: Element; readonly location: Location }
	| { readonly kind: 'change'; readonly operation: 'addPrecedence'; readonly levels: readonly PrecedenceLevel[]; readonly location: Location };

/** Adds alternatives after the alternatives of the rule. Each argument is one alternative. */
export function addAlternatives(rule: Rule, ...alternatives: Element[]): Change {
	return { kind: 'change', operation: 'addAlternatives', rule, alternatives, location: callerLocation() };
}

/** Removes alternatives of the rule. Each argument must be an alternative that the rule has. */
export function removeAlternatives(rule: Rule, ...alternatives: Element[]): Change {
	return { kind: 'change', operation: 'removeAlternatives', rule, alternatives, location: callerLocation() };
}

/** Gives the rule a new body. `expected` is the body that the change was written against, and it must still match. */
export function replaceRule(rule: Rule, options: { readonly expected: Element; readonly replacement: Element }): Change {
	return { kind: 'change', operation: 'replaceRule', rule, expected: options.expected, replacement: options.replacement, location: callerLocation() };
}

/** Removes the rule. No other rule may use it any more. `expected` is the body that the change was written against. */
export function removeRule(rule: Rule, options: { readonly expected: Element }): Change {
	return { kind: 'change', operation: 'removeRule', rule, expected: options.expected, location: callerLocation() };
}

/** Adds precedence levels above all levels of the base, from the weakest to the strongest. */
export function addPrecedence(...levels: PrecedenceLevel[]): Change {
	return { kind: 'change', operation: 'addPrecedence', levels, location: callerLocation() };
}

export function isRule(value: unknown): value is Rule {
	return typeof value === 'object' && value !== null && (value as Rule).kind === 'rule';
}

export function isRulePart(value: unknown): value is RulePart {
	return typeof value === 'object' && value !== null && (value as RulePart).kind === 'rulePart';
}

export function isToken(value: unknown): value is Token {
	return typeof value === 'object' && value !== null && (value as Token).kind === 'token';
}

export function isChange(value: unknown): value is Change {
	return typeof value === 'object' && value !== null && (value as Change).kind === 'change';
}
