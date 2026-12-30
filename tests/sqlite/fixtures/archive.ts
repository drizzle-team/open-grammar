// Adds the statement ARCHIVE TABLE name, with the new keyword ARCHIVE, which stays a name.
import { cmd, fullname, TABLE } from '../../../dialects/sqlite/grammar/sqlite.ts';
import { addAlternatives, keyword, rule, sequence } from '../../../generator/rules.ts';

export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const archive_statement = rule(() => sequence(ARCHIVE, TABLE, fullname));

export const archiveStatement = addAlternatives(cmd, archive_statement);
