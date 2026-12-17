# DuckDB

The DuckDB dialect parses the SQL of the legacy parser of DuckDB: the grammar of DuckDB 1.5, which DuckDB 2.0 keeps in the extension `legacy_parser`. Its grammar is imported, and the lexer, the token filter, the splitter and the grammar checks are hand ports. The entry point `pg-parser/duckdb` has `parse` and `tokenize`. The dialect has no AST, names, completion, formatter or document yet.

- `src/`: the dialect.
- `grammar/`: the imported rules `duckdb.ts` and the grammar definition `index.ts`.
- `import/`: `npm run grammar:import:duckdb` (`import.ts` with the reader of the keyword lists `keywords.ts`), the production hashes and the report of the grammar checks `checks.md` that it writes.
- `upstream/`: the upstream snapshots, with the paths of their repositories:
  - `legacy-parser-bcdf276132fe/`: duckdb/duckdb-legacy-parser at the commit `bcdf276132fe`, which DuckDB 2.0.1 pins for the extension: the grammar files of `third_party/libpg_query/grammar/` (`grammar.y`, `grammar.hpp`, `grammar.cpp`, `statements.list`, `statements/*.y`, `types/*.yh`, `keywords/*.list`), `scan.l`, `src_backend_parser_parser.cpp`, `src_backend_parser_scansup.cpp`, `src_common_keywords.cpp`, `pg_functions.cpp` with the functions that replace functions of Postgres, and both license files.
  - `duckdb-v1.5.6/`: `scripts/generate_grammar.py` of the tag `v1.5.6`, which assembles the grammar. DuckDB 2.0 no longer has this file.
  - `duckdb-v2.0.1/`: `src/parser/parser.cpp` of the tag `v2.0.1`, which strips Unicode spaces before the legacy parser runs, and `LICENSE`.

The tests are in `tests/duckdb/`. `tests/duckdb/conformance/` compares the parser with DuckDB 2.0.1, and its README describes the corpus.

## Sources, versions and licenses

DuckDB and the extension repository are MIT. The grammar is a fork of the Postgres grammar through libpg_query, which is BSD-3-Clause, and its files keep the notices of the PostgreSQL Global Development Group. NOTICE has the three texts.

The oracle of the tests is DuckDB 2.0.1 of the pinned development dependency `@duckdb/node-api` (`2.0.1-r.1`, MIT). npm installs one native build of it, for one of eight platforms: Linux, macOS and Windows on x64 and arm64, and Linux with musl. Unpacked, the build is 66 MB on macOS arm64, 97 MB on Linux x64 and 64 MB on Windows x64. The WASM package `@duckdb/duckdb-wasm` is at the version 1.33.1-dev57.0 and 149 MB, and the DuckDB version that it holds was not checked. The build of the corpus loads the extension `legacy_parser` from the extension repository of DuckDB, so it needs the network. The tests read the stored answers and need neither.

## The grammar

```
grammar.y + statements/*.y + keywords/*.list  --npm run grammar:import:duckdb-->  dialects/duckdb/grammar/duckdb.ts  --npm run generate:duckdb-->  tables
```

`dialects/duckdb/import/import.ts` puts the grammar together as `generate_grammar.py` does: the keyword tokens, the rule `stmt` from `statements.list`, the type lines of `types/*.yh`, the rules of `statements/*.y` with their `#line` lines, and the seven keyword rules from the five lists. A keyword in the list of the function names or of the type names has the category `type_function_name`, as in kwlist.hpp. The other keywords have the category of their list. No keyword can be an alias without AS, because `target_el` takes only IDENT, so each keyword is an `as label`. The script joins the files of a directory in the order of `os.listdir`, which no platform fixes. The import takes them in the order of their names. This order changes the numbers of the rules, but not the language: the parser that DuckDB built (`src_backend_parser_gram.cpp` of the snapshot repository) has the same tokens in the same order, and each of its 509 rules has the same productions in the same order.

The import then writes the rules in the rule format of `docs/dialects.md`, with the guarantees of the Postgres import, and shares the writer `generator/writer.ts` with it. Nobody edits `duckdb.ts`: `tests/duckdb/grammar.test.ts` fails when it differs from a new import or loses a comment. Each rule names its upstream file and line, for example `// statements/select.y line 2472`. The forms for the parts that the Postgres grammar lacks:

