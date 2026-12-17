# Format SQL

```ts
import { format } from 'pg-parser/postgres';

format("select u.name, t.total from users u join order_totals t on t.user_id = u.id where t.total > 20 and u.name like 'A%'");
```

```sql
select u.name, t.total
from users u
join order_totals t on t.user_id = u.id
where t.total > 20 and u.name like 'A%'
```

`format` of `pg-parser/sqlite` formats SQLite SQL, and `format` of `pg-parser/mysql` formats MySQL SQL, with the same options and the same rules. The parts below hold for all dialects.

## Options

- `lineWidth`: the width that a line should not exceed, 80 by default. A long name, string or comment can exceed it.
- `indent`: the text of one indentation step, two spaces by default.
- `keywordCase`: `preserve` (the default), `upper` or `lower`. Names and function names keep their case. Types keep their case in Postgres and SQLite, where they are names.

## What it keeps

- It changes only whitespace, and the case of the keywords when `keywordCase` says so. After each statement it compares the tokens and the comments of the result with those of the source. The text of each token must be the same, except for the case of the tokens that `keywordCase` changes. If they differ, the statement keeps its text.
- A text that is no statement but an expression, such as the condition of an index, is formatted as an expression.
- A statement with a syntax error keeps its text. The statements around it are formatted.
- The body of a function in a string, such as `$$ ... $$`, is a string, so it keeps its text. The statements of `BEGIN ATOMIC ... END` are formatted.
- A comment at the end of a line stays there, and a comment on its own line stays before the same token.
- A second run changes nothing.

## Layout

- Each clause of a query or of INSERT, UPDATE, DELETE and MERGE starts a line, and so does each join.
- The content of a clause stays on the line of its keyword when it fits into `lineWidth`. Otherwise each item gets its own line, indented one step. AND and OR start a line.
- Parentheses, CASE and long expressions follow the same rule: one line when they fit, otherwise one item per line. A subquery that fits stays on one line.
- The columns of CREATE TABLE always get one line each, and so do the options of CREATE FUNCTION.
- A statement without clauses, such as `DROP TABLE a, b`, stays on one line when it fits. Otherwise it breaks after each comma.
- An empty line between two statements stays. A statement of several lines always gets one before and after it.

## SQLite

- A construct that SQLite shares with Postgres gets the same layout: clauses, joins, CTEs, CASE, window definitions, VALUES lists and the upsert clauses `ON CONFLICT ... DO`.
- The columns and the table constraints of CREATE TABLE get one line each, also a constraint without a comma before it.
- In CREATE TRIGGER, BEGIN and END stand on lines of their own, and each statement of the body is indented on its own line.
- A keyword that the parser reads as a name, such as `key` in `select key from t`, keeps its case.
- The words that the parser reads as names but a reader reads as keywords get the keyword case: STRICT and WITHOUT ROWID of a table, STORED and VIRTUAL of a generated column, and `true` and `false` in an expression.
- SQLite names a result column without an alias by the text of its expression. So in CREATE VIEW without a column list and in CREATE TABLE ... AS, each result expression without an alias that is not a plain column keeps its text, also in a subquery or a CTE of the statement. Then the created view or table keeps its column names. A result expression without an alias also keeps its text when a quoted name of the statement, in `"..."`, `[...]` or backticks, is that text, as `d."a+1"` in `SELECT d."a+1" FROM (SELECT a+1 FROM t) d`, also through a CTE, ORDER BY and HAVING. In other statements the text changes, so the column headers of a plain SELECT can change, for example from `a+1` to `a + 1`. libSQL formats by the same rules.
- `LIMIT 5, 10` stays on one line when it fits.
- The arguments of a virtual table, as in `using fts5(a, b)`, are tokens like any others, so the space between them can change.

## MySQL

- The options also take `sqlMode` and `version`, as `parse` does, because they decide what the text means: `"x"` is a name with ANSI_QUOTES, and a version comment holds SQL only for the versions that it names.
- A construct that MySQL shares with Postgres gets the same layout: clauses, joins, CTEs, CASE, window definitions, VALUES lists and `ON DUPLICATE KEY UPDATE` in the place of `ON CONFLICT`.
- UPDATE and DELETE of several tables give each join a line, as FROM does. WITH ROLLUP stays on the line of GROUP BY.
- The columns, indexes and constraints of CREATE TABLE get one line each. The table options follow the closing parenthesis and get one line each when they do not fit. The partitions start a line and get one line each.
- The statements of a program body are indented: in BEGIN ... END, IF, CASE, LOOP, WHILE, REPEAT and a handler. CREATE TRIGGER and CREATE EVENT put the body on a line of its own.
- The parts of LOAD DATA after the file each get a line when the statement does not fit.
- The space between a function name and `(` stays as the source has it. For a built-in function such as COUNT, it decides whether the word is a call or a name, and with IGNORE_SPACE it can decide which function is called.
- `-- ` and `#` comments end their line. A version comment `/*!80000 ... */` is SQL, so its start and its end stay at their tokens, and no comma moves across them. An optimizer hint `/*+ ... */` stays directly after its keyword.
- `@a`, `@@global.x`, the account `'u'@'h'`, a character set introducer such as `_utf8mb4`, a name after `.` and the `:` of a label or of the host and port of CLONE keep the space that the source has, also no space.
- Types, interval units and the values of ROW_FORMAT, INSERT_METHOD, ALGORITHM and LOCK get the keyword case, because a reader reads them as keywords. A keyword that the parser reads as a name keeps its case, and so do a character set such as `binary`, a system variable such as `sql_buffer_result` and the name of a function such as `left` or `now`.
- MySQL names a result column without an alias by the text of its expression. So in CREATE VIEW or ALTER VIEW without a column list and in CREATE TABLE ... SELECT, each result expression without an alias that is not a column name keeps its text, also in a subquery or a CTE of the statement. Such an expression also keeps its text in any statement where a quoted name, in backticks or with ANSI_QUOTES in `"..."`, is that text, as ``d.`a+1` `` in ``SELECT d.`a+1` FROM (SELECT a+1 FROM t) d``, also through a CTE, ORDER BY and HAVING.
- In a script with `DELIMITER` lines of the mysql client, the lines stay as they are, and each statement keeps its delimiter.
- The text of a program between dollar quotes, as in `AS $$ ... $$`, is a string, so it keeps its text.
