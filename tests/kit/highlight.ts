import assert from 'node:assert/strict';
import type { HighlightToken } from '../../shared/highlight.ts';
import type { DialectKit, KitText } from './dialect.ts';

/** Each highlighted token other than whitespace as its text and its class. */
export function highlightClasses(source: string, tokens: readonly HighlightToken[]): [string, string][] {
	return tokens.filter((token) => token.class !== 'whitespace').map((
		token,
	) => [source.slice(token.start, token.end), token.class]);
}

/** The class of the highlighted token that starts at the first place of `word` from `from` on. */
export function highlightClassOf(
	source: string,
	tokens: readonly HighlightToken[],
	word: string,
	from = 0,
): string | undefined {
	const start = source.indexOf(word, from);
	return tokens.find((token) => token.start === start)?.class;
}

/** The first gap or overlap of the highlighted tokens, or the first empty token, or null when they cover the text in order. */
function coverProblem(source: string, tokens: readonly HighlightToken[]): string | null {
	let offset = 0;
	for (const token of tokens) {
		if (token.start !== offset) return `a gap or an overlap at ${offset}`;
		if (token.end <= token.start) return `an empty token at ${offset}`;
		offset = token.end;
	}
	return offset === source.length ? null : `the tokens end at ${offset} of ${source.length}`;
}

/** Fails when the highlighted tokens do not cover the text in order, each with at least one character. */
export function assertHighlightCovers(source: string, tokens: readonly HighlightToken[]): void {
	assert.equal(coverProblem(source, tokens), null, source);
}

/** Fails when the highlighting of a text of the corpus does not cover it in order. The texts that the parser rejects count too. */
export function assertHighlightCoversCorpus<Options extends object>(
	kit: DialectKit<Options>,
	texts: readonly KitText<Options>[],
): void {
	const problems: string[] = [];
	for (const { sql, options } of texts) {
		const problem = coverProblem(sql, kit.createDocument(sql, options).highlight());
		if (problem !== null) problems.push(`${problem}: ${sql}`);
	}
	assert.deepEqual(problems.slice(0, 20), []);
}
