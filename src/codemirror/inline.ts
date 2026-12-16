import { pickedCompletion, type Completion } from '@codemirror/autocomplete';
import { StateEffect, StateField, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { HighlightToken, NamePosition, Suggestion, SuggestionList } from '../postgres/index.ts';
import { defaultSnippets, documentField } from './document.ts';

/** The best suggestion at the cursor, as gray text after the cursor. */
export interface InlineSuggestion {
	/** The suggestion of the list that the inline suggestion shows. */
	readonly suggestion: Suggestion;
	/** The gray text after the cursor. */
	readonly text: string;
	/** Accepting replaces this range with `insert`. It holds the word before the cursor and the spaces that the insert makes extra. */
	readonly from: number;
	readonly to: number;
	readonly insert: string;
	/** The offset of the cursor in `insert` after the accept: its end, or between the parentheses of a call. */
	readonly cursor: number;
}

/** Hides the inline suggestion until the next change of the text. */
export const hideInlineEffect = StateEffect.define<null>();

export const inlineHiddenField = StateField.define<boolean>({
	create: () => false,
	update(value, transaction) {
		if (transaction.effects.some((effect) => effect.is(hideInlineEffect))) return true;
		return transaction.docChanged ? false : value;
	},
});

const sessionPositions: ReadonlySet<NamePosition> = new Set(['relation', 'preparedStatement', 'cursor', 'savepoint', 'channel']);
const nameClasses: ReadonlySet<string> = new Set(['identifier', 'quoted_identifier', 'function', 'type']);
const triviaClasses: ReadonlySet<string> = new Set(['whitespace', 'comment']);

function isWordCharacter(character: string | undefined): boolean {
	return character !== undefined && /[\p{L}\p{N}_$"]/u.test(character);
}

/** The text that accepting a suggestion inserts. */
export function insertTextOf(suggestion: Suggestion): string {
	return suggestion.insertText ?? suggestion.label;
}

/** True when a suggestion is a function that the place calls, and no parenthesis follows the word. */
export function isCall(state: EditorState, list: SuggestionList, suggestion: Suggestion): boolean {
	const { positions } = list.syntax;
	return suggestion.kind === 'function' && (positions.includes('column') || positions.includes('relation')) && !/^\s*\(/.test(state.sliceDoc(list.replace.end, list.replace.end + 20));
}

/** Inserts a call with the cursor between its parentheses. */
export function applyCall(view: EditorView, completion: Completion, from: number, to: number): void {
	const name = insertTextOf((completion as SuggestionCompletion).suggestion);
	view.dispatch({
		changes: { from, to, insert: `${name}()` },
		selection: { anchor: from + name.length + 1 },
		scrollIntoView: true,
		userEvent: 'input.complete',
		annotations: pickedCompletion.of(completion),
	});
}

/** The tokens next to the offset, without whitespace and comments. */
function tokensAround(tokens: readonly HighlightToken[], offset: number): { before?: HighlightToken; after?: HighlightToken } {
	let low = 0;
	let high = tokens.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (tokens[middle].end <= offset) low = middle + 1;
		else high = middle;
	}
	let before: HighlightToken | undefined;
	for (let index = low - 1; index >= 0 && before === undefined; index--) if (!triviaClasses.has(tokens[index].class)) before = tokens[index];
	let after: HighlightToken | undefined;
	for (let index = low; index < tokens.length && after === undefined; index++) if (!triviaClasses.has(tokens[index].class)) after = tokens[index];
	return { before, after };
}

/**
 * The quiet rule for an empty word: the grammar takes a relation or a session name and no column, there is no qualifier,
 * the token before the cursor is a keyword, no name follows the cursor, and the best entry of the list is a name.
 * A place that often takes a new name gets none: a CREATE statement, and a place where the grammar also takes IF
 * (IF EXISTS or IF NOT EXISTS of DDL) or TEMPORARY (SELECT INTO a new table).
 */
function isQuietNamePlace(state: EditorState, list: SuggestionList, offset: number): boolean {
	const syntax = list.syntax;
	if (syntax.qualifier.length > 0 || syntax.positions.includes('column') || syntax.keywords.includes('IF') || syntax.keywords.includes('TEMPORARY')) return false;
	if (!syntax.positions.some((position) => sessionPositions.has(position))) return false;
	const first = list.suggestions[0];
	if (first === undefined || first.kind === 'keyword') return false;
	const document = state.field(documentField).current();
	const statement = document.statementAt(offset);
	if (statement !== undefined && /^create\b/i.test(document.source.slice(statement.start, statement.start + 7))) return false;
	const { before, after } = tokensAround(document.highlight(), offset);
	return before?.class === 'keyword' && (after === undefined || !nameClasses.has(after.class));
}

/** True when the statement goes on after the offset: the next token is no `;` or `)`, and no empty line comes before it. */
function isFollowedByStatement(state: EditorState, offset: number): boolean {
	const document = state.field(documentField).current();
	const { after } = tokensAround(document.highlight(), offset);
	if (after === undefined) return false;
	const text = document.source.slice(offset, after.end);
	return !/[;)]$/.test(text) && !/\n[ \t\r]*\n/.test(text);
}

/** The snippet of a keyword in the case of the keyword. A statement that already goes on after the cursor gets none. */
function snippetOf(state: EditorState, suggestion: Suggestion, offset: number): string {
	const snippets = state.field(documentField).options.snippets ?? defaultSnippets;
	if (snippets === false || suggestion.kind !== 'keyword' || isFollowedByStatement(state, offset)) return '';
	const label = suggestion.label.toLowerCase();
	const keyword = label.split(' ', 1)[0];
	// The label can already hold the start of the snippet: INSERT INTO with the snippet ` into ` of `insert`.
	const whole = keyword + (snippets[keyword] ?? '');
	const snippet = whole.startsWith(label) ? whole.slice(label.length) : '';
	return suggestion.label === suggestion.label.toLowerCase() ? snippet.toLowerCase() : snippet.toUpperCase();
}

/** The end of the spaces and tabs at the offset. */
function spacesEnd(source: string, offset: number): number {
	let end = offset;
	while (source[end] === ' ' || source[end] === '\t') end++;
	return end;
}

/** The inline suggestion of an editor state, or null. The view also hides it without focus, or when `inlineSuggestions` is not installed. */
export function inlineSuggestionAt(state: EditorState): InlineSuggestion | null {
	const selection = state.selection;
	if (state.readOnly || selection.ranges.length > 1 || !selection.main.empty || state.field(inlineHiddenField, false) === true) return null;
	const value = state.field(documentField);
	// A slow parse waits for the next frame, and the inline suggestion waits with it.
	if (value.isStale) return null;
	const source = value.source;
	const offset = selection.main.head;
	if (isWordCharacter(source[offset])) return null;
	const list = value.suggestionsAt(offset);
	if (list.replace.end > offset) return null;
	const prefix = source.slice(list.replace.start, offset);
	const lowerPrefix = prefix.toLowerCase();
	let suggestion: Suggestion | undefined;
	if (prefix === '') {
		if (list.suggestions[0]?.kind === 'join' || isQuietNamePlace(state, list, offset)) suggestion = list.suggestions[0];
	} else {
		suggestion = list.suggestions.find((entry) => insertTextOf(entry).toLowerCase().startsWith(lowerPrefix));
	}
	if (suggestion === undefined) return null;
	const call = isCall(state, list, suggestion);
	const insert = insertTextOf(suggestion) + (call ? '()' : snippetOf(state, suggestion, offset));
	const text = insert.slice(prefix.length);
	if (text.trim() === '' || (call && text === '()')) return null;
	let to = offset;
	if (/\s$/.test(insert)) {
		to = spacesEnd(source, offset);
	} else if (prefix === '') {
		const end = spacesEnd(source, offset);
		if (end === source.length || ';,)\n'.includes(source[end])) to = end;
	}
	return { suggestion, text, from: list.replace.start, to, insert, cursor: insert.length - (call ? 1 : 0) };
}

/** The transaction that accepts an inline suggestion. */
export function acceptInlineSpec(inline: InlineSuggestion): TransactionSpec {
	return {
		changes: { from: inline.from, to: inline.to, insert: inline.insert },
		selection: { anchor: inline.from + inline.cursor },
		scrollIntoView: true,
		userEvent: 'input.complete',
	};
}

/** A completion option of this package carries the suggestion that it shows. */
export interface SuggestionCompletion extends Completion {
	readonly suggestion: Suggestion;
}

export function isSuggestionCompletion(completion: Completion): completion is SuggestionCompletion {
	return 'suggestion' in completion;
}

/** What Tab does. */
export type TabAction =
	| { readonly kind: 'inline'; readonly inline: InlineSuggestion }
	| { readonly kind: 'popup'; readonly completion: Completion }
	| { readonly kind: 'none' };

/**
 * When the popup has a selected entry, Tab accepts it. If that entry is the suggestion of the inline suggestion,
 * Tab accepts the inline suggestion, which adds the snippet. Without a popup, Tab accepts the inline suggestion.
 * Otherwise Tab does nothing here, and the next key binding gets it.
 */
export function tabActionOf(inline: InlineSuggestion | null, selected: Completion | null): TabAction {
	if (selected !== null) {
		const isSame = inline !== null && isSuggestionCompletion(selected) && selected.suggestion.kind === inline.suggestion.kind && selected.suggestion.label === inline.suggestion.label;
		return isSame ? { kind: 'inline', inline } : { kind: 'popup', completion: selected };
	}
	return inline !== null ? { kind: 'inline', inline } : { kind: 'none' };
}

/** The inline suggestion that the editor shows. It is null when Tab accepts another entry of the popup, so the gray text never differs from the result of Tab. */
export function shownInlineOf(inline: InlineSuggestion | null, selected: Completion | null): InlineSuggestion | null {
	return tabActionOf(inline, selected).kind === 'inline' ? inline : null;
}
