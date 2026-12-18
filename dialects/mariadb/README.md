# MariaDB

The MariaDB dialect parses the SQL that any of the MariaDB servers 10.11.20, 11.4.14, 11.8.10, 12.3.4 and 13.1.2
accepts: the four long-term releases that MariaDB maintains and the newest stable release. 10.6 reached the end of its
life on 2026-07-06, so it is not supported. The MariaDB server is GPL-2.0, so the rules are our own: a change set on the
MySQL rules of `dialects/mysql/`, written from the MariaDB documentation and the answers of real servers.
`dialects/mariadb/sources.md` names the pages. The entry point `./mariadb` gives `parse`, `tokenize`, `mariadbDialect`
and `createMariadbDialect`. The dialect has no AST, no document and no format yet.

- `src/`: the dialect. It takes the lexer, the splitter, the token filter and the checks of MySQL, with the words of
  MariaDB (`keywords.ts`), its version comments (`lexer.ts`), its own tokens of the filter (`token-filter.ts`), its own
  checks (`checks/`) and its own tables. A consumer of `./mysql` loads no file of this directory, and `./mariadb` loads
  no MySQL tables: `tests/package/package.test.ts` checks both.
- `grammar/`: `index.ts` adds the change sets of `changes/` to the grammar of the MySQL dialect.

The tests are in `tests/mariadb/`, and `tests/mariadb/conformance/README.md` describes the judge, the data and the
comparison.

## The grammar

```
dialects/mysql/grammar/index.ts + dialects/mariadb/grammar/changes/*.ts  --npm run generate -- mariadb-->  dialects/mariadb/src/generated/tables.ts
```

The change sets by topic:

- `keywords.ts`: the keywords of MariaDB that the MySQL rules lack, and the words that MariaDB reserves in another way
  than MySQL. A keyword is reserved when every supported version knows it and none takes it as a column name. The MySQL
  keywords that MariaDB does not know are names: the lexer of MariaDB never gives their tokens.
- `queries.ts`: no TABLE statement, VALUES without ROW, FOR UPDATE and LOCK IN SHARE MODE with WAIT, NOWAIT and SKIP
  LOCKED, LIMIT with ROWS EXAMINED, OFFSET and FETCH, FOR SYSTEM_TIME after a table, window functions whose name is no
  keyword, NEXT VALUE FOR and PREVIOUS VALUE FOR, and the functions of sequences and dynamic columns whose names are
  keywords.
- `writes.ts`: RETURNING of INSERT, REPLACE and DELETE, and no row alias. The rows of INSERT and REPLACE are the table
  value constructor of `queries.ts`.
- `security.ts`: the privileges of MariaDB, PACKAGE and PACKAGE BODY as objects, the limits of an account after WITH, DENY
  and REVOKE DENY, and REVOKE ADMIN OPTION FOR.
- `tables.ts`: the options that a storage engine defines (`name = value` with a name that is no keyword), TRANSACTIONAL,
  PAGE_CHECKSUM and SEQUENCE, system versioning of tables and columns, and periods.
- `definitions.ts`: sequences, SHOW CREATE SEQUENCE and SHOW CREATE PACKAGE, and no tablespaces, log file groups, spatial
  reference systems, resource groups, CLONE and IMPORT TABLE.
- `programs.ts`: BEGIN NOT ATOMIC, the compound statements outside of stored programs, and EXECUTE IMMEDIATE.
- `administration.ts`: EXPLAIN EXTENDED and PARTITIONS, ANALYZE of a statement and SET STATEMENT ... FOR.

The token filter of MySQL runs first, and the MariaDB filter then gives these tokens: CREATE OR REPLACE is one token
CREATE, because MariaDB takes OR REPLACE after CREATE of most objects; FOR before SYSTEM_TIME, WITH before SYSTEM
VERSIONING, PERIOD before FOR or IF, OFFSET with ROW or ROWS two tokens later, and VALUES between two `(` get tokens of
their own, because one token of lookahead cannot tell them from FOR UPDATE, a query after a table, a column named period,
the offset of LIMIT and the function VALUES().

## The lexer and the options

`parse` and `tokenize` take `{ sqlMode, version }`, as in MySQL, and the version defaults to 13.1.2. The default sql_mode
of the servers is STRICT_TRANS_TABLES, ERROR_FOR_DIVISION_BY_ZERO, NO_AUTO_CREATE_USER and NO_ENGINE_SUBSTITUTION, and no
flag of it changes the parse. A version comment is `/*!` or `/*M!`, then five or six digits; with fewer than five
digits, the digits are SQL. MariaDB skips `/*!` with five digits from 50700 to 99999, which are versions of MySQL, and
reads `/*M!` with any version up to its own. MariaDB has no `$$` strings, so `$` is a character of a name.

## Oracle mode

sql_mode ORACLE changes the grammar of stored programs to PL/SQL, adds the operators and functions of Oracle, and makes
BODY, ELSIF, GOTO, MINUS, OTHERS, PACKAGE, RAISE, ROWNUM, ROWTYPE and SYSDATE reserved. That is a second grammar of
programs, about as large as the programs of MySQL, so it is out of scope for now: the parser reads every text with the
grammar of the default mode. The corpus holds statements of Oracle mode, and their differences are known.

## Not parsed

The parser rejects these forms, which the servers accept: CREATE PACKAGE and CREATE PACKAGE BODY, which the default mode
takes from 11.4, FOR loops and the anchored types (`TYPE OF`, `ROW TYPE OF`) of programs, IF NOT EXISTS and IF EXISTS
inside ALTER TABLE and in CREATE INDEX, DROP INDEX and RENAME TABLE, WAIT and NOWAIT on data definition, RETURNING of
UPDATE, the functions of dynamic columns with AS, WITHIN GROUP, and the forms that `tests/mariadb/conformance/differences.json`
lists.

## Splitter

The splitter of MySQL keeps the semicolons of a body in its statement. In MariaDB a body also follows CREATE OR REPLACE,
CREATE PACKAGE and CREATE PACKAGE BODY, and BEGIN NOT ATOMIC, IF, CASE, LOOP, WHILE and REPEAT start a compound
statement with a body outside of a stored program.

## A new version

1. Pin the image of the new version by tag and digest in `tests/mariadb/conformance/servers.ts`.
2. Run the commands of "Regenerate" in `tests/mariadb/conformance/README.md`, then regenerate the keyword change set and
   `src/keywords.ts` from `keywords.json`, as `tests/mariadb/parse.test.ts` checks them.
3. Run `npm run generate -- mariadb` and the tests, and decide each new difference.
