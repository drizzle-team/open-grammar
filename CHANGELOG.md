# Changelog

## 0.1.0

The first release. The API can change in any 0.x release.

- The dialects Postgres (PostgreSQL 19), SQLite (3.55) and libSQL: `parse`, `tokenize`, `format`, the document with the AST, the name problems, the completion and the highlighting.
- `open-grammar/postgres/query`: the parse of queries, view definitions and single clauses, `isSameClause`, `compareQueries` and `readNames`.
- `open-grammar/codemirror`: the editor extension for CodeMirror 6.
- `open-grammar/parser` and `open-grammar/trace`: the parser runtime and the trace of a parse.
