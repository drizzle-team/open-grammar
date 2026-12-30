import {
	type HighlightClass,
	type HighlightRules,
	type HighlightToken,
	highlightTokens as highlightTokensWith,
	lastToken,
} from '../../../shared/highlight.ts';
import type { CstElement, LexToken, ParseError, ParseResult } from '../../../shared/parser/types.ts';
import { parse, tokenize } from './dialect.ts';

export type { HighlightClass, HighlightToken } from '../../../shared/highlight.ts';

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
const literalRules: ReadonlySet<string> = new Set([
	'AexprConst',
	'a_expr',
	'opt_boolean_or_string',
	'generic_set',
	'grant_role_opt_value',
	'json_behavior_type',
	'comment_text',
	'security_label',
	'AlterOptRoleElem',
	'foreign_server_version',
]);
const literalClasses: Readonly<Record<string, HighlightClass>> = {
	TRUE_P: 'boolean',
	FALSE_P: 'boolean',
	NULL_P: 'null',
};
/** Rules inside a type name that hold no part of the name, such as the modifiers in varchar(10). */
const typeArgumentRules: ReadonlySet<string> = new Set([
	'opt_type_modifiers',
	'expr_list',
	'a_expr',
	'opt_array_bounds',
]);

export const highlightRules: HighlightRules = {
	nameRules,
	typeRules,
	typeArgumentRules,
	literalRules,
	literalClasses,
	functionNameRule: 'func_name',
	constantRule: 'AexprConst',
};

/** The tokens and the trivia of the parse result in input order, with a class for each. See `highlightStatement`. */
export function highlightTokens(result: ParseResult): HighlightToken[] {
	return highlightTokensWith(highlightRules, result);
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
	return tokens.map((token) => ({
		start: token.start,
		end: token.end,
		class: token.isTrivia ? (token.kind === 'whitespace' ? 'whitespace' : 'comment') : token.tokenClass,
	}));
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
				.map((token) => ({
					...token,
					start: Math.max(token.start, prefix.length) - prefix.length,
					end: token.end - prefix.length,
				}));
			return { kind: reading, tokens, errors: [] };
		}
		if (reading !== 'type' || kind !== undefined) {
			const shift = (offset: number): number => Math.min(Math.max(offset - prefix.length, 0), source.length);
			errors = result.errors.map((error) => ({
				...error,
				start: shift(error.start),
				end: shift(error.end),
				statement: 0,
			}));
		}
	}
	const lexed = tokenize(source);
	return { kind: 'tokens', tokens: lexerTokens(lexed.tokens), errors: errors.length > 0 ? errors : lexed.errors };
}
