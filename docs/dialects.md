# Dialects and grammar changes

A dialect is a set of tables plus a lexer, a token filter, a splitter and grammar checks. The runtime in `shared/parser/` has no grammar edits. A new keyword, clause or statement is therefore a grammar change, and a dialect is built from imported rules and its grammar changes. The Postgres dialect imports `gram.y`, and the SQLite dialect imports `parse.y`. The MySQL rules are our own, because the MySQL grammar is GPL-2.0. The README of each dialect in `dialects/` names its sources and versions, the steps for a new version, and what is special about it.

## The layers

```
shared/parser/      the parse runtime: tables, parser, recovery, expected set, trace
shared/             the shared parts: document, name logic, completion, tree helpers, layout printer
codemirror/         the editor extension
generator/          the build that turns grammar rules into tables
dialects/postgres/  the Postgres dialect
dialects/sqlite/    the SQLite dialect
dialects/libsql/    the libSQL dialect: SQLite with the syntax that libSQL adds
dialects/mysql/     the MySQL dialect
```

Each dialect has the same directories: `src/` holds the code of the package (lexer, token filter, splitter, checks, AST, formatter and the data of the shared parts), `grammar/` its rules, and `tools/` the programs that do not prepare test data. An imported grammar also has `upstream/`, the upstream snapshot, and `import/`, the program that writes the imported rules from it. The tests and their data are in `tests/`, in one directory for each dialect.

- `shared/parser/` knows no AST. The package test checks that the entry point `./parser` reaches only the files of `shared/parser/`.
- The shared nodes of the AST and the helpers of the AST builders are in `shared/ast/`, the Postgres nodes are in `dialects/postgres/src/ast/types/`, the SQLite nodes are in `dialects/sqlite/src/ast/types/`, and the MySQL nodes are in `dialects/mysql/src/ast/types/`. The shared parts read the AST through the union of all dialects in `shared/ast/dialects.ts`, which is the only shared file that imports the types of a dialect (ADR 0006). Apart from this file, `shared/`, `codemirror/` and `generator/` import no dialect. The code of a dialect in `src/` imports `shared/`, itself and its base dialect: libSQL imports SQLite. The grammar, the import and the tools of a dialect import no other dialect than its base. The one exception is the import of SQLite, which uses the writer of the Postgres import. `tests/package/layers.test.ts` checks these rules.
- A dialect gives the shared parts a document dialect (`DocumentDialect` in `shared/dialect.ts`): the parse dialect plus the AST builder, the token values, the quoting of names, the scope reader of the CST, and the rules of the completion, the highlighting, the statement summary, the name analysis and the name problems. For Postgres, `documentDialectOf` in `dialects/postgres/src/document.ts` builds it, and for SQLite and libSQL `documentDialectOf` in `dialects/sqlite/src/document-dialect.ts`, which takes a dialect on parse.y with its keywords, its AST builder and its summary words. That file and the name rules of `dialects/sqlite/src/name-rules.ts` load no tables, so the libSQL document loads none of SQLite. For MySQL, `documentDialectOf` in `dialects/mysql/src/document.ts` builds it for the options of a server. Each document module also exports the `EditorDialect` of its dialect (`shared/sql-document.ts`) for the editor extension, which imports no dialect. The helpers of the CST that the scope readers use are in `shared/completion/scope-tree.ts`. The grammar part of the completion is data of `CompletionRules` (`shared/completion/engine.ts`): the name marks of the nonterminals, also with the symbols that the parser shifted before them, the keyword tokens that stand for a name, the lookahead tokens of the filter, the quote characters, the built-in functions and the words of the dialect, such as the names of the pragmas of SQLite.
- A rule of the names that differs between dialects is data of the dialect: a value or a small function in `NameRules` (`shared/utils/names.ts`) or `ProblemRules` (`shared/name-problems.ts`), with a name that says what is true for the dialect, such as `hasWholeRowReferences` or `isViewCheckedAtCreation`. The shared code never asks which dialect it runs. Every comparison of two names goes through a key of the name rules: `nameKey` for the names of relations, schemas, aliases and CTEs, and `columnKey` for the names of columns, aliases of the select list and windows. Postgres compares names exactly, SQLite without regard to the case of ASCII letters, and MySQL compares column names without regard to case and the other names by the value of lower_case_table_names. `isSameName` compares two relation names, and a map or a set of names holds keys. `tests/sqlite/names.test.ts` runs statements in upper case against a schema in mixed case, so a comparison that skips the key fails there when a statement of the test reaches it. The reader of the definitions in `shared/completion/document.ts`, the knowledge and the suggestions use the keys too. When the description has no name with the same spelling, the suggestions take a schema or a relation whose name differs only in case where `matchesOtherCase` allows it: always in Postgres and SQLite, and in MySQL with lower_case_table_names 1 or 2 and in `information_schema`.
- The Postgres entry points bind the shared parts to the Postgres data, so their functions take no dialect and have the Postgres node types: `createDocument`, `utils.ast`, `utils.names.analyze` and `utils.names.findRelation`. The name data of Postgres is in `dialects/postgres/src/names.ts`, apart from the dialect, so that the query entry point loads no full tables.

