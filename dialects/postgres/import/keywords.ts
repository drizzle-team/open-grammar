import type { KeywordCategory, KeywordDeclaration } from '../../../generator/grammar-reader.ts';

const categoryNames: Record<string, KeywordCategory> = {
	UNRESERVED_KEYWORD: 'unreserved',
	COL_NAME_KEYWORD: 'column_name',
	TYPE_FUNC_NAME_KEYWORD: 'type_function_name',
	RESERVED_KEYWORD: 'reserved',
};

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
