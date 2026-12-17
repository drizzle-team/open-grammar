import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Removes C comments and whitespace, so that a hash changes only when code changes.
 * String and character literals stay as they are, because a lex file can have "/*" inside a string, as `scan.l` of Postgres has.
 * A quote that does not close on the same line is a plain character, as in the lex patterns `'` and `[^"]`.
 */
export function normalizeSource(text: string): string {
	let result = '';
	let index = 0;
	const length = text.length;
	while (index < length) {
		const char = text[index];
		if (char === '/' && text[index + 1] === '*') {
			const close = text.indexOf('*/', index + 2);
			index = close < 0 ? length : close + 2;
			continue;
		}
		if (char === '/' && text[index + 1] === '/') {
			const newline = text.indexOf('\n', index);
			index = newline < 0 ? length : newline;
			continue;
		}
		if (char === '\\') {
			result += text.slice(index, index + 2);
			index += 2;
			continue;
		}
		if (char === '"' || char === "'") {
			const close = findLiteralEnd(text, index, char);
			if (close > 0) {
				result += text.slice(index, close + 1);
				index = close + 1;
				continue;
			}
		}
		if (char !== ' ' && char !== '\t' && char !== '\n' && char !== '\r' && char !== '\f' && char !== '\v') {
			result += char;
		}
		index++;
	}
	return result;
}

function findLiteralEnd(text: string, start: number, quote: string): number {
	for (let index = start + 1; index < text.length; index++) {
		const char = text[index];
		if (char === '\\') {
			index++;
		} else if (char === quote) {
			return index;
		} else if (char === '\n') {
			return -1;
		}
	}
	return -1;
}

export function upstreamHash(text: string): string {
	return createHash('sha256').update(normalizeSource(text)).digest('hex');
}

/** Reads a file of the upstream snapshot in `dir`, which each dialect names. */
export function readUpstreamFile(name: string, dir: URL): string {
	return readFileSync(new URL(name, dir), 'utf8');
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const [dir, ...names] = process.argv.slice(2);
	for (const name of names) {
		console.log(`${name} ${upstreamHash(readUpstreamFile(name, pathToFileURL(`${resolve(dir)}/`)))}`);
	}
}
