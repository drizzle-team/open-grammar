import { keywords } from './generated/keywords.ts';

/** The token of each keyword of the grammar, by its text in upper case. */
export const keywordTokens: ReadonlyMap<string, string> = new Map(
	keywords.map((keyword) => [keyword.name.toUpperCase(), keyword.token]),
);
