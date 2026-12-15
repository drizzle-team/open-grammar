// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, optional, rule, sequence } from '../../generator/rules.ts';
import { expr_list } from './expression-parts.ts';
import { Iconst, type_function_name } from './names.ts';
import { attrs } from './statements-drop.ts';
import {
	ARRAY, BIGINT, BIT, BOOLEAN, CHAR, CHARACTER, DAY, DEC, DECIMAL, DOUBLE, FLOAT, HOUR, INT, INTEGER, INTERVAL, JSON,
	MINUTE, MONTH, NATIONAL, NCHAR, NUMERIC, PRECISION, REAL, SECOND, SETOF, SMALLINT, TIME, TIMESTAMP, TO, VARCHAR,
	VARYING, WITHOUT_BEFORE_TIME, WITH_BEFORE_TIME_OR_ORDINALITY, YEAR, ZONE,
} from './tokens.ts';

// gram.y line 14729
export const Typename = rule(() => choice(
	sequence(SimpleTypename, opt_array_bounds),
	sequence(SETOF, SimpleTypename, opt_array_bounds),
	sequence(SimpleTypename, ARRAY, '[', Iconst, ']'),
	sequence(SETOF, SimpleTypename, ARRAY, '[', Iconst, ']'),
	sequence(SimpleTypename, ARRAY),
	sequence(SETOF, SimpleTypename, ARRAY),
));

// gram.y line 14765
export const opt_array_bounds = rule(() => optional(choice(
	sequence(opt_array_bounds, '[', ']'),
	sequence(opt_array_bounds, '[', Iconst, ']'),
)));

// gram.y line 14774
export const SimpleTypename = rule(() => choice(
	GenericType,
	Numeric,
	Bit,
	Character,
	ConstDatetime,
	sequence(ConstInterval, opt_interval),
	sequence(ConstInterval, '(', Iconst, ')'),
	JsonType,
));

/* We have a separate ConstTypename to allow defaulting fixed-length
 * types such as CHAR() and BIT() to an unspecified length.
 * SQL9x requires that these default to a length of one, but this
 * makes no sense for constructs like CHAR 'hi' and BIT '0101',
 * where there is an obvious better choice to make.
 * Note that ConstInterval is not included here since it must
 * be pushed up higher in the rules to accommodate the postfix
 * options (e.g. INTERVAL '1' YEAR). Likewise, we have to handle
 * the generic-type-name case in AexprConst to avoid premature
 * reduce/reduce conflicts against function names.
 */
// gram.y line 14805
export const ConstTypename = rule(() => choice(Numeric, ConstBit, ConstCharacter, ConstDatetime, JsonType));

/*
 * GenericType covers all type names that don't have special syntax mandated
 * by the standard, including qualified names.  We also allow type modifiers.
 * To avoid parsing conflicts against function invocations, the modifiers
 * have to be shown as expr_list here, but parse analysis will only accept
 * constants for them.
 */
// gram.y line 14820
export const GenericType = rule(() => choice(
	sequence(type_function_name, opt_type_modifiers),
	sequence(type_function_name, attrs, opt_type_modifiers),
));

// gram.y line 14835
export const opt_type_modifiers = rule(() => optional(sequence('(', expr_list, ')')));

/*
 * SQL numeric data types
 */
// gram.y line 14842
export const Numeric = rule(() => choice(
	INT,
	INTEGER,
	SMALLINT,
	BIGINT,
	REAL,
	sequence(FLOAT, opt_float),
	sequence(DOUBLE, PRECISION),
	sequence(DECIMAL, opt_type_modifiers),
	sequence(DEC, opt_type_modifiers),
	sequence(NUMERIC, opt_type_modifiers),
	BOOLEAN,
));

// gram.y line 14902
export const opt_float = rule(() => optional(sequence('(', Iconst, ')')));

/*
 * SQL bit-field data types
 * The following implements BIT() and BIT VARYING().
 */
// gram.y line 14933
export const Bit = rule(() => choice(BitWithLength, BitWithoutLength));

/* See notes for ConstCharacter, which addresses same issue for "CHAR" */
// gram.y line 14945
export const ConstBit = rule(() => choice(BitWithLength, BitWithoutLength));

// gram.y line 14956
export const BitWithLength = rule(() => sequence(BIT, opt_varying, '(', expr_list, ')'));

// gram.y line 14968
export const BitWithoutLength = rule(() => sequence(BIT, opt_varying));

/*
 * SQL character data types
 * The following implements CHAR() and VARCHAR().
 */
// gram.y line 14990
export const Character = rule(() => choice(CharacterWithLength, CharacterWithoutLength));

// gram.y line 15000
export const ConstCharacter = rule(() => choice(CharacterWithLength, CharacterWithoutLength));

// gram.y line 15017
export const CharacterWithLength = rule(() => sequence(character, '(', Iconst, ')'));

// gram.y line 15025
export const CharacterWithoutLength = rule(() => character);

// gram.y line 15035
export const character = rule(() => choice(
	sequence(CHARACTER, opt_varying),
	sequence(CHAR, opt_varying),
	VARCHAR,
	sequence(NATIONAL, CHARACTER, opt_varying),
	sequence(NATIONAL, CHAR, opt_varying),
	sequence(NCHAR, opt_varying),
));

// gram.y line 15049
export const opt_varying = rule(() => optional(VARYING));

/*
 * SQL date/time types
 */
// gram.y line 15057
export const ConstDatetime = rule(() => choice(
	sequence(TIMESTAMP, '(', Iconst, ')', opt_timezone),
	sequence(TIMESTAMP, opt_timezone),
	sequence(TIME, '(', Iconst, ')', opt_timezone),
	sequence(TIME, opt_timezone),
));

// gram.y line 15094
export const ConstInterval = rule(() => INTERVAL);

// gram.y line 15102
export const opt_timezone = rule(() => optional(choice(
	sequence(WITH_BEFORE_TIME_OR_ORDINALITY, TIME, ZONE),
	sequence(WITHOUT_BEFORE_TIME, TIME, ZONE),
)));

// gram.y line 15108
export const opt_interval = rule(() => optional(choice(
	YEAR,
	MONTH,
	DAY,
	HOUR,
	MINUTE,
	interval_second,
	sequence(YEAR, TO, MONTH),
	sequence(DAY, TO, HOUR),
	sequence(DAY, TO, MINUTE),
	sequence(DAY, TO, interval_second),
	sequence(HOUR, TO, MINUTE),
	sequence(HOUR, TO, interval_second),
	sequence(MINUTE, TO, interval_second),
)));

// gram.y line 15167
export const interval_second = rule(() => choice(SECOND, sequence(SECOND, '(', Iconst, ')')));

// gram.y line 15179
export const JsonType = rule(() => JSON);