## Where the rules live

- `dialects/postgres/grammar/postgres.ts` holds the imported rules of Postgres, and `dialects/postgres/grammar/changes/` our grammar changes. `dialects/postgres/grammar/dialects/postgres.ts` defines the grammar of the Postgres dialect, and `dialects/postgres/grammar/dialects/query.ts` the grammar of the query entry point.
- `dialects/sqlite/grammar/sqlite.ts` holds the imported rules of SQLite, `dialects/sqlite/grammar/changes/` its change sets, and `dialects/sqlite/grammar/dialects/sqlite.ts` the grammar of the SQLite dialect. `dialects/libsql/grammar/dialects/libsql.ts` adds the change set `dialects/libsql/grammar/changes/libsql.ts` to it.
- `dialects/mysql/grammar/mysql/` holds the rules of MySQL, which we write by hand, `dialects/mysql/grammar/mysql.ts` their grammar, and `dialects/mysql/grammar/dialects/mysql.ts` the grammar of the MySQL dialect.
- `npm run generate` builds the tables from these files. It never reads an upstream snapshot.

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
// dialects/postgres/grammar/changes/index.ts
import * as archive from './archive.ts';

export const changes: readonly GrammarModule[] = [archive];
```

The operations:

- **A new rule** is an exported `rule`. A name that the imported rules already have is an error, and so is a name that two change sets export for different rules.
- **A new keyword** is an exported `keyword(text, category, label)`. The category is `unreserved`, `column_name`, `type_function_name` or `reserved`, and the label is `bare label` or `as label`. The build adds its token to the rule of its category, for example `unreserved_keyword`, and for a bare label also to `bare_label_keyword`. The keyword can then still be a name where Postgres allows its category. A new token without a keyword is a `token(name)`.
- **`addAlternatives(rule, ...alternatives)`** adds alternatives after the alternatives of the rule. Each argument is one alternative.
- **`removeAlternatives(rule, ...alternatives)`** removes alternatives. Each argument must be an alternative that the rule has.
- **`replaceRule(rule, { expected, replacement })`** gives the rule a new body. `expected` is the body that the change was written against.
- **`removeRule(rule, { expected })`** removes a rule. No other rule may still use it.
- **`addPrecedence(...levels)`** adds precedence levels above all levels of Postgres.

A removed or replaced item quotes what it expects, so a new Postgres version cannot change its meaning silently. When a quoted alternative is missing after an import, the build stops and lists the alternatives that the rule has now.

### Inline optional parts and lists

Inside a sequence, `optional(x)` and `list(x)` make a helper rule with a generated name: `<rule>_optional_<parts>` and `<rule>_<parts>_list`. In the example, the helper rules are `ArchiveStmt_optional_CASCADE` and `ArchiveStmt_qualified_name_list`. The CST has a node for each helper rule, as for a named rule of Postgres. A list node holds all its items and separators, and an optional node without text has no children:

```
ARCHIVE TABLE a, b CASCADE
ArchiveStmt(ARCHIVE TABLE ArchiveStmt_qualified_name_list(qualified_name , qualified_name) ArchiveStmt_optional_CASCADE(CASCADE))

