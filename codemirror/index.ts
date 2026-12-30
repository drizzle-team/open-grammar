import {
	acceptCompletion,
	autocompletion,
	type CompletionContext,
	type CompletionResult,
	type CompletionSource,
	hasNextSnippetField,
	insertCompletionText,
	nextSnippetField,
	selectedCompletion,
} from '@codemirror/autocomplete';
import { type Diagnostic, linter } from '@codemirror/lint';
import { EditorState, type Extension, Prec, type StateEffect } from '@codemirror/state';
import {
	type Command,
	Decoration,
	type DecorationSet,
	EditorView,
	keymap,
	ViewPlugin,
	type ViewUpdate,
	WidgetType,
} from '@codemirror/view';
import type { Suggestion, SuggestionKind } from '../shared/completion/index.ts';
import type { EditorDialect } from '../shared/document/sql-document.ts';
import type { ParseError } from '../shared/parser/types.ts';
import { cardOf } from './cards.ts';
import {
	acceptInlineSpec,
	applyCall,
	hideInlineEffect,
	inlineHiddenField,
	type InlineSuggestion,
	inlineSuggestionAt,
	isCall,
	shownInlineOf,
	type SuggestionCompletion,
	tabActionOf,
} from './inline.ts';
import { nameDiagnosticsOf, typedWordField, typingPausePlugin } from './names.ts';
import {
	diagnosticBox,
	dialectFacet,
	documentField,
	optionsFacet,
	positionText,
	quoteCharactersOf,
	reparseEffect,
	sqlDocumentOf,
	type SqlEditorOptions,
	suggestionsOf,
	textsOf,
	updateOptionsEffect,
} from './state.ts';

export type { EditorDialect } from '../shared/document/sql-document.ts';
export { cardOf, type CardRow, type SuggestionCard } from './cards.ts';
export {
	type InlineSuggestion,
	inlineSuggestionAt,
	shownInlineOf,
	type SuggestionCompletion,
	type TabAction,
	tabActionOf,
} from './inline.ts';
export {
	type NameDiagnostic,
	nameDiagnosticsOf,
	nameProblemClassName,
	replacementSpec,
	settleNameEffect,
	typingPauseMilliseconds,
} from './names.ts';
export {
	classesOf,
	defaultSnippets,
	defaultTexts,
	type DiagnosticPlace,
	type EditorTexts,
	sqlDocumentOf,
	type SqlEditorOptions,
	type SqlEditorTexts,
	tokenClassNames,
} from './state.ts';

export const inlineSuggestionClassName = 'cm-pg-inline-suggestion';

/** The extensions of one SQL editor. `extension` holds all of them. */
export interface SqlEditor {
	readonly extension: Extension;
	/** The marks with a class of `tokenClassNames` for each token. */
	readonly highlighting: Extension;
	/** The parse errors as lint diagnostics. */
	readonly diagnostics: Extension;
	/** The unknown and ambiguous names as lint warnings, with the closest name as an action. */
	readonly nameDiagnostics: Extension;
	/** `autocompletion()` with `completionSource` as the source of the language data. */
	readonly completion: Extension;
	/** The completion source, for an `autocompletion({ override: [...] })` call of the consumer. */
	readonly completionSource: CompletionSource;
	/** The gray text of the best suggestion after the cursor. */
	readonly inlineSuggestions: Extension;
	/** Tab accepts the popup entry or the inline suggestion, and Escape hides the inline suggestion. */
	readonly keymap: Extension;
}

/** Changes options of a live editor: `view.dispatch({ effects: updateEditorOptions({ schema }) })`. Options that the object does not name keep their value. */
export function updateEditorOptions(options: SqlEditorOptions): StateEffect<SqlEditorOptions> {
	return updateOptionsEffect.of(options);
}

/** The time of the last parse, and whether a slow parse waits for the next frame. */
export function parseStatusOf(state: EditorState): { readonly parseMilliseconds: number; readonly isStale: boolean } {
	const { parseMilliseconds, isStale } = state.field(documentField);
	return { parseMilliseconds, isStale };
}

// Parse of a slow text in the next frame

/** Runs a parse that waits for the next frame, and then calls the linters that wait for it. */
class ReparsePlugin {
	readonly view: EditorView;
	frame = 0;
	waiters: (() => void)[] = [];

	constructor(view: EditorView) {
		this.view = view;
	}

