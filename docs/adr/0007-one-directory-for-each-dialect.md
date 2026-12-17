---
status: accepted
---

# Each dialect has one directory, and what lies outside it is shared

The repository was sorted by kind first (`src/`, `grammar/`, `tools/`, `test/`, `upstream/`) and by dialect second. Postgres was spread over about 17 directories, SQLite over 15 and MySQL over 13, and many files of Postgres had names that looked shared. We decided that each dialect has one directory, `dialects/<name>/`, with the same parts: `src/` for its code in the package, `grammar/` for its rules, `tools/` for the programs that do not prepare test data, a README, and for an imported grammar `import/` and `upstream/`. Everything outside `dialects/` is shared: `shared/` (with the parse runtime in `shared/parser/`), `codemirror/` and `generator/`. The tests and their data are in `tests/`, in one directory for each dialect and one for each shared part.

```
dialects/   postgres  mysql  sqlite  libsql
shared/     parser and the shared parts
codemirror/ the editor extension
generator/  the build of the tables
tests/      postgres  mysql  sqlite  libsql  shared  codemirror  generator  package
tools/      the measurements of all dialects
```

The rules:

- The shared code, the editor extension and the generator import no dialect. The one exception is `shared/ast/dialects.ts`, which imports the types of the dialects (ADR 0006).
- A dialect imports only the shared code and its base dialect. libSQL imports SQLite.
- A tool that prepares test data stands next to the data in `tests/`. The other tools stay with their dialect.
- The numbers of the tokens and rules come from the place of the module in the grammar definition and then from the line, so a move of a file cannot change the tables.
- Each role has the same file name in every dialect, and a dialect has a file only when it has the role. `docs/dialects.md` lists the roles and their files.

`tests/package/layers.test.ts` checks the import rules, `tests/package/package.test.ts` checks what each entry point reaches, and `tests/package/structure.test.ts` checks the file names.

## Considered Options

- **Sorted by kind, as before.** One place holds all code of the package, and the build includes one directory. We rejected it because a change to one dialect touched many directories, and a reader could not tell shared code from code of one dialect by its path.
- **Tests next to the code**, for example `dialects/sqlite/tests/`. A dialect would be complete in one directory. We rejected it because the tests that use several dialects or none, the test data and the tools that prepare it would still need a place outside the dialects, and the build of the package would have to leave out the tests of each dialect.
- **libSQL inside SQLite**, as `src/sqlite/libsql/` was. libSQL reuses most of the code of SQLite. We rejected it because libSQL has its own entry point, upstream snapshot, grammar and tests, and the rule "a dialect imports only its base" states the relation better than a nested directory.

## Consequences

- The package path of libSQL is `./libsql`, and the path of the parse runtime is `./parser`. The trace of `./trace` takes the dialect: `trace(dialect, source)`.
- The declarations of the build keep the directories: the entry point `./postgres` is `dist/dialects/postgres/src/index.js`.
- The imports of Postgres and SQLite share the writer of the imported rules in `generator/writer.ts`, so the import of a dialect imports no other dialect.
