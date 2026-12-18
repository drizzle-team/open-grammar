// The tokens of the SQL Server lexer that are no keywords. The lexer in dialects/mssql/src/lexer.ts makes them, as the
// lexer rules of TSql180.g of ScriptDOM read the text.
import { token } from '../../../generator/rules.ts';

/** A bare word that is no keyword of the grammar, also `#t` and `##t`. A keyword that is no reserved word stands as a name with this kind. */
export const IDENT = token('IDENT');
/** A name in brackets, or in double quotes while QUOTED_IDENTIFIER is on. */
export const QUOTED_IDENT = token('QUOTED_IDENT');
/** `@name`, also `@@name`. */
export const VARIABLE = token('VARIABLE');
/** A string in single quotes, `N'..'`, or a text in double quotes while QUOTED_IDENTIFIER is off. */
export const STRING = token('STRING');
export const INTEGER = token('INTEGER');
/** A number with a point or an exponent. */
export const NUMBER = token('NUMBER');
/** `0x` and hexadecimal digits. */
export const BINARY = token('BINARY');
/** A currency sign before a number, such as `$12.5`. */
export const MONEY = token('MONEY');
/** `$action`, `$identity` and the other names after `$`. */
export const PSEUDO_COLUMN = token('PSEUDO_COLUMN');
export const DOLLAR_PARTITION = token('DOLLAR_PARTITION');
/** A name directly followed by `:`, which marks a place for GOTO. */
export const LABEL = token('LABEL');
/** GO at the start of a line, the command of the client that ends a batch. */
export const GO = token('GO');
/** `;` before a number on the same line: the number of a procedure in a group, as `p;2`. */
export const PROCEDURE_SEMICOLON = token('PROCEDURE_SEMICOLON');

export const DOUBLE_COLON = token('DOUBLE_COLON', '::');
export const LESS_OR_EQUALS = token('LESS_OR_EQUALS', '<=');
export const GREATER_OR_EQUALS = token('GREATER_OR_EQUALS', '>=');
export const NOT_EQUALS_ANSI = token('NOT_EQUALS_ANSI', '<>');
/** `!=`. */
export const NOT_EQUALS = token('NOT_EQUALS');
/** `!<`. */
export const NOT_LESS = token('NOT_LESS');
/** `!>`. */
export const NOT_GREATER = token('NOT_GREATER');
export const AMPERSAND = token('AMPERSAND');
export const VERTICAL_LINE = token('VERTICAL_LINE');
export const TILDE = token('TILDE');
export const LEFT_SHIFT = token('LEFT_SHIFT');
export const RIGHT_SHIFT = token('RIGHT_SHIFT');
/** `||`, the concatenation of strings. */
export const CONCAT = token('CONCAT');
export const ADD_EQUALS = token('ADD_EQUALS');
export const SUBTRACT_EQUALS = token('SUBTRACT_EQUALS');
export const MULTIPLY_EQUALS = token('MULTIPLY_EQUALS');
export const DIVIDE_EQUALS = token('DIVIDE_EQUALS');
export const MODULO_EQUALS = token('MODULO_EQUALS');
export const AND_EQUALS = token('AND_EQUALS');
export const OR_EQUALS = token('OR_EQUALS');
export const XOR_EQUALS = token('XOR_EQUALS');
export const CONCAT_EQUALS = token('CONCAT_EQUALS');
export const LEFT_BRACE = token('LEFT_BRACE');
export const RIGHT_BRACE = token('RIGHT_BRACE');

// The tokens that the token filter in dialects/mssql/src/token-filter.ts gives, because one token of lookahead
// cannot decide them.

/** WITH that starts the CTEs of a statement: WITH before a name and AS, or before XMLNAMESPACES or CHANGE_TRACKING_CONTEXT. */
export const WITH_CTE = token('WITH_CTE');
/** `AT TIME ZONE`, one token, because AT alone can be an alias. */
export const AT_TIME_ZONE = token('AT_TIME_ZONE');
/** `NEXT VALUE FOR`. */
export const NEXT_VALUE_FOR = token('NEXT_VALUE_FOR');
/** `WITHIN GROUP` before `(`. */
export const WITHIN_GROUP = token('WITHIN_GROUP');
/** `IGNORE NULLS` or `RESPECT NULLS`. */
export const NULLS_TREATMENT = token('NULLS_TREATMENT');
/** `FOR SYSTEM_TIME` after a table, one token, because FOR after a query starts FOR XML or FOR JSON. */
export const FOR_SYSTEM_TIME = token('FOR_SYSTEM_TIME');
/** `FOR PATH` after a table of a graph in SHORTEST_PATH. */
export const FOR_PATH = token('FOR_PATH');
/** `(` after a table and before a table hint, the old form of the hints without WITH, such as `t (NOLOCK)`. */
export const HINT_PARENTHESIS = token('HINT_PARENTHESIS');
/** SET before `(`, which sets options of an ALTER, such as `SET (LOCK_ESCALATION = AUTO)`. SET alone starts a statement. */
export const SET_OPTIONS = token('SET_OPTIONS');
/** DROP inside the clauses of an ALTER, such as `ALTER ROLE r DROP MEMBER u` or `ALTER FULLTEXT INDEX ON t DROP (c)`. */
export const DROP_CLAUSE = token('DROP_CLAUSE');
/** ALTER before FILTER or BLOCK in ALTER SECURITY POLICY, and before COLUMN in ALTER TABLE and ALTER FULLTEXT INDEX. */
export const ALTER_CLAUSE = token('ALTER_CLAUSE');
/** `START UPDATE` of ALTER FULLTEXT INDEX, one token, because UPDATE starts a statement. */
export const START_UPDATE = token('START_UPDATE');
/** `MERGE RANGE` of a partition function, one token, because MERGE starts a statement. */
export const MERGE_RANGE = token('MERGE_RANGE');
/** AFTER or BEFORE before INSERT, UPDATE or DELETE in the clauses of a security policy, one token. */
export const DML_EVENT = token('DML_EVENT');
/** `!` before `=`, `<` or `>` with white space between them. */
export const BANG = token('BANG');
/** `IF EXISTS` before a name in DROP, one token, because IF EXISTS before `(` starts a statement. */
export const IF_EXISTS = token('IF_EXISTS');
/** `END CONVERSATION`, one token, because END alone ends a block. */
export const END_CONVERSATION = token('END_CONVERSATION');
/** `WITH CHECK OPTION` of a view, one token, because WITH after a query can also start CTEs or end a GROUP BY. */
export const WITH_CHECK_OPTION = token('WITH_CHECK_OPTION');
/** `NULL ON NULL` of JSON_OBJECT and JSON_ARRAY, one token, because NULL alone is a value there. */
export const NULL_ON_NULL = token('NULL_ON_NULL');
/** `ABSENT ON NULL`. */
export const ABSENT_ON_NULL = token('ABSENT_ON_NULL');
/** HINT_PARENTHESIS of old hints that an alias follows, as `t (NOLOCK) AS a`, which ScriptDOM and the server take. */
export const HINT_PARENTHESIS_BEFORE_ALIAS = token('HINT_PARENTHESIS_BEFORE_ALIAS');
/** `(` before SELECT: a query in brackets. */
export const QUERY_PARENTHESIS = token('QUERY_PARENTHESIS');
