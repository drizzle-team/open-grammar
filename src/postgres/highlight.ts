import type { CstElement, CstToken, ParsedStatement, ParseResult, TokenClass, Trivia } from '../core/types.ts';

export type HighlightClass = TokenClass | 'function' | 'type';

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
