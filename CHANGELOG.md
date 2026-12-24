# Changelog

## 0.1.0

The first release. The API can change in any 0.x release.

- The dialects Postgres (PostgreSQL 19), SQLite (3.55) and libSQL: `parse`, `tokenize`, `format`, the document with the AST, the name problems, the completion and the highlighting.
- `open-grammar/postgres/query`: `parse` for a query or a view definition, `parseAst` for a text that one definition of `ast` describes, such as an expression or a type name, `isSameAst`, `isSameNode`, `isSameQuery` and `readNames`, and `walk`, `childrenOf`, `tokenize` and `applyEdits` with their types, so that a consumer can write its own logic over nodes and tokens. The definitions cover queries, views, indexes, policies, columns and the constraints of a table, and `docs/api.md` lists them. The `fields` of a definition hold the definitions of the fields of its node, such as `ast.createIndex.fields.where`. The AST node types are public API: a change of the shape of a node is a breaking change.
- `open-grammar/postgres`, `open-grammar/sqlite` and `open-grammar/libsql`: the type `CstNodes` with one typed CST node for each grammar rule, the typed readers `childOf`, `findChild`, `findFilledChild` and `hasToken`, and `createCstTransform`, which builds any result from a CST with one function for each rule.
- `open-grammar/codemirror`: the editor extension for CodeMirror 6.
- `open-grammar/parser` and `open-grammar/trace`: the parser runtime and the trace of a parse.
