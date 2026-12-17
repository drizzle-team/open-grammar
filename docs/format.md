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

`format` of `pg-parser/sqlite` formats SQLite SQL with the same options and the same rules. The parts below hold for both dialects.

## Options

- `lineWidth`: the width that a line should not exceed, 80 by default. A long name, string or comment can exceed it.
- `indent`: the text of one indentation step, two spaces by default.
- `keywordCase`: `preserve` (the default), `upper` or `lower`. Names, types and function names keep their case.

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
- An empty line between two statements stays. A statement of several lines always gets one before and after it.

## SQLite

- A construct that SQLite shares with Postgres gets the same layout: clauses, joins, CTEs, CASE, window definitions, VALUES lists and the upsert clauses `ON CONFLICT ... DO`.
- The columns and the table constraints of CREATE TABLE get one line each, also a constraint without a comma before it.
- In CREATE TRIGGER, BEGIN and END stand on lines of their own, and each statement of the body is indented on its own line.
- A keyword that the parser reads as a name, such as `key` in `select key from t`, keeps its case.
- The words that the parser reads as names but a reader reads as keywords get the keyword case: STRICT and WITHOUT ROWID of a table, STORED and VIRTUAL of a generated column, and `true` and `false` in an expression.
- SQLite names a result column without an alias by the text of its expression. So in CREATE VIEW without a column list and in CREATE TABLE ... AS, each result expression without an alias that is not a plain column keeps its text, also in a subquery or a CTE of the statement. Then the created view or table keeps its column names. In other statements the text changes, so the column headers of a plain SELECT can change, for example from `a+1` to `a + 1`.
- `LIMIT 5, 10` stays on one line when it fits.
- The arguments of a virtual table, as in `using fts5(a, b)`, are tokens like any others, so the space between them can change.
