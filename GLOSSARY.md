# open-grammar

A SQL lexer and parser library for JS/TS runtimes with the dialects Postgres, SQLite, libSQL and MySQL, used by drizzle-kit and drizzle-studio.

## Language

**CST**:
The concrete syntax tree. It holds every token, comment and whitespace of the input with start and end offsets, and its node kinds are the rule names of the grammar of its dialect.
_Avoid_: lossless tree, parse tree, green tree

**AST**:
The abstract syntax tree. It is a typed, standardized tree of Drizzle's own design: one SQL construct has one form, whatever the spelling. It is built from the CST, and each of its nodes points back to a CST node.
_Avoid_: typed tree, node tree, Postgres node tree

**Postgres node shape**:
The tree of C node structs that the Postgres parser builds, as libpg_query prints it. The library produces it only for comparison tests against libpg_query.
_Avoid_: raw parse tree, libpg_query tree

**Generator**:
The build-time programs in `generator/` and the import of each imported grammar in `dialects/<name>/import/`. The import reads the upstream snapshot and writes the imported rules. The build reads the imported rules and the grammar changes and writes the tables. The generator is never part of the published package.
_Avoid_: compiler, codegen, extractor

**Imported rules**:
The grammar rules that an import writes from the upstream snapshot: `dialects/postgres/grammar/postgres.ts` from `gram.y` with `bun run grammar:import`, and `dialects/sqlite/grammar/sqlite.ts` from `parse.y` with `bun run grammar:import:sqlite`, in the order of the source and with its comments. Nobody edits them by hand, and a new version of the database overwrites them.
_Avoid_: base files, generated grammar

**Own rules**:
The grammar rules of MySQL in `dialects/mysql/grammar/`. We write them by hand from the syntax of the MySQL manual, and real servers decide each case. No import writes them, and they follow no grammar of the MySQL server.
_Avoid_: hand-written grammar, manual grammar

**Grammar change**:
A change set in its own TypeScript module that adds, replaces or removes rules, alternatives, keywords or precedence levels of the imported rules. A dialect combines the imported rules with its grammar changes.
_Avoid_: fragment, patch, grammar extension

**Tables**:
The generated data that describes one grammar: the parse actions, the goto data, the rules and the symbol names. The build writes them from the rules of the dialect, and the runtime runs them: for Postgres and SQLite from the imported rules and the grammar changes, and for MySQL from the rules that we write by hand.
_Avoid_: parse tables, automaton, grammar data

**Token filter**:
The step between the lexer and the parser that replaces a token after a look at the next token, for example `NOT` with `NOT_LA`.
_Avoid_: lookahead filter, token rewriter

**Upstream snapshot**:
The copy of the source files of a database grammar in the repo, taken from one pinned release tag: Postgres in `dialects/postgres/upstream/`, SQLite in `dialects/sqlite/upstream/`, libSQL in `dialects/libsql/upstream/`. libSQL has no release tag with its current grammar, so its snapshot is of one commit.
_Avoid_: vendored source, pinned source

**Hand port**:
A part of the parser of a database that a person rewrites in TypeScript because the generator cannot produce it: the lexer, the token filter, the splitter and the grammar checks.
_Avoid_: manual translation, rewrite

**Parse error**:
One problem that the parse reports for a statement: a message, a range in the input and an error code. It is a lexical error, a syntax error or a check error.
_Avoid_: diagnostic, issue, error report

**Lexical error**:
A parse error from the lexer, for text that cannot form a token, such as a quoted string without its closing quote.
_Avoid_: scanner error, token error

**Syntax error**:
A parse error for a token that the grammar does not allow at its position.
_Avoid_: grammar error

**Grammar check**:
A rule of the database that rejects a statement although the statement fits the grammar, for example an option that is given twice in Postgres, or an unknown table option in SQLite.
_Avoid_: semantic check, validation

**Check error**:
A parse error from a grammar check.
_Avoid_: semantic error, validation error

**Expected set**:
The tokens that the grammar allows at one position of the input.
_Avoid_: expected tokens list, follow set

**Shared part**:
A part of the library above the parse runtime that every dialect uses: the document, the name analysis, the document knowledge, the name problems, the completion engine and its suggestions, the tree helpers, the highlighting, the statement summary and the layout printer. The shared parts live in `shared/`, in one module for each, as `docs/dialects.md` lists them. They get what differs between dialects from the document dialect.
_Avoid_: common code, generic layer

