// Adds ARCHIVE TABLE a, b [CASCADE], with an inline list and an inline optional part.
import { CASCADE, qualified_name, stmt, TABLE } from '../../../../dialects/postgres/grammar/postgres.ts';
import { addAlternatives, keyword, list, optional, rule, sequence } from '../../../../generator/rules.ts';

export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const ArchiveStmt = rule(() =>
	sequence(ARCHIVE, TABLE, list(qualified_name, { separator: ',' }), optional(CASCADE))
);

export const archiveStatement = addAlternatives(stmt, ArchiveStmt);
