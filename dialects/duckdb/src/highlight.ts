import type { HighlightRules } from '../../../shared/highlight.ts';

/** The rules under which a keyword token is a name. */
const nameRules: ReadonlySet<string> = new Set([
	'ColId',
	'ColLabel',
	'ColIdOrString',
	'ColLabelOrString',
	'type_function_name',
	'NonReservedWord',
	'unreserved_keyword',
	'col_name_keyword',
	'type_func_name_keyword',
	'func_name_keyword',
	'type_name_keyword',
	'other_keyword',
	'reserved_keyword',
	'bare_label_keyword',
]);
const typeRules: ReadonlySet<string> = new Set([
	'Typename',
	'SimpleTypename',
	'GenericType',
	'ConstTypename',
	'qualified_typename',
]);
/** The rules in which TRUE, FALSE and NULL stand for a value. In the other rules they are part of a phrase, such as `NOT NULL`. */
const literalRules: ReadonlySet<string> = new Set(['AexprConst', 'a_expr', 'generic_set']);
/** Rules inside a type name that hold no part of the name, such as the modifiers in varchar(10). */
const typeArgumentRules: ReadonlySet<string> = new Set([
	'opt_type_modifiers',
	'expr_list',
	'a_expr',
	'opt_array_bounds',
]);

export const highlightRules: HighlightRules = {
	nameRules,
	typeRules,
	typeArgumentRules,
	literalRules,
	literalClasses: { TRUE_P: 'boolean', FALSE_P: 'boolean', NULL_P: 'null' },
	functionNameRule: 'func_name',
	constantRule: 'AexprConst',
};
