# Dialects and grammar changes

A dialect is a set of tables plus a lexer, a token filter, a splitter and grammar checks. The runtime in `shared/parser/` has no grammar edits. A new keyword, clause or statement is therefore a grammar change, and a dialect is built from imported rules and its grammar changes. The Postgres dialect imports `gram.y`, the SQLite dialect imports `parse.y`, and the DuckDB dialect imports the grammar of the legacy parser of DuckDB. The MySQL rules are our own, because the MySQL grammar is GPL-2.0, the MariaDB dialect is a change set on them, and the SingleStore dialect is a change set on them from the SingleStore documentation. The README of each dialect in `dialects/` names its sources and versions, the steps for a new version, and what is special about it.

## The layers

```
shared/parser/      the parse runtime: tables, parser, recovery, expected set, trace
shared/             the shared parts, in the modules that the next list names
codemirror/         the editor extension
generator/          the build that turns grammar rules into tables
dialects/postgres/  the Postgres dialect
dialects/sqlite/    the SQLite dialect
dialects/libsql/    the libSQL dialect: SQLite with the syntax that libSQL adds
dialects/mysql/     the MySQL dialect
dialects/mariadb/   the MariaDB dialect: MySQL with the change sets of MariaDB
dialects/clickhouse/ the ClickHouse dialect
dialects/duckdb/    the DuckDB dialect
dialects/mssql/     the SQL Server dialect
dialects/singlestore/ the SingleStore dialect: MySQL with the syntax that SingleStore adds
dialects/index.ts   the list of the dialects
```

`dialects/index.ts` lists each dialect with what the tests, the tools, `bun run generate` and the demo need: its name and title, its base dialect, its entry points with their package paths, its grammar definitions with the directory of their tables, an example query of about 30 lines, and the module of its test kit. The list holds paths and text only, so it loads no code of a dialect. No code of the package imports it, so a dialect is named by hand in two more places: the exports of `package.json` and the union of the AST nodes in `shared/ast/dialects.ts`. `tests/package/dialects.test.ts` compares both with the list and checks that each path of the list exists. The layer test, the structure test, the bundle tests of `tests/package/package.test.ts`, the test of the exports of each entry point in `tests/package/dialect-types.test.ts`, `tools/generate.ts`, `tools/measure-entry.ts`, `tools/measure-document.ts`, `bun tests/kit/ast-audit.ts`, `tests/shared/constructs.test.ts` and the demo read the list.

