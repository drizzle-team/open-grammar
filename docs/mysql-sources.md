# The sources of the MySQL rules

The MySQL server is GPL-2.0, and this library is Apache-2.0. The MySQL rules in `grammar/mysql/` and the hand-written parts in `src/mysql/` are written in the rule format of this repository. Their structure follows the Postgres rules of `grammar/postgres.ts`: one expression rule with precedence levels, and the query layer of `select_no_parens`, `select_clause` and `simple_select`.

## Pages of the manual

The rules were checked against these pages of the MySQL reference manual:

- Comments: https://dev.mysql.com/doc/refman/8.4/en/comments.html
- Function Name Parsing and Resolution: https://dev.mysql.com/doc/refman/8.4/en/function-resolution.html
- Expressions: https://dev.mysql.com/doc/refman/9.7/en/expressions.html
- Operator Precedence: https://dev.mysql.com/doc/refman/9.7/en/operator-precedence.html
- Server SQL Modes: https://dev.mysql.com/doc/refman/9.7/en/sql-mode.html
- Date and Time Literals: https://dev.mysql.com/doc/refman/9.7/en/date-and-time-literals.html
- Cast Functions and Operators: https://dev.mysql.com/doc/refman/9.7/en/cast-functions.html
- JSON Table Functions: https://dev.mysql.com/doc/refman/9.7/en/json-table-functions.html
- Window Function Frame Specification: https://dev.mysql.com/doc/refman/9.7/en/window-functions-frames.html
- Optimizer Hints: https://dev.mysql.com/doc/refman/9.7/en/optimizer-hints.html
- SELECT Statement: https://dev.mysql.com/doc/refman/9.7/en/select.html
- JOIN Clause: https://dev.mysql.com/doc/refman/9.7/en/join.html
- Parenthesized Query Expressions: https://dev.mysql.com/doc/refman/9.7/en/parenthesized-query-expressions.html
- WITH (Common Table Expressions): https://dev.mysql.com/doc/refman/9.7/en/with.html
- VALUES Statement: https://dev.mysql.com/doc/refman/9.7/en/values.html
- INSERT Statement: https://dev.mysql.com/doc/refman/9.7/en/insert.html
- REPLACE Statement: https://dev.mysql.com/doc/refman/9.7/en/replace.html
- UPDATE Statement: https://dev.mysql.com/doc/refman/9.7/en/update.html
- DELETE Statement: https://dev.mysql.com/doc/refman/9.7/en/delete.html
- mysql Client Commands, for DELIMITER: https://dev.mysql.com/doc/refman/9.7/en/mysql-commands.html

The rules of data definition were written from these pages:

