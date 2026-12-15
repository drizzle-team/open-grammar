---
status: accepted
---

# The generator has its own LALR(1) table builder, and Bison is only a check

ADR 0005 changes the source of the build: the generator reads the TypeScript file that an import writes from `gram.y`, `kwlist.h` and `scan.l`. The import is the only part that reads these files.

The tables that the runtime runs must be built from `gram.y`. We decided that the generator is a TypeScript program with its own reader for Bison grammar files and its own LALR(1) table builder. It reads the unmodified `gram.y` and `kwlist.h` of one pinned Postgres release tag, which are copied into the repo. Bison is not needed to generate the tables. It runs only in CI, where every (state, symbol) action of our tables must equal the automaton in Bison's XML report.

The reasons:

- A later SQLite dialect has a Lemon grammar. Lemon files need a second front end, and Bison cannot read them.
- A person who adds grammar rules, for example for a Postgres fork, must not need a specific Bison version. macOS ships Bison 2.3.
- The generator must write data that Bison does not write: the goto sets per state, and one hash per production for the drift check.
- The generator and the shipped parser use one language and one toolchain.

## Considered Options

- **Bison as the build tool, with a script that reads its arrays and its XML report.** This is much less code. We rejected it because every grammar source and every contributor would stay tied to Bison, and the goto data would still need the XML report.
- **A manual port of the grammar with a diff check.** `gram.y` changes 3% to 4% per major version, and a manual port repeats that work by hand each year.
- **An automatic translation of the C actions.** The CST needs no actions, and the AST is of our own design, so the actions have no target to translate to.

## Consequences

- The table builder is new code, estimated at about 2,000 lines. The builder and the packing in `generator/lalr.ts` and `generator/pack.ts` have about 900 lines. Its correctness rests on the CI check against Bison, which covers precedence, `%prec` and `%nonassoc` for every state.
- The tables keep the layout of Bison's packed arrays with default reductions. The measured size (75 KB brotli) and the measured cost of trial parses hold only for this layout. Our own packing can give a different size, so CI checks the size.
- The lexer, the token filter and the grammar checks are still hand ports (see ADR 0003 for where the grammar checks run). Each hand-ported part records the hash of the upstream text that it was ported from, and CI fails when the upstream text changes.
- Bison stays a tool of CI, at one pinned version.
