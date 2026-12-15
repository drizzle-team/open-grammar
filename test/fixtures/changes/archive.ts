// Adds ARCHIVE TABLE a, b [CASCADE], with an inline list and an inline optional part.
import { addAlternatives, keyword, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { qualified_name } from '../../../grammar/postgres/names.ts';
import { stmt } from '../../../grammar/postgres/start.ts';
import { CASCADE, TABLE } from '../../../grammar/postgres/tokens.ts';

export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const ArchiveStmt = rule(() => sequence(ARCHIVE, TABLE, list(qualified_name, { separator: ',' }), optional(CASCADE)));

export const archiveStatement = addAlternatives(stmt, ArchiveStmt);
