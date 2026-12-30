// A headless editor over the real extensions. It keeps a real EditorState and changes it with transactions.
// The key handling of the view needs a DOM, so the simulator calls the same pure functions as the view
// (inlineSuggestionAt, tabActionOf, acceptInlineSpec, completionSource) and models the popup:
// it opens on typing when the completion source gives a result, or by `open()`, and its first entry is selected.

import { type Completion, CompletionContext, insertCompletionText } from '@codemirror/autocomplete';
import { history, undo } from '@codemirror/commands';
import type { Diagnostic } from '@codemirror/lint';
import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import {
	completionSource,
	diagnosticsOf,
	inlineSuggestionAt,
	nameDiagnosticsOf,
	parseStatusOf,
	replacementSpec,
	settleNameEffect,
	shownInlineOf,
	sqlDocumentOf,
	sqlEditor,
	type SqlEditorOptions,
	type SuggestionCompletion,
	tabActionOf,
} from '../../codemirror/index.ts';
import { acceptInlineSpec, hideInlineEffect, insertTextOf } from '../../codemirror/inline.ts';
import { reparseEffect } from '../../codemirror/state.ts';
import {
	type EditorDialect,
	postgresEditorDialect,
	type SchemaDescription,
} from '../../dialects/postgres/src/index.ts';
import type { SqlDocument } from '../../shared/document/sql-document.ts';

export const CURSOR = '▏';

export interface ErrorRange {
	readonly from: number;
	readonly to: number;
	readonly message: string;
}

export interface Warning {
	/** The underlined text. */
	readonly text: string;
	readonly message: string;
	readonly hint?: string;
	/** The names of the actions. */
	readonly actions: readonly string[];
}

/** An element of the tooltip, with the text of its children. */
interface FakeElement {
	textContent: string;
	readonly children: FakeElement[];
	append(...children: FakeElement[]): void;
}

/** The lines of a tooltip. The tooltip needs only `createElement`, `textContent` and `append`, so a small fake of the DOM renders it. */
function tooltipLines(diagnostic: Diagnostic): string[] {
	const ownerDocument = {
		createElement: (): FakeElement => {
			const children: FakeElement[] = [];
			return { textContent: '', children, append: (...added: FakeElement[]) => children.push(...added) };
		},
	};
	const box = diagnostic.renderMessage?.({ dom: { ownerDocument } } as unknown as EditorView) as unknown as FakeElement;
	return box.children.map((child) => child.textContent);
}

export class Editor {
	state: EditorState;
	/** The popup entries, or undefined when the popup is closed. */
	#popup: readonly Completion[] | undefined;
	#isPopupExplicit = false;

	constructor(initial: string, options: SqlEditorOptions, dialect: EditorDialect) {
		const cursor = initial.indexOf(CURSOR);
		const doc = initial.replace(CURSOR, '');
		this.state = EditorState.create({
			doc,
			selection: EditorSelection.cursor(cursor < 0 ? doc.length : cursor),
			extensions: [sqlEditor(dialect, options).extension, history()],
		});
		this.#settle();
	}

	get offset(): number {
		return this.state.selection.main.head;
	}

	get document(): SqlDocument {
		return sqlDocumentOf(this.state);
	}

