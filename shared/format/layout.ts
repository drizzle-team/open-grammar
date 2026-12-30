/**
 * The layout tree of the formatter and its printer. A group is printed on one line when it fits into the line width.
 * Otherwise its own lines become line breaks, and each group inside it is tried again.
 */
export type Layout = string | LineLayout | PartsLayout | CommentLayout | ExactLayout;

interface LineLayout {
	readonly type: 'line';
	/** What the line prints when its group fits: a space or nothing. */
	readonly flat: string;
	readonly isForced: boolean;
}

interface PartsLayout {
	readonly type: 'parts' | 'indent' | 'group';
	readonly parts: readonly Layout[];
	/** True when a forced line break is inside, so the group cannot be on one line. */
	readonly isForced: boolean;
}

interface CommentLayout {
	readonly type: 'comment';
	readonly text: string;
	/** `lineEnd`: ends its line, and only a comma or a semicolon goes before it. `ownLine`: stands on a line of its own. */
	readonly place: 'lineEnd' | 'ownLine';
	readonly isForced: true;
}

/** A text that keeps the white space at its end, such as the inline data of a ClickHouse INSERT. */
interface ExactLayout {
	readonly type: 'exact';
	readonly text: string;
	readonly isForced: false;
}

export const line: Layout = { type: 'line', flat: ' ', isForced: false };
export const softLine: Layout = { type: 'line', flat: '', isForced: false };
export const hardLine: Layout = { type: 'line', flat: ' ', isForced: true };

function partsOf(type: PartsLayout['type'], parts: readonly Layout[]): Layout {
	return { type, parts, isForced: parts.some((part) => typeof part !== 'string' && part.isForced) };
}

export function concat(parts: readonly Layout[]): Layout {
	return partsOf('parts', parts);
}

export function indent(...parts: readonly Layout[]): Layout {
	return partsOf('indent', parts);
}

export function group(...parts: readonly Layout[]): Layout {
	return partsOf('group', parts);
}

export function comment(text: string, place: CommentLayout['place']): Layout {
	return { type: 'comment', text, place, isForced: true };
}

export function exactText(text: string): Layout {
	return { type: 'exact', text, isForced: false };
}

/** The items with the separator between them. */
export function join(items: readonly Layout[], ...separator: readonly Layout[]): Layout {
	return concat(items.flatMap((item, index) => (index === 0 ? [item] : [...separator, item])));
}

interface Frame {
	readonly layout: Layout;
	readonly depth: number;
	readonly isFlat: boolean;
}

/** True when the layout and what follows it up to the next possible line break fit into the width. */
function fits(layout: Layout, rest: readonly Frame[], width: number): boolean {
	let remaining = width;
	let restIndex = rest.length;
	const pending: { layout: Layout; isFlat: boolean }[] = [{ layout, isFlat: true }];
	while (remaining >= 0) {
		const next = pending.pop() ?? rest[--restIndex];
		if (next === undefined) return true;
		const current = next.layout;
		if (typeof current === 'string' || current.type === 'exact') {
			const text = typeof current === 'string' ? current : current.text;
			const lineBreak = text.indexOf('\n');
			if (lineBreak >= 0) return lineBreak <= remaining;
			remaining -= text.length;
		} else if (current.type === 'line') {
			if (!next.isFlat || current.isForced) return true;
			remaining -= current.flat.length;
		} else if (current.type === 'comment') {
			return true;
		} else {
			// A group that follows can still break, so its first line is a possible line break.
			for (let index = current.parts.length - 1; index >= 0; index--) {
				pending.push({ layout: current.parts[index], isFlat: next.isFlat });
			}
		}
	}
	return false;
}

export function print(root: Layout, width: number, indentText: string): string {
	const indentWidth = indentText.replaceAll('\t', '    ').length;
	let output = '';
	/** The text of the current line, without its indentation. */
	let current = '';
	let depth = 0;
	/** The comments that wait for the end of the current line. */
	let lineEnd: string[] = [];
	let needsLineBreak = false;
	/** The length of the current line when it ends with an exact text, or -1. */
	let exactEnd = -1;

	const endLine = (): void => {
		const text = [current.length === exactEnd ? current : current.trimEnd(), ...lineEnd].filter((part) => part !== '')
			.join(' ');
		output += text === '' ? '' : indentText.repeat(depth) + text;
		current = '';
		lineEnd = [];
	};
	const breakLine = (nextDepth: number): void => {
		const isEmpty = current.trim() === '' && lineEnd.length === 0;
		if (!isEmpty) {
			endLine();
			output += '\n';
		}
		depth = nextDepth;
		current = '';
		needsLineBreak = false;
		exactEnd = -1;
	};

	const pending: Frame[] = [{ layout: root, depth: 0, isFlat: false }];
	while (pending.length > 0) {
		const { layout, depth: frameDepth, isFlat } = pending.pop() as Frame;
		if (typeof layout === 'string' || layout.type === 'exact') {
			const text = typeof layout === 'string' ? layout : layout.text;
			if (needsLineBreak) {
				if (text.trim() === '') continue;
				if (lineEnd.length > 0 && (text === ',' || text === ';')) {
					current = current.trimEnd() + text;
					continue;
				}
				breakLine(frameDepth);
			}
			current += current === '' ? text.trimStart() : text;
			if (text !== '') exactEnd = typeof layout === 'string' ? -1 : current.length;
		} else if (layout.type === 'line') {
			if (isFlat && !layout.isForced) {
				if (!needsLineBreak) current += layout.flat;
			} else {
				breakLine(frameDepth);
			}
		} else if (layout.type === 'comment') {
			// Two line comments on one line would become one comment.
			if (layout.place === 'ownLine' || needsLineBreak) {
				breakLine(frameDepth);
				current = layout.text;
				exactEnd = current.length;
			} else {
				lineEnd.push(layout.text);
			}
			needsLineBreak = true;
		} else {
			const nextDepth = layout.type === 'indent' ? frameDepth + 1 : frameDepth;
			let isNextFlat = isFlat;
			if (layout.type === 'group' && !isFlat) {
				const lineStart = current.lastIndexOf('\n') + 1;
				const used = current.length - lineStart + (lineStart === 0 ? depth * indentWidth : 0);
				isNextFlat = !layout.isForced && fits(layout, pending, width - used);
			}
			for (let index = layout.parts.length - 1; index >= 0; index--) {
				pending.push({ layout: layout.parts[index], depth: nextDepth, isFlat: isNextFlat });
			}
		}
	}
	endLine();
	return output;
}
