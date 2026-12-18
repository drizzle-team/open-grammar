---
status: accepted
---

# The AST helpers are generic in the nodes of a dialect, and the shared code keeps the union of all dialects for narrowing only

ADR 0006 lets the shared parts read the union of the nodes of all dialects. With six dialects this union has 1,298 node types of 886 kinds, and the type check of the repository took 48.7 s. Four dialects took 28.5 s in a run directly after it. TypeScript also stops with TS2590 ("union type that is too complex") when it reduces a union of more than about 1,000 members, as in `isNull ? null : node` with a node of the union.

The trace of the compiler showed these causes:

- `PathInstance implements NodePath<AstNode>` compared the generic `closest` of two types over the whole union: 8.3 s.
- Each `utils/ast.ts` bound the shared helpers with a cast, which compared the visitor of the dialect with the visitor of all dialects: 0.5 s to 2.2 s for each dialect.
- The builder helpers of MySQL, SQLite, ClickHouse and DuckDB found the type of a kind with `Extract` over the node union of the dialect at each call: 11 s for MySQL alone.
- Loop variables, casts and parameters typed with the union of all dialects in the shared code and in `dialects/sqlite/src/names.ts`: 1 s to 3 s each.

We decided:

- The helpers of `shared/ast/walk.ts` are generic in the node union `N`. Each dialect binds them in `utils/ast.ts` to its own nodes without a cast, with `shared.walk<AstNode>` or a typed constant. A call in the shared code without `N` reads the union of all dialects.
- A builder helper finds the type of a kind through a map from the kind to the node type, `{ [N in AstNode as N['kind']]: N }[K]`. One map for the dialect costs less than `Extract` at each call.
- The shared code keeps the union of all dialects only to narrow a node by its kind. A loop variable, a map key and a value that needs only `kind`, `start` and `end` are `NodeLike`. A type guard, such as `isQueryNode` of the name analysis, narrows a node instead of a cast to a union.
- The code of a dialect reads the nodes of its own dialect. The summary rules are the exception: `SummaryWords` takes a statement of any dialect, because libSQL uses the rules of SQLite with its own nodes.

Measured with `npx tsc --noEmit --extendedDiagnostics` on the same machine. The machine was never idle. Unless the table says otherwise, the times are under a load of 5 to 6, and each pair of times comes from two runs directly after each other:

| State | Types | Instantiations | Check time |
| --- | --- | --- | --- |
| Four dialects, before the change | 659,326 | 4,460,667 | 28.1 s |
| Six dialects, before the change | 944,727 | 7,835,461 | 48.7 s at load 9, next to 28.5 s for four dialects |
| Six dialects, generic helpers only | 590,094 | 4,591,162 | |
| Six dialects, all rules above | 476,740 | 533,080 | 8.2 s |

The shared code alone (`shared/`) costs 0.59 s of check time with the Postgres nodes in the union, 0.85 s with four dialects and 1.29 s with six. Each new dialect adds its own builders and about 0.2 s to the shared code.

## Considered Options

- **The shared code reads the shared node shapes with an open dialect map.** No union of all dialects would exist, and each dialect would bind the exact types at its entry point. We did not build it, because the shared code reads 79 kinds that have no shared interface, such as CREATE FUNCTION of Postgres, ARRAY JOIN of ClickHouse, PIVOT of DuckDB and the actions of ALTER TABLE. A narrowing by kind needs a closed union of these kinds. The measured cost of the union in the shared code is small after the rules above.
- **A map from kind to node in the shared `NodeOfKind`.** We measured it in the walker: 116,000 instantiations instead of 86,000. The generic code also could not see that the result is a node. We kept `Extract` there.
- **A rewrite of each expression that hits TS2590.** We rejected it, because every new dialect makes the union larger, and the next ternary fails again.

## Consequences

- A consumer of `open-grammar/postgres` (26,188 types, 88,918 instantiations) still loads the declaration files of the node types of all dialects, because the declaration of `shared/ast/dialects.ts` imports them. It sees only the Postgres nodes.
- The union of all dialects stays above the limit of TS2590. In the shared code, an expression that builds a union from a node of this union fails: `c ? null : node`, `node ?? other`, `[node, other]`. Such code uses `NodeLike` or a smaller union, such as `Statement` with 398 members.
- `tests/package/dialect-types.test.ts` checks for each dialect with an AST that its entry point gives only its own nodes, that the walker gives them without a check of the dialect, and that the fields of other dialects are not in its types.
