import type { CstElement, CstToken, LexToken, ParsedStatement, ParseError, ParseResult, TokenClass, Trivia } from '../core/types.ts';
import { parse, tokenize } from './parse.ts';

/** `boolean` and `null` are TRUE, FALSE and NULL where they stand for a value. In other phrases they are keywords. */
export type HighlightClass = TokenClass | 'function' | 'type' | 'boolean' | 'null';

/** One token or one piece of trivia, with its class for highlighting. */
export interface HighlightToken {
	readonly start: number;
	readonly end: number;
	readonly class: HighlightClass;
}

/** The rules under which a keyword token is a name. */
const nameRules: ReadonlySet<string> = new Set([
	'ColId',
	'ColLabel',
	'BareColLabel',
	'type_function_name',
	'NonReservedWord',
	'unreserved_keyword',
	'col_name_keyword',
	'type_func_name_keyword',
	'reserved_keyword',
	'bare_label_keyword',
]);
const typeRules: ReadonlySet<string> = new Set(['Typename', 'SimpleTypename', 'GenericType', 'ConstTypename']);
/**
 * The rules in which TRUE, FALSE and NULL stand for a value: a constant, the test `IS [NOT] NULL` or `IS [NOT] TRUE`
 * in `a_expr`, the value of a setting or an option, and the result of a JSON function on an error.
 * In the other rules they are part of a phrase, such as `NOT NULL`, `ON DELETE SET NULL` or `RETURNS NULL ON NULL INPUT`.
 */
const literalRules: ReadonlySet<string> = new Set(['AexprConst', 'a_expr', 'opt_boolean_or_string', 'generic_set', 'grant_role_opt_value', 'json_behavior_type', 'comment_text', 'security_label', 'AlterOptRoleElem', 'foreign_server_version']);
const literalClasses: Readonly<Record<string, HighlightClass>> = { TRUE_P: 'boolean', FALSE_P: 'boolean', NULL_P: 'null' };
/** Rules inside a type name that hold no part of the name, such as the modifiers in varchar(10). */
const typeArgumentRules: ReadonlySet<string> = new Set(['opt_type_modifiers', 'expr_list', 'a_expr', 'opt_array_bounds']);

function triviaClass(trivia: Trivia): HighlightClass {
	return trivia.kind === 'whitespace' ? 'whitespace' : 'comment';
}

function lastToken(root: CstElement): CstToken | null {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') {
			if (!element.isMissing) return element;
		} else {
			for (const child of element.children) pending.push(child);
		}
	}
	return null;
}

function isNameClass(tokenClass: TokenClass): boolean {
	return tokenClass === 'identifier' || tokenClass === 'quoted_identifier' || tokenClass === 'keyword';
}

interface Frame {
	readonly element: CstElement;
	readonly parentKind: string;
	readonly isInType: boolean;
}

/**
 * The tokens and the trivia of one statement in input order, with a class for each, added to `output`.
 * The class starts from the lexer class. A keyword that the CST uses as a name gets the class
 * "identifier", the name of a called function gets "function", and the words of a type name get "type".
 */
export function highlightStatement(statement: ParsedStatement, output: HighlightToken[]): void {
	const functionNames = new Set<CstToken>();
	const emit = (token: CstToken, tokenClass: HighlightClass): void => {
		for (const trivia of token.leading) output.push({ start: trivia.start, end: trivia.end, class: triviaClass(trivia) });
		if (!token.isMissing) output.push({ start: token.start, end: token.end, class: tokenClass });
	};
	// The walk uses its own stack, because some rules nest once per list item.
	const pending: Frame[] = [{ element: statement.cst, parentKind: '', isInType: false }];
	while (pending.length > 0) {
		const { element, parentKind, isInType } = pending.pop() as Frame;
		if (element.type === 'token') {
			let tokenClass: HighlightClass = element.tokenClass;
			if (functionNames.has(element)) tokenClass = 'function';
			else if (literalClasses[element.kind] !== undefined && literalRules.has(parentKind)) tokenClass = literalClasses[element.kind];
			else if (isInType && isNameClass(element.tokenClass)) tokenClass = 'type';
			else if (element.tokenClass === 'keyword' && nameRules.has(parentKind)) tokenClass = 'identifier';
			emit(element, tokenClass);
			continue;
		}
		if (element.kind === 'func_name' && parentKind !== 'AexprConst') {
			const token = lastToken(element);
			if (token !== null) functionNames.add(token);
		}
		let isChildInType = isInType;
		if (typeRules.has(element.kind) || (element.kind === 'func_name' && parentKind === 'AexprConst')) isChildInType = true;
		else if (typeArgumentRules.has(element.kind)) isChildInType = false;
		for (let index = element.children.length - 1; index >= 0; index--) {
			pending.push({ element: element.children[index], parentKind: element.kind, isInType: isChildInType });
		}
	}
	if (statement.terminator !== undefined) emit(statement.terminator, statement.terminator.tokenClass);
}

