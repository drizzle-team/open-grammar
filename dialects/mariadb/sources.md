# The sources of the MariaDB rules

The MariaDB server is GPL-2.0, and this library is Apache-2.0. The MariaDB change sets in `dialects/mariadb/grammar/changes/`
and the parts in `dialects/mariadb/src/` are written in the rule format of this repository, on the MySQL rules of
`dialects/mysql/`. Nothing comes from the source of the server or from a grammar that is translated from it. The rules
take the facts of the syntax from the pages below and state them in our format, without the text of the pages. The
pages are licensed under CC BY-SA 4.0 and the GNU FDL, and the pages that say "originally from fill_help_tables.sql" are
GPL-2.0 help text of the server. The answers of the servers of `tests/mariadb/conformance/` decide each case.

## Pages of the documentation

- Reserved Words, for the reserved words and the words that only Oracle mode reserves: https://mariadb.com/docs/server/reference/sql-structure/sql-language-structure/reserved-words
- Comment Syntax, for `/*!` and `/*M!`: https://mariadb.com/docs/server/reference/sql-statements/comment-syntax
- SQL_MODE, for the default sql_mode and the modes that the lexer reads: https://mariadb.com/docs/server/server-management/variables-and-modes/sql_mode
- GRANT, for the privileges, the object types, the accounts and the options: https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/grant
- CREATE TABLE, for OR REPLACE, the table options, the periods and the column attributes: https://mariadb.com/docs/server/reference/sql-statements/data-definition/create/create-table
- SELECT, for LIMIT, OFFSET and FETCH, the locking clauses and their wait options: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/selecting-data/select
- Table Value Constructors: https://mariadb.com/docs/server/reference/sql-structure/sql-language-structure/table-value-constructors
- LIMIT: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/selecting-data/limit
- Query Limits and Timeouts, for LIMIT ROWS EXAMINED: https://mariadb.com/docs/server/ha-and-performance/optimization-and-tuning/query-optimizations/query-limits-and-timeouts
- SELECT ... OFFSET ... FETCH: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/selecting-data/select-offset-fetch
- WAIT and NOWAIT: https://mariadb.com/docs/server/reference/sql-statements/transactions/wait-and-nowait
- REPLACE...RETURNING: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/changing-deleting-data/replacereturning
- DELETE: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/changing-deleting-data/delete
- UPDATE, which takes RETURNING from 13.0, which the rules do not have: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/changing-deleting-data/update
- REVOKE: https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/revoke
- DENY: https://mariadb.com/docs/server/reference/sql-statements/account-management-sql-statements/deny
- EXPLAIN: https://mariadb.com/docs/server/reference/sql-statements/administrative-sql-statements/analyze-and-explain-statements/explain
- ANALYZE Statement: https://mariadb.com/docs/server/reference/sql-statements/administrative-sql-statements/analyze-and-explain-statements/analyze-statement
- SET STATEMENT: https://mariadb.com/docs/server/reference/sql-statements/administrative-sql-statements/set-commands/set-statement
- ALTER TABLE: https://mariadb.com/docs/server/reference/sql-statements/data-definition/alter/alter-table
- DROP SEQUENCE: https://mariadb.com/docs/server/reference/sql-structure/sequences/drop-sequence
- SHOW CREATE SEQUENCE: https://mariadb.com/docs/server/reference/sql-statements/administrative-sql-statements/show/show-create-sequence
- Sequence Overview, NEXT VALUE FOR and PREVIOUS VALUE FOR: https://mariadb.com/docs/server/reference/sql-structure/sequences/sequence-overview, https://mariadb.com/docs/server/reference/sql-structure/sequences/sequence-functions/next-value-for-sequence_name and https://mariadb.com/docs/server/reference/sql-structure/sequences/sequence-functions/previous-value-for-sequence_name
- BEGIN END: https://mariadb.com/docs/server/reference/sql-statements/programmatic-compound-statements/begin-end
- Window Functions Overview: https://mariadb.com/docs/server/reference/sql-functions/special-functions/window-functions/window-functions-overview
- Window Frames: https://mariadb.com/docs/server/reference/sql-functions/special-functions/window-functions/window-frames
- CREATE SEQUENCE: https://mariadb.com/docs/server/reference/sql-structure/sequences/create-sequence
- ALTER SEQUENCE: https://mariadb.com/docs/server/reference/sql-structure/sequences/alter-sequence
- System-Versioned Tables: https://mariadb.com/docs/server/reference/sql-structure/temporal-tables/system-versioned-tables
- Application-Time Periods: https://mariadb.com/docs/server/reference/sql-structure/temporal-tables/application-time-periods
- INSERT...RETURNING: https://mariadb.com/docs/server/reference/sql-statements/data-manipulation/inserting-loading-data/insertreturning
- EXECUTE IMMEDIATE: https://mariadb.com/docs/server/reference/sql-statements/prepared-statements/execute-immediate
- Using Compound Statements Outside of Stored Programs: https://mariadb.com/docs/server/reference/sql-statements/programmatic-compound-statements/using-compound-statements-outside-of-stored-programs
- CREATE PACKAGE, for SHOW CREATE PACKAGE and the corpus: https://mariadb.com/docs/server/reference/sql-statements/data-definition/create/create-package
- VECTOR and CREATE TABLE with Vectors, for the corpus: https://mariadb.com/docs/server/reference/sql-structure/vectors/vector and https://mariadb.com/docs/server/reference/sql-structure/vectors/create-table-with-vectors
- Invisible Columns, for the corpus: https://mariadb.com/docs/server/reference/sql-statements/data-definition/create/invisible-columns
- Expanded New-Style Optimizer Hints, for the corpus: https://mariadb.com/docs/server/ha-and-performance/optimization-and-tuning/optimizer-hints/expanded-optimizer-hints
- All Releases and the maintenance policy, for the supported versions: https://mariadb.com/docs/release-notes/community-server/all-releases and https://mariadb.org/mariadb-server-12-3-11-8-11-4-and-10-11-q3-2026-maintenance-releases-and-goodbye-10-6/

## Data from the servers

- `tests/mariadb/conformance/keywords.json`: the words of `INFORMATION_SCHEMA.KEYWORDS` of each version, and whether
  PREPARE of each version takes the word as a column name, as an alias after AS and as an alias without AS. The table
  has no column for reserved words.
- The functions with a syntax of their own, such as CAST, TRIM and COUNT(*), are keywords only directly before `(`, as
  in MySQL: with white space before `(` the servers reject their special forms, and with IGNORE_SPACE they take them.
- The version comments: each version read `/*!NNNNN`, `/*!NNNNNN`, `/*M!` and `/*M!NNNNNN` with 1 to 7 digits.
- The privileges of one word that can stand before ON, and the token where the servers stop at another word there.
- The kinds of value that an option of a storage engine takes: a string, an integer, a hexadecimal number, a name or
  DEFAULT, and no `=` is a syntax error.
- The statements of MySQL that the servers reject as a whole, such as the tablespaces and CLONE, and the names of the
  functions of dynamic columns.
- The answers to the statements of `tests/mariadb/conformance/`, and the views of `structure.json`.
