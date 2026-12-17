import type { Dialect } from '../../../shared/parser/dialect.ts';
import { sqliteChecks } from './checks.ts';
import { createSqliteDialect } from './create-dialect.ts';
import { tables } from './generated/tables.ts';
import { keywordTokens } from './keywords.ts';

/** The SQLite dialect of the default build. SQLite has no error codes, so its errors have no `code`. */
export const sqliteDialect: Dialect = createSqliteDialect(tables, keywordTokens, sqliteChecks);
