---
status: accepted
---

# The parser returns a CST, and the AST is a standardized tree of our own design

The Postgres node types have no tokens, no comments, almost no end offsets and no trees for broken input, and their TypeScript form has generic child types and wrapper nodes. We decided that the parser returns a CST whose node kinds are the `gram.y` rule names, and that an AST of our own design is built from the CST on request. The AST is standardized: one SQL construct has one form, whatever the spelling, and it keeps all data that changes the meaning of the statement. It is a tree of plain objects with a `kind` field, narrow child types and required fields, it covers every statement, and it exists only for statements without errors.

## Considered Options

- **The Postgres node types as the AST.** The comparison with libpg_query would be direct, and `@pgsql/types` and `pgsql-deparser` would work on our output. We rejected it because the shape is inconvenient in TypeScript, follows rewrites that are internal to Postgres, and changes fields in about 6% of the node structs per major version.
- **An AST as typed views over CST nodes**, as in rust-analyzer and Squawk. Only one tree would be in memory, and broken input would need no special case. We rejected it because most fields would be optional in the types, also for valid SQL, and a node would not serialize to JSON.
- **A partial AST for broken statements.** We rejected it for the same reason: every field becomes optional.

## Consequences

- The design of the AST nodes is hand work. The estimate was about 200 nodes, and the AST has 439 node kinds. It starts from a generated draft of the Postgres node structs, and it must be reviewed for each new Postgres major version.
- The comparison with libpg_query needs a mapper from the AST to the Postgres node shape. The mapper is used only in tests, and it is not built yet, because libpg_query has no release for Postgres 19. Every AST node must therefore keep enough data to derive its Postgres node.
- A broken statement has only a CST. Features that work on incomplete SQL, such as completion, cannot rely on the AST.
- The original spelling, comments and whitespace are only in the CST. Each AST node has a link to its CST node.
- ADR 0006 extends the AST to more dialects: the dialects share the nodes of the SQL that they share.
