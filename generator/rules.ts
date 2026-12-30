import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Associativity, ConflictRules } from './grammar-reader.ts';

/**
 * The helpers in which the grammar rules of every dialect are written. A rule is data: the generator expands it into
 * the productions that the table builder reads. The words follow the grammar DSL of tree-sitter.
 *
 * `sequence`, `choice` and `nothing` expand in place and never make a node of their own. `optional` and `list` make a node:
 * as the whole body of a rule they make the rule itself, and inside a sequence they make a helper rule with a generated name.
 *
 * Two parser generators are named here, because the grammars that we import are written for them: Bison (Postgres) and
 * Lemon (SQLite). They resolve conflicts in different ways, and Lemon has features that Bison lacks.
 */

const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const thisFile = fileURLToPath(import.meta.url);

/** A place in a grammar file, with the path relative to the repository. */
export interface Location {
	readonly file: string;
	readonly line: number;
}

/** `bare label` for a keyword that can be an alias without AS. */
export type BareLabel = 'bare label' | 'as label';

export interface KeywordInfo {
	/** The keyword in lower case, as the lexer matches it. */
	readonly text: string;
	/** A category of `keywordCategories` of the grammar. */
	readonly category: string;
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
	 * True for a token that only names a precedence, as `UMINUS` does. The grammar does not declare it as a token,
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
	'?': 'question_mark',
	$: 'dollar',
	'#': 'hash',
	'{': 'left_brace',
	'}': 'right_brace',
	'->': 'arrow',
	'->>': 'double_arrow',
	'**': 'double_asterisk',
	'//': 'double_slash',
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

/**
 * Declares a token of the lexer that is not a keyword. `literal` is its text, when rules write the token as that text.
 *
 * @example
 * export const IDENT = token('IDENT');
 * export const TYPECAST = token('TYPECAST', '::');
 * // Rules write '::' and not TYPECAST:
 * export const cast = rule(() => sequence(IDENT, '::', IDENT)); // price::text
 */
export function token(name: string, literal?: Punctuation): Token {
	return { kind: 'token', name, keyword: undefined, literal, isPrecedenceName: false, location: callerLocation() };
}

/**
 * Declares a name for a precedence level that no token of the input has. An alternative gets the level with `bindsLike`.
 *
 * @example
 * // The minus sign of `-a * b` binds stronger than the one of `a - b`, although both are the token '-'.
 * export const UMINUS = precedenceName('UMINUS');
 * export const precedence = [left('+', '-'), left('*', '/'), right(UMINUS)];
 * export const expression = rule(() => choice(NUMBER, sequence(expression, '-', expression), bindsLike(UMINUS, sequence('-', expression))));
 */
export function precedenceName(name: string): Token {
	return {
		kind: 'token',
		name,
		keyword: undefined,
		literal: undefined,
		isPrecedenceName: true,
		location: callerLocation(),
	};
}

/**
 * Declares a keyword token. Its name in the tables is the keyword in upper case, unless `tokenName` gives another one.
 * `category` is a key of `keywordCategories` of the grammar, which says where a new keyword can stand.
 * The category says where the word can still be a name, and the label says if it can be an alias without AS.
 *
 * @example
 * export const ARCHIVE = keyword('archive', 'unreserved', 'bare label'); // create table archive (...) stays valid
 * export const NULL = keyword('null', 'reserved', 'bare label', 'NULL_P');
 */
export function keyword(text: string, category: string, label: BareLabel, tokenName = text.toUpperCase()): Token {
	return {
		kind: 'token',
		name: tokenName,
		keyword: { text, category, isBareLabel: label === 'bare label' },
		literal: undefined,
		isPrecedenceName: false,
		location: callerLocation(),
	};
}

/**
 * Declares a grammar rule. The body is a function, so that rules can refer to each other in any order and across files.
 * The rule gets its name from the constant that a grammar module exports it as. `name` gives it when a constant cannot have it.
 *
 * @example
 * export const where_clause = rule(() => optional(sequence(WHERE, expression)));
 * // `with` is a reserved word of TypeScript.
 * export const with_ = rule(() => sequence(WITH, cte_list), 'with');
 */
export function rule(body: () => Element, name?: string): Rule {
	return { kind: 'rule', body, name, location: callerLocation() };
}

/**
 * Adds alternatives to a rule of the same grammar at the place of the call. With it, a grammar can keep the statements of
 * one rule next to their parts, or in several files. To change the grammar of another dialect, use `addAlternatives`.
 *
 * @example
 * export const statement = rule(() => choice(select_statement, insert_statement));
 * // Further down, or in another file of the same grammar:
 * export const drop_statement = rule(() => sequence(DROP, TABLE, IDENT));
 * export const dropStatements = continueRule(statement, () => drop_statement);
 */
export function continueRule(rule: Rule, body: () => Element): RulePart {
	return { kind: 'rulePart', rule, body, location: callerLocation() };
}

/**
 * Matches all items, one after the other. It expands in place, so the CST has the items as children of the rule.
 *
 * @example
 * export const drop_table = rule(() => sequence(DROP, TABLE, IDENT)); // drop table users
 */
export function sequence(...items: Element[]): Sequence {
	return { kind: 'sequence', items };
}

/**
 * Matches one of the alternatives. It expands in place, so the CST has the chosen alternative as children of the rule.
 *
 * @example
 * export const sort_direction = rule(() => choice(ASC, DESC)); // asc, or desc
 */
export function choice(...alternatives: Element[]): Choice {
	return { kind: 'choice', alternatives };
}

/**
 * Matches the content or empty text. As the whole body of a rule, it makes the rule itself. Inside a sequence, it makes a
 * helper rule with a generated name. The CST has a node in both cases, and the node has no children for empty text.
 *
 * @example
 * export const alias = rule(() => optional(sequence(AS, IDENT)));
 * // The node of `cascade` has the kind drop_table_optional_CASCADE.
 * export const drop_table = rule(() => sequence(DROP, TABLE, IDENT, optional(CASCADE)));
 */
export function optional(content: Element): Optional {
	return { kind: 'optional', content };
}

/**
 * Matches one or more items, with the separator between them if one is given. It makes a node as `optional` does, and the
 * node holds all items and separators. For a list that can be empty, write `optional(list(...))`.
 *
 * @example
 * export const column_list = rule(() => list(IDENT, { separator: ',' })); // id, name, email
 * export const column_options = rule(() => list(column_option)); // not null unique
 */
export function list(item: Element, options?: { readonly separator: Element }): List {
	return { kind: 'list', item, separator: options?.separator };
}

/**
 * Matches empty text. It is for an empty alternative that is not the last one. Otherwise `optional` says the same.
 *
 * @example
 * export const set_quantifier = rule(() => choice(nothing, ALL, DISTINCT));
 */
export const nothing: Nothing = { kind: 'nothing' };

/**
 * Gives each alternative of the content the precedence of the token, in place of the precedence of its own tokens.
 * Bison writes this as `%prec`, and Lemon as `[TOKEN]`.
 *
 * @example
 * // `-a * b` is `(-a) * b`.
 * export const expression = rule(() => choice(NUMBER, sequence(expression, '*', expression), bindsLike(UMINUS, sequence('-', expression))));
 */
export function bindsLike(token: Token | Punctuation, content: Element): BindsLike {
	return { kind: 'bindsLike', token, content };
}

/**
 * Lets keywords stand for another token at each place where the grammar does not expect the keyword. SQLite allows most of
 * its keywords as names in this way: its grammar does this with the `%fallback` directive of Lemon, its parser generator.
 * The grammar takes the result as `fallbacks`.
 *
 * @example
 * export const fallbacks = fallback(ID, KEY, VIEW);
 * // create view v as ...   VIEW is the keyword here
 * // select view from t     VIEW is read as ID here, so it is a column name
 */
export function fallback(target: Token, ...tokens: Token[]): ReadonlyMap<Token, Token> {
	return new Map(tokens.map((item) => [item, target]));
}

/**
 * A precedence level whose operators group from the left. The grammar lists its levels from the weakest to the strongest.
 *
 * @example
 * export const precedence = [left('+', '-'), left('*', '/')]; // a - b - c is (a - b) - c
 */
export function left(...tokens: (Token | Punctuation)[]): PrecedenceLevel {
	return { associativity: 'left', tokens };
}

/**
 * A precedence level whose operators group from the right.
 *
 * @example
 * export const precedence = [right(NOT)]; // not not a is not (not a)
 */
export function right(...tokens: (Token | Punctuation)[]): PrecedenceLevel {
	return { associativity: 'right', tokens };
}

/**
 * A precedence level whose operators cannot follow each other.
 *
 * @example
 * export const precedence = [nonAssociative('<', '>')]; // a < b < c is a syntax error
 */
export function nonAssociative(...tokens: (Token | Punctuation)[]): PrecedenceLevel {
	return { associativity: 'nonassoc', tokens };
}

/** A grammar module: the exported values of one file of rules. */
export type GrammarModule = Readonly<Record<string, unknown>>;

/**
 * The complete grammar of one dialect, imported from its database or written by hand.
 * It is the base that a `DerivedGrammar` changes.
 */
export interface BaseGrammar {
	readonly kind: 'base';
	/**
	 * The modules of rules and tokens. A rule gets the name of its export. The tokens and the rules are numbered
	 * in the order of their places in the files, so an imported grammar keeps the numbers of its source.
	 */
	readonly modules: readonly GrammarModule[];
	readonly start: Rule;
	/** The levels from the weakest to the strongest binding. */
	readonly precedence: readonly PrecedenceLevel[];
	/** The number of shift/reduce conflicts that the grammar has on purpose. The build stops at any other number. */
	readonly expectedConflicts: number;
	/** For each token: the token to use when the parser cannot shift it. See `fallback`. */
	readonly fallbacks?: ReadonlyMap<Token, Token>;
	/** The token that matches any other token when that token has no action. SQLite uses it for the arguments of virtual tables. */
	readonly wildcard?: Token;
	/** Whose way of resolving conflicts the grammar was written for. The default is `bison`. See `ConflictRules` in grammar-reader.ts. */
	readonly conflictRules?: ConflictRules;
	/**
	 * For each keyword category of the dialect and each label: where a new keyword of a change set can stand. The keyword
	 * becomes an alternative of each rule, and a token gives the keyword a fallback to that token. A grammar without
	 * the field takes no new keywords.
	 */
	readonly keywordCategories?: Readonly<Record<string, Readonly<Record<BareLabel, readonly (Rule | Token)[]>>>>;
	/**
	 * The rules whose alternatives are the statement kinds, from the outer to the inner rule. An alternative of one rule
	 * of the list is no kind. A grammar that keeps only some statement kinds needs the field.
	 */
	readonly statementRules?: readonly Rule[];
	/** The tokens that start an alternative of the start rule for a mode of the parse, such as the parse of one type name. */
	readonly modes?: readonly Token[];
}

/**
 * Defines the complete grammar of a dialect.
 *
 * @example
 * export const mysqlGrammar = baseGrammar({ modules: [tokens, keywords, queries], start: root, precedence, expectedConflicts: 0 });
 */
export function baseGrammar(definition: Omit<BaseGrammar, 'kind'>): BaseGrammar {
	return { kind: 'base', ...definition };
}

/** A grammar that changes a base grammar, keeps only some statement kinds, or both. */
export interface DerivedGrammar {
	readonly kind: 'derived';
	readonly base: BaseGrammar;
	/** The change sets. Each is a module whose exported changes, rules and keywords are added to the base. */
	readonly changes: readonly GrammarModule[];
	/** The statement kinds to keep: alternatives of the `statementRules` of the base. Undefined keeps all. */
	readonly statements: readonly Rule[] | undefined;
	/** The `modes` of the base to keep, with `statements`. */
	readonly modes: readonly Token[] | undefined;
}

export interface GrammarOptions {
	readonly base: BaseGrammar | DerivedGrammar;
	readonly changes?: readonly GrammarModule[];
	readonly statements?: readonly Rule[];
	readonly modes?: readonly Token[];
}

/**
 * Defines a grammar that builds on another one. The result does not depend on the order of the change sets.
 *
 * @example
 * // libSQL is SQLite with more syntax.
 * export const grammar = defineGrammar({ base: sqlite, changes: [libsql] });
 */
export function defineGrammar(options: GrammarOptions): DerivedGrammar {
	const { base } = options;
	if (base.kind === 'derived' && base.statements !== undefined) {
		throw new Error(
			'The base of defineGrammar keeps only some statements. Give the statements in the last definition only.',
		);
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
	| {
		readonly kind: 'change';
		readonly operation: 'addAlternatives';
		readonly rule: Rule;
		readonly alternatives: readonly Element[];
		readonly location: Location;
	}
	| {
		readonly kind: 'change';
		readonly operation: 'removeAlternatives';
		readonly rule: Rule;
		readonly alternatives: readonly Element[];
		readonly location: Location;
	}
	| {
		readonly kind: 'change';
		readonly operation: 'replaceRule';
		readonly rule: Rule;
		readonly expected: Element;
		readonly replacement: Element;
		readonly location: Location;
	}
	| {
		readonly kind: 'change';
		readonly operation: 'removeRule';
		readonly rule: Rule;
		readonly expected: Element;
		readonly location: Location;
	}
	| {
		readonly kind: 'change';
		readonly operation: 'addPrecedence';
		readonly levels: readonly PrecedenceLevel[];
		readonly location: Location;
	}
	| {
		readonly kind: 'change';
		readonly operation: 'replacePrecedence';
		readonly expected: readonly PrecedenceLevel[];
		readonly replacement: readonly PrecedenceLevel[];
		readonly location: Location;
	};

/**
 * Adds alternatives after the alternatives of a rule of the base grammar. Each argument is one alternative.
 *
 * @example
 * export const archiveStatement = addAlternatives(stmt, sequence(ARCHIVE, TABLE, qualified_name));
 */
export function addAlternatives(rule: Rule, ...alternatives: Element[]): Change {
	return { kind: 'change', operation: 'addAlternatives', rule, alternatives, location: callerLocation() };
}

/**
 * Removes alternatives of a rule of the base grammar. Each argument must be an alternative that the rule has.
 *
 * @example
 * export const withoutListen = removeAlternatives(stmt, ListenStmt, UnlistenStmt);
 */
export function removeAlternatives(rule: Rule, ...alternatives: Element[]): Change {
	return { kind: 'change', operation: 'removeAlternatives', rule, alternatives, location: callerLocation() };
}

/**
 * Gives a rule of the base grammar a new body. `expected` is the body that the change was written against, and the build
 * stops when the rule has another one, for example after an import of a new version.
 *
 * @example
 * export const dropBehavior = replaceRule(opt_drop_behavior, {
 * 	expected: optional(choice(CASCADE, RESTRICT)),
 * 	replacement: optional(CASCADE),
 * });
 */
export function replaceRule(
	rule: Rule,
	options: { readonly expected: Element; readonly replacement: Element },
): Change {
	return {
		kind: 'change',
		operation: 'replaceRule',
		rule,
		expected: options.expected,
		replacement: options.replacement,
		location: callerLocation(),
	};
}

/**
 * Removes a rule of the base grammar. No other rule may still use it. `expected` is the body that the change was written against.
 *
 * @example
 * export const withoutListen = removeAlternatives(stmt, ListenStmt);
 * export const withoutListenRule = removeRule(ListenStmt, { expected: sequence(LISTEN, ColId) });
 */
export function removeRule(rule: Rule, options: { readonly expected: Element }): Change {
	return { kind: 'change', operation: 'removeRule', rule, expected: options.expected, location: callerLocation() };
}

/**
 * Adds precedence levels above all levels of the base grammar, from the weakest to the strongest.
 *
 * @example
 * export const matchLevel = addPrecedence(left(MATCHES));
 */
export function addPrecedence(...levels: PrecedenceLevel[]): Change {
	return { kind: 'change', operation: 'addPrecedence', levels, location: callerLocation() };
}

/**
 * Gives the grammar new precedence levels in place of all levels of the base grammar, from the weakest to the strongest.
 * `expected` is the list of levels that the change was written against, and the build stops when the base has another one.
 * Only one change set may replace the levels, and the levels of `addPrecedence` come above the new levels.
 *
 * @example
 * export const ladder = replacePrecedence({ expected: [left(OR), left(AND)], replacement: [left(OR), left(XOR), left(AND)] });
 */
export function replacePrecedence(
	options: { readonly expected: readonly PrecedenceLevel[]; readonly replacement: readonly PrecedenceLevel[] },
): Change {
	return {
		kind: 'change',
		operation: 'replacePrecedence',
		expected: options.expected,
		replacement: options.replacement,
		location: callerLocation(),
	};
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
