import { tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { Tables } from '../../../../shared/parser/tables.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import {
	alternativeOf,
	childrenOfKind,
	hasTokens,
	isNode,
	nextTokenAfter,
	nodeAt,
	readAlternativeIndexes,
	wordOf,
} from '../ast/cst.ts';

export const syntaxError = '42601';
export const featureNotSupported = '0A000';
export const invalidParameterValue = '22023';
export const reservedName = '42939';

export interface ErrorExtras {
	readonly detail?: string;
	readonly hint?: string;
}

/**
 * An error at the location of `at`, as parser_errposition gives it. If `at` has no tokens, Postgres reports
 * no position, and the error covers `node`.
 */
export function checkError(
	node: CstNode,
	at: CstElement,
	message: string,
	code: string,
	extras?: ErrorExtras,
): CheckError {
	const target = hasTokens(at) ? at : node;
	return { kind: 'check', message, code, start: target.start, end: target.end, ...extras };
}

/** An error at a raw offset, for a location that Postgres keeps in a parse node. */
export function errorAtOffset(
	offset: number,
	end: number,
	message: string,
	code: string,
	extras?: ErrorExtras,
): CheckError {
	return { kind: 'check', message, code, start: offset, end, ...extras };
}

/**
 * The error of parser_yyerror: the message with the token that the lexer read last.
 * When the parser has read the next token to decide the reduction, that is the token after the node.
 */
export function scannerError(
	source: string,
	message: string,
	token: { readonly start: number; readonly end: number } | undefined,
): CheckError {
	if (token === undefined) {
		return {
			kind: 'check',
			message: `${message} at end of input`,
			code: syntaxError,
			start: source.length,
			end: source.length,
		};
	}
	return {
		kind: 'check',
		message: `${message} at or near "${source.slice(token.start, token.end)}"`,
		code: syntaxError,
		start: token.start,
		end: token.end,
	};
}

export function scannerErrorAfter(source: string, node: CstNode, message: string): CheckError {
	return scannerError(source, message, nextTokenAfter(source, node.end));
}

export function child(node: CstNode, index: number): CstElement {
	return node.children[index];
}

/** check_indirection: a `.*` must be the last element of an indirection list. */
function hasStarBeforeEnd(alternatives: Int16Array, indirection: CstNode): boolean {
	const elements = indirection.children;
	for (let index = 0; index < elements.length - 1; index++) {
		const element = elements[index];
		if (isNode(element) && alternativeOf(alternatives, element) === 1) return true;
	}
	return false;
}

export function checkIndirection(
	alternatives: Int16Array,
	source: string,
	node: CstNode,
	indirection: CstNode,
): CheckError | undefined {
	return hasStarBeforeEnd(alternatives, indirection)
		? scannerErrorAfter(source, node, 'improper use of "*"')
		: undefined;
}

/** check_qualified_name and check_func_name: every element of the indirection must be `.name`. */
function hasNonNameElement(alternatives: Int16Array, indirection: CstNode): boolean {
	for (const element of indirection.children) {
		if (isNode(element) && alternativeOf(alternatives, element) !== 0) return true;
	}
	return false;
}

/** The names of `.name` elements in an indirection or attrs list. */
export function dottedNames(source: string, list: CstNode): string[] {
	const names: string[] = [];
	for (const element of list.children) {
		if (!isNode(element)) continue;
		names.push(wordOf(source, element.kind === 'indirection_el' ? element.children[1] : element));
	}
	return names;
}

export function tooManyDottedNames(node: CstNode, at: CstElement, names: readonly string[]): CheckError {
	return checkError(node, at, `improper qualified name (too many dotted names): ${names.join('.')}`, syntaxError);
}

/**
 * makeRangeVarFromQualifiedName, for `ColId indirection` at the given child indexes.
 * If the node ends with a token after which the parser reduces without reading the next token, the scanner error names that token.
 */
export function checkQualifiedName(
	alternatives: Int16Array,
	source: string,
	node: CstNode,
	nameIndex: number,
	indirectionIndex: number,
	isReducedAtLastToken = false,
): CheckError | undefined {
	const indirection = nodeAt(node, indirectionIndex);
	if (hasNonNameElement(alternatives, indirection)) {
		if (isReducedAtLastToken) return scannerError(source, 'syntax error', tokensOf(node).at(-1));
		return scannerErrorAfter(source, node, 'syntax error');
	}
	if (indirection.children.length <= 2) return undefined;
	const name = child(node, nameIndex);
	return tooManyDottedNames(node, name, [wordOf(source, name), ...dottedNames(source, indirection)]);
}

export function checkFunctionName(source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	return hasNonNameElement(alternatives, nodeAt(node, 1)) ? scannerErrorAfter(source, node, 'syntax error') : undefined;
}

export function nonEmpty(element: CstElement | undefined): CstNode | undefined {
	return isNode(element) && hasTokens(element) ? element : undefined;
}

interface LimitParts {
	readonly offset: CstNode | undefined;
	readonly limit: CstNode | undefined;
	/** The WITH of WITH TIES. */
	readonly withTies: CstToken | undefined;
}

export function limitPartsOf(alternatives: Int16Array, limitNode: CstNode): LimitParts {
	const selectLimit = limitNode.kind === 'opt_select_limit' ? nodeAt(limitNode, 0) : limitNode;
	const offset = childrenOfKind(selectLimit, 'offset_clause')[0];
	const limit = childrenOfKind(selectLimit, 'limit_clause')[0];
	let withTies: CstToken | undefined;
	if (limit !== undefined) {
		const alternative = alternativeOf(alternatives, limit);
		if (alternative === 3 || alternative === 5) withTies = limit.children[limit.children.length - 2] as CstToken;
	}
	return { offset, limit, withTies };
}

