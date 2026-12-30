import {
	addAlternatives,
	choice,
	keyword,
	list,
	optional,
	removeAlternatives,
	replaceRule,
	rule,
	sequence,
} from '../../../../generator/rules.ts';
import {
	a_expr,
	ARRAY,
	ColLabel,
	create_type_value,
	ENUM,
	func_name_keyword,
	Iconst,
	IDENT,
	MAP,
	opt_array_bounds,
	opt_enum_val_list,
	opt_expr_list_opt_comma,
	opt_slice_bound,
	opt_type_modifiers,
	qualified_typename,
	RowOrStruct,
	SINGLE_COLON,
	type_func_name_keyword,
	type_list,
	Typename,
} from '../duckdb.ts';

/**
 * The types of DuckDB 2.0. SHA-256 hash of each file, after `normalizeSource` in generator/upstream-hash.ts. The path is
 * relative to `dialects/duckdb/upstream/`. common.gram has the types, and create_type.gram CREATE TYPE.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/common.gram':
		'b44be15b460c916f03abad3215d10cf26747608d4ccdb167715d405cee1bfe87',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_type.gram':
		'445adb4812089bc187b3b2956135f097bf3cad2625dbf8a4279a7c034d961a2a',
} as const;

/**
 * TUPLE stands where MAP and STRUCT stand: it is a column name keyword and a function name keyword, but no type name
 * keyword, which the category type_function_name would make it, so that TUPLE (...) is the type and no generic type.
 */
export const TUPLE = keyword('tuple', 'column_name', 'as label');
export const tupleAsFunctionName = addAlternatives(func_name_keyword, TUPLE);
export const tupleAsTypeFunctionName = addAlternatives(type_func_name_keyword, TUPLE);

/** After a schema, a type name can be a keyword, as in `main.text` or `main.decimal(4, 1)`. */
export const typeAfterSchema = replaceRule(qualified_typename, {
	expected: choice(sequence(IDENT, '.', IDENT), sequence(qualified_typename, '.', IDENT)),
	replacement: choice(sequence(IDENT, '.', ColLabel), sequence(qualified_typename, '.', ColLabel)),
});

/**
 * The brackets of an array type take any expression, or a slice, which the transformer rejects. So `NULL::VARCHAR[off]`
 * parses, as in the PEG parser, which reads the brackets after a type as its bounds.
 */
export const arrayBounds = replaceRule(opt_array_bounds, {
	expected: optional(choice(sequence(opt_array_bounds, '[', ']'), sequence(opt_array_bounds, '[', Iconst, ']'))),
	replacement: optional(choice(
		sequence(opt_array_bounds, '[', ']'),
		sequence(opt_array_bounds, '[', a_expr, ']'),
		sequence(opt_array_bounds, '[', opt_slice_bound, SINGLE_COLON, opt_slice_bound, ']'),
	)),
});

/** STRUCT and MAP without fields, the modifiers of a qualified type, and TUPLE. */
export const withoutQualifiedBounds = removeAlternatives(Typename, sequence(qualified_typename, opt_array_bounds));
export const typeForms = addAlternatives(
	Typename,
	sequence(qualified_typename, opt_type_modifiers, opt_array_bounds),
	sequence(RowOrStruct, opt_array_bounds),
	sequence(MAP, opt_array_bounds),
	sequence(TUPLE, '(', type_list, ')', opt_array_bounds),
);

/** The bounds after an ENUM, which the PEG grammar takes as for a type, without ARRAY with a size, which is ARRAY and a size. */
export const EnumArrayBounds = rule(() => list(choice(sequence('[', ']'), sequence('[', a_expr, ']'), ARRAY)));

/**
 * An ENUM with any values: the PEG parser reads `ENUM (1, 2)` and `ENUM ('a', NULL)` as a type with modifiers, and the
 * transformer checks the values.
 */
export const withoutEnumStrings = removeAlternatives(create_type_value, sequence(ENUM, '(', opt_enum_val_list, ')'));
export const enumForms = addAlternatives(
	create_type_value,
	sequence(ENUM, '(', opt_expr_list_opt_comma, ')', optional(EnumArrayBounds)),
);