	#dispatch(spec: TransactionSpec): void {
		this.state = this.state.update(spec).state;
		this.#settle();
	}

	/** A slow parse waits for the next frame in the view. Here the frame comes at once. */
	#settle(): void {
		if (parseStatusOf(this.state).isStale) this.state = this.state.update({ effects: reparseEffect.of(null) }).state;
	}

	#query(isExplicit: boolean): readonly Completion[] | undefined {
		return completionSource(new CompletionContext(this.state, this.offset, isExplicit))?.options;
	}

	/** After typing or deleting, an open popup asks again, and a closed one opens when the source gives a result. */
	#refreshPopup(): void {
		this.#popup = this.#query(this.#isPopupExplicit && this.#popup !== undefined);
		if (this.#popup === undefined) this.#isPopupExplicit = false;
	}

	#closePopup(): void {
		this.#popup = undefined;
		this.#isPopupExplicit = false;
	}

	text(): string {
		const source = this.state.doc.toString();
		return source.slice(0, this.offset) + CURSOR + source.slice(this.offset);
	}

	/** The gray text after the cursor, or ''. */
	inline(): string {
		return shownInlineOf(inlineSuggestionAt(this.state), this.#popup?.[0] ?? null)?.text ?? '';
	}

	/** The labels of the popup, or [] when it is closed. */
	options(): string[] {
		return (this.#popup ?? []).map((completion) => completion.label);
	}

	isPopupOpen(): boolean {
		return this.#popup !== undefined;
	}

	errors(): ErrorRange[] {
		return diagnosticsOf(this.state).map(({ from, to, message }) => ({ from, to, message }));
	}

	/** The name warnings that the editor underlines now. */
	warnings(): Warning[] {
		return nameDiagnosticsOf(this.state).map(({ from, to, problem, actions }) => ({
			text: this.state.sliceDoc(from, to),
			message: problem.message,
			...(problem.hint !== undefined ? { hint: problem.hint } : {}),
			actions: (actions ?? []).map((action) => action.name),
		}));
	}

	/** The plain message and the tooltip lines of each parse error and name warning, with the names of the actions. */
	tooltips(): { readonly message: string; readonly lines: readonly string[]; readonly actions: readonly string[] }[] {
		return [...diagnosticsOf(this.state), ...nameDiagnosticsOf(this.state)].map((diagnostic) => ({
			message: diagnostic.message,
			lines: tooltipLines(diagnostic),
			actions: (diagnostic.actions ?? []).map((action) => action.name),
		}));
	}

	/** The pause after typing: the view sends the same effect after `typingPauseMilliseconds`. */
	pause(): this {
		this.#dispatch({ effects: settleNameEffect.of(null) });
		return this;
	}

	/** Runs an action of a warning, as a click in the tooltip does. */
	applyWarning(warning: number, action = 0): this {
		const diagnostic = nameDiagnosticsOf(this.state)[warning];
		this.#dispatch(replacementSpec(diagnostic.from, diagnostic.problem, diagnostic.problem.replacements[action]));
		this.#closePopup();
		return this;
	}

	type(text: string): this {
		for (const character of text) {
			const offset = this.offset;
			this.#dispatch({
				changes: { from: offset, to: this.state.selection.main.to, insert: character },
				selection: { anchor: offset + character.length },
				userEvent: 'input.type',
			});
			this.#refreshPopup();
		}
		return this;
	}

	/** Tab as the keymap of the package runs it. Returns false when Tab goes on to the next key binding. */
	pressTab(): boolean {
		const action = tabActionOf(inlineSuggestionAt(this.state), this.#popup?.[0] ?? null);
		if (action.kind === 'none') return false;
		if (action.kind === 'inline') {
			this.#dispatch(acceptInlineSpec(action.inline));
		} else {
			const list = this.document.suggest(this.offset);
			this.#dispatch({
				...insertCompletionText(
					this.state,
					insertTextOf((action.completion as SuggestionCompletion).suggestion),
					list.replace.start,
					Math.max(list.replace.end, this.offset),
				),
				userEvent: 'input.complete',
			});
		}
		this.#closePopup();
		return true;
	}

	tab(): this {
		this.pressTab();
		return this;
	}

	escape(): this {
		if (inlineSuggestionAt(this.state) !== null) this.#dispatch({ effects: hideInlineEffect.of(null) });
		this.#closePopup();
		return this;
	}

	backspace(): this {
		const { from, to } = this.state.selection.main;
		if (from === to && from === 0) return this;
		this.#dispatch({ changes: { from: from === to ? from - 1 : from, to }, userEvent: 'delete.backward' });
		if (this.#popup !== undefined) this.#refreshPopup();
		return this;
	}

	delete(): this {
		const { from, to } = this.state.selection.main;
		if (from === to && to === this.state.doc.length) return this;
		this.#dispatch({ changes: { from, to: from === to ? to + 1 : to }, userEvent: 'delete.forward' });
		if (this.#popup !== undefined) this.#refreshPopup();
		return this;
	}

	moveTo(offset: number): this {
		this.#dispatch({
			selection: { anchor: Math.max(0, Math.min(offset, this.state.doc.length)) },
			userEvent: 'select',
		});
		this.#closePopup();
		return this;
	}

	left(): this {
		return this.moveTo(this.offset - 1);
	}

	right(): this {
		return this.moveTo(this.offset + 1);
	}

	select(from: number, to: number): this {
		this.#dispatch({ selection: { anchor: from, head: to }, userEvent: 'select' });
		this.#closePopup();
		return this;
	}

	/** Opens the popup as an explicit request does, for example Alt+Escape. */
	open(): this {
		this.#isPopupExplicit = true;
		this.#popup = this.#query(true);
		return this;
	}

	undo(): this {
		undo({ state: this.state, dispatch: (transaction) => (this.state = transaction.state) });
		this.#settle();
		this.#closePopup();
		return this;
	}

	setOptions(spec: TransactionSpec): this {
		this.#dispatch(spec);
		return this;
	}
}

/** A headless editor of a dialect, Postgres by default. `▏` in the text marks the cursor, and the end of the text is the default. */
export function editor(
	initial: string,
	options: SqlEditorOptions = {},
	dialect: EditorDialect = postgresEditorDialect,
): Editor {
	return new Editor(initial, options, dialect);
}

/** A small database for the tests. */
export const schema = {
	schemas: [
		{
			name: 'public',
			relations: [
				{
					name: 'users',
					kind: 'table',
					columns: [{ name: 'id', type: 'integer' }, { name: 'name', type: 'text' }, { name: 'email', type: 'text' }, {
						name: 'created_at',
						type: 'timestamptz',
					}],
				},
				{
					name: 'orders',
					kind: 'table',
					columns: [{ name: 'id', type: 'integer' }, { name: 'user_id', type: 'integer' }, {
						name: 'status',
						type: 'text',
					}, { name: 'total', type: 'numeric' }],
				},
				{
					name: 'Order Items',
					kind: 'table',
					columns: [{ name: 'order_id', type: 'integer' }, { name: 'Unit Price', type: 'numeric' }],
				},
			],
			functions: [{ name: 'order_count', signature: '(customer integer) returns bigint' }],
			types: ['order_status'],
		},
	],
} as const satisfies SchemaDescription;