**Document**:
The object that holds a SQL text of one dialect and gives its statements, errors, ASTs, highlighting, name problems, summaries and completion. An update parses again only the statements that the edit changes. Its parse part, which only parses and builds ASTs, serves the query entry point of Postgres. Both live in `shared/document/`.
_Avoid_: editor state, session

**Document knowledge**:
What the statements of a text define and use: the relations with their columns, the functions, the types, the schemas and the names of the session. Each statement gives its facts, and the knowledge applies them in text order. It lives in `shared/knowledge/`, and the completion and the name problems read it.
_Avoid_: text schema, document completion

**Schema description**:
The description of the database that a consumer gives: the schemas with their relations, columns, functions and types, and the search path. Each level is complete unless it says that it is partial.
_Avoid_: catalog, database snapshot

**Search path**:
The schemas that an unqualified relation name searches, in order. It comes from the schema description, or else from the name rules.
_Avoid_: schema path

**Name rules**:
The data of a dialect about names: the keys under which two names are the same name, the catalog schema, the default search path, and which names a query can see. `NameRules` in `shared/names/rules.ts` lists them.
_Avoid_: name options, name config

**Name analysis**:
What the names of one statement mean: the query levels, the relations that each level makes visible, and what each column, relation and window reference resolves to. `analyze` in `shared/names/` reads it from the AST with the name rules and the schema description.
_Avoid_: binder, name resolution

**Scope**:
The relations, CTEs and aliases that a statement makes visible at one token. The scope reader of a dialect reads it from the CST, and the completion uses it.
_Avoid_: visible names, context

**Name problem**:
A name of a statement that the schema description or the document knowledge proves wrong: an unknown or ambiguous column or relation, with the message of the database and a hint. A name problem is no parse error. The name problems live in `shared/problems/`.
_Avoid_: name error, diagnostic

**System catalog**:
The types, casts, operators and functions that a new Postgres database has. `bun run catalog:import` writes them from the upstream snapshot for the type analysis. The objects of the user are in the schema description.
_Avoid_: builtins, pg_catalog dump

**Type analysis**:
What Postgres computes about the types of one statement, without a database: the types of its result, its parameters and its expressions, with our own rules for what can be NULL. `analyzeTypes` in `dialects/postgres/src/types/` reads it from the AST, the system catalog and the schema description.
_Avoid_: type checker, type inference

**Type problem**:
A place of a statement whose types Postgres rejects, with the message and the SQLSTATE of Postgres. The type analysis reports it only where the system catalog and the schema description prove it. It is no parse error and no name problem.
_Avoid_: type error, diagnostic

**Dialect directory**:
The directory `dialects/<name>/` of one dialect: `src/` with its code in the package, `grammar/` with its rules, `tools/` and a README. An imported grammar also has `import/` and `upstream/`. Everything outside `dialects/` is shared, and the tests of a dialect are in `tests/<name>/`.
_Avoid_: dialect package, dialect module

**Base dialect**:
The dialect that another dialect builds on and that it may import: SQLite is the base dialect of libSQL. No other dialect imports another one.
_Avoid_: parent dialect, super dialect

**Document dialect**:
The object that a dialect gives to the shared parts: the parse dialect plus the AST builder, the rule names of its CST, the name rules, the quoting and the messages.
_Avoid_: dialect support, language service

**Shared node**:
The fields of an AST node that all dialects use for a construct that means the same in each of them, such as `sharedSelect` or `columnReference`. It lives in `shared/ast/`. The node schema of a dialect spreads it and adds the fields of the dialect.
_Avoid_: common node, base node, core node

**Node schema**:
The object in `ast/schema.ts` of a dialect with the fields of each node kind and the groups of kinds. The node types, the shape check of the tests and the child fields of the walk come from it.
_Avoid_: node table, node definitions

**Dialect nodes**:
The map from each node kind and each group of one dialect to its named type, such as `PostgresNodes`. The types of the fields come from this map.
_Avoid_: node registry, type map

**Union of all dialects**:
`AllDialectNodes` in `shared/ast/dialects.ts`: the dialect nodes of every dialect in one union. The shared parts read the AST through it. It exists in the types only.
_Avoid_: any dialect, generic AST
