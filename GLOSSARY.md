# pg-parser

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
The grammar rules that an import writes from the upstream snapshot: `dialects/postgres/grammar/postgres.ts` from `gram.y` with `npm run grammar:import`, and `dialects/sqlite/grammar/sqlite.ts` from `parse.y` with `npm run grammar:import:sqlite`, in the order of the source and with its comments. Nobody edits them by hand, and a new version of the database overwrites them.
_Avoid_: base files, generated grammar

**Own rules**:
The grammar rules of MySQL in `dialects/mysql/grammar/mysql/`. We write them by hand from the syntax of the MySQL manual, and real servers decide each case. No import writes them, and they follow no grammar of the MySQL server.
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
A part of the library above the parse runtime that every dialect uses: the document, the name logic, the document knowledge, the completion engine and its suggestions, the tree helpers and the layout printer. The shared parts live in `shared/`. They get what differs between dialects from the document dialect.
_Avoid_: common code, generic layer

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
An AST node type that all dialects use for a construct that means the same in each of them, such as `SharedSelect` or `ColumnReference`. It lives in `shared/ast/`. A shared node with children takes the dialect nodes as its parameter, and a dialect extends it with its own fields.
_Avoid_: common node, base node, core node

**Dialect nodes**:
The map of the node types of one dialect, such as `PostgresNodes`: its expression union, its select union, its type name and the others. A shared node reads the types of its children from this map.
_Avoid_: node registry, type map

**Union of all dialects**:
`AllDialectNodes` in `shared/ast/dialects.ts`: the dialect nodes of every dialect in one union. The shared parts read the AST through it. It exists in the types only.
_Avoid_: any dialect, generic AST
