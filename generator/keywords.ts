import type { KeywordCategory, KeywordDeclaration } from './grammar-reader.ts';

const categoryNames: Record<string, KeywordCategory> = {
	UNRESERVED_KEYWORD: 'unreserved',
	COL_NAME_KEYWORD: 'column_name',
	TYPE_FUNC_NAME_KEYWORD: 'type_function_name',
	RESERVED_KEYWORD: 'reserved',
};

/** The gram.y rule that lists the keywords of each category, and the rule of the keywords that can be a bare column label. */
export const keywordCategoryRules: Readonly<Record<KeywordCategory, string>> = {
	unreserved: 'unreserved_keyword',
	column_name: 'col_name_keyword',
	type_function_name: 'type_func_name_keyword',
	reserved: 'reserved_keyword',
};
export const bareLabelRule = 'bare_label_keyword';

export function readKeywords(kwlist: string): KeywordDeclaration[] {
	const pattern = /^PG_KEYWORD\("([a-z_]+)", (\w+), (\w+), (BARE_LABEL|AS_LABEL)\)/gm;
	const entries: KeywordDeclaration[] = [];
	for (const match of kwlist.matchAll(pattern)) {
		const category = categoryNames[match[3]];
		if (category === undefined) {
			throw new Error(`The keyword "${match[1]}" has the unknown category ${match[3]}.`);
		}
		entries.push({ name: match[1], token: match[2], category, isBareLabel: match[4] === 'BARE_LABEL' });
	}
	if (entries.length === 0) {
		throw new Error('No PG_KEYWORD lines were found in kwlist.h.');
	}
	return entries;
}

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