- A rule with alternatives in two files, `indirection_el`, is a `rule` and a `continueRule`, as in the SQLite import.
- The comments `//` outside the C code stay, as the comments `/* */` do.
- The epilogue `grammar.cpp` is C++ and has overloads, so the second and later overload of a function gets its number in the hashes.
- `SINGLE_COLON` keeps its name: its text `:` would be the character token `':'`, which the grammar does not use.

The grammar has 10 rules that the start rule does not reach. The generator removes them, as Bison does. Bison 3.8.2 builds 2,280 rules (with rule 0 and the 17 rules that it removes), 3,835 states and no conflict, and the tables equal its parser. Two rules (`ANTI JOIN` and `SEMI JOIN` after `table_ref`) cannot reduce, because precedence removed the shifts into them, so Bison and the generator remove the states that no transition reaches. The DuckDB tables have 3,835 states and 2,263 rules.

## The hand ports

Each hand port records the hash of its upstream text, and `tests/generator/upstream-hash.test.ts` fails when the text changes.

- **Lexer** (`src/lexer.ts`, from `scan.l`, `src_common_keywords.cpp`, `pg_functions.cpp` and `parser.cpp`). It is an own port and does not share code with the Postgres lexer. DuckDB's `scan.l` is a fork of Postgres 10, and most rules differ from the ones of Postgres 19: no `?` and `#` in the operator characters, `:` always `SINGLE_COLON`, five more fixed tokens (`->`, `->>`, `**`, `//`, `:`), `?1` as a parameter, no `0x` integers and no errors for trailing junk, no vertical tab in the whitespace, no tokens `UIDENT` and `USCONST`, and identifiers that keep their case and length. Even the strings differ: the C++ port of DuckDB replaces `pg_verifymbstr`, `unicode_to_utf8` and `errhint` with functions that throw, so an escape that makes a byte above 0x7f, a `U&` string and a short `\u` escape are errors with the text of that throw. A shared part would need an option at almost every rule. The lexer reads the Unicode spaces that `StripUnicodeSpaces` replaces with ASCII spaces as whitespace.
- **Token filter** (`src/token-filter.ts`, from `base_yylex` in `src_backend_parser_parser.cpp`): NOT before BETWEEN, IN, LIKE, ILIKE and SIMILAR, NULLS before FIRST and LAST, and WITH before TIME and ORDINALITY.
- **Splitter** (`src/split.ts`, from `stmtmulti`): a statement ends at `;` outside parentheses.
- **Grammar checks** (`src/checks/index.ts`, from the actions that `checks.md` lists and the helpers of `grammar.cpp`). Each check names its production by its text and records the hash of the production. An action that calls `NameListToString`, `exprLocation` or `errhint` reports the text of their throw, as DuckDB does: a name with four or more parts, each error of `insertSelectOptions` and `LIMIT a, b`. `ereport` with `PGWARNING` throws too, so `GLOBAL TEMPORARY` is an error. Three helpers can never report an error in this grammar, so their productions have no check: `check_indirection` and `makeColumnRef` reject a `*` inside an indirection, which no rule makes, and `CopyStmt` rejects PROGRAM without a file name, which `copy_file_name` always gives.

## A new version

1. Copy the files of the new commit of duckdb/duckdb-legacy-parser, as listed above, into a new directory `dialects/duckdb/upstream/legacy-parser-<commit>/` with `git mv`, and set `upstreamName` and `upstreamDir` in `dialects/duckdb/import/import.ts`, and `legacyParserVersion` in `tests/duckdb/conformance/oracle.ts`.
2. Run `npm run grammar:import:duckdb` and `npm run generate:duckdb`.
3. For each hand port whose hash test fails, review the diff against its port, then record the new hash.
4. For a new DuckDB version, install `@duckdb/node-api` of that version with `npm install --save-dev --save-exact`, set `duckdbVersion` in `tests/duckdb/conformance/oracle.ts`, and copy `src/parser/parser.cpp` of the tag.
5. Build the corpus again, as `tests/duckdb/conformance/README.md` shows. Each new difference needs a fix or a reason.
6. Replace the old versions in the docs and in NOTICE.
