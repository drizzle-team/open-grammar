# libSQL

The libSQL dialect is SQLite with the syntax that libSQL adds. It imports the SQLite dialect and has no import of its own.

- `src/`: the dialect, which reuses the code of SQLite with its own tables and keywords.
- `grammar/`: the change set `changes/libsql.ts` and the grammar definition `index.ts`.
- `upstream/bb96e508ea6b/`: the libSQL files `parse.y`, `mkkeywordhash.c` and `LICENSE.md` of the commit `bb96e508ea6b`. libSQL has no release tag with its current grammar, so the snapshot is of one commit.

The tests are in `tests/libsql/`.

## The grammar

libSQL is SQLite with a change set. `dialects/libsql/grammar/changes/libsql.ts` holds the differences of the libSQL `parse.y` from the `parse.y` of SQLite 3.47.0, its base, and `dialects/libsql/upstream/bb96e508ea6b/` holds the libSQL files of the commit `bb96e508ea6b` of its `main` branch. `npm run generate -- libsql` writes `dialects/libsql/src/generated/tables.ts` from `dialects/libsql/grammar/index.ts`: 961 states and 469 rules.

- The keywords FUNCTION, LANGUAGE, RANDOM and READONLY fall back to ID, so each can still be a name, as in libSQL. SQLite has FUNCTION as a token without a keyword. The keyword list `dialects/libsql/src/keywords.ts` is the list of SQLite with these four words, and a test compares it with `mkkeywordhash.c` of libSQL.
- New alternatives: `BEGIN READONLY`, the table option `RANDOM ROWID`, `CREATE FUNCTION [IF NOT EXISTS] name LANGUAGE name AS string|blob`, `DROP FUNCTION [IF EXISTS] name`, and `ALTER TABLE t ALTER COLUMN name TO name definition`.
- CREATE INDEX gets the rule `indextype`, `USING name, ...` or nothing, after the index name. The alternative of SQLite without it is removed.
- The base of the dialect is SQLite 3.55.0, so the dialect also accepts the syntax that SQLite added after 3.47.0. In one grammar, `ALTER kwcolumn_opt nm DROP NOT NULL` of SQLite 3.55.0 conflicts with `ALTER COLUMN columnname TO ...` of libSQL after COLUMN. The libSQL alternative therefore has `kwcolumn_opt`, and a grammar check of `dialects/libsql/src/checks/index.ts` rejects it without COLUMN with the message of libSQL.
- The grammar check of `table_option` accepts only ROWID after RANDOM, as after WITHOUT, with the same message. The other errors of the libSQL actions come after the parse: CREATE FUNCTION and DROP FUNCTION need a build with WebAssembly, and the release in the npm package `libsql` rejects `USING` in CREATE INDEX in `sqlite3CreateIndex`.

The dialect reuses the lexer, the splitter, the checks, the AST builders and the format rules of SQLite with its own tables and keywords, and it loads no file that holds the SQLite tables. On the statements of the SQLite corpus, it gives the errors of the SQLite dialect. `tests/libsql/conformance/oracle.json` holds the answers of the npm package `libsql`, which runs libSQL in the process, for the statements of libSQL; `node tests/libsql/conformance/oracle.ts <directory>` writes them with the package from a directory outside the repository. The package is a release on SQLite 3.45.1, so the file holds only statements that this release and the dialect share.

## A new libSQL commit

1. Copy `parse.y`, `mkkeywordhash.c` and `LICENSE.md` of the commit into a new directory of `dialects/libsql/upstream/`, and set the directory in `upstreamDir` of `dialects/libsql/grammar/changes/libsql.ts`.
2. For each file whose hash test fails, review the diff against the change set and the keyword list, then record the new hash.
3. Run `npm run generate -- libsql`, and `node tests/libsql/conformance/oracle.ts <directory>` to write the answers of the package `libsql` again.
4. Replace the old commit in the docs and in NOTICE.