/** The trivia after the last statement, with its class. */
export function highlightTrailing(trailing: readonly Trivia[], output: HighlightToken[]): void {
	for (const trivia of trailing) output.push({ start: trivia.start, end: trivia.end, class: triviaClass(trivia) });
}

/** The tokens and the trivia of the parse result in input order, with a class for each. See `highlightStatement`. */
export function highlightTokens(result: ParseResult): HighlightToken[] {
	const output: HighlightToken[] = [];
	for (const statement of result.statements) highlightStatement(statement, output);
	highlightTrailing(result.trailing, output);
	return output;
}

/** How `highlightFragment` read the text. `tokens` means that no reading parsed, so the classes are the lexer classes. */
export type FragmentKind = 'statement' | 'expression' | 'type' | 'tokens';

export interface FragmentHighlight {
	readonly kind: FragmentKind;
	/** The tokens and the trivia of the text in input order, with offsets of the text. */
	readonly tokens: readonly HighlightToken[];
	/**
	 * Empty unless `kind` is `tokens`. Then the errors of the reading as an expression, or of the reading that the call names,
	 * with offsets of the text.
	 */
	readonly errors: readonly ParseError[];
}

/** The text before the fragment for each reading. Neither ends in a word, so a fragment that starts with a word stays apart. */
const fragmentPrefixes = { statement: '', expression: 'select ', type: 'select null::' } as const;

function lastTokenEnd(result: ParseResult): number {
	const statement = result.statements[result.statements.length - 1];
	const token = statement === undefined ? null : lastToken(statement.cst);
	return token === null ? -1 : token.end;
}

/** The first node of the kind, in a walk that stops at a nested query. */
export function firstNode(root: CstElement, kind: string): CstElement | null {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) return element;
		if (element.kind === 'select_with_parens') continue;
		for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
	return null;
}

/** True when the parse of the wrapped text is the reading: one statement without errors, and the fragment is all of its select list or its type. */
export function isReading(kind: Exclude<FragmentKind, 'tokens'>, result: ParseResult): boolean {
	if (result.errors.length > 0 || result.statements.some((statement) => statement.hasRepair)) return false;
	if (kind === 'statement') return true;
	if (result.statements.length !== 1) return false;
	const node = firstNode(result.statements[0].cst, kind === 'expression' ? 'target_list' : 'Typename');
	return node !== null && node.end === lastTokenEnd(result);
}

function lexerTokens(tokens: readonly LexToken[]): HighlightToken[] {
	return tokens.map((token) => ({ start: token.start, end: token.end, class: token.isTrivia ? (token.kind === 'whitespace' ? 'whitespace' : 'comment') : token.tokenClass }));
}

/**
 * The highlighting of a piece of SQL that need not be a statement, such as the expression `upper(name)` or the type `numeric(12, 2)`.
 * Without `kind`, it reads the text as statements, then as an expression or a list of them, then as a type name.
 * When no reading parses, it gives the lexer classes. Offsets are offsets of the text.
 */
export function highlightFragment(source: string, kind?: Exclude<FragmentKind, 'tokens'>): FragmentHighlight {
	let errors: readonly ParseError[] = [];
	for (const reading of kind !== undefined ? [kind] : (['statement', 'expression', 'type'] as const)) {
		const prefix = fragmentPrefixes[reading];
		const result = parse(prefix + source);
		if (isReading(reading, result)) {
			// The space at the end of the prefix can join the whitespace at the start of the fragment.
			const tokens = highlightTokens(result)
				.filter((token) => token.end > prefix.length)
				.map((token) => ({ ...token, start: Math.max(token.start, prefix.length) - prefix.length, end: token.end - prefix.length }));
			return { kind: reading, tokens, errors: [] };
		}
		if (reading !== 'type' || kind !== undefined) {
			const shift = (offset: number): number => Math.min(Math.max(offset - prefix.length, 0), source.length);
			errors = result.errors.map((error) => ({ ...error, start: shift(error.start), end: shift(error.end), statement: 0 }));
		}
	}
	const lexed = tokenize(source);
	return { kind: 'tokens', tokens: lexerTokens(lexed.tokens), errors: errors.length > 0 ? errors : lexed.errors };
}
