import type { KeywordCategory, KeywordDeclaration } from './grammar-reader.ts';

/** The gram.y rule that lists the keywords of each category, and the rule of the keywords that can be a bare column label. */
export const keywordCategoryRules: Readonly<Record<KeywordCategory, string>> = {
	unreserved: 'unreserved_keyword',
	column_name: 'col_name_keyword',
	type_function_name: 'type_func_name_keyword',
	reserved: 'reserved_keyword',
};
export const bareLabelRule = 'bare_label_keyword';

function renderKeywordLines(entries: readonly KeywordDeclaration[]): string[] {
	return entries.map((entry) => `\t{ name: '${entry.name}', token: '${entry.token}', category: '${entry.category}', isBareLabel: ${entry.isBareLabel} },`);
}

/** The keyword module of a derived dialect. Its type comes from the module of the Postgres keywords. */
export function renderDerivedKeywordsModule(entries: readonly KeywordDeclaration[], header: string, keywordsModule: string): string {
	return [header, `import type { Keyword } from '${keywordsModule}';`, '', 'export const keywords: readonly Keyword[] = [', ...renderKeywordLines(entries), '];', ''].join('\n');
}

/** The keyword module of the Postgres dialect, which also defines the keyword type. */
export function renderKeywordsModule(entries: readonly KeywordDeclaration[], header: string): string {
	const lines = renderKeywordLines(entries);
	return `${header}

export type KeywordCategory = 'unreserved' | 'column_name' | 'type_function_name' | 'reserved';

export interface Keyword {
	/** The keyword in lower case, as the lexer matches it. */
	readonly name: string;
	/** The terminal name in gram.y. */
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
