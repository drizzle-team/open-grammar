// Data types. A type is a name with arguments, as ParserDataType in src/Parsers/ParserDataType.cpp reads it. The
// grammar takes every argument form for every name. A grammar check decides the second words of the names of several
// words, and the upstream parser decides the forms of the arguments by the name.
import { bindsLike, choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { constant, expression } from './expressions.ts';
import * as k from './keywords.ts';
import { name } from './names.ts';
import { PART_END } from './queries.ts';
import { NUMBER, STRING } from './tokens.ts';

/**
 * `name`, `name(arguments)`, or a name of several words of the SQL standard and MySQL: DOUBLE PRECISION, CHAR VARYING,
 * NATIONAL CHARACTER LARGE OBJECT, INT UNSIGNED and the others. A grammar check decides which first words take which
 * second words.
 */
export const data_type = rule(() =>
	choice(
		bindsLike(PART_END, name),
		sequence(name, '(', optional(type_argument_list), ')'),
		bindsLike(PART_END, sequence(name, type_name_suffix)),
		sequence(name, type_name_suffix, '(', optional(type_argument_list), ')'),
		sequence(name, '(', optional(type_argument_list), ')', type_name_suffix),
		sequence(name, choice(k.CHAR, k.CHARACTER), optional(type_name_suffix)),
	)
);

export const type_name_suffix = rule(() =>
	choice(k.PRECISION, k.VARYING, sequence(k.LARGE, k.OBJECT), k.SIGNED, k.UNSIGNED)
);

export const type_argument_list = rule(() => sequence(list(type_argument, { separator: ',' }), optional(',')));

/**
 * An argument of a type: a literal, an enum element `'a' = 1`, a nested type, a named element `a UInt8` of Tuple and
 * Nested, a parameter `name = 1` of Dynamic and JSON, a typed path `a.b UInt8` and SKIP of JSON, and the function of
 * AggregateFunction.
 */
export const type_argument = rule(() =>
	choice(
		constant,
		sequence(constant, '::', data_type),
		sequence('-', NUMBER),
		sequence(STRING, '=', optional('-'), NUMBER),
		data_type,
		sequence(name, data_type),
		sequence(dotted_path, data_type),
		sequence(name, '=', expression),
		sequence(k.SKIP, choice(name, dotted_path)),
		sequence(k.SKIP, k.REGEXP, STRING),
		sequence(k.SHARED, choice(name, dotted_path), data_type),
	)
);

/** A path of JSON with at least one dot. */
export const dotted_path = rule(() => choice(sequence(name, '.', name), sequence(dotted_path, '.', name)));