ARCHIVE TABLE a
ArchiveStmt(ARCHIVE TABLE ArchiveStmt_qualified_name_list(qualified_name) ArchiveStmt_optional_CASCADE())
```

The imported rules never use inline helpers, because the rules of `gram.y` keep their own names.

## The command

```
node generator/main.ts --grammar dialects/postgres/grammar/dialects/my-dialect.ts --output dialects/postgres/src/my-dialect
```

The definition file exports a grammar named `grammar`, or the name that `--export` gives:

```ts
import { defineGrammar } from '../../../../generator/rules.ts';
import { postgresGrammar } from '../postgres.ts';
import * as archive from '../changes/archive.ts';

export const grammar = defineGrammar({ base: postgresGrammar, changes: [archive] });
```

The command writes `tables.ts` into the output directory. When the change sets add keywords, it also writes `keywords.ts`, which holds the Postgres keywords and the new ones. Without arguments, `node generator/main.ts` writes the Postgres dialect.

## Order and conflicts

The result does not depend on the order of the change sets:

- The tokens, rules and productions of Postgres keep their order and their numbers. A replaced rule keeps its place.
- New tokens follow the tokens of Postgres, sorted by name. New rules follow the rules of Postgres, sorted by name. The rule numbers of Postgres move up by the number of new tokens, because the table format puts all tokens first. State numbers change too.
- Added alternatives of Postgres rules follow the productions of Postgres, sorted by rule name and then by text. The productions of new rules come after them, in the order of each rule.
- The precedence levels of a change come above all levels of Postgres. The changes with precedence levels are sorted by the text of their levels.

Two change sets combine when they add to the same rule. A rule that one change replaces or removes can have no other change, and the build stops with a message that names both changes with their file and line. The same alternative added twice, a keyword declared twice and a rule name used twice also stop the build.

The generator also stops on any LALR conflict. The message names the state, the token and the productions with their file and line.

## Fallback tokens and the wildcard

The imported grammar can give a token a fallback, as the Lemon grammars of SQLite do: `fallbacks` in the grammar definition maps a token to the token to use when the parser cannot shift it. The tables then hold `fallback`: for each terminal, the terminal to use when the terminal itself would not be shifted, or -1. The parser checks this before any reduction, and takes the first terminal of the chain that would be shifted. A token that the top state shifts needs no more work; any other token with a fallback takes a trial on the state stack. The token keeps its own kind in the CST. The expected set holds a token when its fallback is expected. Tables without `fallback` take no extra work. The Postgres grammar has no fallbacks. A change set adds fallbacks with an exported `fallback(...)` map, for tokens that have none.

`wildcard` in the grammar definition names the token that matches any other token without an action, as the Lemon `%wildcard` does. It never matches the end of the input or `$undefined`. The tables hold its terminal as `wildcard`. As in Lemon, a state with an action on the wildcard has no default reduction, so the parser looks at the wildcard only when `actionFor` gives an error, and a statement without errors takes no extra work. Lemon tries the fallback before the wildcard in each state; the parser does too, because the trial of the fallback runs first. The recovery and the trial functions (`advanceStates`, `wouldShift`, `reduceBeforeShift`) use both. The expected set holds the wildcard token itself, not all tokens.

On 45,862 statements of SQLite's test files, the parse with the wildcard takes as long as the parse without it (389 ms and 402 ms), and a fallback to ANY for each token takes 484 ms.
