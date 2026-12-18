# DuckDB

The DuckDB dialect parses the SQL of DuckDB 2.0. Its base is the grammar of the legacy parser of DuckDB, the grammar of DuckDB 1.5, which DuckDB 2.0 keeps in the extension `legacy_parser`. This grammar is imported. Change sets add the syntax of the PEG parser, the default parser of DuckDB 2.0, and we write them by hand from its grammar files. The lexer, the token filter, the splitter and the grammar checks are hand ports. The entry point `open-grammar/duckdb` has `parse`, `tokenize`, `format`, `createDocument` with `ast()` and `summary()`, and `utils.ast`. The dialect has no names, completion or highlighting of the document yet.

- `src/`: the dialect.
- `grammar/`: the imported rules `duckdb.ts`, the change sets in `changes/`, and the grammar definition `index.ts`, which also lists the hash of each file of the PEG grammar.
- `import/`: `npm run grammar:import:duckdb` (`import.ts` with the reader of the keyword lists `keywords.ts`), the production hashes and the report of the grammar checks `checks.md` that it writes.
- `upstream/`: the upstream snapshots, with the paths of their repositories:
  - `legacy-parser-bcdf276132fe/`: duckdb/duckdb-legacy-parser at the commit `bcdf276132fe`, which DuckDB 2.0.1 pins for the extension: the grammar files of `third_party/libpg_query/grammar/` (`grammar.y`, `grammar.hpp`, `grammar.cpp`, `statements.list`, `statements/*.y`, `types/*.yh`, `keywords/*.list`), `scan.l`, `src_backend_parser_parser.cpp`, `src_backend_parser_scansup.cpp`, `src_common_keywords.cpp`, `pg_functions.cpp` with the functions that replace functions of Postgres, and both license files.
  - `duckdb-v1.5.6/`: `scripts/generate_grammar.py` of the tag `v1.5.6`, which assembles the grammar. DuckDB 2.0 no longer has this file.
  - `duckdb-v2.0.1/`: of the tag `v2.0.1`: `src/parser/parser.cpp`, which strips Unicode spaces before the parser runs, the PEG grammar `src/parser/peg/grammar/` with the 41 `.gram` files of `statements/` and the 6 keyword lists of `keywords/`, the PEG tokenizer `src/parser/peg/tokenizer/base_tokenizer.cpp`, and `LICENSE`.

The tests are in `tests/duckdb/`. `tests/duckdb/conformance/` compares the parser with DuckDB 2.0.1, and its README describes the corpus.

## Sources, versions and licenses

DuckDB, its PEG grammar and the extension repository are MIT. The grammar is a fork of the Postgres grammar through libpg_query, which is BSD-3-Clause, and its files keep the notices of the PostgreSQL Global Development Group. NOTICE has the three texts.

The oracle of the tests is DuckDB 2.0.1 of the pinned development dependency `@duckdb/node-api` (`2.0.1-r.1`, MIT). npm installs one native build of it, for one of eight platforms: Linux, macOS and Windows on x64 and arm64, and Linux with musl. Unpacked, the build is 66 MB on macOS arm64, 97 MB on Linux x64 and 64 MB on Windows x64. The WASM package `@duckdb/duckdb-wasm` is at the version 1.33.1-dev57.0 and 149 MB, and the DuckDB version that it holds was not checked. The build of the corpus loads the extension `legacy_parser` from the extension repository of DuckDB, so it needs the network. The tests read the stored answers and need neither.

## The grammar

```
grammar.y + statements/*.y + keywords/*.list  --npm run grammar:import:duckdb-->  dialects/duckdb/grammar/duckdb.ts + changes/*.ts  --npm run generate -- duckdb-->  tables
```

`dialects/duckdb/import/import.ts` puts the grammar together as `generate_grammar.py` does: the keyword tokens, the rule `stmt` from `statements.list`, the type lines of `types/*.yh`, the rules of `statements/*.y` with their `#line` lines, and the seven keyword rules from the five lists. A keyword in the list of the function names or of the type names has the category `type_function_name`, as in kwlist.hpp. The other keywords have the category of their list. In the legacy grammar no keyword can be an alias without AS, because `target_el` takes only IDENT, so each keyword is an `as label`. The change set `aliases.ts` adds the keywords that the PEG grammar takes as such an alias. The script joins the files of a directory in the order of `os.listdir`, which no platform fixes. The import takes them in the order of their names. This order changes the numbers of the rules, but not the language: the parser that DuckDB built (`src_backend_parser_gram.cpp` of the snapshot repository) has the same tokens in the same order, and each of its 509 rules has the same productions in the same order.

