// The tokens of the MySQL lexer that are no keywords. The lexer in dialects/mysql/src/lexer.ts makes them.
import { token } from '../../../generator/rules.ts';

/** An identifier, unquoted or in backticks, or in double quotes with ANSI_QUOTES. */
export const IDENT = token('IDENT');
/** A string in single quotes, or in double quotes without ANSI_QUOTES. */
export const STRING_LITERAL = token('STRING_LITERAL');
/** `$$ text $$` or `$tag$ text $tag$`, the body of a JavaScript program, from 8.4 on. */
export const DOLLAR_QUOTED_STRING = token('DOLLAR_QUOTED_STRING');
/** A string with the national character set: `N'text'`. */
export const NATIONAL_STRING = token('NATIONAL_STRING');
/** A character set introducer, such as `_utf8mb4` before a string. */
export const CHARSET_INTRODUCER = token('CHARSET_INTRODUCER');
/** `X'0F'` or `0x0F`. */
export const HEX_NUMBER = token('HEX_NUMBER');
/** `B'01'` or `0b01`. */
export const BIN_NUMBER = token('BIN_NUMBER');
/** An integer. */
export const NUM = token('NUM');
/** A number with a decimal point and without an exponent. */
export const DECIMAL_NUMBER = token('DECIMAL_NUMBER');
/** A number with an exponent. */
export const FLOAT_NUMBER = token('FLOAT_NUMBER');
/** `?`. Only a prepared statement accepts it, so no rule of a statement uses it. */
export const PARAM_MARKER = token('PARAM_MARKER');
/** `@name`, `@'name'`, `@"name"` or ``@`name` ``. */
export const USER_VARIABLE = token('USER_VARIABLE');
/** `@` before a name with white space between them. */
export const AT_SIGN = token('AT_SIGN');
/** `@@` before the name of a system variable. */
export const AT_AT = token('AT_AT');
/** INTERVAL as the name of the function `INTERVAL(n, n1, n2, ...)`. The token filter gives it when no interval unit follows the parentheses. */
export const INTERVAL_FUNCTION = token('INTERVAL_FUNCTION');
/** An optimizer hint comment `/*+ ... *\/` directly after SELECT, INSERT, REPLACE, UPDATE or DELETE. */
export const HINT = token('HINT');

export const NULL_SAFE_EQUAL = token('NULL_SAFE_EQUAL');
/** `<>` or `!=`. */
export const NOT_EQUAL = token('NOT_EQUAL');
export const LESS_OR_EQUAL = token('LESS_OR_EQUAL', '<=');
export const GREATER_OR_EQUAL = token('GREATER_OR_EQUAL', '>=');
export const SHIFT_LEFT = token('SHIFT_LEFT');
export const SHIFT_RIGHT = token('SHIFT_RIGHT');
export const ASSIGN = token('ASSIGN', ':=');
/** `&&`, which is AND. */
export const AND_OPERATOR = token('AND_OPERATOR');
/** `||` when it is OR, which is the default. */
export const OR_OPERATOR = token('OR_OPERATOR');
/** `||` with PIPES_AS_CONCAT, which joins two strings. */
export const CONCAT_OPERATOR = token('CONCAT_OPERATOR');
/** `!`. */
export const NOT_OPERATOR = token('NOT_OPERATOR');
/**
 * NOT with HIGH_NOT_PRECEDENCE. As a prefix it binds like `!`. In every other place it means NOT, so the rules that
 * contain NOT take it through `not_keyword`.
 */
export const NOT_HIGH_PRECEDENCE = token('NOT_HIGH_PRECEDENCE');
/** NOT or NOT_HIGH_PRECEDENCE before IN, BETWEEN, LIKE, REGEXP or RLIKE. The token filter gives it, because there NOT binds like IN. */
export const NOT_PREDICATE = token('NOT_PREDICATE');
export const JSON_EXTRACT_OPERATOR = token('JSON_EXTRACT_OPERATOR');
export const JSON_UNQUOTE_OPERATOR = token('JSON_UNQUOTE_OPERATOR');
export const AMPERSAND = token('AMPERSAND');
export const VERTICAL_BAR = token('VERTICAL_BAR');
export const TILDE = token('TILDE');
export const LEFT_BRACE = token('LEFT_BRACE');
export const RIGHT_BRACE = token('RIGHT_BRACE');
/**
 * WITH before CHECK, CASCADED CHECK or LOCAL CHECK, the check option of a view. The token filter gives it, because after
 * a query WITH can also start WITH ROLLUP.
 */
export const WITH_CHECK_OPTION = token('WITH_CHECK_OPTION');
/** The delimiter of the mysql client after a DELIMITER line, when it is not `;`. It ends a statement. */
export const CLIENT_DELIMITER = token('CLIENT_DELIMITER');

// The names of built-in functions with a syntax of their own that are keywords only directly before `(`, as the manual
// page "Function Name Parsing and Resolution" lists them. With IGNORE_SPACE they are keywords everywhere.
// JSON_ARRAYAGG, JSON_OBJECTAGG and ST_COLLECT take a window too. They are keywords before `(` also after white space.
export const ADDDATE = token('ADDDATE');
export const BIT_AND = token('BIT_AND');
export const BIT_OR = token('BIT_OR');
export const BIT_XOR = token('BIT_XOR');
export const CAST = token('CAST');
export const COUNT = token('COUNT');
export const CURDATE = token('CURDATE');
export const CURTIME = token('CURTIME');
export const DATE_ADD = token('DATE_ADD');
export const DATE_SUB = token('DATE_SUB');
export const EXTRACT = token('EXTRACT');
export const GROUP_CONCAT = token('GROUP_CONCAT');
export const MAX = token('MAX');
export const MID = token('MID');
export const MIN = token('MIN');
export const NOW = token('NOW');
export const POSITION = token('POSITION');
export const SESSION_USER = token('SESSION_USER');
export const STD = token('STD');
export const STDDEV = token('STDDEV');
export const STDDEV_POP = token('STDDEV_POP');
export const STDDEV_SAMP = token('STDDEV_SAMP');
export const SUBDATE = token('SUBDATE');
export const SUBSTR = token('SUBSTR');
export const SUBSTRING = token('SUBSTRING');
export const SUM = token('SUM');
export const SYSDATE = token('SYSDATE');
export const SYSTEM_USER = token('SYSTEM_USER');
export const TRIM = token('TRIM');
export const VARIANCE = token('VARIANCE');
export const VAR_POP = token('VAR_POP');
export const VAR_SAMP = token('VAR_SAMP');
export const JSON_ARRAYAGG = token('JSON_ARRAYAGG');
export const JSON_OBJECTAGG = token('JSON_OBJECTAGG');
export const ST_COLLECT = token('ST_COLLECT');
