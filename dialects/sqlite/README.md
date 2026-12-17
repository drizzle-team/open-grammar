# SQLite

The SQLite dialect parses the SQL of SQLite 3.55.0 in its default build. Its grammar is imported from `parse.y`, and the lexer, the token filter, the keyword list, the splitter and the grammar checks are hand ports.

- `src/`: the dialect.
- `grammar/`: the imported rules `sqlite.ts`, the change set `changes/statement.ts` and the grammar definition `dialects/sqlite.ts`.
- `import/`: `npm run grammar:import:sqlite` (`sqlite-import.ts`), the Lemon report `sqlite-lemon.txt` and the program `lemon-report.ts` that writes it.
- `upstream/version-3.55.0/`: the upstream snapshot of the tag `version-3.55.0`: `complete.c`, `global.c`, `parse.y`, `tokenize.c`, `mkkeywordhash.c` and `LICENSE.md`.
- `tools/`: the audit of the AST builders (`sqlite-ast.ts`) and the program that writes the built-in functions of the completion (`sqlite-functions.ts`).

The tests are in `tests/sqlite/`. libSQL is a dialect of its own on this one, in `dialects/libsql/`.

## The grammar

```
parse.y  --npm run grammar:import:sqlite-->  dialects/sqlite/grammar/sqlite.ts            --npm run generate:sqlite-->  dialects/sqlite/src/generated/tables.ts
                                             dialects/sqlite/grammar/changes/*.ts  --'
```

`npm run grammar:import:sqlite` (`dialects/sqlite/import/sqlite-import.ts`) reads `dialects/sqlite/upstream/version-3.55.0/parse.y` and writes `dialects/sqlite/grammar/sqlite.ts` in the rule format of `docs/dialects.md`, with the guarantees of the Postgres import: the order and the comments of parse.y outside the C code, and nobody edits the file. `tests/sqlite/grammar.test.ts` fails when the file differs from a new import or loses a comment. The import keeps the parts of `%ifdef`, `%ifndef` and `%if` for the default build, in which no option macro is defined: the ordered-set aggregates and `SQLITE_ENABLE_UPDATE_DELETE_LIMIT` are out, and every `SQLITE_OMIT_` part is in.

The forms for the parts of Lemon:

- A Lemon file can spread the lines of one rule over the file. The first group of lines is the `rule`, and each later group is `continueRule(rule, () => ...)`. Its productions follow the productions of the places above, so the productions keep the order of parse.y. A comment after an empty line starts a new group, so a section comment of parse.y stays at its place.
- A multiterminal `COMMIT|END` is `choice(COMMIT, END)`, and a `%token_class` is a constant of the same form, for example `export const idj = choice(ID, INDEXED, JOIN_KW)`. Both expand in place into one production per member, so the CST holds the member token. The import stops when the members of a multiterminal have different precedences, because Lemon gives all of them the precedence of the first member.
- `[X]` is `bindsLike(X, ...)`.
- `%fallback ID A B` is `export const fallbacks = fallback(ID, A, B)`, `%wildcard ANY` is `wildcard: ANY`, and `conflictRules: 'lemon'` gives the rules of Lemon: a rule takes the precedence of its left-most terminal that has one, and a reduce/reduce conflict goes to the rule with the higher precedence. `%nonassoc` works as in Bison; the SQLite grammar has no conflict where it matters.
- A token is declared at its first place in parse.y, so the tokens have the numbers of Lemon. The rule `with` has a reserved word as its name, so its constant is `with_`, and `rule(..., 'with')` gives the rule its name.

`tests/sqlite/grammar.test.ts` compares the imported rules with `dialects/sqlite/import/sqlite-lemon.txt`, which `node dialects/sqlite/import/lemon-report.ts <lemon> <lempar.c>` writes from Lemon built from `tool/lemon.c` of the same tag: the 186 terminals in the order of Lemon, the nonterminals, each of the 412 rules expanded into its productions with the precedence that Lemon gives it, and no conflict that precedence does not resolve. Lemon also counts `part_opt`, which only `%type` names. The builder makes 946 states and Lemon 600, because Lemon folds a shift and a reduce into one action, and the expanded multiterminals add states.

