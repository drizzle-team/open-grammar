---
status: accepted
---

# Dialects share the AST nodes of the SQL that they share, with the node types of the dialect as a parameter

> Note of 2026-12-28: ADR 0009 changes how a shared node is written. A shared node is an object with fields that the schema of a dialect spreads, so the type parameter and `DialectNodes` do not exist. The rules for what is shared are still valid.

ADR 0001 gives one AST for Postgres. A second dialect, SQLite, has most of the same constructs, and the shared parts (the name analysis, the document knowledge, the summary) must work on both. We decided that a node type is shared when the construct means the same in all dialects that have it. A shared node takes the node types of the dialect as a parameter, so that its children have the exact types of that dialect. A dialect extends a shared node with its own fields and adds its own nodes to its unions. The shared parts read the union of the nodes of all dialects.

```ts
interface SharedSelect<D extends DialectNodes> extends NodeBase {
	readonly kind: 'select';
	readonly from: readonly D['fromItem'][];
	readonly where: D['expression'] | null;
}

// Postgres
interface Select extends SharedSelect<PostgresNodes> {
	readonly locking: readonly LockingClause[];
}
```

The rules:

- A field that a dialect cannot express is not in its types. It is a field of the dialect. This holds also for a field that has one fixed value in a dialect, such as `isLateral` or `tableSample` in SQLite.
- A field whose values differ between dialects, such as the direction of a sort item (Postgres has `USING op`), is a field of each dialect.
- A shared node without children of the dialect has no parameter and is used as it is, such as `ColumnReference`. A dialect can still extend it with its own fields.
- `shared/ast/` holds the shared nodes and `DialectNodes`, the map of the node types that a dialect gives. Each dialect has its map, such as `PostgresNodes`.
- `shared/ast/dialects.ts` holds the union of all dialects. It is the only file of the shared parts that names a dialect, and it imports their types only, so it loads no code. A new dialect adds its map to `AllDialectNodes` there.
- A field of one dialect needs a check before the shared parts read it, such as `'into' in node`. With the types of one dialect only, the compiler does not ask for this check.
- Each Postgres node still holds enough data for its Postgres node shape, as ADR 0001 requires.

## Considered Options

- **One set of node types with the fields of all dialects.** SQLite would set 93 Postgres fields to one fixed value. We rejected it because the types would show fields that a dialect cannot express, and a reader could not tell the real values from the fixed ones.
- **Optional fields for the fields of one dialect.** We rejected it because ADR 0001 forbids optional fields, and the type would not tell which dialect has the field.
- **Own node types for each dialect, without shared definitions.** We rejected it because a consumer could not write one function for a construct of all dialects, and each shared part would need a copy for each dialect.

## Consequences

- Hover, error messages and the declaration files of `open-grammar/postgres` still show the Postgres names, such as `Select` and `Expression`, because each Postgres node is an interface that extends its shared node.
- The public types of each entry point are exact. In `open-grammar/postgres`, the AST of a document (`ast()`), the walker and the visitor of `utils.ast` and `utils.names.analyze` take and give Postgres nodes only, so Postgres code reads `locking` or `into` without a check. The document and `utils.ast` of `open-grammar/sqlite` give SQLite nodes only. A test checks that the statement type of each dialect is not assignable to the other.
- The shared parts still read the union of all dialects. Their public types take the node types as a parameter, with the union as the default: `SqlDocument<S>`, `DocumentDialect<S>`, `Visitor<N>`, `NodePath<T, N>`, `NameAnalysis<N>` and the result types of the name analysis. Each dialect binds them in one place and exports the names that consumers use, such as `SqlDocument` and `Visitor`: `dialects/postgres/src/document.ts`, `dialects/postgres/src/utils/ast.ts`, `dialects/postgres/src/utils/names.ts`, `dialects/sqlite/src/document.ts`, `dialects/sqlite/src/utils/ast.ts`, `dialects/libsql/src/document.ts`, `dialects/libsql/src/utils/ast.ts`, `dialects/mysql/src/document.ts`, `dialects/mysql/src/utils/ast.ts` and `dialects/mysql/src/utils/names.ts`. The helpers of `utils.ast` are generic in the nodes, so each dialect binds them without a cast (ADR 0008). The document, `utils.names` and `writesOf` narrow their results with a cast, because a tree that the builders of a dialect make holds the nodes of that dialect only. The Postgres document also narrows `NameProblem` to one with a required `code`, because each message of Postgres has its SQLSTATE.
- A field that MySQL lacks, such as RETURNING or MATERIALIZED, is a field of Postgres and SQLite and not of the shared node. The shared parts check for it before they read it, such as `'returning' in node`.
- The target of INSERT is an `insertTarget` node with the range of the written table name, in all dialects. The name problems read the range of an unknown INSERT target from it. The range of the written name of a relation in FROM still comes from the dialect (`relationNameOf`), because a `relation` node covers `ONLY`, the alias and `TABLESAMPLE` too.
