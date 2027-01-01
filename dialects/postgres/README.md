# Postgres

The Postgres dialect parses the SQL of PostgreSQL 19.0. Its grammar is imported from the source of Postgres, and the lexer, the token filter, the splitter and the grammar checks are hand ports.

- `src/`: the dialect, in `src/query/` the query entry point `open-grammar/postgres/query`, and in `src/types/` the type analysis `open-grammar/postgres/types` (see [docs/types.md](../../docs/types.md)).
- `grammar/`: the imported rules, the grammar changes and the grammar definitions of the dialect and of the query entry point.
- `import/`: `bun run grammar:import` (`import.ts` with the keyword reader `keywords.ts`), the production hashes and the report of the grammar checks that it writes, and `bison.ts`, which builds tables with Bison for a comparison. `bun run catalog:import` (`catalog.ts`) writes the system catalog of the type analysis.
- `upstream/REL_19_0/`: the upstream snapshot of the tag `REL_19_0`: `gram.y`, `kwlist.h`, `scan.l`, `scansup.c`, `parser.c`, the files of the system catalog in `catalog/`, the regression scripts in `regress/sql/` and `COPYRIGHT`.
- `tools/`: the trace (`trace.ts`), the false alarms of the name problems on the regression scripts (`names.ts`) and the comparison of the type analysis with Postgres on them (`types.ts`). `bun tests/kit/ast-audit.ts postgres` reports the coverage of the AST builders.

The tests are in `tests/postgres/`. `tests/postgres/conformance/` compares the parser with the raw parser of Postgres 19.0 in PGlite, and its README describes the corpus.

## Sources and versions

The snapshot is of the tag `REL_19_0`. The oracle of the tests is PGlite, the development dependency `@electric-sql/pglite`, which holds the parser of Postgres 19. The comparison with Bison needs Bison 3.8.2, which the runner image of CI has. NOTICE gives the license of PostgreSQL.

## Where the rules live

```
gram.y + kwlist.h + scan.l  --bun run grammar:import-->  dialects/postgres/grammar/postgres.ts   --bun run generate-->  tables
                                                         dialects/postgres/grammar/changes/*.ts  --'
```

- `dialects/postgres/grammar/postgres.ts` holds the imported rules. `bun run grammar:import` writes it from `dialects/postgres/upstream/REL_19_0/gram.y`, `kwlist.h` and `scan.l`. Nobody edits this file: `tests/generator/grammar-import.test.ts` fails when it differs from a new import. A new Postgres version is a new import that overwrites it.
- `dialects/postgres/grammar/changes/` holds our grammar changes, and `dialects/postgres/grammar/index.ts` lists them. The list is empty today, so the directory does not exist.
- `dialects/postgres/grammar/index.ts` defines the grammar of the Postgres dialect: the imported rules with our changes. `dialects/postgres/grammar/query.ts` defines the query entry point.
- `bun run generate` builds the tables from these files. It never reads `dialects/postgres/upstream/`.

## The layout of the imported file

`dialects/postgres/grammar/postgres.ts` has the order of `gram.y`: the token declarations, the precedence levels, then the rules, and at the end `postgresGrammar`. The line of each declaration gives its number in the tables. The declared tokens are numbered in the order of their lines. Then come the tokens that first appear in the precedence levels (`'<'`, `UMINUS`) and then those that first appear in the rules (`';'`), as Bison numbers them. The rules are numbered in the order of their lines. The order in which modules load cannot change a number.

The comments of `gram.y` outside the C actions stay at their place: section comments between rules, comments above a rule, comments in the token and precedence declarations, and comments next to an alternative of a `choice`. A rule in a short form, such as `optional(...)`, gets the comments of its alternatives above it. `tests/generator/grammar-import.test.ts` checks that every comment is in the file, in its order.

## A subset of the statement kinds

```ts
// dialects/postgres/grammar/query.ts
export const grammar = defineGrammar({ base: postgres, statements: [SelectStmt, ViewStmt, CreateMatViewStmt], modes: [MODE_TYPE_NAME] });
```

`statements` keeps only the named alternatives of the statement rules, and their empty alternatives. The import names the statement rules `toplevel_stmt` and `stmt` in `statementRules` of the base grammar, so `TransactionStmtLegacy` stays in `toplevel_stmt` only if the list names it. The generator then removes every rule that the start rule no longer reaches. The tables are smaller: the subset above has 2,882 states and 1,885 rules, and the Postgres grammar has 6,574 states and 3,477 rules. The command line can give a subset too: `--statements SelectStmt,ViewStmt` and `--modes`.

