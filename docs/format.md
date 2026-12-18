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

`format` of `pg-parser/sqlite` formats SQLite SQL, `format` of `pg-parser/mysql` formats MySQL SQL, `format` of `pg-parser/clickhouse` formats ClickHouse SQL, `format` of `pg-parser/duckdb` formats DuckDB SQL, and `format` of `pg-parser/mssql` formats SQL Server SQL, with the same options and the same rules. The parts below hold for all dialects.

## Options

- `lineWidth`: the width that a line should not exceed, 80 by default. A long name, string or comment can exceed it.
- `indent`: the text of one indentation step, two spaces by default.
- `keywordCase`: `preserve` (the default), `upper` or `lower`. Names and function names keep their case. Types keep their case in Postgres, SQLite and DuckDB, where they are names.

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

## ClickHouse

- The options also take `settingsAfterFormatInInsert` and `implicitSelect`, as `parse` does, because they decide where the inline data of an INSERT starts and whether a statement can be an expression.
- A construct that ClickHouse shares with Postgres gets the same layout: clauses, joins, CTEs, CASE and window definitions. The clauses of a query start lines in the order of ClickHouse: WITH, SELECT, FROM, ARRAY JOIN, PREWHERE, WHERE, GROUP BY, HAVING, WINDOW, QUALIFY, ORDER BY, INTERPOLATE, LIMIT BY, LIMIT, SETTINGS, the set operations, INTO OUTFILE and FORMAT. WITH TOTALS, WITH ROLLUP and WITH CUBE stay on the line of GROUP BY, and WITH FILL on the line of its item. Each join and each ARRAY JOIN starts a line, and so does each step `|>` of the pipe syntax.
- The columns, indexes, projections and constraints of CREATE TABLE get one line each. Then ENGINE, each clause of the storage, such as ORDER BY, PARTITION BY, TTL and SETTINGS, COMMENT and the query after AS get one line each. CREATE VIEW and CREATE MATERIALIZED VIEW keep TO and the columns on the first line and put the storage, REFRESH, POPULATE and the query on lines of their own. CREATE DICTIONARY gets one line per attribute and one line per clause, such as SOURCE and LAYOUT.
- ALTER gives each command a line when it has more than one, as ALTER TABLE in Postgres. The ternary `a ? b : c` breaks before `?` and `:` when it does not fit, and a lambda breaks inside its body.
- The inline data of INSERT, the rows after VALUES or the data after the name of a format, keeps its bytes. The text between the data and the word before it keeps its bytes too, because the client finds the start of the data there. Only white space after VALUES becomes one space, because the format of the rows skips it. So the rows of VALUES keep their text: `values(1,2),(3,4)` becomes `values (1,2),(3,4)`, where Postgres gives `values (1, 2), (3, 4)`.
- ClickHouse names a result column without an alias by its AST, and not by its text: `select a+1` and `select a  +  1` both give the column `plus(a, 1)`. So the format changes no column name. There is one exception: a literal before `::` becomes the text of the cast, as `[1,2]::Array(UInt8)` becomes `CAST('[1,2]', 'Array(UInt8)')`, and that text names the column. So a literal before `::` keeps its text, and so does a literal in `CAST(literal AS type)`, where the server keeps the text for some types, such as `Array(Int128)`. The format takes any operand in brackets there as a literal, such as `(a+b)::UInt8`, so that operand keeps its text too. A query parameter `{name:Type}` keeps its text too.
- The keyword case changes only the words that the CST reads as keywords. Function names and types keep their case, because most of them are case sensitive in ClickHouse, such as `toDate`, `UInt8` and `Nullable`. A keyword that the parser reads as a name keeps its case, such as `select` in `select select from t`. The words of SHOW, SYSTEM, BACKUP, RESTORE, GRANT and the other statements of access management keep their case, because the grammar reads them as a list of words. The words in the arguments of CODEC and STATISTICS keep their case, because the server keeps the case of a function name there, also of NOT: `CODEC(NOT(1))` names the function `NOT`.
- `--`, `#` and `#!` comments end their line. A comment `# ` keeps its space, because `#` alone is no comment.
- A heredoc `$tag$ ... $tag$` is a string, so it keeps its text. `.1` of a tuple, `::`, `@@` and the parts of a subcolumn such as `a.:Int64` stay without spaces.
- `node tests/clickhouse/conformance/format.ts --judge` asks the real parser of ClickHouse for the tree of each accepted statement of the stored corpus and of its format, and for an INSERT with inline data the tree of the text before the data. The trees are equal, apart from two statements where the parser of the package reads a column name as a keyword, so the keyword case changes the name. `tests/clickhouse/conformance/README.md` describes the tool.

## DuckDB

