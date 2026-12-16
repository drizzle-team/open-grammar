import { acceptCompletion, autocompletion, insertCompletionText, selectedCompletion, type CompletionContext, type CompletionResult, type CompletionSource } from '@codemirror/autocomplete';
import { linter, type Diagnostic } from '@codemirror/lint';
import { EditorState, Prec, type Extension, type StateEffect } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type Command, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { ForeignKeyEnd, ParseError, Suggestion } from '../postgres/index.ts';
import { diagnosticBox, documentField, optionsFacet, positionText, reparseEffect, sqlDocumentOf, suggestionsOf, textsOf, updateOptionsEffect, type PostgresEditorOptions } from './document.ts';
import { acceptInlineSpec, hideInlineEffect, inlineHiddenField, inlineSuggestionAt, shownInlineOf, tabActionOf, type InlineSuggestion, type SuggestionCompletion } from './inline.ts';
import { nameDiagnosticsOf, typedWordField, typingPausePlugin } from './names.ts';

export { defaultSnippets, defaultTexts, sqlDocumentOf, tokenClassNames, type DiagnosticPlace, type PostgresEditorOptions, type PostgresEditorTexts } from './document.ts';
export { inlineSuggestionAt, shownInlineOf, tabActionOf, type InlineSuggestion, type SuggestionCompletion, type TabAction } from './inline.ts';
export { nameDiagnosticsOf, nameProblemClassName, replacementSpec, settleNameEffect, typingPauseMilliseconds, type NameDiagnostic } from './names.ts';

export const inlineSuggestionClassName = 'cm-pg-inline-suggestion';

/** The extensions of one Postgres editor. `extension` holds all of them. */
export interface PostgresEditor {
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

/** Changes options of a live editor: `view.dispatch({ effects: updatePostgresOptions({ schema }) })`. Options that the object does not name keep their value. */
export function updatePostgresOptions(options: PostgresEditorOptions): StateEffect<PostgresEditorOptions> {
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

const core: Extension = [documentField, reparsePlugin];

// Highlighting

const highlighting: Extension = [core, EditorView.decorations.from(documentField, (value) => value.decorations)];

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
		const lines = [...(error.detail ? [`${texts.detail}: ${error.detail}`] : []), ...(error.hint ? [`${texts.hint}: ${error.hint}`] : [])];
		return {
			...visibleRange(source, error),
			severity: 'error',
			message: position === null ? error.message : `${error.message} (${position})`,
			renderMessage: (view) => diagnosticBox(view, error.message, position, lines),
		};
	});
}

/** The diagnostics of the state, or of the state after a parse that waits for the next frame. */
function afterParse(view: EditorView, read: (state: EditorState) => Diagnostic[]): Diagnostic[] | Promise<Diagnostic[]> {
	const plugin = view.plugin(reparsePlugin);
	if (plugin !== null && view.state.field(documentField).isStale) return new Promise((resolve) => plugin.waiters.push(() => resolve(read(view.state))));
	return read(view.state);
}

const diagnostics: Extension = [
	core,
	linter((view) => afterParse(view, diagnosticsOf), {
		delay: 0,
		needsRefresh: (update) => update.startState.field(documentField).options.texts !== update.state.field(documentField).options.texts,
	}),
];

// Name problems

const nameDiagnostics: Extension = [
	core,
	typedWordField,
	typingPausePlugin,
	linter((view) => afterParse(view, nameDiagnosticsOf), {
		delay: 0,
		needsRefresh: (update) =>
			update.startState.field(typedWordField, false) !== update.state.field(typedWordField, false) || update.startState.field(documentField).options !== update.state.field(documentField).options,
	}),
];

// Completion

/** The lines of the card of a join condition: its title and the two ends of the foreign key. Null for any other suggestion. */
export function foreignKeyCardOf(state: EditorState, suggestion: Suggestion): readonly [title: string, from: string, references: string] | null {
	const key = suggestion.foreignKey;
	if (key === undefined) return null;
	const texts = textsOf(state.field(documentField).options);
	const end = ({ relation, alias, columns }: ForeignKeyEnd): string => `${relation.name}${alias !== undefined ? ` (${alias})` : ''}: ${columns.join(', ')}`;
	return [texts.foreignKeyTitle, `${texts.foreignKeyFrom} ${end(key.from)}`, `${texts.foreignKeyReferences} ${end(key.references)}`];
}

function foreignKeyBox({ state, view }: CompletionContext, suggestion: Suggestion): HTMLElement | null {
	const card = foreignKeyCardOf(state, suggestion);
	return card !== null && view !== undefined ? diagnosticBox(view, card[0], null, card.slice(1)) : null;
}

/** The completion source. Without an explicit request, it opens the popup only for a word, after a dot, or for a join condition. */
export function completionSource(context: CompletionContext): CompletionResult | null {
	const list = context.state.field(documentField).suggestionsAt(context.pos);
	const isAfterDot = context.state.sliceDoc(context.pos - 1, context.pos) === '.';
	if (!context.explicit && list.replace.start === list.replace.end && !isAfterDot && list.suggestions[0]?.kind !== 'join') return null;
	if (list.suggestions.length === 0) return null;
	return {
		from: list.replace.start,
		to: Math.max(list.replace.end, context.pos),
		filter: false,
		options: list.suggestions.map(
			(suggestion): SuggestionCompletion => ({
				...(suggestion.foreignKey !== undefined ? { info: () => foreignKeyBox(context, suggestion) } : {}),
				label: suggestion.label,
				apply: suggestion.insertText ?? suggestion.label,
				detail: suggestion.detail,
				type: suggestion.kind,
				suggestion,
			}),
		),
	};
}

const completion: Extension = [core, EditorState.languageData.of(() => [{ autocomplete: completionSource }]), autocompletion()];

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
	return view.hasFocus && view.plugin(inlinePlugin) !== null ? inlineSuggestionAt(view.state) : null;
}

function inlineDecorations(view: EditorView): DecorationSet {
	const inline = shownInlineOf(view.hasFocus ? inlineSuggestionAt(view.state) : null, selectedCompletion(view.state));
	if (inline === null) return Decoration.none;
	const offset = view.state.selection.main.head;
	const widget = new InlineWidget(inline.text);
	// Spaces that accepting removes are covered by the gray text, so the line shows the result of the accept.
	const decoration = inline.to > offset ? Decoration.replace({ widget }).range(offset, inline.to) : Decoration.widget({ widget, side: 1 }).range(offset);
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

const acceptWithTab: Command = (view) => {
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
	if ('suggestion' in action.completion && typeof apply === 'string') {
		const list = suggestionsOf(view.state);
		view.dispatch({ ...insertCompletionText(view.state, apply, list.replace.start, Math.max(list.replace.end, view.state.selection.main.head)), userEvent: 'input.complete' });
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

/** The extensions that connect a `SqlDocument` to a CodeMirror editor. Each editor state holds its own document. */
export function postgresEditor(options: PostgresEditorOptions = {}): PostgresEditor {
	const optionsExtension = optionsFacet.of(options);
	const withOptions = (extension: Extension): Extension => [optionsExtension, extension];
	return {
		extension: [optionsExtension, highlighting, diagnostics, nameDiagnostics, completion, inlineSuggestions, keys],
		highlighting: withOptions(highlighting),
		diagnostics: withOptions(diagnostics),
		nameDiagnostics: withOptions(nameDiagnostics),
		completion: withOptions(completion),
		completionSource,
		inlineSuggestions: withOptions(inlineSuggestions),
		keymap: keys,
	};
}