- Data Definition Statements, for the list of statements: https://dev.mysql.com/doc/refman/9.7/en/sql-data-definition-statements.html
- CREATE TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-table.html
- CREATE TABLE ... LIKE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-table-like.html
- CREATE TABLE ... SELECT Statement: https://dev.mysql.com/doc/refman/9.7/en/create-table-select.html
- FOREIGN KEY Constraints: https://dev.mysql.com/doc/refman/9.7/en/create-table-foreign-keys.html
- CHECK Constraints: https://dev.mysql.com/doc/refman/9.7/en/create-table-check-constraints.html
- CREATE TABLE and Generated Columns: https://dev.mysql.com/doc/refman/9.7/en/create-table-generated-columns.html
- ALTER TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-table.html
- ALTER TABLE Partition Operations: https://dev.mysql.com/doc/refman/9.7/en/alter-table-partition-operations.html
- Numeric Data Type Syntax: https://dev.mysql.com/doc/refman/9.7/en/numeric-type-syntax.html
- String Data Type Syntax: https://dev.mysql.com/doc/refman/9.7/en/string-type-syntax.html
- Date and Time Data Type Syntax: https://dev.mysql.com/doc/refman/9.7/en/date-and-time-type-syntax.html
- Spatial Data Types: https://dev.mysql.com/doc/refman/9.7/en/spatial-type-overview.html
- The VECTOR Type: https://dev.mysql.com/doc/refman/9.7/en/vector.html
- Using Data Types from Other Database Engines: https://dev.mysql.com/doc/refman/9.7/en/other-vendor-data-types.html
- Data Type Default Values: https://dev.mysql.com/doc/refman/9.7/en/data-type-defaults.html
- Automatic Initialization and Updating for TIMESTAMP and DATETIME: https://dev.mysql.com/doc/refman/9.7/en/timestamp-initialization.html
- CREATE INDEX Statement: https://dev.mysql.com/doc/refman/9.7/en/create-index.html
- DROP INDEX Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-index.html
- CREATE VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/create-view.html
- ALTER VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-view.html
- DROP VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-view.html
- CREATE JSON DUALITY VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/create-json-duality-view.html
- ALTER JSON DUALITY VIEW Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-json-duality-view.html
- Query Materialized Views of the HeatWave User Guide: https://dev.mysql.com/doc/heatwave/en/mys-hw-materialized-views.html
- Lakehouse External Table SQL Syntax of the HeatWave User Guide: https://dev.mysql.com/doc/heatwave/en/mys-hw-lakehouse-table-syntax-sql.html
- CREATE MASKING POLICY Statement, for the policy of a column: https://dev.mysql.com/doc/refman/9.7/en/create-masking-policy.html
- CREATE DATABASE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-database.html
- ALTER DATABASE Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-database.html
- DROP DATABASE Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-database.html
- DROP TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-table.html
- RENAME TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/rename-table.html
- TRUNCATE TABLE Statement: https://dev.mysql.com/doc/refman/9.7/en/truncate-table.html
- CREATE TABLESPACE Statement: https://dev.mysql.com/doc/refman/9.7/en/create-tablespace.html
- ALTER TABLESPACE Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-tablespace.html
- DROP TABLESPACE Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-tablespace.html
- CREATE LOGFILE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/create-logfile-group.html
- ALTER LOGFILE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-logfile-group.html
- DROP LOGFILE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-logfile-group.html
- CREATE SERVER Statement: https://dev.mysql.com/doc/refman/9.7/en/create-server.html
- ALTER SERVER Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-server.html
- DROP SERVER Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-server.html
- CREATE SPATIAL REFERENCE SYSTEM Statement: https://dev.mysql.com/doc/refman/9.7/en/create-spatial-reference-system.html
- DROP SPATIAL REFERENCE SYSTEM Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-spatial-reference-system.html
- CREATE RESOURCE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/create-resource-group.html
- ALTER RESOURCE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/alter-resource-group.html
- DROP RESOURCE GROUP Statement: https://dev.mysql.com/doc/refman/9.7/en/drop-resource-group.html
- Specifying Account Names, for DEFINER: https://dev.mysql.com/doc/refman/9.7/en/account-names.html
- Stored Object Access Control, for DEFINER and SQL SECURITY: https://dev.mysql.com/doc/refman/9.7/en/stored-objects-security.html

The lexer, the keywords, the names and the functions without a syntax of their own come from the answers of the servers, as the next part describes.

## Answers of the servers

The servers of `tools/corpus/mysql/servers.ts` (8.0.46, 8.4.13 and 9.7.4) were asked through the oracle of `tools/corpus/mysql/oracle.ts`, which never runs a statement. Their answers verify each rule, and they decide where the manual and a server disagree. Two examples: the manual says that a version comment with fewer than five digits is a comment, and the servers read the digits as SQL. The manual gives `NESTED [PATH]` in JSON_TABLE, and the servers reject NESTED without PATH.

The data that comes from the servers:

- The keywords and their reserved state: `INFORMATION_SCHEMA.KEYWORDS` of each version, in `test/conformance/mysql/keywords.json`.
- The character sets of the introducers: `INFORMATION_SCHEMA.CHARACTER_SETS`.
- The SQLSTATE of each error of `src/mysql/checks.ts`: the error that the 9.7.4 server returned.
- The number of arguments of each native function (`nativeFunctionArguments` in `src/mysql/functions.ts`): the answers to a call with 0 to 10 and 30 arguments. The names come from the help topics of the servers (`mysql.help_topic`) and from the messages of error 1582.
- The number of arguments of each function whose name is a keyword (`keywordFunctionArguments`): the answers to a call with 0 to 3 arguments.
- Which keywords can be a name, and where: the answers to each non-reserved keyword as a column, an alias, a table, a qualifier, a function and a name of a common table expression.
- The forms of data definition that the syntax of the manual does not decide, in `test/conformance/mysql/definition.sql.json`: which options each statement takes, which kinds of value each option takes and their ranges, the order of the modifiers of a view and of the attributes of a resource group, what each DROP takes, which commands of ALTER TABLE stand alone, the values of partitions, the attributes of columns and the synonyms of types. The checks of `src/mysql/definition-checks.ts` hold these answers as data, and each error position is the position that the servers report.
- The SQLSTATE of each error of `src/mysql/definition-checks.ts`: the error that the 9.7.4 server returned to PREPARE.
- Which function names that are tokens only before `(` the servers take as the name of a table, an index and a view before `(`: ADDDATE, SESSION_USER, SUBDATE, SYSTEM_USER and ST_COLLECT.
- The lexical forms: the answers to statements with each kind of literal, comment, variable and operator, also with the flags of sql_mode.

`test/conformance/mysql-parser.test.ts` compares the parser with the answers of the servers on the statements of `test/conformance/mysql/`, and a local run compares it on the statements of mysql-test (see the README there).
