// Identifiers, qualified names and aliases.
import { choice, list, rule, sequence } from '../../../generator/rules.ts';
import { alias_keyword, AS, BINARY, non_reserved_keyword } from './keywords.ts';
import * as t from './tokens.ts';
import { IDENT, STRING_LITERAL } from './tokens.ts';

/**
 * A name: an identifier, or a keyword that some supported version does not reserve. The lexer makes a word directly
 * after `.` an identifier, so `t.select` names a column. ADDDATE, SESSION_USER, SUBDATE, SYSTEM_USER and ST_COLLECT
 * are tokens only directly before `(`, and the servers take them as names there, as in `CREATE TABLE subdate(a INT)`.
 */
export const identifier = rule(() =>
	choice(IDENT, non_reserved_keyword, t.ADDDATE, t.SESSION_USER, t.SUBDATE, t.SYSTEM_USER, t.ST_COLLECT)
);

/** `column`, `table.column` or `schema.table.column`. */
export const column_ref = rule(() =>
	choice(identifier, sequence(identifier, '.', identifier), sequence(identifier, '.', identifier, '.', identifier))
);

/** A table, view or other schema object: `name` or `schema.name`. */
export const qualified_name = rule(() => choice(identifier, sequence(identifier, '.', identifier)));

/** The alias of a result column. A string can be one, and without AS it cannot be MEMBER or SOUNDS. */
export const target_alias = rule(() =>
	choice(IDENT, alias_keyword, STRING_LITERAL, sequence(AS, identifier), sequence(AS, STRING_LITERAL))
);

/** The alias of a table. It cannot be a string. */
export const alias_clause = rule(() => choice(IDENT, alias_keyword, sequence(AS, identifier)));

export const name_list = rule(() => list(identifier, { separator: ',' }));
export const name_list_in_parentheses = rule(() => sequence('(', name_list, ')'));

/** The name of a character set or a collation. */
export const encoding_name = rule(() => choice(identifier, STRING_LITERAL, BINARY));
