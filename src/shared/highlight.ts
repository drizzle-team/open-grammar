import type { CstElement, CstToken, ParsedStatement, ParseResult, TokenClass, Trivia } from '../core/types.ts';

/** `boolean` and `null` are TRUE, FALSE and NULL where they stand for a value. In other phrases they are keywords. */
export type HighlightClass = TokenClass | 'function' | 'type' | 'boolean' | 'null';

/** One token or one piece of trivia, with its class for highlighting. */
export interface HighlightToken {
	readonly start: number;
	readonly end: number;
	readonly class: HighlightClass;
}

/** The rule names of the CST that decide the class of a token. */
export interface HighlightRules {
	/** The rules under which a keyword token is a name. */
	readonly nameRules: ReadonlySet<string>;
	/** The rules of a type name. The name tokens inside them are the words of the type. */
	readonly typeRules: ReadonlySet<string>;
	/** Rules inside a type name that hold no part of the name, such as the modifiers in varchar(10). */
	readonly typeArgumentRules: ReadonlySet<string>;
	/** The rules in which a token of `literalClasses` stands for a value. */
	readonly literalRules: ReadonlySet<string>;
	readonly literalClasses: Readonly<Record<string, HighlightClass>>;
	/** The rule of a function name. Its last token is the name of a called function. */
	readonly functionNameRule: string;
	/** The rule of a constant. A function name directly in it is the type of a typed literal, such as `date '2026-12-17'`. */
	readonly constantRule: string;
}

function triviaClass(trivia: Trivia): HighlightClass {
	return trivia.kind === 'whitespace' ? 'whitespace' : 'comment';
}

export function lastToken(root: CstElement): CstToken | null {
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
export function highlightStatement(rules: HighlightRules, statement: ParsedStatement, output: HighlightToken[]): void {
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
			else if (rules.literalClasses[element.kind] !== undefined && rules.literalRules.has(parentKind)) tokenClass = rules.literalClasses[element.kind];
			else if (isInType && isNameClass(element.tokenClass)) tokenClass = 'type';
			else if (element.tokenClass === 'keyword' && rules.nameRules.has(parentKind)) tokenClass = 'identifier';
			emit(element, tokenClass);
			continue;
		}
		if (element.kind === rules.functionNameRule && parentKind !== rules.constantRule) {
			const token = lastToken(element);
			if (token !== null) functionNames.add(token);
		}
		let isChildInType = isInType;
		if (rules.typeRules.has(element.kind) || (element.kind === rules.functionNameRule && parentKind === rules.constantRule)) isChildInType = true;
		else if (rules.typeArgumentRules.has(element.kind)) isChildInType = false;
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
export function highlightTokens(rules: HighlightRules, result: ParseResult): HighlightToken[] {
	const output: HighlightToken[] = [];
	for (const statement of result.statements) highlightStatement(rules, statement, output);
	highlightTrailing(result.trailing, output);
	return output;
}
