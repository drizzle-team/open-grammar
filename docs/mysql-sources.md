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
- The lexical forms: the answers to statements with each kind of literal, comment, variable and operator, also with the flags of sql_mode.

`test/conformance/mysql-parser.test.ts` compares the parser with the answers of the servers on the statements of `test/conformance/mysql/`, and a local run compares it on the statements of mysql-test (see the README there).
