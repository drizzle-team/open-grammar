// Names and aliases. Every keyword can be a name: the parser takes a keyword that it cannot shift as its fallback,
// IDENT or KEYWORD_NAME, so the rules name no keyword here.
import { choice, list, rule, sequence } from '../../../generator/rules.ts';
import { query_parameter } from './expressions.ts';
import { AS } from './keywords.ts';
import { IDENT, KEYWORD_NAME, QUOTED_IDENT } from './tokens.ts';

/** A name: a word, a keyword, or a name in quotes. */
export const name = rule(() => choice(IDENT, QUOTED_IDENT, KEYWORD_NAME));

/** A name, or a query parameter of the type Identifier that stands for one: `{name:Identifier}`. */
export const name_or_parameter = rule(() => choice(name, query_parameter));

/** `name` or `database.name`. */
export const qualified_name = rule(() =>
	choice(name_or_parameter, sequence(name_or_parameter, '.', name_or_parameter))
);

export const name_list = rule(() => list(name, { separator: ',' }));

/** An alias without AS cannot be a word of `ParserAlias::restricted_keywords`, and a quoted name always can. */
export const bare_alias = rule(() => choice(IDENT, QUOTED_IDENT));

/** An alias with AS, or one without AS where the parser allows it. */
export const alias = rule(() => choice(bare_alias, sequence(AS, name)));
