import { parse } from '../../dialect.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, createNodeOfAt, findNode, isNodePart, isTokenPart, itemsOf } from '../cst.ts';
import type { WordClause, WordPair, WordValue } from '../types/definitions.ts';
import type { Expression } from '../types/expressions.ts';
import type { Setting } from '../types/queries.ts';
import type { Statement } from '../types/statement.ts';
import { buildExpression, buildQueryParameter } from './expressions.ts';
import { buildNumber, nameOf, stringOf } from './names.ts';

/** An item of a word list at its top level: a word, a value, a symbol or a list in brackets. */
export interface WordItem {
	readonly node: CstNodes['word_item'];
	/** The text of a bare word in upper case, or null for a quoted name, a value or a symbol. */
	readonly word: string | null;
	/** The kind of a symbol, such as `,` or `=`, or null. A list in brackets is no symbol. */
	readonly symbol: string | null;
}

/** The items of a word list, in order. */
export function wordItemsOf(ctx: BuildContext, node: CstNodes['word_list'] | null): WordItem[] {
	return itemsOf(node, 'word_item').map((item): WordItem => {
		const child = item.children[0];
		if (child.type === 'token' && child.kind === 'SETTINGS_PROFILE') {
			return {
				node: item,
				word: ctx.source.slice(child.start, child.end).toUpperCase().replace(/\s+/g, ' '),
				symbol: null,
			};
		}
		if (child.type === 'token') {
			return { node: item, word: null, symbol: child.kind === '(' || child.kind === '[' ? null : child.kind };
		}
		if (child.kind === 'name') {
			const token = child.children[0];
			return {
				node: item,
				word: token.kind === 'QUOTED_IDENT' ? null : ctx.source.slice(token.start, token.end).toUpperCase(),
				symbol: null,
			};
		}
		return { node: item, word: null, symbol: null };
	});
}

/** True when the item is a name, bare or quoted. */
export function isName(item: WordItem | undefined): boolean {
	return item !== undefined && isNodePart(item.node.children[0], 'name');
}

/** The name of a name item. */
export function nameOfItem(ctx: BuildContext, item: WordItem): string {
	return nameOf(ctx, item.node.children[0]);
}

/** The value of a string item, or null. */
export function stringOfItem(ctx: BuildContext, item: WordItem | undefined): string | null {
	if (item === undefined) return null;
	const child = item.node.children[0];
	if (!isNodePart(child, 'constant')) return null;
	const inner = child.children[0];
	if (isNodePart(inner, 'string_constant')) return stringOf(ctx, inner);
	return null;
}

/**
 * The value of an item: a name, a literal, a query parameter, or a list in brackets, which is a tuple of its values.
 * `-` before a number folds into it.
 */
export function buildWordValue(
	ctx: BuildContext,
	items: readonly WordItem[],
	index: number,
): { value: WordValue; next: number } {
	const item = items[index];
	const child = item.node.children[0];
	if (item.symbol === '-' && items[index + 1] !== undefined) {
		const number = items[index + 1].node.children[0];
		if (isNodePart(number, 'constant') && isTokenPart(number.children[0], 'NUMBER')) {
			return { value: buildNumber(ctx, number.children[0], true, item.node.start), next: index + 2 };
		}
	}
	if (isNodePart(child, 'name')) {
		return {
			value: createNodeOfAt(item.node, item.node.start, item.node.end, {
				kind: 'columnReference',
				name: [nameOf(ctx, child)],
			}),
			next: index + 1,
		};
	}
	if (isNodePart(child, 'constant')) return { value: buildExpression(ctx, child), next: index + 1 };
	if (isNodePart(child, 'query_parameter')) return { value: buildQueryParameter(ctx, child), next: index + 1 };
	if (isTokenPart(child, '(', '[')) {
		const inner = wordItemsOf(ctx, findNode(item.node, 'word_list'));
		const values = valuesOf(ctx, inner).filter((value): value is Expression =>
			value.kind !== 'wordPair' && value.kind !== 'typeName'
		);
		const kind = child.kind === '(' ? 'row' : 'arrayLiteral';
		const value = kind === 'row'
			? createNodeOfAt(item.node, item.node.start, item.node.end, { kind: 'row', items: values })
			: createNodeOfAt(item.node, item.node.start, item.node.end, { kind: 'arrayLiteral', elements: values });
		return { value, next: index + 1 };
	}
	return {
		value: createNodeOfAt(item.node, item.node.start, item.node.end, {
			kind: 'columnReference',
			name: [ctx.source.slice(item.node.start, item.node.end)],
		}),
		next: index + 1,
	};
}

