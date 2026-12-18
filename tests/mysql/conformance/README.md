# MySQL conformance data

Real MySQL servers decide which statements are valid. The data here holds
statements and the answer of each supported server version.
`tests/mysql/conformance/run.test.ts` compares the MySQL parser with these
answers (see "The comparison with the parser" below). The MariaDB tools of
`tests/mariadb/conformance/` use `servers.ts`, `oracle.ts`, `conformance.ts`,
`structure.ts` and `mysql-test.ts` with their own target.

## Servers

`tests/mysql/conformance/servers.ts` pins one official `mysql` image per version
by tag and digest: 8.0.46, 8.4.13 and 9.7.4. The tools start a container
named `sql-oracle-mysql-<version>`, bound to 127.0.0.1, with its data in
memory. They start one version at a time and remove the container at the
end. A container with that name that is already running is used and left
running.

## Files

- `ported.json` holds the input statements of the parser tests of Dolt,
  TiDB and Vitess. Each entry is `{ file, line, sql, sqlMode? }`. `file` is
  the repository and the path, and `line` is the line of the statement in
  that file.
- `sources.json` names the commit, the SHA-256 hash and the copyright of
  each source file, with the counts below.
- `extra.sql.json` holds statements of our own, as `{ family, sql, sqlMode? }`.
- `definition.sql.json` holds statements of our own for data definition, in
  the same form.
- `programs.sql.json` holds statements of our own for stored programs,
  accounts, sessions and administration, in the same form.
- `ported-oracle.json`, `extra-oracle.json`, `definition-oracle.json` and
  `programs-oracle.json` hold one object per statement, in the same order,
  with one answer per server version.
- `keywords.json` holds the words of `INFORMATION_SCHEMA.KEYWORDS`, as
  `{ word, reserved }`. `reserved` has one flag for each version that knows
  the word.
- `structure.json` holds expressions and the text that each version printed
  for them, as `{ expression, sqlMode?, printed }`.
- `joins.json` holds chains of joins and the text that each version printed
  for them, as `{ from, printed }`.
- `names.sql.json` holds statements of our own about the rules of names, in the form of `extra.sql.json`. None of
  them is in mysql-test, except statements of at most 20 characters.
- `names-oracle.json` holds the answers of 9.7.4 for the name problems, and `name-differences.json` the known false
  problems (see "Name problems" below).
- `NOTICE` holds the notices of the ported files.
- `differences.json` lists the statements where the parser and the servers
  differ, each with a reason.

An answer is `{ "accepted": true }` or
`{ "accepted": false, "code", "message", "position" }`. The `code` is the
MySQL error number. The `position` is a UTF-16 offset from 0 into `sql`, or
`null` if the message gives none or gives more than one. A statement
without `sqlMode` was checked with the default sql_mode of these versions,
`ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION`.
No flag of it changes the grammar.

## How the oracle decides

`tests/mysql/conformance/oracle.ts` never runs a statement. It works as a user
that may only read one empty database, and that database is the default
database of the session. Only errors that the parser raises count as
rejections. For each statement:

1. `PREPARE` parses the text as a statement at the top level and then
   resolves its names. It never runs it. The text goes in through a hex
   literal, so that no sql_mode changes its quoting.
