// Data types. A type is a name with optional arguments, as ScriptDOM reads it: the built-in types and the types of the
// user have the same form, and the arguments are numbers, MAX, or the schema collection of xml.
import { choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import * as k from './keywords.ts';
import { name, qualified_name } from './names.ts';
import * as t from './tokens.ts';

export const data_type = rule(() =>
	choice(
		sequence(qualified_name, optional(sequence('(', list(type_argument, { separator: ',' }), ')'))),
		sequence(k.DOUBLE, k.PRECISION, optional(sequence('(', list(type_argument, { separator: ',' }), ')'))),
		sequence(k.NATIONAL, qualified_name, optional(k.VARYING), optional(sequence('(', type_argument, ')'))),
		sequence(qualified_name, k.VARYING, optional(sequence('(', type_argument, ')'))),
	),
);

/** A length, a precision, a scale, MAX, or the schema collection of xml with CONTENT or DOCUMENT before it. */
export const type_argument = rule(() => choice(t.INTEGER, sequence('-', t.INTEGER), qualified_name, sequence(choice(k.CONTENT, k.DOCUMENT), qualified_name)));