/** The values of items without clause words: names, literals, lists, `key = value` pairs, separated by commas. */
export function valuesOf(ctx: BuildContext, items: readonly WordItem[]): (WordValue | WordPair)[] {
	const values: (WordValue | WordPair)[] = [];
	for (let index = 0; index < items.length;) {
		const item = items[index];
		if (item.symbol !== null && !(item.symbol === '-' && items[index + 1] !== undefined)) {
			index++;
			continue;
		}
		if (isName(item) && items[index + 1]?.symbol === '=' && items[index + 2] !== undefined) {
			// The value of `key = value` is an expression up to the next comma, such as `trim(BOTH ' ' FROM x)`.
			let end = index + 2;
			while (end < items.length && items[end].symbol !== ',') end++;
			const expression = parseExpressionAt(ctx, items[index + 2].node.start, items[end - 1].node.end);
			const { value, next } = expression === null
				? buildWordValue(ctx, items, index + 2)
				: { value: expression, next: end };
			values.push(
				createNodeOfAt(item.node, item.node.start, value.end, { kind: 'wordPair', key: nameOfItem(ctx, item), value }),
			);
			index = next;
			continue;
		}
		const { value, next } = buildWordValue(ctx, items, index);
		values.push(value);
		index = next;
	}
	return values;
}

/** The phrases of the clauses of a statement, each as its words in upper case. */
export type Phrases = readonly (readonly string[])[];

/** The length of the phrase that starts at the item, or 0. A longer phrase wins. */
export function phraseAt(items: readonly WordItem[], index: number, phrases: Phrases): number {
	let best = 0;
	for (const phrase of phrases) {
		if (phrase.length <= best) continue;
		if (phrase.every((word, offset) => items[index + offset]?.word === word)) best = phrase.length;
	}
	return best;
}

/**
 * Splits the items into clauses at the phrases. The items before the first phrase form a clause with the empty name. A
 * clause of a statement, such as `AS SELECT ...` of a handler, holds the statement.
 */
export function clausesOf(
	ctx: BuildContext,
	items: readonly WordItem[],
	phrases: Phrases,
	statementClauses: ReadonlySet<string> = new Set(),
): WordClause[] {
	const clauses: WordClause[] = [];
	let index = 0;
	while (index < items.length) {
		const length = phraseAt(items, index, phrases);
		const name = items
			.slice(index, index + length)
			.map((item) => item.word)
			.join(' ');
		const start = index;
		index += length;
		const valueStart = index;
		if (statementClauses.has(name) && index < items.length) {
			const statement = parseStatementAt(ctx, items[index].node.start, items[items.length - 1].node.end);
			clauses.push(
				createNodeOfAt(items[start].node, items[start].node.start, items[items.length - 1].node.end, {
					kind: 'wordClause',
					name,
					values: [],
					statement,
				}),
			);
			return clauses;
		}
		while (index < items.length && phraseAt(items, index, phrases) === 0) index++;
		if (index === start) index++;
		const valueItems = items.slice(valueStart, index);
		const end = items[index - 1].node.end;
		clauses.push(
			createNodeOfAt(items[start].node, items[start].node.start, end, {
				kind: 'wordClause',
				name,
				values: settingsOrValues(ctx, name, valueItems),
				statement: null,
			}),
		);
	}
	return clauses;
}

/** The values of a clause. The values of SETTINGS are settings. */
function settingsOrValues(
	ctx: BuildContext,
	name: string,
	items: readonly WordItem[],
): (WordValue | WordPair | Setting)[] {
	const values = valuesOf(ctx, items);
	if (name !== 'SETTINGS') return values;
	return values.map((value) => {
		if (value.kind === 'wordPair') {
			return createNodeOfAt(value.cst, value.start, value.end, {
				kind: 'setting',
				name: value.key,
				value: value.value.kind === 'typeName' ? null : value.value,
			});
		}
		return value;
	});
}

/** The statement of a text that keeps the offsets of the source, or null when the text is no single valid statement. */
export function parseOneAt(ctx: BuildContext, source: string): Statement | null {
	const result = parse(source, ctx.options);
	const statements = result.statements.filter((statement) => statement.cst.children.length > 0);
	if (result.errors.length > 0 || statements.length !== 1) return null;
	return ctx.buildStatement({ ...ctx, source }, statements[0]);
}

/** The text from the offset to the end as a statement, which keeps the offsets of the source. */
export function parseStatementAt(ctx: BuildContext, start: number, end: number): Statement | null {
	return parseOneAt(ctx, ' '.repeat(start) + ctx.source.slice(start, end));
}

/** The text from the offset to the end as an expression, or null when it is none. */
export function parseExpressionAt(ctx: BuildContext, start: number, end: number): Expression | null {
	const prefix = 'SELECT ';
	if (start < prefix.length) return null;
	const statement = parseOneAt(ctx, ' '.repeat(start - prefix.length) + prefix + ctx.source.slice(start, end));
	if (
		statement === null || statement.kind !== 'select' || statement.targets.length !== 1 || statement.from.length > 0
		|| statement.targets[0].alias !== null
	) return null;
	return statement.targets[0].expression;
}
