import type { KeywordDeclaration } from './grammar-reader.ts';

/** The keyword module of a grammar: the keyword type with the categories of the grammar, and the keyword list. */
export function renderKeywordsModule(
	entries: readonly KeywordDeclaration[],
	categories: readonly string[],
	header: string,
): string {
	const lines = entries.map((entry) =>
		`\t{ name: '${entry.name}', token: '${entry.token}', category: '${entry.category}', isBareLabel: ${entry.isBareLabel} },`
	);
	return `${header}

export type KeywordCategory = ${categories.map((category) => `'${category}'`).join(' | ')};

export interface Keyword {
	/** The keyword in lower case, as the lexer matches it. */
	readonly name: string;
	/** The token name in the tables. */
	readonly token: string;
	readonly category: KeywordCategory;
	/** True when the keyword can be a column label without AS. */
	readonly isBareLabel: boolean;
}

export const keywords: readonly Keyword[] = [
${lines.join('\n')}
];
`;
}
