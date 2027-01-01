---
status: accepted
---

# The type analysis is a port of the rules of Postgres over its own catalog

A tool that makes code from queries needs the types of the result and of the parameters. Postgres gives them for a prepared statement, but a tool in an editor, in a browser or in a build often has no database. We decided that `open-grammar/postgres/types` computes them from the AST. Three parts have different sources:

- **The catalog is imported.** `bun run catalog:import` writes the types, casts, operators and functions from the `.dat` files of the upstream snapshot into `src/generated/catalog.ts`. Nobody edits this file, and a new Postgres version is a new import.
- **The choice of a function, an operator and a common type is a hand port** of `parse_func.c`, `parse_oper.c` and `parse_coerce.c`. The walk reads the clauses in the order of Postgres, because a parameter takes the type of its first use.
- **What can be NULL is our own.** Postgres does not compute it. People write the lists of functions, and a test calls the functions in Postgres.

Two rules hold for all of it:

- A type that is not known is `null`, and no rule checks it. The analysis reports a missing object only when the schema description proves that it is missing. A false alarm is worse than a missed problem.
- Postgres is the judge. The tests describe each query in PGlite and compare the columns, the parameters and the errors. `bun dialects/postgres/tools/types.ts` does the same for the regression scripts of Postgres.

## Considered Options

- **A database at build time**, as sqlx uses it. The types are exact, but each consumer has to run a database, and the description that Postgres gives of a statement does not say which columns can be NULL. A consumer that has a database can still fill the schema description from it.
- **PGlite inside the package.** We rejected it because it is a dependency of several megabytes, it starts too slowly for an editor, and it stops at the first error.
- **The types in the document of `open-grammar/postgres`.** We rejected it because the catalog adds 24 KB gzip to each bundle with an editor. The analysis is an entry point of its own, and no other code of the dialect imports it.
- **One analysis for names and types.** The name problems work for five dialects with little knowledge of the database, and they keep the names of an unfinished statement. The type analysis needs the order of Postgres and its own query levels. It takes the lookup of tables, the name rules and the messages from the name problems, and it resolves the columns itself.

## Consequences

- The columns are resolved in two places. A change of a name rule of Postgres has to reach both, and the tests of both compare with Postgres.
- The generated catalog has 140 KB. The analysis reads its text by name, because a query uses few of the 3,000 functions.
- A user function can always give NULL in the result, because no list has it.
- Other dialects do not get types from this. A dialect with a catalog of its own would share the walk only in part.
