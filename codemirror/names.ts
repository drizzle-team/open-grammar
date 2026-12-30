import type { Diagnostic } from '@codemirror/lint';
import { type EditorState, StateEffect, StateField, type TransactionSpec } from '@codemirror/state';
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { TextRange } from '../shared/ast/node.ts';
import type { NameProblem, NameReplacement } from '../shared/problems/name-problems.ts';
import { diagnosticBox, documentField, isWordCharacter, positionText, sqlDocumentOf, textsOf } from './state.ts';

/** The class of the underline of a name problem, next to the class `cm-lintRange-warning` of the lint package. */
export const nameProblemClassName = 'cm-pg-name-problem';

/** How long the word at the cursor stays without a mark after the last key press. */
export const typingPauseMilliseconds = 600;

/** Ends the wait for the word at the cursor, as the pause after typing does. */
export const settleNameEffect = StateEffect.define<null>();

/** The word that touches the cursor, or null when the cursor touches none or the selection is not empty. */
function wordAtCursor(state: EditorState): TextRange | null {
	const selection = state.selection.main;
	if (!selection.empty) return null;
	const line = state.doc.lineAt(selection.head);
	const text = line.text;
	let start = selection.head - line.from;
	let end = start;
	while (start > 0 && isWordCharacter(state, text[start - 1])) start--;
	while (end < text.length && isWordCharacter(state, text[end])) end++;
	return start === end ? null : { start: line.from + start, end: line.from + end };
}

function touches(range: TextRange, offset: number): boolean {
	return range.start <= offset && offset <= range.end;
}

/**
 * The word that a person is typing. Typing or deleting at the cursor sets it. It ends when the cursor leaves the word,
 * or with `settleNameEffect`, which the view sends after a pause.
 */
export const typedWordField = StateField.define<TextRange | null>({
	create: () => null,
	update(value, transaction) {
		if (transaction.effects.some((effect) => effect.is(settleNameEffect))) return null;
		if (transaction.docChanged && (transaction.isUserEvent('input.type') || transaction.isUserEvent('delete'))) {
			return wordAtCursor(transaction.state);
		}
		if (value === null) return null;
		const mapped = {
			start: transaction.changes.mapPos(value.start, -1),
			end: transaction.changes.mapPos(value.end, 1),
		};
		const head = transaction.state.selection.main;
		if (!head.empty || !touches(mapped, head.head)) return null;
		return mapped.start === value.start && mapped.end === value.end ? value : mapped;
	},
});

/** The change that puts a replacement in place, for a diagnostic that starts at `from` now. */
export function replacementSpec(from: number, problem: NameProblem, replacement: NameReplacement): TransactionSpec {
	const start = from + replacement.start - problem.start;
	return {
		changes: { from: start, to: start + replacement.end - replacement.start, insert: replacement.text },
		userEvent: 'input.replace',
	};
}

/** A diagnostic with the problem that it shows. */
export interface NameDiagnostic extends Diagnostic {
	readonly problem: NameProblem;
}

/** The name problems of an editor state as lint warnings, without the word that the person is typing. */
export function nameDiagnosticsOf(state: EditorState): NameDiagnostic[] {
	const document = sqlDocumentOf(state);
	const source = document.source;
	const typed = state.field(typedWordField, false) ?? null;
	const { options, dialect } = state.field(documentField);
	const texts = textsOf(options);
	const diagnostics: NameDiagnostic[] = [];
	for (const problem of document.nameProblems()) {
		if (typed !== null && problem.start <= typed.end && problem.end >= typed.start) continue;
		const position = positionText(texts, source, problem.start, problem.code, 'name');
		// The hint of an unknown relation is the one hint that the texts can replace.
		const closest = problem.replacements.length === 1 ? problem.replacements[0].label : undefined;
		const isRelationHint = closest !== undefined && problem.hint !== undefined
			&& problem.hint === dialect.relationHint(closest);
		const hint = isRelationHint && texts.relationHint !== undefined ? texts.relationHint(closest) : problem.hint;
		diagnostics.push({
			from: problem.start,
			to: problem.end,
			severity: 'warning',
			markClass: nameProblemClassName,
			message: position === null ? problem.message : `${problem.message} (${position})`,
			problem,
			renderMessage: (view) =>
				diagnosticBox(view, problem.message, position, hint !== undefined ? [`${texts.hint}: ${hint}`] : []),
			actions: problem.replacements.map((replacement) => ({
				name: texts.replacement(replacement.label),
				apply: (view: EditorView, from: number) => view.dispatch(replacementSpec(from, problem, replacement)),
			})),
		});
	}
	return diagnostics;
}

/** Sends `settleNameEffect` when the person stops typing for a moment. */
export const typingPausePlugin = ViewPlugin.fromClass(
	class {
		readonly view: EditorView;
		timer: ReturnType<typeof setTimeout> | undefined;

		constructor(view: EditorView) {
			this.view = view;
		}

		update(update: ViewUpdate): void {
			const typed = update.state.field(typedWordField);
			if (typed === null) {
				clearTimeout(this.timer);
				this.timer = undefined;
				return;
			}
			if (!update.docChanged && this.timer !== undefined) return;
			clearTimeout(this.timer);
			this.timer = setTimeout(() => {
				this.timer = undefined;
				this.view.dispatch({ effects: settleNameEffect.of(null) });
			}, typingPauseMilliseconds);
		}

		destroy(): void {
			clearTimeout(this.timer);
		}
	},
);
