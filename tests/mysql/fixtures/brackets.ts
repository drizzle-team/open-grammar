// Replaces TRUNCATE [TABLE] name with a form that takes `[name]` after the name. `[` and `]` are punctuation that no
// rule of the base uses.
import { truncate_statement } from '../../../dialects/mysql/grammar/definitions.ts';
import { TABLE, TRUNCATE } from '../../../dialects/mysql/grammar/keywords.ts';
import { identifier, qualified_name } from '../../../dialects/mysql/grammar/names.ts';
import { optional, replaceRule, sequence } from '../../../generator/rules.ts';

export const truncateStatement = replaceRule(truncate_statement, {
	expected: sequence(TRUNCATE, optional(TABLE), qualified_name),
	replacement: sequence(TRUNCATE, optional(TABLE), qualified_name, optional(sequence('[', identifier, ']'))),
});
