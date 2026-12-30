// Names. A name is a bare word, a name in brackets or in double quotes, or an unreserved keyword, which falls back to IDENT.
import { choice, list, rule, sequence } from '../../../generator/rules.ts';
import * as t from './tokens.ts';

export const name = rule(() => choice(t.IDENT, t.QUOTED_IDENT));

/**
 * A name of up to four parts: server, database, schema and object. A part can be empty, as in `db..t`. A column can have
 * a fifth part: `server.db.schema.table.column`. A grammar check counts the parts.
 */
export const qualified_name = rule(() =>
	choice(
		name,
		sequence(list('.'), name),
		sequence(qualified_name, '.', name),
		sequence(qualified_name, empty_parts, name),
	)
);
/** The dots of the empty parts, `..` or `...`. */
export const empty_parts = rule(() => sequence('.', list('.')));

export const name_list = rule(() => list(name, { separator: ',' }));

/** A list of column names in brackets. */
export const column_list = rule(() => sequence('(', name_list, ')'));
