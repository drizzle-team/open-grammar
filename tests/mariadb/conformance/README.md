# MariaDB conformance data

Real MariaDB servers decide which statements are valid. The tools are those of `tests/mysql/conformance/` with the
MariaDB servers of `servers.ts`: `oracle.ts`, `mysql-test.ts` and `structure.ts` here give the MySQL tools their target,
and `compare.ts` gives the comparison of `tests/mysql/conformance/conformance.ts` the MariaDB parser.

## Servers

`servers.ts` pins one official `mariadb` image per version by tag and digest: 10.11.20, 11.4.14, 11.8.10, 12.3.4 and
13.1.2. The tools start a container named `sql-oracle-mariadb-<version>`, bound to 127.0.0.1, with its data in memory,
and remove it at the end, as the MySQL tools do.

## How the oracle decides

The method is the one of `tests/mysql/conformance/README.md`: PREPARE parses each text and runs nothing, an invalid
tail and a procedure body in a database that does not exist sort the errors, and the state of the server is compared
before and after a run. These parts differ on MariaDB, and the known answers of `oracle.ts` prove each of them:

- The session sets the default sql_mode of the MariaDB manual. In a new session of the client library mysql2,
  `@@sql_mode` holds IGNORE_SPACE, which the global value does not have, so the oracle sets the session mode.
- A near text longer than 80 bytes is cut and ends with `...`. A shorter one is the rest of the statement.
- PREPARE also parses compound statements, CREATE PROCEDURE and SHOW. It answers 1295 for PREPARE, EXECUTE IMMEDIATE and
  a few others, which counts as accepted.
- The list of parser codes holds only 1064 and 1065. The other errors have a control, and 1109 for HANDLER READ of a
  table that no HANDLER OPEN opened comes after the parse, where neither control applies.
- The state is read from `information_schema.GLOBAL_VARIABLES`, `mysql.global_priv` and `mysql.servers` too.

The comparison counts as accepted the errors that depend on the server and not on the text: 1044, 1049, 1128, 1193,
1272, 1273, 1286, 1289 (a feature of debug builds) and 4081 (an unknown structured variable).

## Files

- `mysql-ported-oracle.json`, `mysql-extra-oracle.json`, `mysql-definition-oracle.json` and
  `mysql-programs-oracle.json` hold the answers of MariaDB to the statements of the MySQL corpus, in the order of the
  files of `tests/mysql/conformance/`.
- `mariadb.sql.json` holds 391 statements of our own, as `{ family, sql, sqlMode? }`, for what MariaDB adds: sequences,
  system versioning and application-time periods, RETURNING, INTERSECT and EXCEPT, Oracle mode, CREATE OR REPLACE, IF
  EXISTS and IF NOT EXISTS, EXECUTE IMMEDIATE, compound statements, packages, roles, WAIT and NOWAIT, LIMIT ROWS
  EXAMINED, table value constructors, window functions, JSON_TABLE, invisible columns, VECTOR, dynamic columns, the
  options of storage engines, SHOW, BACKUP STAGE, hints and `/*M!` comments. The families whose pages
  `dialects/mariadb/sources.md` lists were written from those pages. The others, such as SHOW, BACKUP STAGE, KILL,
  FLUSH, JSON and dynamic columns, use the words of `INFORMATION_SCHEMA.KEYWORDS`, and only the answers of the servers
  decide them. All have names and values of our own, and some are invalid on purpose. A statement that
  mysql-test also has was removed, except a statement of at most 20 characters or of keywords only. `mariadb-oracle.json`
  holds the answers: 322 accepted by 10.11.20, 326 by 11.4.14, 332 by 11.8.10, 334 by 12.3.4 and 337 by 13.1.2.
- `keywords.json` holds the words of `INFORMATION_SCHEMA.KEYWORDS` of each version and their uses, as `keywords.ts`
  writes them.
- `structure.json` holds the expressions of `tests/mysql/conformance/structure.json` and the view text of each version.
  MariaDB prints only the parentheses that its grouping needs, so two forms group alike when the text is the same.
- `differences.json` lists the statements where the parser and the servers differ, each with a reason.
- `NOTICE` names the notices of the ported statements.

## What MariaDB rejects of MySQL

Of the 14,924 statements of the MySQL corpus, some MySQL version accepts 8,975, and MariaDB rejects 1,580 of these. The largest
families are GRANT (530, the dynamic privileges of MySQL), SELECT (173), ALTER TABLE (126), CREATE TABLE (109), CREATE
PROCEDURE (35), SHOW (32), VALUES (31, ROW), TABLE (31), SET (30), ALTER USER (29), CREATE VIEW (28), CREATE USER (27),
CREATE TABLESPACE (27), CREATE FUNCTION (26) and WITH (22).

## The comparison with the parser

`run.test.ts` compares the parser with the answers of all files, with the rules of `tests/mysql/conformance/README.md`,
and checks the grouping of the operators against `structure.json`. Of 15,315 statements, 1,904 differ, and
`differences.json` lists them. Most of them are forms of CREATE TABLE, ALTER TABLE and SELECT that the rules do not
have, checks of MySQL that MariaDB does not have, and Oracle mode.

## mysql-test

The mysql-test suite of MariaDB is GPL-2.0, and nothing of it is in this repository. `mysql-test.ts` downloads the `.test`
and `.inc` files of the tag `mariadb-13.1.2`, extracts the statements and asks the servers, with the tool of
`tests/mysql/conformance/mysql-test.ts`. The directory must be outside of the repository.

On `mariadb-13.1.2`: 526,799 statements, of which 25,645 expect an error and 2,655 have unresolved variables. 174,461
distinct statements remain, 6,282 of them under another delimiter. 10.11.20 accepts 168,088 of them. The parser differs
on 6,614 statements, mostly forms that MariaDB accepts and the rules do not have yet, and the splitter
does not keep 113 of the accepted statements under another delimiter as one statement.

## Regenerate

```sh
node tests/mariadb/conformance/oracle.ts tests/mysql/conformance/ported.json tests/mariadb/conformance/mysql-ported-oracle.json
node tests/mariadb/conformance/oracle.ts tests/mysql/conformance/extra.sql.json tests/mariadb/conformance/mysql-extra-oracle.json
node tests/mariadb/conformance/oracle.ts tests/mysql/conformance/definition.sql.json tests/mariadb/conformance/mysql-definition-oracle.json
node tests/mariadb/conformance/oracle.ts tests/mysql/conformance/programs.sql.json tests/mariadb/conformance/mysql-programs-oracle.json
node tests/mariadb/conformance/oracle.ts tests/mariadb/conformance/mariadb.sql.json tests/mariadb/conformance/mariadb-oracle.json
node tests/mariadb/conformance/keywords.ts
node tests/mariadb/conformance/structure.ts
node tests/mariadb/conformance/mysql-test.ts [download directory]
node tests/mariadb/conformance/compare.ts [answers.json]
```
