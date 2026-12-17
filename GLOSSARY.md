# pg-parser

A Postgres SQL lexer and parser library for JS/TS runtimes, used by drizzle-kit and drizzle-studio.

## Language

**CST**:
The concrete syntax tree. It holds every token, comment and whitespace of the input with start and end offsets, and its node kinds are the rule names of the Postgres grammar.
_Avoid_: lossless tree, parse tree, green tree

**AST**:
The abstract syntax tree. It is a typed, standardized tree of Drizzle's own design: one SQL construct has one form, whatever the spelling. It is built from the CST, and each of its nodes points back to a CST node.
_Avoid_: typed tree, node tree, Postgres node tree

**Postgres node shape**:
The tree of C node structs that the Postgres parser builds, as libpg_query prints it. The library produces it only for comparison tests against libpg_query.
_Avoid_: raw parse tree, libpg_query tree

**Generator**:
The build-time programs in `generator/`. The import reads the upstream snapshot and writes the imported rules. The build reads the imported rules and the grammar changes and writes the tables. The generator is never part of the published package.
_Avoid_: compiler, codegen, extractor

**Imported rules**:
The grammar rules that an import writes from the upstream snapshot: `grammar/postgres.ts` from `gram.y` with `npm run grammar:import`, and `grammar/sqlite.ts` from `parse.y` with `npm run grammar:import:sqlite`, in the order of the source and with its comments. Nobody edits them by hand, and a new version of the database overwrites them.
_Avoid_: base files, generated grammar

**Grammar change**:
A change set in its own TypeScript module that adds, replaces or removes rules, alternatives, keywords or precedence levels of the imported rules. A dialect combines the imported rules with its grammar changes.
_Avoid_: fragment, patch, grammar extension

**Tables**:
The generated data that describes one grammar: the parse actions, the goto data, the rules and the symbol names. The build writes them from the imported rules and the grammar changes, and the runtime runs them.
_Avoid_: parse tables, automaton, grammar data

**Token filter**:
The step between the lexer and the parser that replaces a token after a look at the next token, for example `NOT` with `NOT_LA`.
_Avoid_: lookahead filter, token rewriter

**Upstream snapshot**:
The copy of the source files of a database grammar in the repo, taken from one pinned release tag: Postgres in `upstream/postgres/`, SQLite in `upstream/sqlite/`.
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
A part of the library above the parse runtime that every dialect uses: the document, the name logic, the document knowledge, the completion engine and its suggestions, the tree helpers and the layout printer. The shared parts live in `src/shared/`. They get what differs between dialects from the document dialect.
_Avoid_: common code, generic layer

**Document dialect**:
The object that a dialect gives to the shared parts: the parse dialect plus the AST builder, the rule names of its CST, the name rules, the quoting and the messages.
_Avoid_: dialect support, language service
