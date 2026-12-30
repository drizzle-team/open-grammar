import type { KeywordDeclaration } from '../../../generator/grammar-reader.ts';
import { compareText } from '../../../generator/writer.ts';

/** The five keyword lists of the grammar, read from `grammar/keywords/`. Each holds token names, one per line. */
export interface KeywordLists {
	readonly unreserved: readonly string[];
	readonly columnName: readonly string[];
	readonly functionName: readonly string[];
	readonly typeName: readonly string[];
	readonly reserved: readonly string[];
}

export const keywordListFiles: Readonly<Record<keyof KeywordLists, string>> = {
	unreserved: 'unreserved_keywords.list',
	columnName: 'column_name_keywords.list',
	functionName: 'func_name_keywords.list',
	typeName: 'type_name_keywords.list',
	reserved: 'reserved_keywords.list',
};

/** The keyword categories of kwlist.hpp: our name of each, and the rules of the grammar where a new keyword of it stands. */
export const keywordCategories = [
	{ category: 'unreserved', rules: ['unreserved_keyword'] },
	{ category: 'column_name', rules: ['col_name_keyword', 'other_keyword'] },
	{
		category: 'type_function_name',
		rules: ['func_name_keyword', 'type_name_keyword', 'other_keyword', 'type_func_name_keyword'],
	},
	{ category: 'reserved', rules: ['reserved_keyword'] },
] as const;

/** The lines of a `.list` file without spaces and empty lines, as `read_list_from_file` of generate_grammar.py reads them. */
export function readList(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '');
}

/** `strip_p` of generate_grammar.py: the token name without the suffix `_P`. */
export function stripSuffix(name: string): string {
	return name.endsWith('_P') ? name.slice(0, -2) : name;
}

/** The lists sorted by `strip_p` of the token name, as generate_grammar.py sorts them before it writes a rule of a list. */
export function sortLists(lists: KeywordLists): KeywordLists {
	const sorted = (list: readonly string[]): string[] =>
		[...list].sort((left, right) => compareText(stripSuffix(left), stripSuffix(right)));
	return {
		unreserved: sorted(lists.unreserved),
		columnName: sorted(lists.columnName),
		functionName: sorted(lists.functionName),
		typeName: sorted(lists.typeName),
		reserved: sorted(lists.reserved),
	};
}

/**
 * The keywords in the order of kwlist.hpp, which generate_grammar.py writes. A token in several lists gets the category of
 * the last list in the order unreserved, column name, function name, type name, reserved. The function and type names share
 * one category. The order is by the lower-case token name: `strip_p` runs after `lower()` there, so it removes no `_p`.
 * No keyword can be an alias without AS, because `target_el` takes only IDENT there.
 */
export function readKeywords(lists: KeywordLists): KeywordDeclaration[] {
	const categoryOf = new Map<string, string>();
	for (const name of lists.unreserved) categoryOf.set(name, 'unreserved');
	for (const name of lists.columnName) categoryOf.set(name, 'column_name');
	for (const name of [...lists.functionName, ...lists.typeName]) categoryOf.set(name, 'type_function_name');
	for (const name of lists.reserved) categoryOf.set(name, 'reserved');
	return [...categoryOf]
		.sort((left, right) => compareText(left[0].toLowerCase(), right[0].toLowerCase()))
		.map(([token, category]) => ({ name: stripSuffix(token).toLowerCase(), token, category, isBareLabel: false }));
}