`modes` chooses the alternatives of `parse_toplevel` that start with a `MODE_` token. The import lists these tokens in `modes` of the base grammar. No SQL text gives these tokens, so only a caller that pushes the token itself uses them. On the command line, a subset keeps the modes of `--modes` and no other. The query entry point keeps `MODE_TYPE_NAME`, because `Typename` is in every subset with a query and the mode costs 2 states. The PL/pgSQL modes cost 28 more states, and their rules have the checks of `PLpgSQL_Expr` and `PLAssignStmt`.

- All tokens stay declared, because the keyword lists name them. The command reports how many tokens a rule of Postgres uses, but only the keyword category rules of the subset: 234 for the subset above. Four of them are the start tokens of the PL/pgSQL modes, and the others are keywords.
- A rule keeps all its productions in their order, so the grammar checks and the AST builders work on a subset unchanged. The AST builders find a production by its text, which they read from the tables of the dialect. The grammar checks find it by its index in gram.y, which a subset keeps.
- `bun run generate` builds the tables of each dialect, and `bun run generate postgres` the Postgres tables and the tables of the query entry point. `tests/postgres/query-tables.test.ts` compares the query tables with Bison on `gram.y` with the same alternatives removed.

## The dialect object

```ts
import { createDocumentWith, createPostgresDialect } from 'open-grammar/postgres';
import { parseWith } from 'open-grammar/parser';
import { tables } from './my-dialect/tables.ts';
import { keywords } from './my-dialect/keywords.ts';

export const myDialect = createPostgresDialect({ tables, keywords });
const result = parseWith(myDialect, 'ARCHIVE TABLE events');
const document = createDocumentWith(myDialect, 'ARCHIVE TABLE events');
```

The dialect uses the Postgres lexer with the new keyword list, and the Postgres token filter, splitter, error messages and recovery costs. `checks` is optional and defaults to the Postgres grammar checks. A check gets the node of its rule, the source and the parser stack before the node: the finished parts of the rules that contain the node, from the start of the statement. The MySQL checks of program bodies read the declarations and labels from it. Several dialects can be used in one process, and they share no state. `parseWith` builds the grammar data of the tables on each call, which takes about half a millisecond, so an editor uses a document. A document of a derived dialect uses the dialect for the parse, the highlighting, the expected set and the keywords of the completion. The AST builders and the knowledge of the completion cover the rules of Postgres only.

## Alternative indexes

A change that removes alternatives before others, or that replaces a rule, moves the indexes of the alternatives of that rule. The checks and the AST builders do not depend on these positions. The AST builders find a production by its text (`productionOf`). The grammar checks name a production by its index in gram.y, which its recorded hash proves. When `createChecks` builds the checks for the tables of a dialect, it gives each production the index of the production with the same text in the Postgres tables, or -1 if Postgres has none. The checks and the helpers that they call therefore see the indexes of gram.y. A check whose production a change removes or replaces never runs. The lookup happens once, so the parse takes no extra time.

## The comparison with Bison

`tests/postgres/grammar.test.ts` keeps proving that the tables equal the parser of Postgres:

- Without changes, every action and goto of the tables equals the Bison report of `gram.y`.
- Every rule that no change touches has the productions that Bison reads from `gram.y`, in the same order, and every Postgres token keeps its number. A touched rule is a rule that a change names, a keyword category rule that gets a new keyword, a new rule, and a rule that the start rule no longer reaches.
- Bison builds the parser of the final rules, changes included, and the tables must equal it.

`tests/postgres/grammar-changes.test.ts` runs the same comparisons on a fixture with one change set.

## A new Postgres version

1. Copy the new upstream files into `dialects/postgres/upstream/`, then run `bun run grammar:import`, `bun run generate` and `bun run catalog:import`. A change set that quotes alternatives that no longer exist stops the build with the alternatives that the rule has now.
2. For each hand port whose hash test fails, review the diff against its port, then record the new hash. The hand ports are the lexer, the token filter, the splitter and the grammar checks, and each records the hash of the upstream text that it was ported from.
3. Review the grammar checks and the design of the AST nodes against the new version, as ADR 0001 and ADR 0003 require.
4. Run `bun tests/postgres/conformance/split-regress.ts` and `bun tests/postgres/conformance/oracle.ts` to build the corpus and its oracle again, then `bun tests/postgres/conformance/report.ts`. Each new difference needs a fix or a reason.
5. Run `bun dialects/postgres/tools/types.ts` and review the differences of the type analysis. `tests/postgres/types-null.test.ts` reports a listed function that is gone. A new function counts as one that can give NULL until a list has it.
6. Replace the old version in the docs and in NOTICE.