	update(update: ViewUpdate): void {
		if (!update.state.field(documentField).isStale || this.frame !== 0) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			this.view.dispatch({ effects: reparseEffect.of(null) });
			for (const resolve of this.waiters) resolve();
			this.waiters = [];
		});
	}

	destroy(): void {
		cancelAnimationFrame(this.frame);
	}
}

const reparsePlugin = ViewPlugin.fromClass(ReparsePlugin);

/**
 * The closing quotes of the dialect for `closeBrackets()` of `@codemirror/autocomplete`, and the comments for `toggleComment`
 * of `@codemirror/commands`, in front of the data of a language package.
 */
const dialectData: Extension = Prec.high(
	EditorState.languageData.of((state) => {
		const dialect = state.field(documentField).dialect;
		return [
			{
				closeBrackets: { brackets: [...new Set(['(', '[', '{', "'", '"', ...Object.keys(dialect.nameQuotes)])] },
				commentTokens: { line: dialect.lineComment, block: { open: '/*', close: '*/' } },
			},
		];
	}),
);

const core: Extension = [documentField, reparsePlugin, dialectData];

// Highlighting

/** With the highest precedence, its marks are the innermost, so they win over the colors of a language package. */
const highlighting: Extension = [
	core,
	Prec.highest(EditorView.decorations.from(documentField, (value) => value.decorations)),
];

// Diagnostics

/** The range to underline. An empty range, such as the end of the input, moves back to the last character before it. */
export function visibleRange(source: string, error: ParseError): { from: number; to: number } {
	let from = Math.min(error.start, source.length);
	let to = Math.min(error.end, source.length);
	if (from < to) return { from, to };
	while (from > 0 && /\s/.test(source[from - 1])) from--;
	to = from;
	if (from > 0) from--;
	else if (to < source.length) to++;
	return { from, to };
}

/** The diagnostics of the parse errors of an editor state. */
export function diagnosticsOf(state: EditorState): Diagnostic[] {
	const document = sqlDocumentOf(state);
	const source = document.source;
	const texts = textsOf(state.field(documentField).options);
	return document.errors.map((error) => {
		const position = positionText(texts, source, error.start, error.code, error.kind);
		const lines = [
			...(error.detail ? [`${texts.detail}: ${error.detail}`] : []),
			...(error.hint ? [`${texts.hint}: ${error.hint}`] : []),
		];
		return {
			...visibleRange(source, error),
			severity: 'error',
			message: position === null ? error.message : `${error.message} (${position})`,
			renderMessage: (view) => diagnosticBox(view, error.message, position, lines),
		};
	});
}

/** The diagnostics of the state, or of the state after a parse that waits for the next frame. */
function afterParse(
	view: EditorView,
	read: (state: EditorState) => Diagnostic[],
): Diagnostic[] | Promise<Diagnostic[]> {
	const plugin = view.plugin(reparsePlugin);
	if (plugin !== null && view.state.field(documentField).isStale) {
		return new Promise((resolve) => plugin.waiters.push(() => resolve(read(view.state))));
	}
	return read(view.state);
}

/** The layout of the tooltips. A theme of the consumer replaces it. */
const tooltipTheme = EditorView.baseTheme({
	'.cm-tooltip-lint': { maxWidth: '400px' },
	'.cm-tooltip-lint .cm-diagnostic': {
		display: 'block',
		border: 'none',
		whiteSpace: 'pre-wrap',
		fontSize: '0.75rem',
		lineHeight: '1rem',
	},
	'.cm-tooltip-lint .cm-diagnosticAction': {
		margin: '0.375rem 0.375rem 0 0',
		padding: '0 0.375rem',
		border: '1px solid color-mix(in srgb, currentColor 30%, transparent)',
		borderRadius: '0.25rem',
		backgroundColor: 'transparent',
		color: 'inherit',
	},
});

const diagnostics: Extension = [
	core,
	tooltipTheme,
	linter((view) => afterParse(view, diagnosticsOf), {
		delay: 0,
		needsRefresh: (update) =>
			update.startState.field(documentField).options.texts !== update.state.field(documentField).options.texts,
	}),
];

// Name problems

