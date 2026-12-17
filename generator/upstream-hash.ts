import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const upstreamDir = new URL('../upstream/postgres/REL_19_0/', import.meta.url);
/** The SQLite version of the grammar, of the upstream files, of the test files and of the package that the tests compare with. */
export const sqliteVersion = '3.55.0';
export const sqliteUpstreamDir = new URL(`../upstream/sqlite/version-${sqliteVersion}/`, import.meta.url);
export const libsqlUpstreamDir = new URL('../upstream/libsql/bb96e508ea6b/', import.meta.url);

/**
 * Removes C comments and whitespace, so that a hash changes only when code changes.
 * String and character literals stay as they are, because `scan.l` has "/*" inside strings.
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

export function readUpstreamFile(name: string, dir: URL = upstreamDir): string {
	return readFileSync(new URL(name, dir), 'utf8');
}

if (import.meta.url === `file://${process.argv[1]}`) {
	for (const name of process.argv.slice(2)) {
		console.log(`${name} ${upstreamHash(readUpstreamFile(name))}`);
	}
}
