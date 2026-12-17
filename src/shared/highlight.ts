import type { Tables } from '../core/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement, ParseResult, TokenClass, Trivia } from '../core/types.ts';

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
	readonly functionNameRule?: string;
	/** The rule of a constant. A function name directly in it is the type of a typed literal, such as `date '2026-12-17'`. */
	readonly constantRule?: string;
	/**
	 * For a grammar with a fallback of keywords to a name token: a keyword in the place of `terminal` in the production of its
	 * node is a name, because the parser read it as `terminal`. This holds also for a keyword that the token filter replaced.
	 */
	readonly fallback?: { readonly tables: Tables; readonly terminal: string };
	/** For each rule, the keyword tokens that are names in it. */
	readonly nameTokens?: Readonly<Record<string, ReadonlySet<string>>>;
	/** The rules in which every keyword is a keyword, also in the rules below them, such as the join words of SQLite in `nm`. */
	readonly keywordRules?: ReadonlySet<string>;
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
	readonly parent: CstNode | null;
	/** The place of the element among the children of its parent. */
	readonly index: number;
	readonly isInType: boolean;
	readonly isInKeywords: boolean;
}

/** True when a keyword token is a name, because the parser read it through a fallback. */
function isFallbackName(rules: HighlightRules, token: CstToken, parent: CstNode | null, index: number): boolean {
	if (rules.fallback === undefined || parent === null || parent.production < 0) return false;
	const { tables, terminal } = rules.fallback;
	const symbol = tables.symbolNames[tables.ruleRightSides[tables.ruleRightSideOffsets[parent.production] + index]];
	return symbol === terminal;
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
	const pending: Frame[] = [{ element: statement.cst, parent: null, index: 0, isInType: false, isInKeywords: false }];
	while (pending.length > 0) {
		const { element, parent, index: place, isInType, isInKeywords } = pending.pop() as Frame;
		const parentKind = parent?.kind ?? '';
		if (element.type === 'token') {
			let tokenClass: HighlightClass = element.tokenClass;
			if (functionNames.has(element)) tokenClass = 'function';
			else if (rules.literalClasses[element.kind] !== undefined && rules.literalRules.has(parentKind)) tokenClass = rules.literalClasses[element.kind];
			else if (isInType && isNameClass(element.tokenClass)) tokenClass = 'type';
			else if (element.tokenClass === 'keyword' && !isInKeywords && (rules.nameRules.has(parentKind) || rules.nameTokens?.[parentKind]?.has(element.kind) === true || isFallbackName(rules, element, parent, place))) tokenClass = 'identifier';
			emit(element, tokenClass);
			continue;
		}
		if (rules.functionNameRule !== undefined && element.kind === rules.functionNameRule && parentKind !== rules.constantRule) {
			const token = lastToken(element);
			if (token !== null) functionNames.add(token);
		}
		let isChildInType = isInType;
		if (rules.typeRules.has(element.kind) || (rules.functionNameRule !== undefined && element.kind === rules.functionNameRule && parentKind === rules.constantRule)) isChildInType = true;
		else if (rules.typeArgumentRules.has(element.kind)) isChildInType = false;
		const isChildInKeywords = isInKeywords || rules.keywordRules?.has(element.kind) === true;
		for (let index = element.children.length - 1; index >= 0; index--) {
			pending.push({ element: element.children[index], parent: element, index, isInType: isChildInType, isInKeywords: isChildInKeywords });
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
