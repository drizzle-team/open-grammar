# Changelog

## 0.1.0

The first release. The API can change in any 0.x release.

- The dialects Postgres (PostgreSQL 19), SQLite (3.55) and libSQL: `parse`, `tokenize`, `format`, the document with the AST, the name problems, the completion and the highlighting.
- `open-grammar/postgres/query`: `parse` for a query or a view definition, `parseAst` for a text that one definition of `ast` describes, `buildAst` for a CST node that the caller already has, such as an expression or a type name, `readNames` for the names that a text uses, and `walk`, `childrenOf`, `tokenize` and `applyEdits` with their types, so that a consumer can write its own logic over nodes and tokens. The definitions cover queries, views, indexes, policies, columns and the constraints of a table, and `docs/api.md` lists them. The `parts` of a definition hold the definitions of the parts of its node, such as `ast.createIndex.parts.where`. The AST node types are public API: a change of the shape of a node is a breaking change.
- `open-grammar/postgres/types`: `analyzeTypes` gives the types of the result and of the parameters of a query, says which can be NULL, and reports what Postgres would reject. `describeSchema` makes the description of the database from its statements. `docs/types.md` describes both.
- `rewrite` returns a changed copy of an AST by a function per node kind, and `nodeFrom` creates a node at the place of another node. They are in `utils.ast` of each dialect, and `open-grammar/postgres/query` exports them too.
- `utils.names.outputColumnName` of `open-grammar/postgres` and `open-grammar/postgres/query` gives the name that Postgres gives to a select list column without an alias.
- The Postgres names no longer give the name `?column?`, the type name or `case` to a column whose name comes from `*` over an unknown table. The name of the column is unknown.
- Breaking changes of the AST in all dialects: a clause is a field with a name, and the lists of clause nodes are gone. `docs/ast-design.md` gives the rules in "Clauses".
  - `columnDefinition` has `default`, `generated`, `identity`, `notNull`, `explicitNull`, `checks`, `primaryKey`, `unique` and `references` in place of `constraints`, and each dialect adds its own fields. `createDomain` has `default`, `notNull`, `explicitNull` and `checks`.
  - CREATE TABLE has `columns`, `constraints` and `likes` in place of `elements`. ClickHouse also has `indexes`, `projections` and `codecs`.
  - The options of a sequence are one `sequenceOptions` node.
  - The options of roles, functions, transactions, extensions, default privileges and foreign data wrappers, the characteristics of MySQL routines, the authentication of MySQL accounts and the common MySQL table options are fields of the statement.
  - The maps of the node types `SqliteNodes`, `LibsqlNodes`, `DuckdbNodes`, `ClickhouseNodes` and `MysqlNodes` have a key for each node kind and each group. The key `withClause` is now `with`. `ClickhouseNodes` and `MysqlNodes` have no `returning`, `MysqlNodes` has no `functionExpression`, and `typeName` of `DuckdbNodes` is the node of that kind and not the union `Type`.
  - A statement that repeats a clause, when the server rejects the repeat, has no AST: `AstBuildError` names the clause.
  - A repeat that the server accepts has the clause that the server uses. This is the last one for the transaction modes of Postgres, DEFAULT in SQLite and libSQL, `USING COMPRESSION` in DuckDB, and the column attributes, routine characteristics and table options of MySQL.
  - `walk`, `childrenOf` and the other helpers of `utils.ast` throw an error for a node kind that the dialect does not have.
  - The dialects share more names: `hasOrReplace` (was `isOrReplace`), `isReadOnly` (was `accessMode`), `isAutoIncrement` (was `isAutoincrement`), `alterColumnNotNull` (was `setNotNull` and `dropNotNull` in SQLite), `renameTable` (was `renameTo` in MySQL), `security` (was `sqlSecurity`), `isChained` and `hasRelease` (were `chain` and `release`), and in DuckDB `copy.isFrom`, `comment.comment`, `prepare.parameterTypes` and `execute.parameters`, which MySQL has too. `alterColumnDefault` of DuckDB and `domainSetDefault` have `expression` (was `value`).
- Breaking change of `open-grammar/postgres/query`: a definition has `parts` (was `fields`). `sequenceOptions` replaces `sequenceOptionList`, `columnCheckList` and `columnForeignKeyList` are new, and `columnConstraintList` and `columnConstraintAttribute` are gone.
- `open-grammar/postgres`, `open-grammar/sqlite` and `open-grammar/libsql`: the type `CstNodes` with one typed CST node for each grammar rule, the typed readers `childOf`, `findChild`, `findFilledChild` and `hasToken`, and `createCstTransform`, which builds any result from a CST with one function for each rule.
- `open-grammar/codemirror`: the editor extension for CodeMirror 6.
- `open-grammar/parser` and `open-grammar/trace`: the parser runtime and the trace of a parse.
