/** Helpers that scan C source text: strings, character literals and comments are skipped correctly. */

/** The index after the string or character literal that starts at `start` with `"` or `'`. */
export function skipQuoted(text: string, start: number): number {
	const quote = text[start];
	let index = start + 1;
	while (index < text.length && text[index] !== quote) {
		if (text[index] === '\\') {
			index++;
		} else if (text[index] === '\n') {
			throw new Error(`A C literal that starts at offset ${start} has no closing quote on its line.`);
		}
		index++;
	}
	return index + 1;
}

/** The index after the comment that starts at `start`, or `start` if no comment starts there. */
export function skipComment(text: string, start: number): number {
	if (text[start] !== '/') {
		return start;
	}
	if (text[start + 1] === '*') {
		const end = text.indexOf('*/', start + 2);
		if (end < 0) {
			throw new Error(`A C comment that starts at offset ${start} is not closed.`);
		}
		return end + 2;
	}
	if (text[start + 1] === '/') {
		const end = text.indexOf('\n', start);
		return end < 0 ? text.length : end;
	}
	return start;
}

/** The index after the `}` that closes the `{` at `start`. */
export function skipBraces(text: string, start: number): number {
	let depth = 0;
	let index = start;
	while (index < text.length) {
		const character = text[index];
		if (character === '"' || character === "'") {
			index = skipQuoted(text, index);
			continue;
		}
		const afterComment = skipComment(text, index);
		if (afterComment !== index) {
			index = afterComment;
			continue;
		}
		if (character === '{') {
			depth++;
		} else if (character === '}') {
			depth--;
			if (depth === 0) {
				return index + 1;
			}
		}
		index++;
	}
	throw new Error(`The C block that starts at offset ${start} is not closed.`);
}

interface CPiece {
	readonly kind: 'code' | 'literal' | 'comment';
	readonly text: string;
}

function splitPieces(text: string): CPiece[] {
	const pieces: CPiece[] = [];
	let codeStart = 0;
	let index = 0;
	const flushCode = (end: number): void => {
		if (end > codeStart) {
			pieces.push({ kind: 'code', text: text.slice(codeStart, end) });
		}
	};
	while (index < text.length) {
		const character = text[index];
		if (character === '"' || character === "'") {
			flushCode(index);
			const end = skipQuoted(text, index);
			pieces.push({ kind: 'literal', text: text.slice(index, end) });
			index = codeStart = end;
			continue;
		}
		const afterComment = skipComment(text, index);
		if (afterComment !== index) {
			flushCode(index);
			pieces.push({ kind: 'comment', text: text.slice(index, afterComment) });
			index = codeStart = afterComment;
			continue;
		}
		index++;
	}
	flushCode(text.length);
	return pieces;
}

/** The names of all functions or macros that the code calls: an identifier followed by `(`, outside of literals and comments. */
export function findCalls(text: string): Set<string> {
	const code = splitPieces(text)
		.map((piece) => (piece.kind === 'code' ? piece.text : ' '))
		.join('');
	const calls = new Set<string>();
	for (const match of code.matchAll(/(?<![A-Za-z0-9_$.]|->)([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
		calls.add(match[1]);
	}
	return calls;
}

export interface CFunction {
	readonly name: string;
	/** The header and the body of the definition. */
	readonly text: string;
	/** The line of the header, counted from 1 in the text that was split. */
	readonly line: number;
}

/** The function definitions at the top level of a C source text. */
export function splitFunctions(text: string): CFunction[] {
	const functions: CFunction[] = [];
	let headerStart = 0;
	let index = 0;
	const lineOf = (offset: number): number => text.slice(0, offset).split('\n').length;
	while (index < text.length) {
		const character = text[index];
		if (character === '#' && /(^|\n)[ \t]*$/.test(text.slice(Math.max(0, index - 200), index))) {
			while (index < text.length && text[index] !== '\n') {
				index = text[index] === '\\' ? index + 2 : index + 1;
			}
			headerStart = index;
			continue;
		}
		if (character === '"' || character === "'") {
			index = skipQuoted(text, index);
			continue;
		}
		const afterComment = skipComment(text, index);
		if (afterComment !== index) {
			index = afterComment;
			continue;
		}
		if (character === ';') {
			headerStart = index + 1;
		} else if (character === '{') {
			const end = skipBraces(text, index);
			const header = splitPieces(text.slice(headerStart, index))
				.filter((piece) => piece.kind !== 'comment')
				.map((piece) => piece.text)
				.join('');
			const match = /([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(header);
			if (match && !header.includes('=')) {
				let offset = headerStart;
				for (;;) {
					while (/\s/.test(text[offset])) {
						offset++;
					}
					const afterLeadingComment = skipComment(text, offset);
					if (afterLeadingComment === offset) {
						break;
					}
					offset = afterLeadingComment;
				}
				functions.push({ name: match[1], text: text.slice(offset, end), line: lineOf(offset) });
			}
			index = headerStart = end;
			continue;
		}
		index++;
	}
	return functions;
}