- A construct that DuckDB shares with Postgres gets the same layout: clauses, joins, CTEs, CASE, window definitions, VALUES lists, `ON CONFLICT ... DO`, the columns of CREATE TABLE and the commands of ALTER TABLE. Postgres and DuckDB take this layout from `shared/format/gram-layout.ts`.
- A query that starts with FROM puts FROM with its joins first, then SELECT, then the other clauses. QUALIFY and USING SAMPLE start a line, as WHERE does. Each join kind of DuckDB starts a line: ASOF, POSITIONAL, SEMI, ANTI, `JOIN BY (TYPE ...)` and NEAREST.
- A PIVOT or UNPIVOT statement gives ON, USING, GROUP BY and INTO a line each. PIVOT and UNPIVOT in FROM follow the table like an alias.
- MERGE INTO gives USING with its condition a line, and each WHEN a line.
- A struct literal `{...}` and a list literal `[...]` stay on one line when they fit. Otherwise each item gets its own line, as in parentheses.
- `:` has no space before it, and a space after it in a struct, a lambda and a prefix alias such as `x: 1 + 2`. In a slice such as `a[1:-:2]` it has no space at all. `$name`, `#1` and the factorial `5!` have no space inside. An operator before a sign keeps the place of the sign: the lexer reads `**-` as the operator `**` and a sign, and `** -` as the operator POWER_OF.
- A dotted name, such as the name `my-pointing.example` of an extension repository, keeps its text, because DuckDB rejects a space in it.
- DuckDB names a result column without an alias by its expression as the parse tree prints it, for example `(a + 1)` for `a+1`, and not by the text. A format changes no tree, so it changes no column name. `node tests/duckdb/conformance/oracle.ts --format` checks this with DuckDB: for each corpus statement that DuckDB serializes, the tree of the format equals the tree of the source, and for the other statements both parsers of DuckDB give the format the answer of the source.

## SQL Server

- The options also take `quotedIdentifier`, as `parse` does, because it decides whether `"x"` is a name or a string.
- A construct that SQL Server shares with Postgres gets the same layout: clauses, joins, CTEs, CASE, window definitions, VALUES lists, the columns and constraints of CREATE TABLE and the parts of CREATE INDEX. INTO, OUTPUT, FOR XML, FOR JSON and OPTION start a line, as WHERE does, and TOP stays on the line of SELECT. Each join and each CROSS APPLY and OUTER APPLY starts a line. PIVOT and UNPIVOT follow the table like an alias.
- MERGE gives USING with its condition a line, and each WHEN a line, with its action indented below when it does not fit. INTO of OUTPUT goes on an indented line when the clause does not fit.
- CREATE PROCEDURE, CREATE FUNCTION and CREATE TRIGGER put each parameter on a line of its own, and RETURNS, the options after WITH, the events of a trigger, AS and the body each on a line. A body of one BEGIN ... END stands at the level of AS, and the statements of any other body are indented.
- BEGIN and END, BEGIN TRY, END TRY, BEGIN CATCH and END CATCH stand on lines of their own, and the statements between them are indented. A branch of IF, ELSE and WHILE is indented on the next line, unless it is a block. ELSE IF stays on one line.
- DECLARE and EXECUTE stay on one line when they fit. Otherwise each variable or argument gets its own line, indented one step.
- A statement can end without `;`. The format adds no `;` and removes none, so a `;` before WITH or THROW stays, and so does a `;` that the server does not need. Each statement starts a line, so no two statements share one.
- GO stays on a line of its own with its count. A name `go` at the start of a line would end the batch, so a line that starts with such a name joins the line before it. When a line comment ends the line before it, the statement keeps its text.
- `[names]`, `"names"`, `N'..'`, `@variables`, `#temp`, `$action`, labels and the compound operators such as `+=` are single tokens. `::` has no space on either side, and neither has `.` of a method call such as `@x.value('.', 'int')`. `:` of JSON_OBJECT has no space before it, unless a name stands there, which would become a label. A word that the token filter joins from several words, such as AT TIME ZONE, keeps the text between its words.
- The words of a phrase, such as the clauses of CREATE LOGIN, and of the options in brackets, such as `WITH (FILLFACTOR = 80)`, keep the space of the source between them, because these rules take any word and any operator.
- `(` after a table name has a space before old table hints, as in `t (NOLOCK)`, and none before the arguments of a function, as in `f(1)`. ScriptDOM reads both forms the same with and without the space.
- SQL Server gives a result column without an alias no name: the server reports no name for `SELECT a + 1`, and CREATE VIEW without a column list rejects such a column (error 4511). So the format changes no column name, and no expression keeps its text.
- The keyword case changes the reserved words, the keywords of the statements, such as TRY and TRAN, NULL, and the words that the grammar reads as names and a reader reads as keywords: the words of the forms and the option tables of `dialects/mssql/src/checks/options.ts`, such as REBUILD and FILLFACTOR, the table hints, such as NOLOCK, the first word of each query hint of OPTION, and the options of `SET name ON`. Names, also in brackets and in double quotes, variables and types keep their case, because a type is a name in SQL Server, as in Postgres. The name of a function before `(` keeps its case too, also a keyword such as CONVERT, COALESCE, LEFT or OPENJSON. The words of a phrase without a form, such as PASSWORD in `CREATE LOGIN x WITH PASSWORD = 'p'`, keep their case.
- A text that is no statement is formatted as a value, or as a search condition when it is no value, as `a = 1 and b = 2`.
- A deep nesting of BEGIN and IF, such as 3,000 levels, keeps its text, as deep brackets do.
- `node tests/mssql/conformance/format.ts --judge` asks ScriptDOM for the tree of each accepted text of the stored corpus and of its format, with each option set of the format checks, with the keywords in lower case, and with the setting of QUOTED_IDENTIFIER of the text. The trees are equal. Some values of the tree hold the text of a keyword, such as NULL and the permissions of GRANT, so these values are compared without regard to case. The paths of the full set, `corpus-full.json` and `corpus-full-oracle.json`, are its arguments, and without `--judge` the tool runs the format checks of `tests/kit` on them.