The import then writes the rules in the rule format of `docs/dialects.md`, with the guarantees of the Postgres import, and shares the writer `generator/writer.ts` with it. Nobody edits `duckdb.ts`: `tests/duckdb/grammar.test.ts` fails when it differs from a new import or loses a comment. Each rule names its upstream file and line, for example `// statements/select.y line 2472`. The forms for the parts that the Postgres grammar lacks:

- A rule with alternatives in two files, `indirection_el`, is a `rule` and a `continueRule`, as in the SQLite import.
- The comments `//` outside the C code stay, as the comments `/* */` do.
- The epilogue `grammar.cpp` is C++ and has overloads, so the second and later overload of a function gets its number in the hashes.
- `SINGLE_COLON` keeps its name: its text `:` would be the character token `':'`, which the grammar does not use.

The grammar has 10 rules that the start rule does not reach. The generator removes them, as Bison does. Bison 3.8.2 builds 2,280 rules from the assembled grammar (with rule 0 and the 17 rules that it removes), 3,835 states and no conflict. `tests/duckdb/grammar.test.ts` checks that each rule that no change set touches has the productions of that build, and that the tables equal the parser that Bison builds from the rules of the dialect, change sets included. Two rules (`ANTI JOIN` and `SEMI JOIN` after `table_ref`) cannot reduce, because precedence removed the shifts into them, so Bison and the generator remove the states that no transition reaches.

## The syntax of DuckDB 2.0

The parser accepts what the PEG parser of DuckDB 2.0.1 parses. DuckDB 1.5 is still in use, so it also accepts what the legacy parser parses, unless both together give a conflict. Where the two parsers read a text in different ways, the CST follows the PEG parser. The PEG grammar is ordered choice, and its identifiers, keyword categories and operators are matchers in C++, so the change sets write its syntax as LALR(1) rules by topic in `grammar/changes/`:

- `expressions.ts`: the operators and their precedence, method calls with DISTINCT, ORDER BY and IGNORE NULLS, OVERLAY as a call, and NOT before GLOB and before a match operator.
- `aliases.ts`: the keywords of `bare_label_keyword.list` as aliases without AS.
- `queries.ts`: EXCEPT after `*`, empty lists such as `COUNT(DISTINCT)`, `GROUPING()`, `CUBE ()`, `IN ()` and `{}`, a row with a trailing comma such as `(42,)`, large seeds of REPEATABLE, and TABLESAMPLE after LATERAL.
- `joins.ts`: `JOIN BY (TYPE ...)` and NEAREST joins.
- `types.ts`: qualified type names with a keyword as the last part, expressions and slices in array bounds, STRUCT and MAP without fields, TUPLE, and ENUM with array bounds and any values.
- `triggers.ts`: CREATE TRIGGER.
- `external-resources.ts`: CREATE, REGISTER and DESTROY EXTERNAL RESOURCE, ATTACH TO and CONNECT TO a resource, CONNECT and DISCONNECT, and SHOW EXTERNAL RESOURCES.
- `extensions.ts`: extension repositories, dotted host names, LOAD with FROM and AS, and INSTALL AND LOAD.
- `schemas.ts`, `views.ts`, `indexes.ts`, `secrets.ts`, `copy.ts`, `explain.ts` and `statements.ts`: the options and temporary forms of these statements, and the extensions of other statements of the legacy grammar.

Each change set records the hashes of the `.gram` files that it ports, and `grammar/index.ts` records the hash of every file of the PEG grammar, so a new version shows each changed file.

**Precedence.** `expressions.ts` replaces the precedence levels of the legacy grammar with `replacePrecedence`. The ladder follows `expression.gram`: IS DISTINCT FROM above IS, comparisons that chain to the left, `->>` with the other operators, match operators (`~`, `~~`, `!~~` and the other forms of LIKE) above LIKE, bitwise operators above the other operators, prefix operators above them, COLLATE below AT TIME ZONE, and the postfix `!` with `::`. `tests/duckdb/conformance/structure.json` holds the trees of both parsers for each pair of neighboring levels, and the test compares the CST with them. `->` keeps its level of the legacy grammar: the PEG parser binds the arrow like the other operators on its left side, and the body of a lambda takes all operators, which one level cannot give together. So an operator weaker than `||` on the left of `->` groups as in the legacy parser, as in `a = b -> c`. And the parser reads `a -> b ->> c` as `a -> (b ->> c)`, where both parsers of DuckDB read `(a -> b) ->> c`.

