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
The build-time program that reads the upstream snapshot and writes the tables. It is never part of the published package.
_Avoid_: compiler, codegen, extractor

**Tables**:
The generated data that describes one grammar: the parse actions, the goto data, the rules and the symbol names. The runtime runs them.
_Avoid_: parse tables, automaton, grammar data

**Token filter**:
The step between the lexer and the parser that replaces a token after a look at the next token, for example `NOT` with `NOT_LA`.
_Avoid_: lookahead filter, token rewriter

**Upstream snapshot**:
The copy of the Postgres grammar source files in the repo, taken from one pinned Postgres release tag.
_Avoid_: vendored source, pinned source

**Hand port**:
A part of the Postgres parser that a person rewrites in TypeScript because the generator cannot produce it: the lexer, the token filter and the grammar checks.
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
A rule of Postgres that rejects a statement although the statement fits the grammar, for example an option that is given twice.
_Avoid_: semantic check, validation

**Check error**:
A parse error from a grammar check.
_Avoid_: semantic error, validation error

**Expected set**:
The tokens that the grammar allows at one position of the input.
_Avoid_: expected tokens list, follow set
