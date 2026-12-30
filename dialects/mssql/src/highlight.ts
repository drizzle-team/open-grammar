import { firstToken } from '../../../shared/ast/cst.ts';
import type { HighlightRules } from '../../../shared/highlight.ts';
import type { CstElement, CstNode } from '../../../shared/parser/types.ts';
import { formWordsOf } from './checks/options.ts';
import { onOffSetOptions, queryHintWords, tableHints } from './checks/statements.ts';

/** The keywords that name a built-in function before `(`, such as CONVERT and COALESCE. */
const functionKeywords: ReadonlySet<string> = new Set([
	'CAST',
	'TRY_CAST',
	'CONVERT',
	'TRY_CONVERT',
	'PARSE',
	'TRY_PARSE',
	'IIF',
	'COALESCE',
	'NULLIF',
	'TRIM',
	'JSON_OBJECT',
	'JSON_OBJECTAGG',
	'JSON_ARRAY',
	'IDENTITY',
]);
const rowsetKeywords: ReadonlySet<string> = new Set([
	'OPENROWSET',
	'OPENQUERY',
	'OPENXML',
	'OPENDATASOURCE',
	'CHANGETABLE',
	'CONTAINSTABLE',
	'FREETEXTTABLE',
	'SEMANTICKEYPHRASETABLE',
	'SEMANTICSIMILARITYTABLE',
	'SEMANTICSIMILARITYDETAILSTABLE',
]);

/**
 * The rule names of the SQL Server CST that decide the class of a token. A keyword that is no reserved word falls back to
 * IDENT in `name` and is a name there. The word before `(` of a call is a function, also a keyword such as CONVERT, LEFT
 * or OPENJSON. A type is a name of the same form as a user type, so its words are types and keep their case in the
 * format. The words of a search condition, such as CONTAINS and EXISTS, are keywords.
 */
export const highlightRules: HighlightRules = {
	nameRules: new Set(['name']),
	nameTokens: {
		special_function: functionKeywords,
		cast_function: functionKeywords,
		rowset_function: rowsetKeywords,
		function_table: rowsetKeywords,
	},
	typeRules: new Set(['data_type']),
	typeArgumentRules: new Set(['type_argument']),
	literalRules: new Set(['constant', 'set_value']),
	literalClasses: { NULL: 'null' },
	callRules: {
		rules: new Set(['function_call', 'special_function', 'cast_function', 'rowset_function', 'function_table']),
		opening: '(',
		names: new Set(['function_name', 'qualified_name']),
	},
};

/**
 * The start of each word below the root that the grammar reads as a name and a reader reads as a keyword: the words of
 * the forms and the option tables of `checks/options.ts`, such as REBUILD and FILLFACTOR, the table hints, such as
 * NOLOCK, the first word of each query hint of OPTION, and the names of `SET name ON`. The keyword case changes them.
 */
export function keywordWordsOf(source: string, root: CstElement): number[] {
	const found: number[] = [];
	const word = (element: CstElement | undefined, names: ReadonlySet<string>): void => {
		const token = element === undefined ? undefined : firstToken(element);
		if (
			token !== undefined && token.kind !== 'QUOTED_IDENT'
			&& names.has(source.slice(token.start, token.end).toUpperCase())
		) found.push(token.start);
	};
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		pending.push(...element.children);
		for (const item of formWordsOf(element, source)) found.push(item.start);
		if (element.kind === 'table_hint') word(element, tableHints);
		else if (element.kind === 'option_clause') {
			for (
				const item of element.children.find((child): child is CstNode =>
					child.type === 'node' && child.kind === 'option_list'
				)?.children ?? []
			) word(item, queryHintWords);
		} else if (
			element.kind === 'set_statement' && element.children[1]?.type === 'node'
			&& element.children[1].kind === 'name_list'
		) { for (const item of element.children[1].children) word(item, onOffSetOptions); }
	}
	return found;
}
