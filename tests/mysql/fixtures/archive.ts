// Adds the statement ARCHIVE TABLE name, with the new keyword ARCHIVE, which stays a name and an alias without AS.
import { addAlternatives, keyword, rule, sequence } from '../../../generator/rules.ts';
import { TABLE } from '../../../dialects/mysql/grammar/keywords.ts';
import { qualified_name } from '../../../dialects/mysql/grammar/names.ts';
import { statement } from '../../../dialects/mysql/grammar/statements.ts';

export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const archive_statement = rule(() => sequence(ARCHIVE, TABLE, qualified_name));

export const archiveStatement = addAlternatives(statement, archive_statement);