const nameDiagnostics: Extension = [
	core,
	tooltipTheme,
	typedWordField,
	typingPausePlugin,
	linter((view) => afterParse(view, nameDiagnosticsOf), {
		delay: 0,
		needsRefresh: (update) =>
			update.startState.field(typedWordField, false) !== update.state.field(typedWordField, false)
			|| update.startState.field(documentField).options !== update.state.field(documentField).options,
	}),
];

// Completion

/** The types that CodeMirror has icons for. */
const completionTypes: Readonly<Record<SuggestionKind, string>> = {
	keyword: 'keyword',
	schema: 'namespace',
	relation: 'variable',
	column: 'property',
	function: 'function',
	type: 'type',
	alias: 'variable',
	cte: 'variable',
	join: 'text',
	allColumns: 'variable',
	preparedStatement: 'constant',
	cursor: 'constant',
	savepoint: 'constant',
	channel: 'constant',
	variable: 'variable',
	label: 'constant',
};

/** The card of a suggestion as the options draw it, or null without one. */
function cardInfo(view: EditorView, suggestion: Suggestion, offset: number): Node | null {
	const card = cardOf(view.state, suggestion, offset);
	if (card === null) return null;
	const render = view.state.field(documentField).options.renderCard;
	return render !== undefined
		? render(card, view)
		: diagnosticBox(view, card.title, null, card.rows.map(({ label, value }) => `${label}: ${value}`));
}

