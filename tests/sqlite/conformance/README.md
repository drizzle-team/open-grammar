# SQLite conformance corpus

The corpus measures the parser against SQLite 3.55.0 of the package `@sqlite.org/sqlite-wasm`, a pinned development dependency. `tests/sqlite/conformance/database.ts` opens its databases, so the tests give the same result in each Node version. The build of the package has no FTS3, FTS4 and Geopoly modules and no `load_extension`. The answers for the statements that need these modules come from `node:sqlite`, which has them, so the build of the corpus needs such a Node. The tests read the stored answers and pass in each Node.

## Files

- `corpus.json` holds the statements of SQLite's test scripts `test/*.test` of the tag `version-3.55.0`, which are in the public domain. It maps each test file to its statements, each as `[line, sql, answer]`. The `line` is the line of the first character of the statement, from 1. The `answer` is `true` when `prepare` of SQLite accepts the statement, or its error message.
- `differences.json` lists the statements where the parser and SQLite differ, each with a reason. `run.test.ts` fails on a difference that the list does not have, and on an entry of the list that is no longer a difference.
- `name-differences.json` lists the statements that SQLite prepares, but where the name problems report a name, each with a reason. `names.test.ts` fails on a false problem that the list does not have, on an entry that is gone, and when the false problems reach 0.2% of the statements that SQLite prepares. Its diagnostics give the misses too: statements that SQLite rejects for a name where the document reports none.

## What counts as the same

- SQLite accepts the statement, and the parser accepts it.
- SQLite rejects it with a message of its parser: `near "X": syntax error`, `incomplete input`, `unrecognized token: "X"` or the message of a grammar check of the dialect. The parser gives the same first message, and for `near "X"` its error covers the text X.
- SQLite rejects it with another message, for example `no such table: t1`. SQLite stops at the first error, and many of these come from a name lookup in the middle of the statement, so SQLite has not read the rest. The parser must accept the statement.

## How the corpus is built

```sh
curl -L https://github.com/sqlite/sqlite/archive/refs/tags/version-3.55.0.tar.gz | tar -xz --include='*/test/*.test'
node tests/sqlite/conformance/oracle.ts sqlite-version-3.55.0/test
node tests/sqlite/conformance/oracle.ts --report
```

`tests/sqlite/conformance/oracle.ts` takes the literal bodies of `execsql {...}`, `catchsql {...}`, `db eval {...}`, `do_execsql_test name {...}` and `do_catchsql_test name {...}`, splits them with the splitter of the dialect, and keeps each statement text once. It prepares each statement in an in-memory database per test file, in which the CREATE statements of the file before it ran, so that fewer statements stop at a name error. A statement that creates an object which the database already has is prepared again in an empty database. Preparing runs no statement. The tool stops when SQLite ends a statement at another place than the splitter.

The tool also opens a database of `node:sqlite` for each test file, with foreign keys and the defensive mode off as in the package, and runs the same CREATE statements in it. After a CREATE statement of the file fails in the package with `no such module: fts3`, `fts4`, `fts4aux`, `fts3tokenize` or `geopoly`, the later statements of the file take the answer of `node:sqlite`. So does a statement where the package reports one of their functions as missing, such as `matchinfo`. These are 3,135 answers, and 1,792 of them differ from the answer of the package. `node:sqlite` of Node 24.19.0 has SQLite 3.53.3, and no build of 3.55.0 with these modules was compared, so the text of a message other than a syntax error can differ in 3.55.0. None of the 1,792 is a message of the parser. When `node:sqlite` answers each statement of the corpus, it differs from the package on 66 more statements, all in test files that keep the answers of the package: tables that only the package has, such as `sqlite_dbpage` and `sqlite_stmt`, the function `sqlite_offset`, `load_extension`, `PRAGMA lock_proxy_file`, and checks of names, joins and expressions that changed after 3.53.3. The tool stops when `node:sqlite` is missing or lacks FTS3, FTS4 or Geopoly.

Left out: SQL that Tcl builds at run time, for example in strings with `$variable` or in `[format ...]`, SQL of other Tcl commands such as `db one` or `sqlite3_prepare`, the test scripts outside `test/`, such as `ext/`, and the second and later copies of a statement. The file has 47,825 statements and 6.0 MB.

## How the names are compared

`node tests/sqlite/conformance/names.ts` runs the statements of each test file in their own in-memory database, in the order of the corpus, with double-quoted strings on, as in the default build. It prepares each statement, reads the schema description from the same database, and compares the answer of SQLite with the name problems of a document with that description. A statement that SQLite rejects with `no such table`, `no such column`, `no such view`, `ambiguous column name` or `table t has no column named` is rejected for a name. Then a CREATE statement runs, so that the later statements see its object. The corpus keeps each statement text once, so a database can lack an object that the test file created before. This does not matter, because SQLite and the document see the same database. The package lacks FTS3, FTS4 and Geopoly, so the statements whose stored answer comes from `node:sqlite` and differs from the answer of the package are not compared, and the diagnostics count them. `--write` writes the false problems to `name-differences.json` and keeps the reasons of the entries that the file already has.
