// The tokens of the ClickHouse lexer that are no keywords. The lexer in dialects/clickhouse/src/lexer.ts makes them.
import { token } from '../../../generator/rules.ts';

/** A bare word that is no keyword of the grammar, or a keyword that can be an alias without AS, where it stands as a name. */
export const IDENT = token('IDENT');
/** A name in double quotes or backquotes. */
export const QUOTED_IDENT = token('QUOTED_IDENT');
/**
 * A keyword that cannot be an alias without AS, where it stands as a name: a word of `ParserAlias::restricted_keywords`.
 * No text has this kind. The parser takes it as the fallback of such a keyword.
 */
export const KEYWORD_NAME = token('KEYWORD_NAME');
/** A string in single quotes, `x'..'` or `b'..'`. */
export const STRING = token('STRING');
/** `$tag$ text $tag$`, a string without escapes. */
export const HEREDOC = token('HEREDOC');
export const NUMBER = token('NUMBER');
/** The inline data of an INSERT: the rows after VALUES, or the data after the format. The parser does not read it. */
export const INSERT_DATA = token('INSERT_DATA');

export const ARROW = token('ARROW');
/** `?` of the ternary operator. */
export const QUESTION = token('QUESTION');
export const LEFT_BRACE = token('LEFT_BRACE');
export const RIGHT_BRACE = token('RIGHT_BRACE');
export const DOUBLE_COLON = token('DOUBLE_COLON', '::');
export const LESS_OR_EQUALS = token('LESS_OR_EQUALS', '<=');
export const GREATER_OR_EQUALS = token('GREATER_OR_EQUALS', '>=');
/** `!=` or `<>`. */
export const NOT_EQUALS = token('NOT_EQUALS', '<>');
/** `<=>`. */
export const SPACESHIP = token('SPACESHIP');
/** `||`. */
export const CONCAT = token('CONCAT');
/** `|`, the composition of functions. */
export const PIPE = token('PIPE');
/** `|>`, which starts an operator of the pipe syntax. */
export const PIPE_OPERATOR = token('PIPE_OPERATOR');
export const TILDE = token('TILDE');
export const TILDE_ASTERISK = token('TILDE_ASTERISK');
export const NOT_TILDE = token('NOT_TILDE');
export const NOT_TILDE_ASTERISK = token('NOT_TILDE_ASTERISK');
export const AT_SIGN = token('AT_SIGN');
/** `@@` before the name of a MySQL variable. */
export const DOUBLE_AT = token('DOUBLE_AT');
export const DOLLAR = token('DOLLAR');
/** `\G`, which ends a statement in clickhouse-client. */
export const VERTICAL_DELIMITER = token('VERTICAL_DELIMITER');

// The tokens that the token filter in dialects/clickhouse/src/token-filter.ts gives, because one token of lookahead
// cannot decide them.

/** NOT before IN, LIKE, ILIKE or SIMILAR, which binds like these words. */
export const NOT_LA = token('NOT_LA');
/** NOT before BETWEEN, which binds like BETWEEN. */
export const NOT_BETWEEN = token('NOT_BETWEEN');
/** GLOBAL before IN or NOT IN. Before JOIN, GLOBAL stays itself. */
export const GLOBAL_LA = token('GLOBAL_LA');
/** INTERVAL before a string that holds the units, such as `INTERVAL '1 day'`. */
export const INTERVAL_TEXT = token('INTERVAL_TEXT');
/** INTERVAL before a string, an interval kind and TO, such as `INTERVAL '1:30' HOUR TO MINUTE`. */
export const INTERVAL_RANGE = token('INTERVAL_RANGE');
/** CAST or TRY_CAST before `(`. */
export const CAST_FUNCTION = token('CAST_FUNCTION');
/** EXTRACT before `(`. */
export const EXTRACT_FUNCTION = token('EXTRACT_FUNCTION');
/** SUBSTRING before `(`. */
export const SUBSTRING_FUNCTION = token('SUBSTRING_FUNCTION');
/** OVERLAY or OVERLAYUTF8 before `(`. */
export const OVERLAY_FUNCTION = token('OVERLAY_FUNCTION');
/** POSITION before `(`. */
export const POSITION_FUNCTION = token('POSITION_FUNCTION');
/** DATEADD, DATE_DIFF and the other names of the calls of dates whose arguments can have an alias without AS, before `(`. */
export const DATE_FUNCTION = token('DATE_FUNCTION');
/** SETTINGS before PROFILE or PROFILES, which the filter makes one token. */
export const SETTINGS_PROFILE = token('SETTINGS_PROFILE');
/** TRIM, LTRIM or RTRIM before `(`. */
export const TRIM_FUNCTION = token('TRIM_FUNCTION');
/** IN before PARTITION, which ends an expression of ALTER, DELETE and UPDATE. The filter makes one token of the two words. */
export const IN_PARTITION = token('IN_PARTITION');
/** SETTINGS before `(`: the settings of a column or of a projection. Without the bracket, SETTINGS can end the statement. */
export const SETTINGS_BRACKET = token('SETTINGS_BRACKET');
/** FROM before INFILE in an INSERT. The filter makes one token of the two words, because FROM can also start a query there. */
export const FROM_INFILE = token('FROM_INFILE');
/** The SELECT that a statement without SELECT has with the setting implicit_select. The filter gives it, without text, before the first token. */
export const IMPLICIT_SELECT = token('IMPLICIT_SELECT');