/** True where a number or an expression goes that no entry helps with, or inside a word that the list does not continue. */
function staysClosed(context: CompletionContext, isEmptyWord: boolean): boolean {
	if (!isEmptyWord) return false;
	const { state, pos } = context;
	const before = state.sliceDoc(Math.max(0, pos - 20), pos);
	if (before.endsWith('.')) return false;
	return state.field(documentField).options.opensAfterSpace !== true || !/[\s,(]$/.test(before)
		|| /\b(limit|offset)\s+$/i.test(before);
}

/** The completion source. Without an explicit request, it opens the popup for a word, after a dot, for a join condition, and where `opensAfterSpace` says so. */
export function completionSource(context: CompletionContext): CompletionResult | null {
	const list = context.state.field(documentField).suggestionsAt(context.pos);
	const { replace, suggestions } = list;
	if (suggestions.length === 0) return null;
	if (!context.explicit && suggestions[0].kind !== 'join' && staysClosed(context, replace.start === replace.end)) {
		return null;
	}
	const prefix = list.syntax.prefix;
	const quotes = quoteCharactersOf(context.state);
	return {
		from: replace.start,
		to: Math.max(replace.end, context.pos),
		filter: false,
		// The typed letters in the label. A qualified label has them after its dot.
		getMatch: (completion) => {
			const label = completion.displayLabel ?? completion.label;
			const start = label.length - completion.label.length;
			return prefix !== '' && label.slice(start).toLowerCase().startsWith(prefix.toLowerCase())
				? [start, start + prefix.length]
				: [];
		},
		options: suggestions.map((suggestion): SuggestionCompletion => {
			const { label, kind, insertText } = suggestion;
			const isQualified = (kind === 'column' || kind === 'relation') && insertText !== undefined
				&& !quotes.has(insertText[0]) && insertText !== label;
			return {
				label,
				...(isQualified
					? { displayLabel: [...insertText].filter((character) => !quotes.has(character)).join('') }
					: {}),
				apply: isCall(context.state, list, suggestion) ? applyCall : (insertText ?? label),
				detail: suggestion.detail,
				// A view has another icon than a table.
				type: kind === 'relation' && suggestion.detail?.includes('view') ? 'class' : completionTypes[kind],
				info: (
					{ suggestion: current }: SuggestionCompletion,
				) => (context.view === undefined ? null : cardInfo(context.view, current, context.pos)),
				suggestion,
			} as SuggestionCompletion;
		}),
	};
}

const completion: Extension = [
	core,
	EditorState.languageData.of(() => [{ autocomplete: completionSource }]),
	autocompletion(),
];

// Inline suggestions

class InlineWidget extends WidgetType {
	readonly text: string;

	constructor(text: string) {
		super();
		this.text = text;
	}

	override eq(other: InlineWidget): boolean {
		return other.text === this.text;
	}

	override toDOM(view: EditorView): HTMLElement {
		const span = view.dom.ownerDocument.createElement('span');
		span.className = inlineSuggestionClassName;
		span.setAttribute('aria-hidden', 'true');
		span.textContent = this.text;
		return span;
	}

	override ignoreEvent(): boolean {
		return true;
	}
}

/** The inline suggestion that Tab can accept: none without focus. */
function availableInline(view: EditorView): InlineSuggestion | null {
	const isShown = view.hasFocus && !hasNextSnippetField(view.state) && !isVimCommandMode(view);
	return isShown && view.plugin(inlinePlugin) !== null ? inlineSuggestionAt(view.state) : null;
}

function inlineDecorations(view: EditorView): DecorationSet {
	const inline = shownInlineOf(view.hasFocus ? inlineSuggestionAt(view.state) : null, selectedCompletion(view.state));
	if (inline === null) return Decoration.none;
	const offset = view.state.selection.main.head;
	const widget = new InlineWidget(inline.text);
	// Spaces that accepting removes are covered by the gray text, so the line shows the result of the accept.
	const decoration = inline.to > offset
		? Decoration.replace({ widget }).range(offset, inline.to)
		: Decoration.widget({ widget, side: 1 }).range(offset);
	return Decoration.set([decoration]);
}

const inlinePlugin = ViewPlugin.define(
	(view) => ({
		decorations: inlineDecorations(view),
		update(update: ViewUpdate) {
			if (update.state !== update.startState || update.focusChanged) this.decorations = inlineDecorations(update.view);
		},
	}),
	{ decorations: (plugin) => plugin.decorations },
);

const inlineSuggestions: Extension = [
	core,
	inlineHiddenField,
	inlinePlugin,
	EditorView.baseTheme({ [`.${inlineSuggestionClassName}`]: { opacity: '0.5' } }),
];

// Keys

/** True in a mode of `@replit/codemirror-vim` in which keys are commands. The package is read from the view, where it keeps its state. */
function isVimCommandMode(view: EditorView): boolean {
	const vim = (view as { cm?: { state?: { vim?: { insertMode?: boolean } } } }).cm?.state?.vim;
	return vim !== undefined && vim.insertMode !== true;
}

const acceptWithTab: Command = (view) => {
	if (selectedCompletion(view.state) === null && hasNextSnippetField(view.state)) return nextSnippetField(view);
	const action = tabActionOf(availableInline(view), selectedCompletion(view.state));
	if (action.kind === 'inline') {
		view.dispatch(acceptInlineSpec(action.inline));
		return true;
	}
	if (action.kind === 'none') return false;
	if (acceptCompletion(view)) return true;
	// CodeMirror ignores an accept shortly after the popup opens. A fast Tab still accepts an entry of this package,
	// and it never reaches the next binding, which could move the focus or insert a tab.
	const apply = action.completion.apply;
	if ('suggestion' in action.completion && apply !== undefined) {
		const list = suggestionsOf(view.state);
		const to = Math.max(list.replace.end, view.state.selection.main.head);
		if (typeof apply === 'function') apply(view, action.completion, list.replace.start, to);
		else {view.dispatch({
				...insertCompletionText(view.state, apply, list.replace.start, to),
				userEvent: 'input.complete',
			});}
	}
	return true;
};

const hideInline: Command = (view) => {
	if (availableInline(view) !== null) view.dispatch({ effects: hideInlineEffect.of(null) });
	return false;
};

const keys: Extension = [
	core,
	inlineHiddenField,
	Prec.highest(
		keymap.of([
			{ key: 'Tab', run: acceptWithTab },
			{ key: 'Escape', run: hideInline },
		]),
	),
];

/**
 * The extensions that connect the documents of a dialect to a CodeMirror editor, for example `sqlEditor(sqliteEditorDialect, { schema })`.
 * Each editor state holds its own document.
 */
export function sqlEditor(dialect: EditorDialect, options: SqlEditorOptions = {}): SqlEditor {
	const optionsExtension = [dialectFacet.of(dialect), optionsFacet.of(options)];
	const withOptions = (extension: Extension): Extension => [optionsExtension, extension];
	return {
		extension: [optionsExtension, highlighting, diagnostics, nameDiagnostics, completion, inlineSuggestions, keys],
		highlighting: withOptions(highlighting),
		diagnostics: withOptions(diagnostics),
		nameDiagnostics: withOptions(nameDiagnostics),
		completion: withOptions(completion),
		completionSource,
		inlineSuggestions: withOptions(inlineSuggestions),
		keymap: withOptions(keys),
	};
}
