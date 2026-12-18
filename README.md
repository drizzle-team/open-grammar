# open-grammar

A SQL lexer and parser for JS/TS runtimes with the dialects Postgres, MySQL, MariaDB, SingleStore, SQLite, libSQL, ClickHouse, DuckDB and SQL Server.

- `dialects/`: one directory for each dialect: `postgres`, `mysql`, `mariadb`, `singlestore`, `sqlite`, `libsql`, `clickhouse`, `duckdb` and `mssql`. Each holds its code in `src/`, its grammar rules in `grammar/`, its tools in `tools/` and a README. An imported grammar also has its upstream snapshot in `upstream/` and its import in `import/`. `dialects/index.ts` lists the dialects for the tests, the tools and the demo, and `docs/dialects.md` says how to add one.

- `shared/`: the code that every dialect uses. `shared/parser/` is the parse runtime.
- `codemirror/`: the editor extension for CodeMirror 6.
- `generator/`: the build that turns grammar rules into tables.
- `tests/`: the tests and their data, in one directory for each dialect, and `shared`, `codemirror`, `generator`, `package` and `kit` for the rest.
- `tools/`: the measurements of all dialects.
- `docs/`: what applies to every dialect, the guides for users, and the decisions in `docs/adr/`.
- `demo/`: the demo page.