2. If `PREPARE` succeeds, or answers 1295 ("not supported in the prepared
   statement protocol"), the statement is accepted. The oracle proves that
   both answers come after a complete parse: the same text with an invalid
   tail gives 1064 every time.
3. 1064 is a syntax error. The statement is rejected.
4. Any other error came either from the parser or from a later step, such as
   a missing table. Two controls sort it:
   - The same text with an invalid tail. If the error stays, the parser
     raised it before it reached the end.
   - A wrapper, `CREATE PROCEDURE sql_oracle_missing.p() <statement>`. The
     server parses the body of a procedure but does not resolve its names,
     and the database does not exist. If the wrapper fails only on that
     database, the parse passed. If it gives the same error, the parser
     raised the error.
5. A few statements fit neither control, for example a statement that a
   procedure body cannot hold. `parserCodes` in the oracle decides them. Each
   code in that list was proven by a control on the ported suites.

Three details come on top:

- `PREPARE` allows `?` placeholders, and a statement at the top level does
  not. For a text with `?`, the wrapper gives the answer at the top level.
- The parser checks some privileges, for example the PROCESS privilege for
  `SHOW PROCESSLIST`. When the answer is such an error, the statement is
  checked again as root. `PREPARE` as root does not run anything either.
- For some statements, such as `SET GLOBAL`, `PREPARE` answers OK and keeps
  no statement. The invalid tail shows that the parse passed.

Before and after a run, the oracle checks a list of statements with known
answers, for each method above. It also compares the global variables, the
databases, the accounts, the routines, the events, the tables and the
number of prepared statements of the server. A difference stops the run.

### Errors that the parser raises

Besides 1064, the parser raised these errors on the ported suites, our own
statements and mysql-test: 1044, 1054, 1059, 1065, 1066, 1067, 1074, 1101,
1105, 1109, 1115, 1128, 1193, 1221, 1225, 1234, 1235, 1248, 1253, 1273,
1286, 1294, 1300, 1302, 1310, 1313, 1314, 1319, 1327, 1330, 1338, 1350,
1351, 1363, 1391, 1407, 1413, 1415, 1426, 1427, 1470, 1480, 1492, 1504,
1525, 1531, 1564, 1582, 1584, 1653, 1657, 1690, 1791, 1800, 1801, 1818,
3554, 3566, 3708, 3709, 3710, 3714, 3770, 3854, 3953, 3980, 6006, 6448,
6477, 6484, 6512 and 6513.

Most of them are checks in grammar actions: a wrong number of arguments to a built-in
function (1582), an unknown system variable (1193), an unknown collation
(1273), an unknown storage engine (1286) or a label that does not match
(1310). Some of them depend on the server and not on the text:

- 1193, 1286 and 1128 depend on the plugins and the build of the server,
  for example `debug` exists only in debug builds, and 1128 names a
  full-text parser that is not installed.
- 1049 for `EXPLAIN FOR SCHEMA name` depends on the databases that exist.
- 1227 and 1044 can depend on the privileges of the user, so the oracle
  checks them again as root. 1044 for `information_schema` stays for root.

The answers keep the code, so a test can treat these codes as it chooses.

### Positions

A 1064 message ends with `near '<text>' at line <n>`. The text is the rest
of the statement from the token that failed, cut at 80 bytes. The server
drops white space at the start, and white space and semicolons at the end,
before it parses, and its line numbers count from the first character that
it keeps. If the text is shorter than the cut, it is the end of the
statement and gives the position. Otherwise the text must be found once on
that line. All 1064 answers of the ported suites have a position.

## Structure

`tests/mysql/conformance/structure.ts` creates a view for each expression over
the varchar columns `a`, `b`, `c` and `d`, and reads `SHOW CREATE VIEW`. The
server prints every operator in parentheses. It also writes a column in a
boolean context as `(0 <> a)` and `NOT a` as `(0 = a)`. Each bare form is
listed with its groupings, and in every case it prints the same as one of
them. The three versions print the same text for every case. The server
prints `a or b or c` and `a and b and c` as one list, so the forms
`a or (b or c)` and `a and (b and c)` show nothing and are left out. The
text shows these facts:

- `a or b and c` groups as `a or (b and c)`.
- `not a = b` is `not (a = b)`. With `HIGH_NOT_PRECEDENCE` it is
  `(not a) = b`.
- `!a = b` is `(!a) = b` in both modes.
- `a between b and c and d` is `(a between b and c) and d`.
- `a || b` is `or`. With `PIPES_AS_CONCAT` it is `concat(a, b)` and binds
  tighter than `=`.
- `- a ^ b` is `(- a) ^ b`, and `a * b ^ c` is `a * (b ^ c)`.
- `a = b collate x` is `a = (b collate x)`, and `- a collate x` is
  `- (a collate x)`.
- `interval 1 day + a` prints as `a + interval 1 day`, so the view does not
  keep the order of the operands. `a + interval b + 1 day` is
  `a + interval (b + 1) day`.

## Ported suites

`tests/mysql/conformance/port.ts` reads the files at a pinned commit and takes
the input texts only:

- Dolt and Vitess: the values of `input:` and `query:`, and the statement
  lists `queries` (Dolt) and `validSQL` (Vitess).
- TiDB: the first string of each case of the form `{"sql", true, ...}` or
  `{"sql", false, ...}`.

Values that are not made only of string literals, format templates and
lists of single words are not taken. The cases of the Dolt lists for
ANSI_QUOTES and PIPES_AS_CONCAT get that sql_mode. Vitess
`select_cases.txt` is not ported, because some of its statements come from
mysql-test.

A statement that also appears in mysql-test (`.test` and `.inc` files of
`mysql-9.7.4`) is removed. Two statements are the same when they differ
only in white space, letter case and a final semicolon. A statement of at
most 20 characters after this normalization stays, because such statements
are too generic to come from one source, for example `select 1` or
`drop table t1`.

| Suite | Cases | Distinct | Also in mysql-test | Kept as generic | Kept |
|---|---|---|---|---|---|
| Dolt | 2,667 | 2,620 | 131 | 71 | 2,560 |
| TiDB | 4,449 | 4,369 | 190 | 89 | 4,268 |
| Vitess | 1,979 | 1,953 | 110 | 65 | 1,908 |

Accepted statements per version:

| Suite | 8.0.46 | 8.4.13 | 9.7.4 |
|---|---|---|---|
| Dolt | 1,716 | 1,712 | 1,718 |
| TiDB | 2,177 | 2,178 | 2,183 |
| Vitess | 1,519 | 1,513 | 1,514 |

33 ported statements get different answers from different versions.

## Joins

`tests/mysql/conformance/structure.ts` also creates a view for each case of
`joins.json`, `SELECT 1 FROM <from>`, over the tables `a`, `b`, `c` and `d`
(columns `id` and `ax`, `bx`, `cx` or `dx`) and `n1 (k, x)`, `n2 (k, y)` and
`n3 (x, y, z)`, and reads `SHOW CREATE VIEW`. The server prints every join in
parentheses, a RIGHT JOIN as a LEFT JOIN with its sides swapped, a NATURAL
join and USING as ON, and a comma as a join. The three versions print the
same text for every case. The text shows that a join without ON or USING
joins the table on its left: `a join b join c on x` groups as
`(a join b) join c on x`, also through a chain of such joins and with LEFT,
RIGHT, NATURAL and STRAIGHT_JOIN after them, and a join with ON or USING
keeps its right side: `a join b join c on x on y` groups as
`a join (b join c on x) on y`. `tests/mysql/ast/joins.test.ts` compares the
join trees of the AST with these texts.

## Statements of our own

`extra.sql.json` covers families that the ported suites have few statements
for: stored functions, procedures, triggers, events, XA, HANDLER, spatial
types and reference systems, partitions, roles, replication, optimizer
hints, version comments, sql_mode, and the additions of 8.4 and 9.x
(`VECTOR`, JavaScript routines and libraries, JSON duality views, masking
policies, `GROUPING SETS`, `QUALIFY`, `TABLESAMPLE`, `EXPLAIN ... INTO`),
and the forms of queries and writes where a local run of mysql-test found a
difference that the other statements do not show. The family `queries` also
holds the forms whose answers decide a field of the AST, such as LIMIT with
an offset in UPDATE and DELETE.
The statements were written from the syntax descriptions of the MySQL
manual, with names and values of our own. Some of them are invalid on
purpose. None of them is in mysql-test, except statements that are made
only of keywords and names that the server defines, such as
`ALTER INSTANCE ROTATE INNODB MASTER KEY`, and statements of at most 20
characters. 404 statements: 303 accepted by 8.0.46, 313 by 8.4.13 and 333 by
9.7.4. 42 get different answers from different versions.

## Statements of our own for data definition

`definition.sql.json` holds 2,914 statements for CREATE, ALTER, DROP, RENAME
and TRUNCATE of tables, indexes, views, databases, tablespaces, log file
groups, servers, spatial reference systems and resource groups. They ask
the servers about the forms that the syntax of the manual does not decide:
each option of a table with each kind of value, the options of each
statement, the order of the modifiers of a view, what each DROP takes, the
partition operations of ALTER TABLE with and without other commands, the
values of partitions, the attributes of columns, the types, and the forms
of 9.x such as external tables and JSON duality views. They were written
for this purpose with names and values of our own. A statement that also
appears in mysql-test was removed. 702 are accepted by 8.0.46, 704 by
8.4.13 and 739 by 9.7.4, and 37 get different answers from different
versions.

## Statements of our own for stored programs and administration

`programs.sql.json` holds 2,860 statements for stored programs, accounts,
sessions and administration. They ask the servers about the forms that the
syntax of the manual does not decide: how each version reads `$$` and
`$tag$`, the body language and its errors, which statements a procedure, a
function, a trigger and an event can hold, the forms of users, roles,
GRANT, REVOKE, SET, SHOW, EXPLAIN, XA, the replication statements and their
option values, the host and the port of CLONE, the data types of parameters, and each non-reserved keyword
as the name of a role and as a privilege. They were written for this
purpose with names and values of our own. A statement that also appears in
mysql-test was removed, except statements of at most 20 characters. 2,418
are accepted by 8.0.46, 2,420 by 8.4.13 and 2,450 by 9.7.4, and 54 get
different answers from different versions.

## The comparison with the parser

`tests/mysql/conformance/conformance.ts` compares the parser with the answers. It
compares the statements of the kinds that the grammar covers, found by the
first keyword after opening parentheses: the queries and writes, CREATE,
ALTER, DROP and RENAME of tables, indexes, views, databases, tablespaces,
log file groups, servers, spatial reference systems, resource groups,
procedures, functions, triggers, events, libraries, users, roles and masking
policies, and every other statement of `coveredKinds`, also the texts that
start with no keyword and the statements of other databases, such as ADMIN
of TiDB. The statements of the repository and of mysql-test have no other
kind today, so none is skipped. For CREATE, ALTER, DROP
and RENAME, the kind is the keyword and the first word that names an object
(`objectWords`), after the account of DEFINER. It skips the other statements
and counts them by kind.

- The servers accept a statement when one version accepts it. Errors that
  depend on the server and not on the text count as accepted: 1044, 1049,
  1128, 1193, 1273 (the test collations of debug builds), 1286, 1584, 3554,
  and 1109 for a table of information_schema.
- A statement that every version rejects with 1064 must get a syntax or
  lexical error from the parser, at the position of the newest version when
  the message gives one. Every other code must get a check error.
- A text with a version comment or a `$` is parsed with the `version` option
  of each server, and it is accepted when one version accepts it, because the
  versions read `$$` in different ways.
- The servers read one statement, so a second statement in a text is an
  error at its start.
- The oracle answers a text with `?` as the top level does, where `?` is a
  syntax error. The parser takes `?` as a parameter of a prepared
  statement, so a syntax error at a `?` counts as accepted.

`node tests/mysql/conformance/conformance.ts [answers.json]` prints the new
differences, for the repository data or for the answers of mysql-test.
On the answers of `mysql-9.7.4`, all 178,432 statements are compared, and
the parser agrees with the servers on all of them but two: an empty text,
which the servers answer with 1065, and an ALTER TABLE that converts the
table to the default character set with the collation of another character
set. The default character set depends on the server.

For the statements under another delimiter, the tool also checks that the
splitter keeps each statement that a server accepts as one statement, alone
and between DELIMITER lines with its delimiter. On `mysql-9.7.4` it keeps all
5,120 of them.

## mysql-test

mysql-test is GPL-2.0. Nothing of it is in this repository: no statement,
no answer and no example. `tests/mysql/conformance/mysql-test.ts` downloads the
`.test` and `.inc` files of the tag `mysql-9.7.4` with a sparse Git checkout,
extracts the statements of the `.test` files, runs the oracle and writes the
answers next to the download. The directory must be outside of the
repository, and the tool refuses one inside it. The default is
`~/.cache/open-grammar-mysql-test`.

The extraction reads the mysqltest language: `#` lines are comments, `--`
lines are commands, and everything else ends at the current delimiter. A
statement under a delimiter other than `;` keeps that delimiter in the
field `delimiter`. It skips and counts the statements after `--error`, and
the `eval` statements whose variables have no constant value from `let`. No
script of the download is run.

On `mysql-9.7.4`: 547,689 statements, of which 36,200 expect an error and
6,427 have unresolved variables. 178,432 distinct statements remain, 5,120
of them under another delimiter. 8.0.46 accepts 169,567 of them, 8.4.13
169,963 and 9.7.4 170,681. 1,122 get different answers from different
versions. Most rejections by 9.7.4 are 1193 (5,505, mostly variables of
debug builds and plugins that are not loaded) and 1286 (1,726, storage
engines that are not loaded). 280 are 1064.

## The summary

`dialects/mysql/tools/summary.ts [version]` runs each statement of the
files above that the summary calls a read on a server with super_read_only,
in a container of its own, and counts the answers by error code. A server
refuses a write with error 1290, so such an answer is a write that the
summary misses. The other errors, such as a table that does not exist, end
the statement before it runs. On the three versions, no read is refused:
2,883 reads on 9.7.4 and 8.4.13, of which 1,947 run, and 2,887 on 8.0.46,
of which 1,956 run.

## Name problems

`tests/mysql/conformance/names.ts` compares the name problems of the document with the server. It takes the statements of
`ported.json`, `extra.sql.json`, `definition.sql.json`, `programs.sql.json` and `names.sql.json` that parse without
errors to an AST of a query, INSERT, REPLACE, UPDATE, DELETE or CREATE TABLE ... SELECT, or of a statement that names
tables or columns outside a query: ALTER TABLE, CREATE INDEX, CREATE TABLE, CREATE TABLE ... LIKE, CREATE TRIGGER, CREATE
VIEW, ALTER VIEW, RENAME TABLE, TRUNCATE, DROP TABLE, DROP VIEW, DROP INDEX, LOCK TABLES, HANDLER ... OPEN, LOAD DATA,
ANALYZE, CHECK, CHECKSUM, OPTIMIZE and REPAIR TABLE, SHOW, SHOW CREATE, DESCRIBE, FLUSH TABLES with tables, CACHE INDEX,
LOAD INDEX, SET of user variables and DO. A statement of the second group that names a system database is left out, and
so are GRANT and REVOKE, which change the accounts of the server, and CALL, which needs a procedure. The corpus has no
schema, so the tool builds the tables that each statement needs. A table of the statement gets each column that the
statement qualifies with its name or alias, and the first table of the statement gets each column without a qualifier.
A name that the statement itself defines gets no column: an alias of a select list, and a column of a CTE, of a derived
table, of JSON_TABLE and of a row alias. The names of USING go to the first table of each side. A CTE name and a name of
a system database give no table. The tables and columns that the statement names outside a query, as `statementNames`
of the dialect gives them, get a table and a column too, but not the table that CREATE TABLE creates. The statements of
`names.sql.json` share fixed tables instead, `t (a, b, c)`, `u (a, d)`, `T (z)`, `n1 (k, x)` and `n2 (k, y)` and
`q.t (a, e)`, so that two tables have columns of the same name.

For each statement, the tool creates the tables with `varchar(64)` columns in empty databases on 9.7.4, with the current
database `sql_names` and lower_case_table_names 0. It asks PREPARE for a query, which resolves the names and runs
nothing. PREPARE does not resolve the names of the second group, so the tool runs those statements in the empty
databases, and then opens a new session, so that no transaction, lock or handler stays open. ANALYZE, CHECK, OPTIMIZE and
REPAIR TABLE, CACHE INDEX and LOAD INDEX report a missing table in a row of their result, which counts as error 1146. It
asks a second time with the same tables, each with only one column `sql_names_filler`. The columns of the first variant
come from the AST, so a name that the AST takes for a column by mistake gets a column there and can never be a false
problem. In the second variant the server alone decides which names are columns. The tool writes the tables and both
answers of each statement to `names-oracle.json`. `tests/mysql/conformance/names.test.ts` gives the same tables to the
document as its schema description, with `lowerCaseTableNames: 0`, and compares both variants without a server.

The answer sorts each statement. The server resolves the statement: each name problem is false. Errors 1054, 1052,
1146, 1051, 1091 (DROP COLUMN), 1072 (a column of a key) and 1824 (the table of a foreign key) are errors of names: a
statement without a problem is a miss, and a statement whose problems do not include the message of the server has
another message. Every other error, such as a missing function (1305) or ONLY_FULL_GROUP_BY (1055), counts in neither
group. The server stops at the first error, so such a statement can also hide an error of a name.

Of 5,292 statements, the server resolves 3,898 with the columns of the statements, and 2,965 with only the filler
column. The document reports no problem on any of them. The server rejects 383 and 1,504 of them for a name. With the
columns of the statements, the document gives no problem for 108, and the same message for the others. With only the
filler column, it gives no problem for 153 and another message for 11. The misses have these causes:

- The name of an index, a primary key or a foreign key of DROP INDEX and ALTER TABLE, which the description does not hold.
- A table or a column of a statement that the document does not check: the table of ALTER VIEW, which the knowledge
  takes for a definition of the view, the table of REFERENCES of a column, which only some versions check, the columns
  of a CHECK constraint and of partitions, whose message names a constraint, and DROP TEMPORARY TABLE of a table that
  exists but is no temporary table.
- The names of USING that one side does not have. The document does not check them.
- HAVING sees only the columns of GROUP BY, of the select list and of the aggregates. The document does not check this
  limit.
- A name with a database before the table, such as `a.b.c`, `a.b.*` and `dev.v.1`, whose database and table the FROM
  list does not have. The document proves no such qualifier.
- An output column without an alias that is not a column has the text of its expression as its name, such as `1`.
- A column of a table of `information_schema`, which the description does not hold.

Most other messages come from USING: the server checks it first and stops there, and the document reports the names
after it. `t.a` of two tables named `t`, where neither has `a`, is an unknown column for the server and ambiguous for
the document. For ALTER JSON DUALITY VIEW of a missing view, the server reports the view first.

```sh
node tests/mysql/conformance/names.ts --oracle
node tests/mysql/conformance/names.ts [--write]
```

## Completion

`completion-oracle.json` holds the answers for the completion, which
`tests/mysql/conformance/completion.test.ts` reads. `tests/mysql/conformance/completion.ts`
writes it with `--oracle`, and the test asks for no statement that the file
lacks. A change of the completion that offers other names needs a new run.

- `joins` holds the answers of PREPARE on 9.7.4 for generated FROM clauses
  over four tables: comma items, joins with and without ON, NATURAL,
  STRAIGHT_JOIN, lists in parentheses, derived tables with and without
  LATERAL and subqueries in ON. For each place of the cursor, it has the
  answer to `alias.column is not null` for every alias and column, and the
  answer for each column that the completion offers there. The test checks
  that the scope sees exactly the aliases that the server takes, and that the
  server takes each offered column.
- `readBack` holds, for each version, the rows of two queries over a table
  whose columns are named after each keyword and some other names, once with
  the name in backticks and once without them. A name reads back when the
  query gives the value of its column: `null` without backticks is a valid
  query, and it gives NULL. The test checks that each name that the
  completion inserts reads back in every version, and that each name that it
  puts into backticks does not read back without them in some version.

```sh
node tests/mysql/conformance/completion.ts --oracle
```

## Regenerate

```sh
node tests/mysql/conformance/port.ts [download directory]
node tests/mysql/conformance/oracle.ts tests/mysql/conformance/ported.json tests/mysql/conformance/ported-oracle.json
node tests/mysql/conformance/oracle.ts tests/mysql/conformance/extra.sql.json tests/mysql/conformance/extra-oracle.json
node tests/mysql/conformance/oracle.ts tests/mysql/conformance/definition.sql.json tests/mysql/conformance/definition-oracle.json
node tests/mysql/conformance/oracle.ts tests/mysql/conformance/programs.sql.json tests/mysql/conformance/programs-oracle.json
node tests/mysql/conformance/keywords.ts
node tests/mysql/conformance/structure.ts
node tests/mysql/conformance/completion.ts --oracle
node dialects/mysql/tools/completion-data.ts
node tests/mysql/conformance/mysql-test.ts [download directory]
node dialects/mysql/tools/summary.ts [version]
```

The port needs the mysql-test download, because it removes the statements
that mysql-test has.