/** pg_strcasecmp for ASCII words. */
export function isSameWordIgnoringCase(word: string, lowerCaseWord: string): boolean {
	return word.replace(/[A-Z]/g, (letter) => letter.toLowerCase()) === lowerCaseWord;
}

export type AlternativeCheck = (source: string, node: CstNode, alternatives: Int16Array) => CheckError | undefined;

/** A production of gram.y whose action raises an error, and the hand port of that action. */
export interface CheckedProduction {
	readonly rule: string;
	readonly alternative: number;
	/** The hash of the production in dialects/postgres/import/production-hashes.ts when the check was written. */
	readonly hash: string;
	/** The epilogue functions of gram.y that the check ports, with their hashes in dialects/postgres/import/production-hashes.ts. */
	readonly helpers: Readonly<Record<string, string>>;
	readonly check: AlternativeCheck;
}

const helperHash = {
	makeColumnRef: 'bd8b254a1077a559b12b580eb1a2a897fcb8b758289a76f39605b26bf73f6084',
	check_qualified_name: '80c6c469a5337e71828fe82e1ce755ec2eb337f14b72830c1ae29f617e2faa46',
	check_func_name: '0720d93f97f925a571b5b4a75b1c86410e12f7941ba1b5d8f7512ac88b0b8bdb',
	check_indirection: 'afa440376208b197ab9521d7af0828a2aff2149ae8d8278fbcb64ae92c1cceb0',
	makeOrderedSetArgs: 'd4786eb7e08823bf4b763fd92cbd3cf095e33bc93a5579ab3a85f53cf63e570b',
	insertSelectOptions: 'b5b031389a23cc72bdb4af017dbfb76c470de21c48d22529c20fdf940d681389',
	mergeTableFuncParameters: '2fa367c6c49a0af3b03a9e2776fe2b9e7d2a95772e972798b73ea2c93c92f313',
	makeRangeVarFromAnyName: 'c8cd173ee9f44c6976ec0522a2f30e0e012dad0a4519d0bceec4a8cd2bccb491',
	makeRangeVarFromQualifiedName: 'd242d27be79d33fdfe53f1d8256c514c75a185093e092a26ce7a0ce2ec98ec4a',
	SplitColQualList: 'dcaa2d498104cc0dd996493e1833981a4c28323874305cc8853d7655b9073f89',
	processCASbits: '5f6c5be186171a84ed966d19dd2173056ed10020c725f4b6ae5dcab33235ff09',
	parsePartitionStrategy: 'ad4923522f908dc4add0d4e11066ca3efc0d10944a50a579e745ba2e194c04cc',
	preprocess_pub_all_objtype_list: 'c9ba18bb4a91f0a5a5ad9659d4a8ec605dd7df94059e95e2c661f179160e7a50',
	preprocess_pubobj_list: '73602f616e6105f4b02f48ca91bfc41e4e86f47b6fd927eeec04048cef70bd44',
	makeRecursiveViewSelect: '842644329b31bbb6c54317041d9653c306085a1b11c4d0b33a0621980b7b90b8',
} as const;

type HelperName = keyof typeof helperHash;

export function helpers(...names: HelperName[]): Readonly<Record<string, string>> {
	const result: Record<string, string> = {};
	for (const name of names) result[name] = helperHash[name];
	return result;
}

export const none = helpers();

export function always(message: string, code: string, index: number, extras?: ErrorExtras): AlternativeCheck {
	return (_source, node) => checkError(node, child(node, index), message, code, extras);
}

export function ifNotEmpty(index: number, message: string, code: string): AlternativeCheck {
	return (
		_source,
		node,
	) => (hasTokens(child(node, index)) ? checkError(node, child(node, index), message, code) : undefined);
}

/**
 * The grammar checks of the productions for the tables, keyed by rule name.
 * `reference` holds the productions of gram.y in their order: the Postgres tables, or a subset of them.
 * A production of the tables gets the alternative index of the production with the same text in the reference,
 * so a check and the helpers that it calls see the indexes of gram.y, also when a grammar change removes or replaces alternatives.
 * A check whose production the tables do not have never runs. The default reference fits tables without grammar changes.
 */
export function createChecks(
	tables: Tables,
	productions: readonly CheckedProduction[],
	reference: Tables = tables,
): Record<string, GrammarCheck> {
	const alternatives = readAlternativeIndexes(tables, reference);
	const byRule = new Map<string, AlternativeCheck[]>();
	for (const production of productions) {
		let list = byRule.get(production.rule);
		if (list === undefined) {
			list = [];
			byRule.set(production.rule, list);
		}
		list[production.alternative] = production.check;
	}
	const result: Record<string, GrammarCheck> = {};
	for (const [rule, list] of byRule) {
		result[rule] = (node, source) => {
			const check = list[alternativeOf(alternatives, node)];
			return check === undefined ? undefined : check(source, node, alternatives);
		};
	}
	return result;
}

/** SplitColQualList: at most one COLLATE clause in a ColQualList. */
export function checkColumnQualifiers(alternatives: Int16Array, node: CstNode, index: number): CheckError | undefined {
	let hasCollate = false;
	for (const constraint of childrenOfKind(nodeAt(node, index), 'ColConstraint')) {
		if (alternativeOf(alternatives, constraint) !== 3) continue;
		if (hasCollate) return checkError(node, constraint, 'multiple COLLATE clauses not allowed', syntaxError);
		hasCollate = true;
	}
	return undefined;
}
