import type { TextRange } from './node.ts';

/** A change of a text: the text from `start` to `end` becomes `text`. An edit with `start` equal to `end` inserts. */
export interface TextEdit extends TextRange {
	readonly text: string;
}

/**
 * Replaces the range of each edit with its text. The edits can come in any order, and the offsets are offsets of `source`.
 * Two insertions at one offset keep their order. Edits that overlap throw an error.
 *
 * @example
 * applyEdits('select a from t', [{ start: 14, end: 15, text: 'users' }, { start: 7, end: 8, text: 'id' }]); // 'select id from users'
 */
export function applyEdits(source: string, edits: readonly TextEdit[]): string {
	const sorted = [...edits].sort((left, right) => left.start - right.start || left.end - right.end);
	let result = '';
	let position = 0;
	for (const edit of sorted) {
		if (edit.start < 0 || edit.end < edit.start || edit.end > source.length) {
			throw new Error(
				`The edit from ${edit.start} to ${edit.end} is outside of the text of length ${source.length}. Give an edit with 0 <= start <= end <= ${source.length}.`,
			);
		}
		if (edit.start < position) {
			throw new Error(
				`The edit from ${edit.start} to ${edit.end} overlaps an edit that ends at ${position}. Merge the two edits into one edit.`,
			);
		}
		result += source.slice(position, edit.start) + edit.text;
		position = edit.end;
	}
	return result + source.slice(position);
}
