---
status: accepted
---

# The shipped parser is TypeScript only, and the grammar is shipped as tables

The parser could be written in TypeScript, or written in Rust or C and compiled to WASM. We decided that everything in the published package is TypeScript: the lexer, the token filter, the parse loop, the CST build, the AST build and the code that computes expected tokens. The grammar is shipped as generated data tables, and one hand-written runtime runs them. The package contains no WASM and depends on no parser runtime library. The shipped code uses only standard ECMAScript: no Node API, no DOM API, no `eval` and no `new Function`.

The reasons come from the two consumers, drizzle-kit and drizzle-studio:

- The CST holds every token and comment. A WASM parser must copy the whole tree across the WASM boundary on every parse. A TypeScript parser builds the objects directly.
- The exact expected token set was measured in JS at 19 to 233 µs per cursor position, which is fast enough for each keystroke.
- The tables are 75 KB brotli. The tree-building code is estimated at about 29 KB. The lexer and the recovery code are not measured. The libpg_query WASM build is 240 KB brotli, and the size of a WASM build of our own parser is unchecked. Measured after the build: the tables module has 86 KB brotli, because it also holds the right sides of all rules, the lexer 10 KB, and the AST builders 31 KB. The entry point `./postgres/query` has 63 KB in total.
- A browser page with a Content Security Policy needs `'wasm-unsafe-eval'` for any WASM, and each bundler needs its own setup for a `.wasm` file.
- An extension or another dialect can supply other tables to the same runtime. With WASM, every grammar change needs a native build.

## Considered Options

- **Drizzle's own parser in Rust or C, compiled to WASM.** We rejected it for the reasons above. The hand port of the `scan.l` C code and of the 132 productions with real logic is needed in both options, so it gives WASM no advantage.
- **libpg_query compiled to WASM as the product.** It returns no tree for broken SQL, and Drizzle would not own the grammar. The oracle of the tests is PGlite, which holds the parser of Postgres 19.
- **Both a TypeScript parser and an optional WASM entry point.** This means two implementations of one grammar.
- **Generated TypeScript code for each grammar rule**, as ANTLR emits. The trial parses for expected tokens and the goto data for grammar positions work on tables. Generated code in dt-sql-parser measured 199 KB brotli, and the tables measured 75 KB brotli.
- **Runtime-specific code paths behind export conditions.** One build for every runtime keeps the synchronous start everywhere.

## Consequences

- The parser starts synchronously in every runtime that runs JS, including edge runtimes and Hermes.
- The full-parse speed of the TypeScript runtime was not measured before this decision, and no published test compares it with a WASM build for this grammar. If the speed misses its budget, the fix is in the TypeScript runtime.
- The tables load from array literals, because the faster `Uint8Array.fromBase64` is not available in every runtime. The core tables took about 13 ms on Node 24 and 22 ms on Bun 1.4 in a fresh process.
- The language of the build-time generator is a separate decision. ADR 0004 makes it TypeScript. The generator is never shipped.
- `pg-parser/codemirror` is the one entry point that uses the DOM and has peer dependencies. It connects a document to CodeMirror 6, and that work needs the DOM and the `@codemirror/*` packages. The packages are optional peer dependencies, so a consumer of the other entry points, such as drizzle-kit, installs none of them. No other entry point imports it, and the code outside `src/codemirror/` compiles without the DOM library.
