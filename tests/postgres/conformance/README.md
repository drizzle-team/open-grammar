# Conformance corpus

The corpus measures the parser against the raw parser of Postgres 19.0.
The MySQL data and its oracle are described in `tests/mysql/conformance/README.md`.

## Files

- `corpus.json` holds the statements of the Postgres regression scripts in
  `dialects/postgres/upstream/REL_19_0/regress/sql/`. Each entry is
  `{ file, line, sql }`. The `line` is the line of the first character of the
  statement, from 1.
- `oracle.json` holds one result per corpus entry, in the same order.
- `extra.sql.json` holds statements written by hand. They cover statement
  kinds that are rare or missing in the regression scripts, typical
  application queries, and some errors. Each entry is `{ kind, sql }`.
- `extra-oracle.json` holds one result per extra statement.
- `differences.json` lists the statements where the parser and Postgres
  differ, each with a reason. It is empty. `run.test.ts` fails on a difference
  that the list does not have, and on an entry that no longer differs.

A result is `{ "accepted": true }` or
`{ "accepted": false, "message", "code", "position", "detail"?, "hint"? }`.
The `code` is the SQLSTATE. The `position` is a UTF-16 offset from 0 into
`sql`, or `null` if the server gave none.

## How the corpus is built

`tests/postgres/conformance/split-regress.ts` splits each script the way psql does:

- A statement ends at `;` outside strings, comments and parentheses, and
  outside `BEGIN ... END` of `CREATE FUNCTION` or `CREATE PROCEDURE`.
- psql meta-commands are dropped. A statement that ends with `\g`, `\gset`,
  `\gexec`, `\gdesc`, `\crosstabview`, `\watch`, `\parse` or `\sendpipeline`
  is kept without the command.
- The data lines after `COPY ... FROM STDIN` and `\copy ... from stdin` are
  dropped.
- Text in an `\if` branch that is false by a literal condition is dropped.
  When the condition uses a variable, all branches are kept.
- Statements that use a defined psql variable (`:name`, `:'name'`,
  `:"name"`, `:{?name}`) are excluded, because psql changes their text.
- `collate.windows.win1252.sql` is not UTF-8. It is read as windows-1252.
- The final `;` and trailing white space are removed from each statement.

## How the oracle works

`tests/postgres/conformance/oracle.ts` uses PGlite, which contains Postgres 19.0. For each
statement it calls `db.exec('SELECT 1/0; ' + sql)`. `exec` sends one
simple-query message. The server parses the whole message before it runs the
first statement:

- If the error is `division_by_zero` (22012), the statement passed the raw
  parser. The statement never ran.
- Any other error comes from the raw parser: the lexer, the grammar, or a
  check in a grammar action. The statement never ran either.

The raw parser does not look at the catalog, so a statement that names a
missing table counts as accepted. The script checks some known cases before
it starts, and it restarts PGlite if the session breaks.

## Regenerate

```sh
node tests/postgres/conformance/split-regress.ts
node tests/postgres/conformance/oracle.ts
```

For the extra statements:

```sh
node tests/postgres/conformance/oracle.ts tests/postgres/conformance/extra.sql.json tests/postgres/conformance/extra-oracle.json
```
