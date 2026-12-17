import type { KeywordDeclaration } from '../../../generator/grammar-reader.ts';

/** The keyword categories of kwlist.h: our name of each, and the rule of gram.y that lists its keywords. */
export const keywordCategories: Readonly<Record<string, { readonly name: string; readonly rule: string }>> = {
	UNRESERVED_KEYWORD: { name: 'unreserved', rule: 'unreserved_keyword' },
	COL_NAME_KEYWORD: { name: 'column_name', rule: 'col_name_keyword' },
	TYPE_FUNC_NAME_KEYWORD: { name: 'type_function_name', rule: 'type_func_name_keyword' },
	RESERVED_KEYWORD: { name: 'reserved', rule: 'reserved_keyword' },
};

/** The rule of gram.y that lists the keywords that can be a column label without AS. */
export const bareLabelRule = 'bare_label_keyword';

export function readKeywords(kwlist: string): KeywordDeclaration[] {
	const pattern = /^PG_KEYWORD\("([a-z_]+)", (\w+), (\w+), (BARE_LABEL|AS_LABEL)\)/gm;
	const entries: KeywordDeclaration[] = [];
	for (const match of kwlist.matchAll(pattern)) {
		const category = keywordCategories[match[3]]?.name;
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