The grammar of parse.y reads a list of statements, each with its `;` (`ecmd ::= cmdx SEMI`). The core parses one statement at a time and keeps its terminator apart from the tree, for every dialect. The change set `dialects/sqlite/grammar/changes/statement.ts` therefore replaces the start rule `input` with one statement, which can be empty, and the build removes `cmdlist` and `ecmd`. This keeps the core free of a flag for one dialect, and the CST of a statement, the splitter, the document and the editor work the same for all dialects. At the end of a statement without `;`, SQLite reads an empty `;` and reports `incomplete input`; the SQLite dialect gives that message for an error at the end of the input. The SQLite tables have 940 states and 461 rules.

The hand ports of `dialects/sqlite/src/` record the hashes of their upstream files: the lexer and the token filter for WINDOW, OVER and FILTER (`tokenize.c`, `global.c`), the keyword list (`mkkeywordhash.c`), the splitter (`sqlite3_complete` of `complete.c`) and the grammar checks (`parse.y`). The grammar checks are the checks of the C code of parse.y that reject a form of the syntax, and the checks of the functions that the actions call for the same purpose: an unknown table option, ORDER BY or LIMIT before a compound operator, an unknown join type, a `#1` register, a bad `_` in a number, COLLATE, ASC or DESC in a list of column names, INDEXED BY, NOT INDEXED and schema names in a trigger body (only when the trigger name or its table names a schema other than `temp`, because a trigger on a temporary table can name a schema, and only the schema of the database tells that the table is temporary), ON or USING on the first FROM item, a duplicate column name and a second PRIMARY KEY. A check that needs the schema, such as a name lookup, is no grammar check. The other errors that SQLite raises in functions of build.c while it parses, such as `AUTOINCREMENT is only allowed on an INTEGER PRIMARY KEY` or `default value of column is not constant`, are not ported.

`tests/sqlite/conformance/` compares the parser with SQLite on the statements of SQLite's test files. Its README describes the corpus. The tests and the tools compare with the pinned development dependency `@sqlite.org/sqlite-wasm` through `tests/sqlite/sqlite-database.ts`, so the Node version does not matter. The package lacks FTS3, FTS4 and Geopoly, so the build of the corpus takes the answers for their statements from `node:sqlite`, and the tests read the stored answers. `dialects/sqlite/import/sqlite-import.ts` holds the version in `sqliteVersion`, and a test fails when the package has another version.

## A new SQLite version

1. Set `sqliteVersion` in `dialects/sqlite/import/sqlite-import.ts`, and install the package of that version: `npm install --save-dev --save-exact @sqlite.org/sqlite-wasm@<version>-build<n>`.
2. `git mv` the directory `dialects/sqlite/upstream/version-<old>` to the new version, and copy `src/complete.c`, `src/global.c`, `src/parse.y`, `src/tokenize.c`, `tool/mkkeywordhash.c` and `LICENSE.md` of the tag into it.
3. Run `npm run grammar:import:sqlite`, `npm run generate:sqlite` and `npm run generate:libsql`. Build Lemon from `tool/lemon.c` of the tag and run `node dialects/sqlite/import/lemon-report.ts <lemon> tool/lempar.c`.
4. For each file whose hash test fails, review the diff against its port, then record the new hash. Also diff the C functions that the header of `dialects/sqlite/src/checks.ts` names, because they have no hash.
5. Build the corpus from `test/*.test` of the tag, as its README shows, with a Node whose `node:sqlite` has FTS3, FTS4 and Geopoly, such as Node 24.19.0, then run `node tests/sqlite/conformance/sqlite.ts --report`, `node tests/sqlite/conformance/sqlite-names.ts --write` and `node dialects/sqlite/tools/sqlite-functions.ts`. Each new difference needs a fix or a reason.
6. Check the pragma data of `dialects/sqlite/src/summary.ts` and `dialects/sqlite/src/completion/marks.ts`, which is kept by hand. The package lacks the pragmas `encoding`, `default_cache_size` and `lock_proxy_file`, so the data keeps them without a check.
7. Replace the old version in the docs and in NOTICE.

