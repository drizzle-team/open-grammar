import type { NamePosition } from './types.ts';

/**
 * The kinds of name that a nonterminal of gram.y stands for. A name position exists at the cursor
 * when the parser state there has a goto on one of these nonterminals.
 */
export const nameMarks: Readonly<Record<string, readonly NamePosition[]>> = {
	qualified_name: ['relation'],
	relation_expr: ['relation'],
	table_ref: ['relation'],
	relation_expr_opt_alias: ['relation'],
	insert_target: ['relation'],

	columnref: ['column'],
	set_target: ['column'],
	insert_column_item: ['column'],
	columnElem: ['column'],
	// An expression starts with a column or a function call.
	a_expr: ['column', 'function'],
	b_expr: ['column', 'function'],
	c_expr: ['column', 'function'],

	func_name: ['function'],
	func_application: ['function'],

	Typename: ['type'],
	SimpleTypename: ['type'],
	GenericType: ['type'],

	ColId: ['name'],
	name: ['name'],
	ColLabel: ['name'],
	BareColLabel: ['name'],
	NonReservedWord: ['name'],
};

/**
 * The rules that turn a keyword into a name. A keyword that the grammar accepts only through
 * one of them is no construct of its own at that position.
 */
export const keywordCategoryRules: ReadonlySet<string> = new Set([
	'unreserved_keyword',
	'col_name_keyword',
	'type_func_name_keyword',
	// ColLabel accepts every keyword, so after "alias." each reserved keyword is a name too.
	'reserved_keyword',
	'bare_label_keyword',
]);

/**
 * gram.y has no nonterminal for a schema name: it writes `SCHEMA name` and `SCHEMA name_list`.
 * A plain name position after one of these keyword tokens is a schema position.
 */
export const schemaKeywordTokens: ReadonlySet<string> = new Set(['SCHEMA', 'SCHEMAS']);
