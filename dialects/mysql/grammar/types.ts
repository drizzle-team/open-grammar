// The data types of a column, from the manual pages "Numeric Data Type Syntax", "String Data Type Syntax", "Date and
// Time Data Type Syntax", "Spatial Data Types", "The VECTOR Type" and "Using Data Types from Other Database Engines",
// and from the answers of the servers, which also take VARCHARACTER after NCHAR, NATIONAL and LONG,
// numbers in hexadecimal and binary as the values of ENUM and SET, and lengths with a decimal point.
import { choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { charset_option, fractional_seconds_precision } from './functions.ts';
import * as k from './keywords.ts';
import * as t from './tokens.ts';

/**
 * A grammar check reports a precision of fractional seconds above 6, a length above the limit of the type and a
 * display width of YEAR other than 4, as the servers do.
 */
export const data_type = rule(() =>
	choice(
		sequence(
			choice(
				k.TINYINT,
				k.SMALLINT,
				k.MEDIUMINT,
				k.MIDDLEINT,
				k.INT,
				k.INTEGER,
				k.BIGINT,
				k.INT1,
				k.INT2,
				k.INT3,
				k.INT4,
				k.INT8,
			),
			optional(type_size),
			optional(number_attribute_list),
		),
		sequence(
			choice(k.FLOAT, k.FLOAT4, k.DECIMAL, k.DEC, k.NUMERIC, k.FIXED),
			optional(number_size),
			optional(number_attribute_list),
		),
		sequence(
			choice(k.REAL, sequence(k.DOUBLE, optional(k.PRECISION)), k.FLOAT8),
			optional(decimal_pair),
			optional(number_attribute_list),
		),
		sequence(k.BIT, optional(type_size)),
		k.BOOL,
		k.BOOLEAN,
		k.SERIAL,
		k.DATE,
		sequence(choice(k.TIME, k.DATETIME, k.TIMESTAMP), optional(fractional_seconds_precision)),
		sequence(k.YEAR, optional(type_size), optional(number_attribute_list)),
		sequence(choice(k.CHAR, k.CHARACTER), optional(type_size), optional(charset_option)),
		sequence(varchar_keyword, type_size, optional(charset_option)),
		sequence(
			choice(k.NCHAR, sequence(k.NATIONAL, choice(k.CHAR, k.CHARACTER))),
			optional(type_size),
			optional(k.BINARY),
		),
		sequence(national_varchar_keyword, type_size, optional(k.BINARY)),
		sequence(k.BINARY, optional(type_size)),
		sequence(k.VARBINARY, type_size),
		sequence(k.BLOB, optional(type_size)),
		k.TINYBLOB,
		k.MEDIUMBLOB,
		k.LONGBLOB,
		sequence(k.LONG, k.VARBINARY),
		sequence(
			k.LONG,
			choice(k.VARCHAR, k.VARCHARACTER, sequence(choice(k.CHAR, k.CHARACTER), k.VARYING)),
			optional(charset_option),
		),
		sequence(k.TEXT, optional(type_size), optional(charset_option)),
		sequence(choice(k.TINYTEXT, k.MEDIUMTEXT, k.LONGTEXT, k.LONG), optional(charset_option)),
		sequence(
			choice(k.ENUM, k.SET),
			'(',
			list(choice(t.STRING_LITERAL, t.HEX_NUMBER, t.BIN_NUMBER), { separator: ',' }),
			')',
			optional(charset_option),
		),
		k.JSON,
		choice(
			k.GEOMETRY,
			k.POINT,
			k.LINESTRING,
			k.POLYGON,
			k.MULTIPOINT,
			k.MULTILINESTRING,
			k.MULTIPOLYGON,
			k.GEOMETRYCOLLECTION,
			k.GEOMCOLLECTION,
		),
		sequence(k.VECTOR, optional(type_size)),
	)
);

/** A length or a precision. The servers take a number with a decimal point too. */
export const type_size = rule(() => sequence('(', choice(t.NUM, t.DECIMAL_NUMBER), ')'));
/** DOUBLE and REAL take both numbers or none. */
export const decimal_pair = rule(() => sequence('(', t.NUM, ',', t.NUM, ')'));
export const number_size = rule(() => choice(type_size, decimal_pair));

/** VARCHAR and its synonyms, which need a length. */
export const varchar_keyword = rule(() =>
	choice(k.VARCHAR, k.VARCHARACTER, sequence(choice(k.CHAR, k.CHARACTER), k.VARYING))
);

/** The national VARCHAR, which has its fixed character set and takes only BINARY after it. */
export const national_varchar_keyword = rule(() =>
	choice(
		k.NVARCHAR,
		sequence(k.NATIONAL, choice(k.VARCHAR, k.VARCHARACTER, sequence(choice(k.CHAR, k.CHARACTER), k.VARYING))),
		sequence(k.NCHAR, choice(k.VARCHAR, k.VARCHARACTER, k.VARYING)),
	)
);

export const number_attribute_list = rule(() => list(choice(k.SIGNED, k.UNSIGNED, k.ZEROFILL)));
