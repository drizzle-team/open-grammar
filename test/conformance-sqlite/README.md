# SQLite conformance corpus

The corpus measures the parser against SQLite 3.53.3, the version of `node:sqlite` in Node 24.19.0.

## Files

- `corpus.json` holds the statements of SQLite's test scripts `test/*.test` of the tag `version-3.53.3`, which are in the public domain. It maps each test file to its statements, each as `[line, sql, answer]`. The `line` is the line of the first character of the statement, from 1. The `answer` is `true` when `prepare` of `node:sqlite` accepts the statement, or its error message.
- `differences.json` lists the statements where the parser and SQLite differ, each with a reason. `run.test.ts` fails on a difference that the list does not have, and on an entry of the list that is no longer a difference.

## What counts as the same

- SQLite accepts the statement, and the parser accepts it.
- SQLite rejects it with a message of its parser: `near "X": syntax error`, `incomplete input`, `unrecognized token: "X"` or the message of a grammar check of the dialect. The parser gives the same first message, and for `near "X"` its error covers the text X.
- SQLite rejects it with another message, for example `no such table: t1`. SQLite stops at the first error, and many of these come from a name lookup in the middle of the statement, so SQLite has not read the rest. The parser must accept the statement.

## How the corpus is built

```sh
curl -L https://github.com/sqlite/sqlite/archive/refs/tags/version-3.53.3.tar.gz | tar -xz --include='*/test/*.test'
node tools/corpus/sqlite.ts sqlite-version-3.53.3/test
node tools/corpus/sqlite.ts --report
```

`tools/corpus/sqlite.ts` takes the literal bodies of `execsql {...}`, `catchsql {...}`, `db eval {...}`, `do_execsql_test name {...}` and `do_catchsql_test name {...}`, splits them with the splitter of the dialect, and keeps each statement text once. It prepares each statement in an in-memory database per test file, in which the CREATE statements of the file before it ran, so that fewer statements stop at a name error. A statement that creates an object which the database already has is prepared again in an empty database. Preparing runs no statement. The tool stops when `node:sqlite` has another SQLite version, and when SQLite ends a statement at another place than the splitter.

Left out: SQL that Tcl builds at run time, for example in strings with `$variable` or in `[format ...]`, SQL of other Tcl commands such as `db one` or `sqlite3_prepare`, the test scripts outside `test/`, such as `ext/`, and the second and later copies of a statement. The file has 45,862 statements and 5.8 MB.