Each dialect has the same directories: `src/` holds the code of the package (lexer, token filter, splitter, checks, AST, formatter and the data of the shared parts), `grammar/` its rules, and `tools/` the programs that do not prepare test data. An imported grammar also has `upstream/`, the upstream snapshot, and `import/`, the program that writes the imported rules from it. The tests and their data are in `tests/`, in one directory for each dialect. Each file has the same name in every dialect for the same role, as [The files of a dialect](#the-files-of-a-dialect) lists them.

The shared parts form modules. A module imports only the modules before it in this list:

```
shared/parser/      the parse runtime
shared/ast/         the shared nodes, the union of all dialects, the walk of the AST and of the CST, the helpers of the AST builders
shared/names/       the name rules, the schema description and its search path, the scope at a token, the name analysis
shared/knowledge/   the document knowledge: what the statements of a text define and use
shared/problems/    the name problems and the match of similar names
shared/completion/  the completion engine, the scope tree, the suggestions and their types
shared/highlight.ts the highlighting
shared/summary.ts   the statement summary
shared/format/      the layout printer of the formatters
shared/document/    the document, its parse part and the document dialect
```

`names/`, `knowledge/` and `completion/` give their interface in `index.ts`. The code of the package outside such a module imports only this file and `types.ts`, because the entry points export all its types with `export type *`, and the same from `index.ts` would also export the names of its functions and classes. The other modules have no `index.ts`: the builders of each dialect import single files of `ast/`, and the query entry point must not load the walk of `ast/walk.ts`. The document gives `document/sql-document.ts` to the full entry points and `document/parse-document.ts` to the query entry point, `problems/name-problems.ts` is the interface of the name problems, and `format/format.ts` the one of the formatter. The completion, the knowledge and the name problems each declare the part of the document dialect that they read: `CompletionDialect`, `KnowledgeDialect` and `NameDialect`. `DocumentDialect` extends the three, so no module imports the document. `tests/package/layers.test.ts` checks the order and the interfaces.

- `shared/parser/` knows no AST. The package test checks that the entry point `./parser` reaches only the files of `shared/parser/`.
- The shared nodes of the AST and the helpers of the AST builders are in `shared/ast/`, the Postgres nodes are in `dialects/postgres/src/ast/types/`, the SQLite nodes are in `dialects/sqlite/src/ast/types/`, the MySQL nodes are in `dialects/mysql/src/ast/types/`, the DuckDB nodes are in `dialects/duckdb/src/ast/types/`, and the ClickHouse nodes are in `dialects/clickhouse/src/ast/types/`. The shared parts read the AST through the union of all dialects in `shared/ast/dialects.ts`, which is the only shared file that imports the types of a dialect (ADR 0006). ADR 0008 gives the rules that keep the type check of this union fast. Apart from this file, `shared/`, `codemirror/` and `generator/` import no dialect. The code of a dialect in `src/` imports `shared/`, itself and its base dialect: libSQL imports SQLite, and MariaDB and SingleStore import MySQL. The grammar, the import and the tools of a dialect import no other dialect than its base. The imports of Postgres, SQLite and DuckDB share the writer of `generator/writer.ts`, and Postgres and DuckDB also share its reader and its renders of a Bison grammar. `tests/package/layers.test.ts` checks these rules. `tests/package/literals.test.ts` checks that the code of `shared/`, `codemirror/` and `generator/` names no rule or token of a dialect grammar in a string. It looks only at names with `_` or an upper case letter, because a name such as `select` is also a word of SQL or a kind of the AST, and it skips comments.
- A dialect gives the shared parts a document dialect (`DocumentDialect` in `shared/document/document-dialect.ts`): the parse dialect plus the AST builder, the token values, the quoting of names, the scope reader of the CST, and the rules of the completion, the highlighting, the statement summary, the name analysis and the name problems. `document.ts` of each dialect builds it. For Postgres, `documentDialectOf` builds it for a dialect of `createPostgresDialect`, and for MySQL `documentDialectOf` builds it for the options of a server. The documents of SQLite and libSQL put it together from the parts of SQLite with their own tables, keywords, AST builder and summary words. Each document module also exports the `EditorDialect` of its dialect (`shared/document/sql-document.ts`) for the editor extension, which imports no dialect. The helpers of the CST that the scope readers use are in `shared/completion/scope-tree.ts`. The grammar part of the completion is data of `CompletionRules` (`shared/completion/engine.ts`): the name marks of the nonterminals, also with the symbols that the parser shifted before them, the keyword tokens that stand for a name, the lookahead tokens of the filter, the quote characters, the built-in functions and the words of the dialect, such as the names of the pragmas of SQLite.
- A rule of the names that differs between dialects is data of the dialect: a value or a small function in `NameRules` (`shared/names/rules.ts`) or `ProblemRules` (`shared/problems/name-problems.ts`), with a name that says what is true for the dialect, such as `hasWholeRowReferences` or `outputName`. The shared code never asks which dialect it runs. `outputName` gives the name of an output column without an alias: Postgres names it by the expression, and SQLite and MySQL by the text of the expression, which the analysis does not see, so there such a column makes the list of columns incomplete. `statementNames` of `ProblemRules` says for each statement kind of the dialect what the name problems check: the names of its queries, and the relations and columns that it names outside a query, with the message of the database for each. It is a `switch` over the kinds of the dialect without a default, so a new statement kind that nobody decided is a type error. The decisions come from the real databases, and each `names.ts` gives the reasons for the kinds that check nothing, such as an index, which the schema description does not hold. Every comparison of two names goes through a key of the name rules: `nameKey` for the names of relations, schemas, aliases and CTEs, and `columnKey` for the names of columns, aliases of the select list and windows. Postgres compares names exactly, SQLite without regard to the case of ASCII letters, and MySQL compares column names without regard to case and the other names by the value of lower_case_table_names. `isSameName` compares two relation names, and a map or a set of names holds keys. `tests/sqlite/names.test.ts` runs statements in upper case against a schema in mixed case, so a comparison that skips the key fails there when a statement of the test reaches it. The reader of the definitions in `shared/knowledge/read.ts`, the knowledge and the suggestions use the keys too. When the description has no name with the same spelling, the suggestions take a schema or a relation whose name differs only in case where `matchesOtherCase` allows it: always in Postgres and SQLite, and in MySQL with lower_case_table_names 1 or 2 and in `information_schema`.
- The Postgres entry points bind the shared parts to the Postgres data, so their functions take no dialect and have the Postgres node types: `createDocument`, `utils.ast`, `utils.names.analyze`, `utils.names.findRelation` and `utils.names.outputColumnName`. `utils.names` of Postgres is in `dialects/postgres/src/utils/names.ts`, and the name rules that it binds are in `dialects/postgres/src/names.ts`, apart from the dialect, so that the query entry point loads no full tables.

## The files of a dialect

Each role has the same file name in every dialect, so a person who knows one dialect finds the role at the same path in the others. A dialect has a file only when it has the role. `tests/package/structure.test.ts` checks that each directory of a dialect holds only the names of this list. A new dialect starts from it.

`dialects/<name>/`:

- `README.md`: the sources, the versions, the steps for a new version and what is special about the dialect. MySQL, MariaDB and SingleStore also have `sources.md`, the pages of the manual that their rules come from.
- `src/`, `grammar/` and `tools/`, and `import/` and `upstream/` for an imported grammar.

`dialects/<name>/src/`:

- `index.ts`: the entry point. Its exports have the same order in each dialect: the types of the parse, the AST types, the AST errors, the types of the completion and of the name problems, then the exports of `dialect.ts` and of `document.ts`, the types `EditorDialect`, `StatementSummary`, `StatementWrite`, `HighlightClass` and `HighlightToken`, `format`, the exports that only this dialect has, and `utils`.
- `dialect.ts`: the parse dialect (`Dialect` of `shared/parser/dialect.ts`) from the parts below, its grammar, `parse` and `tokenize`. It loads no part of the document, so a consumer of `parse` alone bundles none of it.
- `document.ts`: the document dialect (`DocumentDialect` of `shared/document/document-dialect.ts`), `createDocument` and the `EditorDialect` of the editor extension.
- `lexer.ts`: the lexer, the values of the tokens and the key of a name.
- `token-filter.ts`: the token filter between the lexer and the parser, the costs of the recovery and the message of a syntax error, with another range where the database reports the error at another token.
- `split.ts`: the splitter.
- `keywords.ts`: the keyword list. Postgres has it in `generated/keywords.ts`, which the generator writes.
- `checks/`: the grammar checks. `index.ts` gives all checks of the dialect. `helpers.ts` holds the helpers of the other files, with `checkError`, which makes the error of a check. The other files hold the checks of one topic each, such as `queries.ts` and `statements.ts`. A dialect with few checks has only `index.ts`, with `checkError` in it.
- `ast/`: the AST builders. `index.ts` gives `buildAst`, `builder.ts` the builder of a statement, `cst.ts` the helpers over the CST, `types/` the nodes, and `build/` and `statements/` the builders by topic.
- `names.ts`: the name rules (`NameRules`), the quoting of names, and the rules of the name problems (`ProblemRules`): the messages, and what each statement kind checks. libSQL has it for the statement kinds that SQLite lacks.
- `completion/`: `marks.ts` with the completion rules, `scope.ts` with the scope reader of the CST, and `data.ts` with the names that a tool reads from the database, such as the built-in functions.
- `highlight.ts`: the highlight rules.
- `format.ts`: `format`, with the format rules and the layout. SQLite keeps its rules and its layout in `format-layout.ts`, because libSQL uses them with its own tables. Postgres and DuckDB take the layout of their queries and writes from `shared/format/gram-layout.ts`, with their rule names as data.
- `summary.ts`: the words and the effects of the statement summary.
- `generated/`: the tables that `bun run generate` writes.
- `utils/`: `utils` of the entry point. `index.ts` lists the parts, `ast.ts` binds the AST helpers to the nodes of the dialect, and `names.ts` the name analysis.
- `query/`: the query entry point of Postgres, with its own `index.ts`, `dialect.ts` and `generated/`.
- `types/`: the type analysis of Postgres, an entry point of its own that no other code of the dialect loads. `analysis.ts` walks a statement, `scope.ts` holds its query levels, `resolve.ts` chooses functions, operators and common types, `catalog.ts` reads the system catalog from `generated/catalog.ts`, `nullability.ts` lists what can give NULL, `literal.ts` checks the text of a literal, and `describe.ts` makes the schema description from statements.

In SQLite, only `dialect.ts`, `document.ts`, `format.ts` and `ast/index.ts` load the SQLite tables, so libSQL puts its dialect, its document and its format together from the other files of SQLite with its own tables. For the same reason, the query entry point of Postgres takes its token filter and its checks from `token-filter.ts` and `checks/`, which load no tables.

`dialects/<name>/grammar/`: `index.ts` defines the grammar of the dialect, the file with the name of the dialect (`postgres.ts`, `sqlite.ts`, `mysql.ts`) holds its base rules, and `changes/` the change sets. Postgres also has `query.ts`, the grammar of the query entry point, and the MySQL, ClickHouse and SQL Server rules stand in files by topic next to `mysql.ts`, `clickhouse.ts` and `mssql.ts`.

`dialects/<name>/import/`: `import.ts` writes the imported rules. Postgres also has `keywords.ts`, `catalog.ts`, which writes the system catalog for the type analysis, the reports `production-hashes.ts` and `checks.md`, and `bison.ts`, the build with Bison for the comparison. SQLite also has `lemon.ts`, which writes the report of Lemon `lemon.txt`. DuckDB also has `keywords.ts`, the reader of its keyword lists, and the reports `production-hashes.ts` and `checks.md`.

`dialects/<name>/tools/`: `completion-data.ts` writes `src/completion/data.ts`, `names.ts` measures the false name problems on the regression scripts of Postgres, `types.ts` compares the type analysis with Postgres on them, `summary.ts` checks the summary of MySQL on a server and of DuckDB in DuckDB, and `trace.ts` prints the steps of a parse of Postgres.

`tests/<name>/`:

- `parse.test.ts`, `lexer.test.ts`, `token-filter.test.ts`, `split.test.ts`, `checks.test.ts`, `grammar.test.ts` (the import and the tables against the upstream generator), `ast/`, `names.test.ts`, `knowledge.test.ts` (what the text shows about the database), `completion.test.ts`, `highlight.test.ts`, `format.test.ts` and `summary.test.ts`.
- `kit.ts`: what the dialect gives the test kit, as [The test kit](#the-test-kit) describes it.
- `conformance/`: the comparison with the real database. `run.test.ts` compares the parser with the stored answers, `data.test.ts` checks the stored data, `names.test.ts` compares the name problems, `oracle.ts` writes the answers, and `README.md` describes the data. MySQL and ClickHouse also have `completion.test.ts`, Postgres `mutation.test.ts`, and ClickHouse `trees.test.ts`, which compares the AST with the trees of the database.
- `grammar-changes.test.ts` builds the grammar with the change sets of `fixtures/`, for Postgres, SQLite and MySQL. Postgres also has `query-parse.test.ts` and `query-tables.test.ts`, and for the type analysis `types.test.ts`, `types-null.test.ts` (the lists of what can give NULL), `catalog.test.ts` (the import) and `database-schema.ts`, which reads the schema description from a database.

The cases that prove shared code with the SQL of one dialect are in `tests/shared/`. The roles that a dialect does not test in its own directory:

| Dialect | Roles without a test file |
| --- | --- |
| Postgres | `summary.test.ts` (`tests/shared/summary.test.ts` tests the summary on Postgres), `conformance/data.test.ts`, `conformance/names.test.ts` (`tools/names.ts` measures the name problems) |
| SQLite | `lexer.test.ts`, `token-filter.test.ts`, `split.test.ts`, `checks.test.ts`, `knowledge.test.ts`, `conformance/data.test.ts`. The conformance run covers the lexer, the splitter and the checks. |
| libSQL | `lexer.test.ts`, `token-filter.test.ts`, `split.test.ts`, `checks.test.ts`, `grammar.test.ts`, `knowledge.test.ts`, `conformance/data.test.ts`, `conformance/names.test.ts`, `conformance/README.md` |
| MySQL | `token-filter.test.ts`, `grammar.test.ts` |
| ClickHouse | `token-filter.test.ts`, `checks.test.ts`, `grammar.test.ts`, `knowledge.test.ts`. `parse.test.ts` and the conformance run cover the token filter and the checks. ClickHouse also has `conformance/completion.test.ts`, which compares the scope and the inserted names with the server. |
| DuckDB | `lexer.test.ts`, `token-filter.test.ts`, `split.test.ts`, `names.test.ts`, `knowledge.test.ts`, `completion.test.ts`, `highlight.test.ts`, `conformance/data.test.ts`, `conformance/names.test.ts`. The conformance run covers the lexer, the token filter and the splitter. The document has the AST and the summary, and no completion, highlighting or name problems yet. |
| MariaDB | `lexer.test.ts`, `token-filter.test.ts`, `split.test.ts`, `checks.test.ts`, `grammar.test.ts`, `ast/`, `names.test.ts`, `knowledge.test.ts`, `completion.test.ts`, `highlight.test.ts`, `format.test.ts`, `summary.test.ts`, `conformance/names.test.ts`. The dialect has the parse only. `parse.test.ts` covers the lexer, the token filter and the splitter, and the conformance run the checks. |
| SingleStore | `token-filter.test.ts`, `checks.test.ts`, `grammar.test.ts`, `ast/`, `names.test.ts`, `knowledge.test.ts`, `completion.test.ts`, `highlight.test.ts`, `format.test.ts`, `summary.test.ts`, `conformance/names.test.ts`. The dialect has the parse only. `parse.test.ts` and `split.test.ts` cover the token filter and the checks, and `conformance/run.test.ts` compares the parse with the MySQL dialect on the MySQL corpus, because no answers of a SingleStore server exist yet. |
| SQL Server | `token-filter.test.ts`, `checks.test.ts`, `grammar.test.ts`, `ast/`, `names.test.ts`, `knowledge.test.ts`, `completion.test.ts`, `highlight.test.ts`, `summary.test.ts`, `conformance/names.test.ts`. The dialect has the parse and the format only. `parse.test.ts` covers the token filter and the checks, and `split.test.ts` the splitter. |

SQL Server has the parse and the format only, and MariaDB and SingleStore the parse only: their directories have no `document.ts`, no `ast/` and no other roles of the document yet. DuckDB has the parse, the format, the AST and the summary: its `document.ts` gives a document with `ast()` and `summary()`, and no completion, highlighting or name problems yet. The `highlight.ts` of DuckDB and SQL Server holds the highlight rules that the format reads. `tests/package/structure.test.ts` requires `document.ts` of a dialect that has `ast/`.

A splitter gives the statements as ranges of tokens, and a statement that is not the last one has a terminator in most dialects. In SQL Server a statement can end without one, where the next token starts the next statement. The parse then sees the end of such a statement at the next token: a syntax error at its end names that token, and its empty nodes stand at that token.

## The test kit

The checks that every dialect needs are in `tests/kit/`. A check knows no dialect: `tests/package/layers.test.ts` checks that `tests/kit/` imports no file of `dialects/` and no test of a dialect. A dialect gives the kit its functions, its corpus, its judges and its known exceptions with reasons in `tests/<name>/kit.ts`, which exports `kit`, a `DialectKit` of `tests/kit/dialect.ts`:

- `name`, and `corpus()`: the texts of the corpus, each with the options of its reading and `isAccepted`, the answer of the database. MySQL reads a text with its sql_mode, so its options are `{ sqlMode }`, and a dialect without options uses `{}`. The checks skip a text that the parser rejects. `acceptedTexts(kit)` gives the texts that the database and the parser both accept.
- `parse`, `tokenize`, `createDocument`, `buildAst`, `format` and `formatText` of the dialect, each with the options of the text, and `isNotImplemented`, true for the error of a statement kind without a builder.
- `tables`, the generated tables, and `audit`, the rules of the AST audit: the statement node and kind of a parsed statement, the tokens that the AST must hold as values, the normalizations, the keywords without effect with their reasons, the rule of a keyword, and the productions where the coverage starts.

Each check is one function, and each test file of the dialect calls the checks of its role. The format checks read only the parts of a kit that `FormatKit` of `format.ts` names:

| Check | Function | Test file |
| --- | --- | --- |
| The AST keeps each value and keyword of the source and has a valid shape | `runAstAudit`, `assertAuditPasses` (`ast-audit.ts`) | `ast/audit.test.ts` |
| The statements reach every production of the built statement kinds | `unreachedProductions` (`ast-audit.ts`) | `ast/audit.test.ts` |
| Each accepted statement has an AST and a summary with writes and a command | `assertCorpusBuilds` (`ast-corpus.ts`) | `ast/corpus.test.ts` |
| Long statements build into the shared nodes | `assertLongStatementsBuild` (`long-statements.ts`) | `ast/long-statements.test.ts` |
| The parser agrees with the database, apart from the known differences | `assertKnownDifferences` (`known.ts`) | `conformance/run.test.ts` |
| The name problems agree with the database, below 0.2% false problems | `assertKnownDifferences`, `assertFewFalseProblems` (`known.ts`) | `conformance/names.test.ts` |
| The format keeps the tokens, a second run changes nothing, the result parses and has the same AST | `assertFormatKeepsCorpus` (`format.ts`) | `format.test.ts` |
| Comments at random places stay | `assertCommentsKept` (`format.ts`) | `format.test.ts` |
| Long and deep statements format, with the same number of lines in each dialect | `assertLongStatementsFormat` (`format.ts`) | `format.test.ts` |
| The highlighting covers each text of the corpus in order | `assertHighlightCoversCorpus` (`highlight.ts`) | `highlight.test.ts` |

A file of known differences, such as `conformance/differences.json`, holds the differences that the dialect keeps, each with a `reason`. A new difference fails, and so does a known difference that the check no longer finds, so the file stays true. A judge decides what counts as the same: `isSameAst` of the format check compares the ASTs before and after the format, and `isSameAstApartFromCase` makes a judge for words whose case the keyword case changes, such as the values of a PRAGMA in SQLite. The helpers of the tests are in the kit too: `astHelpers` (`ast-helpers.ts`) gives `ast`, `statementData`, `expression` and `assertSameAst` for the `createDocument` of a dialect, `completion.ts` gives `cursor` for a text with the cursor mark `|` and the helpers of the suggestion lists, `highlight.ts` gives `highlightClasses`, and `random.ts` the seeded generator.

`bun tests/kit/ast-audit.ts <name>` prints the audit, the statement kinds and the unreached productions of a dialect on its whole corpus.

`tests/shared/constructs.test.ts` runs the constructs that the dialects share through each dialect that parses them, and at least through the dialects that each construct names. The format must give the layout of Postgres, and the fields of the shared nodes of ADR 0006 must be equal. The test reads the fields of each shared node from the interfaces of `shared/ast/`, so a field of a dialect, which can have the same name in two dialects, is not compared. A dialect lists its differences with their reasons in `sharedNodeDifferences` of its kit, such as SQLite reading a comma in FROM as a join, and the constructs that it formats in another way in `formatDifferences`, such as the rows after VALUES of an INSERT in ClickHouse, which are inline data and keep their text. A listed difference that the test no longer finds fails.

What the kit does not run:

- Postgres compares its name problems with a database in the tool `dialects/postgres/tools/names.ts`, which runs the regression scripts in PGlite for about six minutes. The tests have no stored answers for it.
- The Postgres corpus leaves 1,059 productions of the built statement kinds unreached, so Postgres has no coverage test yet.
- libSQL has no stored answers of a database for its name problems.
- The kit of DuckDB is an `AstKit` with the format: the part of `DialectKit` that the checks of the AST, the summary and the format read. Its document has no completion, highlighting and name problems yet, so the checks of those roles and the editor do not run on it. `tests/duckdb/ast/judge.test.ts` compares the AST of each query of the corpus with the tree of `json_serialize_sql` of DuckDB, through the short form of `tests/duckdb/conformance/trees.ts`, and `dialects/duckdb/tools/summary.ts` checks the summary in DuckDB.

## Add a dialect

The files of a new dialect are in `dialects/<name>/` and `tests/<name>/`. Outside them, a dialect changes three places: the list in `dialects/index.ts`, the exports of `package.json` and the union of the AST nodes in `shared/ast/dialects.ts`. The docs, `NOTICE` and the README of the package name the dialect too.

1. Take the closest dialect as the pattern: MySQL for a grammar that is written by hand, Postgres or SQLite for an imported one. Make `dialects/<name>/` with the files of [The files of a dialect](#the-files-of-a-dialect): `README.md`, `grammar/index.ts` and the rules, and `src/` with `index.ts`, `dialect.ts`, `document.ts` and `checks/index.ts` at least. The main entry point exports `createDocument`, `format`, `parse`, `tokenize`, `utils`, `<name>Dialect` and `<name>EditorDialect`, as the other dialects do.
2. Add the dialect to `dialects/index.ts`, with an example query in its SQL. A dialect that imports the code of another dialect names it as its base. A dialect without a document, such as MariaDB, SQL Server and SingleStore today, gives `kit: null`: the tests and tools of the document, the AST, the editor and the demo skip it, and its main entry point exports `parse`, `tokenize` and `<name>Dialect`, and `format` when it has one. A dialect whose document has the AST and the summary, but no completion, highlighting and name problems, such as DuckDB today, gives `hasEditor: false` and a kit that is an `AstKit` with the format: the tests and tools of the editor and the demo skip it, and its main entry point has no `<name>EditorDialect`.
3. Run `bun run generate <name>`, which writes the tables into the output directory of the list.
4. Add the AST nodes: `src/ast/schema.ts` has the fields of each node (see "The schema" in [the AST design](ast-design.md#the-schema)), and the files of `src/ast/types/` have the named types. `src/ast/types/nodes.ts` exports the map of the node types of the dialect (`<Name>Nodes`), and `shared/ast/dialects.ts` imports it and adds it to `AllDialectNodes`. The schema file also exports `childFields`, which the walk reads.
5. Add the entry point to the exports of `package.json`, with the paths in `dist/` of the entry file of the list.
6. Write `tests/<name>/kit.ts`, as [The test kit](#the-test-kit) describes: the corpus with the answers of the database, the functions of the dialect and the rules of the AST audit. Then write the test files of the roles in `tests/<name>/`, each a few lines that call the checks of the kit, and copy their pattern from the closest dialect. A difference from the database goes into a file of known differences with its reason.
7. Run `bun run format`, `bun run lint`, `bun run typecheck` and `bun run test`. CI runs `bun run format:check` and `bun run lint:check`. `bun run test` needs Node 24 too: it runs most files with `bun test`, and the files that `bunfig.toml` names with Node. The package tests check the list, the exports, the union, the layers, the names of the files and the bundles. `tests/shared/constructs.test.ts` runs each shared construct that the dialect parses, and the demo shows the dialect with its example query.

## Where the rules live

- `dialects/postgres/grammar/postgres.ts` holds the imported rules of Postgres, and `dialects/postgres/grammar/changes/` would hold our grammar changes. Postgres has none today. `dialects/postgres/grammar/index.ts` defines the grammar of the Postgres dialect, and `dialects/postgres/grammar/query.ts` the grammar of the query entry point.
- `dialects/sqlite/grammar/sqlite.ts` holds the imported rules of SQLite, `dialects/sqlite/grammar/changes/` its change sets, and `dialects/sqlite/grammar/index.ts` the grammar of the SQLite dialect. `dialects/libsql/grammar/index.ts` adds the change set `dialects/libsql/grammar/changes/libsql.ts` to it.
- `dialects/duckdb/grammar/duckdb.ts` holds the imported rules of DuckDB, `dialects/duckdb/grammar/changes/` the change sets with the syntax of DuckDB 2.0 by topic, and `dialects/duckdb/grammar/index.ts` the grammar of the DuckDB dialect.
- `dialects/mssql/grammar/` holds the rules of SQL Server, which we write from the docs and from the grammar of ScriptDOM, `dialects/mssql/grammar/mssql.ts` their grammar, and `dialects/mssql/grammar/index.ts` the grammar of the SQL Server dialect.
- `dialects/mysql/grammar/` holds the rules of MySQL, which we write by hand, `dialects/mysql/grammar/mysql.ts` their grammar, and `dialects/mysql/grammar/index.ts` the grammar of the MySQL dialect.
- `dialects/mariadb/grammar/changes/` holds the change sets of MariaDB by topic, and `dialects/mariadb/grammar/index.ts` adds them to the grammar of the MySQL dialect.
- `dialects/singlestore/grammar/changes/` holds the change sets of SingleStore, which we write from the SingleStore documentation, and `dialects/singlestore/grammar/index.ts` adds them to the grammar of the MySQL dialect.
- `dialects/clickhouse/grammar/` holds the rules of ClickHouse, which we write from the parsers of ClickHouse, `dialects/clickhouse/grammar/clickhouse.ts` their grammar, and `dialects/clickhouse/grammar/index.ts` the grammar of the ClickHouse dialect.
- `bun run generate` builds the tables from these files, for each grammar of the list in `dialects/index.ts`, and `bun run generate <name>` for one dialect. It never reads an upstream snapshot.

## The rule format

A rule is an exported constant. Its body is a function, so that rules can refer to each other in any order and across files. The rule gets its name from the constant. The tokens and rules of a grammar are numbered by their place: the place of their module in the `modules` list of the grammar definition, then their line. A move of a file therefore does not change the tables.

```ts
// gram.y line 13200
export const simple_select = rule(() => choice(
	sequence(SELECT, opt_all_clause, opt_target_list, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause),
	sequence(SELECT, distinct_clause, target_list, into_clause, from_clause, where_clause, group_clause, having_clause, window_clause),
	values_clause,
	sequence(TABLE, relation_expr),
	sequence(select_clause, UNION, set_quantifier, select_clause),
	sequence(select_clause, INTERSECT, set_quantifier, select_clause),
	sequence(select_clause, EXCEPT, set_quantifier, select_clause),
));

export const opt_drop_behavior = rule(() => optional(choice(CASCADE, RESTRICT)));
export const columnList = rule(() => list(columnElem, { separator: ',' }));
```

The helpers come from `generator/rules.ts`:

- `sequence(a, b)` matches `a`, then `b`. `choice(a, b)` matches `a` or `b`. `nothing` matches empty text. Both expand in place and never make a node.
- `optional(x)` and `list(x)` make a node. As the whole body of a rule, they make the rule itself. `optional(x)` has the alternatives of `x`, then an empty alternative. `list(x, { separator: ',' })` has the alternatives `x` and `<the rule> ',' x`, so it matches one or more `x` with commas between them.
- `bindsLike(UMINUS, sequence('-', a_expr))` gives the alternative the precedence of a token, as `%prec` does in Bison.
- A keyword is its SQL word in upper case: `SELECT`, `NULL`, `IN`. The token name of the tables is data of the constant, for example `NULL_P`. Punctuation and operators are literals, for example `'('`, `','` and `'::'`. A literal of one character is its own token. A longer literal is the token that declares it as its text, for example `export const TYPECAST = token('TYPECAST', '::')`; the import reads the text from `scan.l`. A literal outside `punctuationWords` of `generator/rules.ts` is a type error.
- The other tokens have the names of `gram.y`: `IDENT`, `SCONST`, `ICONST`, `Op`, `NOT_LA`, `WITH_LA`. `UMINUS` is a `precedenceName`: no text has it, and it only gives a precedence.
- `precedence` lists the precedence levels from the weakest to the strongest binding, with `left`, `right` and `nonAssociative`.

The import writes the short forms only where they expand to exactly the productions of `gram.y`, in the same order. Every other rule is a `choice` of its alternatives. The rule numbers, the CST kinds, the grammar checks and the AST builders depend on this, and the byte-equal tables prove it.

## A change set

A change set is a module. Its exported rules, keywords and changes are added to the imported rules. A dialect lists the change sets that it uses.

```ts
// dialects/postgres/grammar/changes/archive.ts
import { addAlternatives, keyword, list, optional, rule, sequence } from '../../../../generator/rules.ts';
import { CASCADE, qualified_name, stmt, TABLE } from '../postgres.ts';

export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const ArchiveStmt = rule(() => sequence(ARCHIVE, TABLE, list(qualified_name, { separator: ',' }), optional(CASCADE)));

export const archiveStatement = addAlternatives(stmt, ArchiveStmt);
```

```ts
// dialects/postgres/grammar/index.ts
import * as archive from './changes/archive.ts';

const changes: readonly GrammarModule[] = [archive];
```

The operations:

- **A new rule** is an exported `rule`. A name that the imported rules already have is an error, and so is a name that two change sets export for different rules.
- **A new keyword** is an exported `keyword(text, category, label)`. The label is `bare label` for a keyword that can be an alias without AS, or `as label`. `keywordCategories` of the base grammar says where a keyword of each category and label stands: its token becomes an alternative of each rule there, and a token there gives it a fallback to that token. The categories of Postgres are `unreserved`, `column_name`, `type_function_name` and `reserved`: an unreserved keyword goes to `unreserved_keyword`, and a bare label also to `bare_label_keyword`, so the keyword can still be a name where Postgres allows its category. MySQL has `unreserved`, which goes to `alias_keyword` for a bare label and to `non_reserved_keyword` otherwise, and `reserved`. SQLite has `unreserved`, which falls back to `ID`, and `reserved`. DuckDB has the categories of Postgres, and its base grammar has no bare label: `column_name` goes to `col_name_keyword` and `other_keyword`, and `type_function_name` goes to `func_name_keyword`, `type_name_keyword`, `other_keyword` and `type_func_name_keyword`. The change set `aliases.ts` of DuckDB adds the keywords that can be an alias without AS in its own rule. A new token without a keyword is a `token(name)`.
- **`addAlternatives(rule, ...alternatives)`** adds alternatives after the alternatives of the rule. Each argument is one alternative.
- **`removeAlternatives(rule, ...alternatives)`** removes alternatives. Each argument must be an alternative that the rule has.
- **`replaceRule(rule, { expected, replacement })`** gives the rule a new body. `expected` is the body that the change was written against.
- **`removeRule(rule, { expected })`** removes a rule. No other rule may still use it.
- **`addPrecedence(...levels)`** adds precedence levels above all levels of Postgres.
- **`replacePrecedence({ expected, replacement })`** gives the grammar new precedence levels in place of all levels of the base. `expected` is the list of levels that the change was written against. Only one change set may replace the levels, and the levels of `addPrecedence` come above the new ones. DuckDB uses it for the operators of DuckDB 2.0, which bind on levels between the levels of its base.

A removed or replaced item quotes what it expects, so a new Postgres version cannot change its meaning silently. When a quoted alternative is missing after an import, the build stops and lists the alternatives that the rule has now.

### Inline optional parts and lists

Inside a sequence, `optional(x)` and `list(x)` make a helper rule with a generated name: `<rule>_optional_<parts>` and `<rule>_<parts>_list`. A quoted body, the `expected` of a change and the alternatives of `removeAlternatives`, makes no helper rule. An added alternative can use a helper rule of the base with the same name and the same alternatives, and the helper rules of a replaced rule take the place of the helper rules of the base with the same names. In the example, the helper rules are `ArchiveStmt_optional_CASCADE` and `ArchiveStmt_qualified_name_list`. The CST has a node for each helper rule, as for a named rule of Postgres. A list node holds all its items and separators, and an optional node without text has no children:

```
ARCHIVE TABLE a, b CASCADE
ArchiveStmt(ARCHIVE TABLE ArchiveStmt_qualified_name_list(qualified_name , qualified_name) ArchiveStmt_optional_CASCADE(CASCADE))

ARCHIVE TABLE a
ArchiveStmt(ARCHIVE TABLE ArchiveStmt_qualified_name_list(qualified_name) ArchiveStmt_optional_CASCADE())
```

The imported rules never use inline helpers, because the rules of `gram.y` keep their own names. A punctuation mark that only a change set uses, such as `[`, becomes a token of the grammar too.

## The command

```
bun generator/main.ts --grammar dialects/postgres/grammar/my-dialect.ts --output dialects/postgres/src/my-dialect
```

The definition file exports a grammar named `grammar`, or the name that `--export` gives:

```ts
import { defineGrammar } from '../../../generator/rules.ts';
import { postgresGrammar } from './postgres.ts';
import * as archive from './changes/archive.ts';

export const grammar = defineGrammar({ base: postgresGrammar, changes: [archive] });
```

The command writes `tables.ts` into the output directory. When the grammar declares keywords with `keyword`, it also writes `keywords.ts`, with the keyword type of the categories of the grammar and all keywords, the new ones included. A grammar that keeps only some statements and adds no keywords uses the list of its base, so it gets no `keywords.ts`. `bun run generate` runs the command for each dialect. `--statements` and `--modes` keep only some statement kinds, as `statements` and `modes` of `defineGrammar` do. They need `statementRules` and `modes` in the base grammar: the rules whose alternatives are the statement kinds, and the tokens that start a mode of the start rule. The Postgres import writes them (see `dialects/postgres/README.md`).

## Order and conflicts

The result does not depend on the order of the change sets:

- The tokens, rules and productions of Postgres keep their order and their numbers. A replaced rule keeps its place.
- New tokens follow the tokens of Postgres, sorted by name. New rules follow the rules of Postgres, sorted by name. The rule numbers of Postgres move up by the number of new tokens, because the table format puts all tokens first. State numbers change too.
- Added alternatives of Postgres rules follow the productions of Postgres, sorted by rule name and then by text. The productions of new rules come after them, in the order of each rule.
- The precedence levels of a change come above all levels of Postgres, or above the levels of the one change that replaces them. The changes with precedence levels are sorted by the text of their levels.

Two change sets combine when they add to the same rule. A rule that one change replaces or removes can have no other change, and the build stops with a message that names both changes with their file and line. The same alternative added twice, a keyword declared twice and a rule name used twice also stop the build.

The generator also stops on any LALR conflict. The message names the state, the token and the productions with their file and line.

## Fallback tokens and the wildcard

The imported grammar can give a token a fallback, as the Lemon grammars of SQLite do: `fallbacks` in the grammar definition maps a token to the token to use when the parser cannot shift it. The tables then hold `fallback`: for each terminal, the terminal to use when the terminal itself would not be shifted, or -1. The parser checks this before any reduction, and takes the first terminal of the chain that would be shifted. A token that the top state shifts needs no more work; any other token with a fallback takes a trial on the state stack. The token keeps its own kind in the CST. The expected set holds a token when its fallback is expected. Tables without `fallback` take no extra work. The Postgres grammar has no fallbacks. A change set adds fallbacks with an exported `fallback(...)` map, for tokens that have none.

`wildcard` in the grammar definition names the token that matches any other token without an action, as the Lemon `%wildcard` does. It never matches the end of the input or `$undefined`. The tables hold its terminal as `wildcard`. As in Lemon, a state with an action on the wildcard has no default reduction, so the parser looks at the wildcard only when `actionFor` gives an error, and a statement without errors takes no extra work. Lemon tries the fallback before the wildcard in each state; the parser does too, because the trial of the fallback runs first. The recovery and the trial functions (`advanceStates`, `wouldShift`, `reduceBeforeShift`) use both. The expected set holds the wildcard token itself, not all tokens.

On 45,862 statements of SQLite's test files, the parse with the wildcard takes as long as the parse without it (389 ms and 402 ms), and a fallback to ANY for each token takes 484 ms.
