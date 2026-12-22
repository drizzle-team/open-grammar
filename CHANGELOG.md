# Changelog

## 0.1.0

The first release. The API can change in any 0.x release.

- The dialects Postgres (PostgreSQL 19), SQLite (3.55) and libSQL: `parse`, `tokenize`, `format`, the document with the AST, the name problems, the completion and the highlighting.
- `open-grammar/postgres/query`: the parse of queries, view definitions and the single clauses of `clauses`, `isSameClause`, `isSameNode`, `isSameQuery` and `readNames`, and `walk`, `childrenOf`, `tokenize` and `applyEdits` with their types, so that a consumer can write its own logic over nodes and tokens. Almost every node kind has a clause that parses it on its own, and `docs/api.md` lists the exceptions. The AST node types are public API: a change of the shape of a node is a breaking change.
- `open-grammar/codemirror`: the editor extension for CodeMirror 6.
- `open-grammar/parser` and `open-grammar/trace`: the parser runtime and the trace of a parse.