**Conflicts.** The grammar has no conflict. Precedence resolves the conflicts between the operators, and on the precedence of IDENT the conflicts of a label keyword after a postfix operator. Outside the expressions it resolves two more: BETWEEN, which is also a column name, binds against the new operators by their levels, and VALUES before a parenthesis starts a VALUES list.

**Keywords.** The PEG parser has the categories of the legacy parser and one more, `bare_label_keyword`, and 13 new words. No word changes its category, so each word is reserved where both parsers reserve it. The new words have their category of the PEG grammar: twelve are unreserved, and TUPLE stands where MAP and STRUCT stand. The keywords that can be an alias take the precedence of IDENT, so that after a postfix operator they start an operand, as IDENT does. NATIONAL, CHAR, CHARACTER and COLUMNS are no such alias, because `NATIONAL CHAR` is a type and `* COLUMNS (...)` an expression. REPOSITORY, PREFIX, PUBLIC and KEYS are no keywords of DuckDB, and the PEG grammar matches them by their text, so the grammar has IDENT there and the checks compare the text.

**Tokens of the token filter.** Some constructs need more than one token of lookahead, so the token filter decides them: `==` (DOUBLE_EQUALS), the bitwise operators (BITWISE_OPERATOR), the match operators (MATCH_OPERATOR) and the postfix `!` (FACTORIAL) by the text of Op; REPOSITORY after EXTENSION; NEAREST_LA, APPROX_LA and EXACT_LA for a NEAREST join, because these words can also be an alias; EXCEPT_LA for EXCEPT after `*` before a name; EXPLAIN_OPTIONS for the options after EXPLAIN ANALYZE; COPY_OPTION_BY and SORTED_LIST inside the option list of COPY; and NOT_LA before GLOB and before a match operator.

**Grammar checks.** The PEG parser leaves many errors of the legacy grammar to its transformer, which runs after the parse. So the checks keep only the errors for SQL that the PEG grammar rejects too. Checks of the change sets reject what a rule takes for one token of lookahead: DESCRIBE instead of SHOW before EXTERNAL RESOURCES, whitespace or a quoted part in a dotted name, and the words that the PEG grammar matches by their text.

**What only the legacy parser accepts.** The parser keeps it, with these exceptions, each of which conflicts with the syntax of the PEG parser: a backtick, which starts a quoted identifier; `!` between two expressions, which is the postfix factorial; `==` as a postfix operator, because `a == NOT b` compares with `NOT b`; and `PARTITION BY a, b` without parentheses in the options of COPY, which the grammar keeps, so that it has no comma between those options. `EXPLAIN (FORMAT left)` keeps a keyword as the value of an option, which the PEG grammar rejects. `tests/duckdb/conformance/differences.json` lists the statements that the parser does not accept or rejects at another place, each with its reason.

## The hand ports

Each hand port records the hash of its upstream text, and `tests/generator/upstream-hash.test.ts` fails when the text changes.

- **Lexer** (`src/lexer.ts`, from `scan.l`, `src_common_keywords.cpp`, `pg_functions.cpp`, `parser.cpp` and `base_tokenizer.cpp`). It is an own port and does not share code with the Postgres lexer. DuckDB's `scan.l` is a fork of Postgres 10, and most rules differ from the ones of Postgres 19: no `?` and `#` in the operator characters, `:` always `SINGLE_COLON`, five more fixed tokens (`->`, `->>`, `**`, `//`, `:`), `?1` as a parameter, no `0x` integers and no errors for trailing junk, no tokens `UIDENT` and `USCONST`, and identifiers that keep their case and length. A shared part would need an option at almost every rule. Where the legacy lexer rejects text that the PEG tokenizer reads, the lexer follows the PEG tokenizer: a name in backticks is a quoted identifier, an E-string takes any escape, which the transformer reads, `U&` starts no string, a vertical tab is whitespace, and an operator can have any length. The lexer reads the Unicode spaces that `StripUnicodeSpaces` replaces with ASCII spaces as whitespace.
- **Token filter** (`src/token-filter.ts`, from `base_yylex` in `src_backend_parser_parser.cpp`, and from the `.gram` files of the syntax that it decides): NOT before BETWEEN, IN, LIKE, ILIKE, SIMILAR, GLOB and a match operator, NULLS before FIRST and LAST, WITH before TIME and ORDINALITY, and the tokens of the syntax of DuckDB 2.0 above.
- **Splitter** (`src/split.ts`, from `stmtmulti`): a statement ends at `;` outside parentheses.
- **Grammar checks** (`src/checks/index.ts`, from the actions that `checks.md` lists and the helpers of `grammar.cpp`). Each check names its production by its text and records the hash of the production. An action that calls `errhint` reports the text of its throw, as DuckDB does, for `LIMIT a, b`. `ereport` with `PGWARNING` throws too, so `GLOBAL TEMPORARY` is an error. Three helpers can never report an error in this grammar, so their productions have no check: `check_indirection` and `makeColumnRef` reject a `*` inside an indirection, which no rule makes, and `CopyStmt` rejects PROGRAM without a file name, which `copy_file_name` always gives.

## A new version

1. Copy the files of the new commit of duckdb/duckdb-legacy-parser, as listed above, into a new directory `dialects/duckdb/upstream/legacy-parser-<commit>/` with `git mv`, and set `upstreamName` and `upstreamDir` in `dialects/duckdb/import/import.ts`, and `legacyParserVersion` in `tests/duckdb/conformance/oracle.ts`.
2. Run `npm run grammar:import:duckdb` and `npm run generate -- duckdb`. A change set whose expected text changed stops the build: review it against the new rules.
3. For each hand port whose hash test fails, review the diff against its port, then record the new hash.
4. For a new DuckDB version, install `@duckdb/node-api` of that version with `npm install --save-dev --save-exact`, set `duckdbVersion` in `tests/duckdb/conformance/oracle.ts`, and copy `src/parser/parser.cpp`, the PEG grammar and `base_tokenizer.cpp` of the tag into a new directory. For each `.gram` file whose hash changed, review the change sets and the token filter against it, then record the new hashes in the change sets and in `grammar/index.ts`.
5. Build `tests/duckdb/conformance/structure.json` again with `node tests/duckdb/conformance/structure.ts <extension directory>`.
6. Build the corpus again, as `tests/duckdb/conformance/README.md` shows. Each new difference needs a fix or a reason.
7. Replace the old versions in the docs and in NOTICE.

## The AST and the summary

The builders are in `src/ast/`, and `docs/ast-design.md` gives the forms of the nodes. They are own builders and import no code of Postgres: of the 2,886 productions of the DuckDB tables, 1,545 have the text of a Postgres production, but only 194 of the 558 rules have all their productions in Postgres, and the rules of the statements and of the queries differ, such as `simple_select` (1 of 19 productions), `table_ref` (2 of 14) and `c_expr` (0 of 2). The builders of Postgres also read names with the Postgres lexer, which puts them in lower case, and DuckDB keeps the case of a name.

`tests/duckdb/ast/judge.test.ts` compares the AST of each query of the corpus with the tree that `json_serialize_sql` of DuckDB 2.0.1 gives: 30,948 queries, 6,589 of them inside CREATE TABLE AS, CREATE VIEW, INSERT, COPY and PREPARE. `json_serialize_sql` serializes SELECT only, so the other statements have no tree. `tests/duckdb/conformance/trees.ts` maps the nodes to the classes of DuckDB and their main fields and writes the hashes of the trees to `trees.json`; `tree-differences.json` lists the 185 queries whose trees differ, each with its reason, such as a list comprehension, which DuckDB reads as calls of `list_apply`.

The summary (`src/summary.ts`) counts as a read only a query, SHOW, DESCRIBE, SUMMARIZE, EXPLAIN without ANALYZE, the PRAGMAs and the table functions that list the database, and calls of the built-in functions of DuckDB that compute, from `src/completion/data.ts`. A call of a function that DuckDB does not have built in, such as a macro, counts as a write, because a macro can call nextval or read a file. A read of a file, a URL or another database is an entry of the writes with the command `EXTERNAL READ`: the functions such as `read_csv` and `glob`, a name in FROM that DuckDB can read as a file, such as `'data.csv'` or `data.csv`, and the views over such functions, such as `duckdb_logs`. A view or a macro of the database that does such things is outside what the text shows. `node dialects/duckdb/tools/summary.ts --write` runs each statement of the corpus that the summary calls a read in DuckDB 2.0.1, in a READ ONLY transaction with enable_external_access false, after the statements of its test file, and calls each table function and pragma: DuckDB refused none of them. The answers are in `tests/duckdb/conformance/summary.json`.
