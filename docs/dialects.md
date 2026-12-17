# Dialects and grammar changes

A dialect is a set of tables plus a lexer, a token filter, a splitter and grammar checks. The runtime in `src/core/` has no grammar edits. A new keyword, clause or statement is therefore a grammar change, and a dialect is built from imported rules and its grammar changes. The Postgres dialect imports `gram.y`, and the SQLite dialect imports `parse.y` (see "The SQLite grammar" below). The MySQL rules are our own, because the MySQL grammar is GPL-2.0 (see "The MySQL grammar" below).

## The layers

```
src/core/      the parse runtime: tables, parser, recovery, expected set, trace
src/shared/    the shared parts: document, name logic, completion, tree helpers, layout printer
src/postgres/  the Postgres dialect: lexer, token filter, splitter, checks, AST, and the data of the shared parts
src/sqlite/    the SQLite dialect: lexer, token filter, splitter, checks, AST, and the data of the shared parts
src/sqlite/libsql/  the libSQL dialect: SQLite with the syntax that libSQL adds
src/mysql/     the MySQL dialect: lexer, token filter, splitter, checks, AST and formatter
```

- `src/core/` knows no AST and imports nothing from the other layers.
- `src/shared/` imports only `src/core/` and itself. The shared nodes of the AST and the helpers of the AST builders are in `src/shared/ast/`, the Postgres nodes are in `src/postgres/ast/types/`, the SQLite nodes are in `src/sqlite/ast/types/`, and the MySQL nodes are in `src/mysql/ast/types/`. The shared parts read the AST through the union of all dialects in `src/shared/ast/dialects.ts`, which is the only shared file that imports the types of a dialect (ADR 0006). A dialect imports only `src/core/`, `src/shared/` and itself. `test/layers.test.ts` checks these rules.
- A dialect gives the shared parts a document dialect (`DocumentDialect` in `src/shared/dialect.ts`): the parse dialect plus the AST builder, the token values, the quoting of names, the scope reader of the CST, and the rules of the completion, the highlighting, the statement summary, the name analysis and the name problems. For Postgres, `documentDialectOf` in `src/postgres/document.ts` builds it, and for SQLite and libSQL `documentDialectOf` in `src/sqlite/document-dialect.ts`, which takes a dialect on parse.y with its keywords, its AST builder and its summary words. That file and the name rules of `src/sqlite/name-rules.ts` load no tables, so the libSQL document loads none of SQLite. For MySQL, `documentDialectOf` in `src/mysql/document.ts` builds it for the options of a server. Each document module also exports the `EditorDialect` of its dialect (`src/shared/sql-document.ts`) for the editor extension, which imports no dialect. The helpers of the CST that the scope readers use are in `src/shared/completion/scope-tree.ts`. The grammar part of the completion is data of `CompletionRules` (`src/shared/completion/engine.ts`): the name marks of the nonterminals, also with the symbols that the parser shifted before them, the keyword tokens that stand for a name, the lookahead tokens of the filter, the quote characters, the built-in functions and the words of the dialect, such as the names of the pragmas of SQLite.
- A rule of the names that differs between dialects is data of the dialect: a value or a small function in `NameRules` (`src/shared/utils/names.ts`) or `ProblemRules` (`src/shared/name-problems.ts`), with a name that says what is true for the dialect, such as `hasWholeRowReferences` or `isViewCheckedAtCreation`. The shared code never asks which dialect it runs. Every comparison of two names goes through a key of the name rules: `nameKey` for the names of relations, schemas, aliases and CTEs, and `columnKey` for the names of columns, aliases of the select list and windows. Postgres compares names exactly, SQLite without regard to the case of ASCII letters, and MySQL compares column names without regard to case and the other names by the value of lower_case_table_names. `isSameName` compares two relation names, and a map or a set of names holds keys. `test/sqlite-names.test.ts` runs statements in upper case against a schema in mixed case, so a comparison that skips the key fails there when a statement of the test reaches it. The reader of the definitions in `src/shared/completion/document.ts`, the knowledge and the suggestions use the keys too. When the description has no name with the same spelling, the suggestions take a schema or a relation whose name differs only in case where `matchesOtherCase` allows it: always in Postgres and SQLite, and in MySQL with lower_case_table_names 1 or 2 and in `information_schema`.
- The Postgres entry points bind the shared parts to the Postgres data, so their functions take no dialect and have the Postgres node types: `createDocument`, `utils.ast`, `utils.names.analyze` and `utils.names.findRelation`. The name data of Postgres is in `src/postgres/names.ts`, apart from the dialect, so that the query entry point loads no full tables.

## Where the rules live

```
gram.y + kwlist.h + scan.l  --npm run grammar:import-->  grammar/postgres.ts   --npm run generate-->  tables
                                                         grammar/changes/*.ts  --'
```

- `grammar/postgres.ts` holds the imported rules. `npm run grammar:import` writes it from `upstream/postgres/REL_19_0/gram.y`, `kwlist.h` and `scan.l`. Nobody edits this file: `test/grammar-import.test.ts` fails when it differs from a new import. A new Postgres version is a new import that overwrites it.
- `grammar/changes/` holds our grammar changes. `grammar/changes/index.ts` lists them. The list is empty today.
- `grammar/dialects/postgres.ts` defines the grammar of the Postgres dialect: the imported rules with our changes. `grammar/dialects/query.ts` defines the query entry point.
- `grammar/sqlite.ts` holds the imported rules of SQLite, `grammar/changes/sqlite/` its change sets, and `grammar/dialects/sqlite.ts` the grammar of the SQLite dialect. `grammar/dialects/libsql.ts` adds the change set `grammar/changes/sqlite/libsql.ts` to it.
- `grammar/mysql/` holds the rules of MySQL, which we write by hand, `grammar/mysql.ts` their grammar, and `grammar/dialects/mysql.ts` the grammar of the MySQL dialect.
- `npm run generate` builds the tables from these files. It never reads `upstream/`.

## The rule format

A rule is an exported constant. Its body is a function, so that rules can refer to each other in any order and across files. The rule gets its name from the constant.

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

### The layout of the imported file

`grammar/postgres.ts` has the order of `gram.y`: the token declarations, the precedence levels, then the rules, and at the end `postgresGrammar`. The line of each declaration gives its number in the tables. The declared tokens are numbered in the order of their lines. Then come the tokens that first appear in the precedence levels (`'<'`, `UMINUS`) and then those that first appear in the rules (`';'`), as Bison numbers them. The rules are numbered in the order of their lines. The order in which modules load cannot change a number.

The comments of `gram.y` outside the C actions stay at their place: section comments between rules, comments above a rule, comments in the token and precedence declarations, and comments next to an alternative of a `choice`. A rule in a short form, such as `optional(...)`, gets the comments of its alternatives above it. `test/grammar-import.test.ts` checks that every comment is in the file, in its order.

## A change set

A change set is a module. Its exported rules, keywords and changes are added to the imported rules. A dialect lists the change sets that it uses.

```ts
// grammar/changes/archive.ts
import { addAlternatives, keyword, list, optional, rule, sequence } from '../../generator/rules.ts';
import { CASCADE, qualified_name, stmt, TABLE } from '../postgres.ts';

export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const ArchiveStmt = rule(() => sequence(ARCHIVE, TABLE, list(qualified_name, { separator: ',' }), optional(CASCADE)));

export const archiveStatement = addAlternatives(stmt, ArchiveStmt);
```

```ts
// grammar/changes/index.ts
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
node generator/main.ts --grammar grammar/dialects/my-dialect.ts --output src/my-dialect
```

The definition file exports a grammar named `grammar`, or the name that `--export` gives:

```ts
import { defineGrammar } from '../../generator/rules.ts';
import { postgresGrammar } from '../postgres.ts';
import * as archive from '../changes/archive.ts';

export const grammar = defineGrammar({ base: postgresGrammar, changes: [archive] });
```

The command writes `tables.ts` into the output directory. When the change sets add keywords, it also writes `keywords.ts`, which holds the Postgres keywords and the new ones. Without arguments, `node generator/main.ts` writes the Postgres dialect.

## A subset of the statement kinds

```ts
// grammar/dialects/query.ts
export const grammar = defineGrammar({ base: postgres, statements: [SelectStmt, ViewStmt, CreateMatViewStmt], modes: [MODE_TYPE_NAME] });
```

`statements` keeps only the named alternatives of `stmt`, and its empty alternative. `TransactionStmtLegacy` stays in `toplevel_stmt` only if the list names it. The generator then removes every rule that the start rule no longer reaches. The tables are smaller: the subset above has 2,882 states and 1,885 rules, and the Postgres grammar has 6,574 states and 3,477 rules. The command line can give a subset too: `--statements SelectStmt,ViewStmt` and `--modes`.

`modes` chooses the alternatives of `parse_toplevel` that start with a `MODE_` token. No SQL text gives these tokens, so only a caller that pushes the token itself uses them. On the command line, the default for a subset is `MODE_TYPE_NAME`, because `Typename` is in every subset with a query and the mode costs 2 states. The PL/pgSQL modes cost 28 more states, and their rules have the checks of `PLpgSQL_Expr` and `PLAssignStmt`.

- All tokens stay declared, because the keyword lists name them. The command reports how many tokens a rule of Postgres uses, but only the keyword category rules of the subset: 234 for the subset above. Four of them are the start tokens of the PL/pgSQL modes, and the others are keywords.
- A rule keeps all its productions in their order, so the grammar checks and the AST builders work on a subset unchanged. The AST builders find a production by its text, which they read from the tables of the dialect. The grammar checks find it by its index in gram.y, which a subset keeps.
- `npm run generate` builds the Postgres tables and the tables of the query entry point. `npm run generate:query` builds only the second. `test/query-tables.test.ts` compares the query tables with Bison on `gram.y` with the same alternatives removed.

## The dialect object

```ts
import { createDocumentWith, createPostgresDialect } from 'pg-parser/postgres';
import { parseWith } from 'pg-parser/core';
import { tables } from './my-dialect/tables.ts';
import { keywords } from './my-dialect/keywords.ts';

export const myDialect = createPostgresDialect({ tables, keywords });
const result = parseWith(myDialect, 'ARCHIVE TABLE events');
const document = createDocumentWith(myDialect, 'ARCHIVE TABLE events');
```

The dialect uses the Postgres lexer with the new keyword list, and the Postgres token filter, splitter, error messages and recovery costs. `checks` is optional and defaults to the Postgres grammar checks. A check gets the node of its rule, the source and the parser stack before the node: the finished parts of the rules that contain the node, from the start of the statement. The MySQL checks of program bodies read the declarations and labels from it. Several dialects can be used in one process, and they share no state. `parseWith` builds the grammar data of the tables on each call, which takes about half a millisecond, so an editor uses a document. A document of a derived dialect uses the dialect for the parse, the highlighting, the expected set and the keywords of the completion. The AST builders and the knowledge of the completion cover the rules of Postgres only.

## Order and conflicts

The result does not depend on the order of the change sets:

- The tokens, rules and productions of Postgres keep their order and their numbers. A replaced rule keeps its place.
- New tokens follow the tokens of Postgres, sorted by name. New rules follow the rules of Postgres, sorted by name. The rule numbers of Postgres move up by the number of new tokens, because the table format puts all tokens first. State numbers change too.
- Added alternatives of Postgres rules follow the productions of Postgres, sorted by rule name and then by text. The productions of new rules come after them, in the order of each rule.
- The precedence levels of a change come above all levels of Postgres. The changes with precedence levels are sorted by the text of their levels.

Two change sets combine when they add to the same rule. A rule that one change replaces or removes can have no other change, and the build stops with a message that names both changes with their file and line. The same alternative added twice, a keyword declared twice and a rule name used twice also stop the build.

The generator also stops on any LALR conflict. The message names the state, the token and the productions with their file and line.

## Alternative indexes

A change that removes alternatives before others, or that replaces a rule, moves the indexes of the alternatives of that rule. The checks and the AST builders do not depend on these positions. The AST builders find a production by its text (`productionOf`). The grammar checks name a production by its index in gram.y, which its recorded hash proves. When `createChecks` builds the checks for the tables of a dialect, it gives each production the index of the production with the same text in the Postgres tables, or -1 if Postgres has none. The checks and the helpers that they call therefore see the indexes of gram.y. A check whose production a change removes or replaces never runs. The lookup happens once, so the parse takes no extra time.

## The comparison with Bison

`test/tables-bison.test.ts` keeps proving that the tables equal the parser of Postgres:

- Without changes, every action and goto of the tables equals the Bison report of `gram.y`.
- Every rule that no change touches has the productions that Bison reads from `gram.y`, in the same order, and every Postgres token keeps its number. A touched rule is a rule that a change names, a keyword category rule that gets a new keyword, a new rule, and a rule that the start rule no longer reaches.
- Bison builds the parser of the final rules, changes included, and the tables must equal it.

`test/grammar-changes.test.ts` runs the same comparisons on a fixture with one change set.

## Fallback tokens and the wildcard

The imported grammar can give a token a fallback, as the Lemon grammars of SQLite do: `fallbacks` in the grammar definition maps a token to the token to use when the parser cannot shift it. The tables then hold `fallback`: for each terminal, the terminal to use when the terminal itself would not be shifted, or -1. The parser checks this before any reduction, and takes the first terminal of the chain that would be shifted. A token that the top state shifts needs no more work; any other token with a fallback takes a trial on the state stack. The token keeps its own kind in the CST. The expected set holds a token when its fallback is expected. Tables without `fallback` take no extra work. The Postgres grammar has no fallbacks. A change set adds fallbacks with an exported `fallback(...)` map, for tokens that have none.

`wildcard` in the grammar definition names the token that matches any other token without an action, as the Lemon `%wildcard` does. It never matches the end of the input or `$undefined`. The tables hold its terminal as `wildcard`. As in Lemon, a state with an action on the wildcard has no default reduction, so the parser looks at the wildcard only when `actionFor` gives an error, and a statement without errors takes no extra work. Lemon tries the fallback before the wildcard in each state; the parser does too, because the trial of the fallback runs first. The recovery and the trial functions (`advanceStates`, `wouldShift`, `reduceBeforeShift`) use both. The expected set holds the wildcard token itself, not all tokens.

On 45,862 statements of SQLite's test files, the parse with the wildcard takes as long as the parse without it (389 ms and 402 ms), and a fallback to ANY for each token takes 484 ms.

## The SQLite grammar

```
parse.y  --npm run grammar:import:sqlite-->  grammar/sqlite.ts            --npm run generate:sqlite-->  src/sqlite/generated/tables.ts
                                             grammar/changes/sqlite/*.ts  --'
```

`npm run grammar:import:sqlite` (`generator/sqlite-import.ts`) reads `upstream/sqlite/version-3.55.0/parse.y` and writes `grammar/sqlite.ts` in the rule format above, with the guarantees of the Postgres import: the order and the comments of parse.y outside the C code, and nobody edits the file. `test/sqlite-grammar.test.ts` fails when the file differs from a new import or loses a comment. The import keeps the parts of `%ifdef`, `%ifndef` and `%if` for the default build, in which no option macro is defined: the ordered-set aggregates and `SQLITE_ENABLE_UPDATE_DELETE_LIMIT` are out, and every `SQLITE_OMIT_` part is in.

The forms for the parts of Lemon:

- A Lemon file can spread the lines of one rule over the file. The first group of lines is the `rule`, and each later group is `continueRule(rule, () => ...)`. Its productions follow the productions of the places above, so the productions keep the order of parse.y. A comment after an empty line starts a new group, so a section comment of parse.y stays at its place.
- A multiterminal `COMMIT|END` is `choice(COMMIT, END)`, and a `%token_class` is a constant of the same form, for example `export const idj = choice(ID, INDEXED, JOIN_KW)`. Both expand in place into one production per member, so the CST holds the member token. The import stops when the members of a multiterminal have different precedences, because Lemon gives all of them the precedence of the first member.
- `[X]` is `bindsLike(X, ...)`.
- `%fallback ID A B` is `export const fallbacks = fallback(ID, A, B)`, `%wildcard ANY` is `wildcard: ANY`, and `conflictRules: 'lemon'` gives the rules of Lemon: a rule takes the precedence of its left-most terminal that has one, and a reduce/reduce conflict goes to the rule with the higher precedence. `%nonassoc` works as in Bison; the SQLite grammar has no conflict where it matters.
- A token is declared at its first place in parse.y, so the tokens have the numbers of Lemon. The rule `with` has a reserved word as its name, so its constant is `with_`, and `rule(..., 'with')` gives the rule its name.

`test/sqlite-grammar.test.ts` compares the imported rules with `generator/reports/sqlite-lemon.txt`, which `node tools/lemon-report.ts <lemon> <lempar.c>` writes from Lemon built from `tool/lemon.c` of the same tag: the 186 terminals in the order of Lemon, the nonterminals, each of the 412 rules expanded into its productions with the precedence that Lemon gives it, and no conflict that precedence does not resolve. Lemon also counts `part_opt`, which only `%type` names. The builder makes 946 states and Lemon 600, because Lemon folds a shift and a reduce into one action, and the expanded multiterminals add states.

The grammar of parse.y reads a list of statements, each with its `;` (`ecmd ::= cmdx SEMI`). The core parses one statement at a time and keeps its terminator apart from the tree, for every dialect. The change set `grammar/changes/sqlite/statement.ts` therefore replaces the start rule `input` with one statement, which can be empty, and the build removes `cmdlist` and `ecmd`. This keeps the core free of a flag for one dialect, and the CST of a statement, the splitter, the document and the editor work the same for all dialects. At the end of a statement without `;`, SQLite reads an empty `;` and reports `incomplete input`; the SQLite dialect gives that message for an error at the end of the input. The SQLite tables have 940 states and 461 rules.

The hand ports of `src/sqlite/` record the hashes of their upstream files: the lexer and the token filter for WINDOW, OVER and FILTER (`tokenize.c`, `global.c`), the keyword list (`mkkeywordhash.c`), the splitter (`sqlite3_complete` of `complete.c`) and the grammar checks (`parse.y`). The grammar checks are the checks of the C code of parse.y that reject a form of the syntax, and the checks of the functions that the actions call for the same purpose: an unknown table option, ORDER BY or LIMIT before a compound operator, an unknown join type, a `#1` register, a bad `_` in a number, COLLATE, ASC or DESC in a list of column names, INDEXED BY, NOT INDEXED and schema names in a trigger body (only when the trigger name or its table names a schema other than `temp`, because a trigger on a temporary table can name a schema, and only the schema of the database tells that the table is temporary), ON or USING on the first FROM item, a duplicate column name and a second PRIMARY KEY. A check that needs the schema, such as a name lookup, is no grammar check. The other errors that SQLite raises in functions of build.c while it parses, such as `AUTOINCREMENT is only allowed on an INTEGER PRIMARY KEY` or `default value of column is not constant`, are not ported.

`test/conformance-sqlite/` compares the parser with SQLite on the statements of SQLite's test files. Its README describes the corpus. The tests and the tools compare with the pinned development dependency `@sqlite.org/sqlite-wasm` through `tools/sqlite-database.ts`, so the Node version does not matter. The package lacks FTS3, FTS4 and Geopoly, so the build of the corpus takes the answers for their statements from `node:sqlite`, and the tests read the stored answers. `generator/upstream-hash.ts` holds the version in `sqliteVersion`, and a test fails when the package has another version.

### A new SQLite version

1. Set `sqliteVersion` in `generator/upstream-hash.ts`, and install the package of that version: `npm install --save-dev --save-exact @sqlite.org/sqlite-wasm@<version>-build<n>`.
2. `git mv` the directory `upstream/sqlite/version-<old>` to the new version, and copy `src/complete.c`, `src/global.c`, `src/parse.y`, `src/tokenize.c`, `tool/mkkeywordhash.c` and `LICENSE.md` of the tag into it.
3. Run `npm run grammar:import:sqlite`, `npm run generate:sqlite` and `npm run generate:libsql`. Build Lemon from `tool/lemon.c` of the tag and run `node tools/lemon-report.ts <lemon> tool/lempar.c`.
4. For each file whose hash test fails, review the diff against its port, then record the new hash. Also diff the C functions that the header of `src/sqlite/checks.ts` names, because they have no hash.
5. Build the corpus from `test/*.test` of the tag, as its README shows, with a Node whose `node:sqlite` has FTS3, FTS4 and Geopoly, such as Node 24.19.0, then run `node tools/corpus/sqlite.ts --report`, `node tools/corpus/sqlite-names.ts --write` and `node tools/sqlite-functions.ts`. Each new difference needs a fix or a reason.
6. Check the pragma data of `src/sqlite/summary.ts` and `src/sqlite/completion/marks.ts`, which is kept by hand. The package lacks the pragmas `encoding`, `default_cache_size` and `lock_proxy_file`, so the data keeps them without a check.
7. Replace the old version in the docs and in NOTICE.

## The libSQL grammar

libSQL is SQLite with a change set. `grammar/changes/sqlite/libsql.ts` holds the differences of the libSQL `parse.y` from the `parse.y` of SQLite 3.47.0, its base, and `upstream/libsql/bb96e508ea6b/` holds the libSQL files of the commit `bb96e508ea6b` of its `main` branch. `npm run generate:libsql` writes `src/sqlite/libsql/generated/tables.ts` from `grammar/dialects/libsql.ts`: 961 states and 469 rules.

- The keywords FUNCTION, LANGUAGE, RANDOM and READONLY fall back to ID, so each can still be a name, as in libSQL. SQLite has FUNCTION as a token without a keyword. The keyword list `src/sqlite/libsql/keywords.ts` is the list of SQLite with these four words, and a test compares it with `mkkeywordhash.c` of libSQL.
- New alternatives: `BEGIN READONLY`, the table option `RANDOM ROWID`, `CREATE FUNCTION [IF NOT EXISTS] name LANGUAGE name AS string|blob`, `DROP FUNCTION [IF EXISTS] name`, and `ALTER TABLE t ALTER COLUMN name TO name definition`.
- CREATE INDEX gets the rule `indextype`, `USING name, ...` or nothing, after the index name. The alternative of SQLite without it is removed.
- The base of the dialect is SQLite 3.55.0, so the dialect also accepts the syntax that SQLite added after 3.47.0. In one grammar, `ALTER kwcolumn_opt nm DROP NOT NULL` of SQLite 3.55.0 conflicts with `ALTER COLUMN columnname TO ...` of libSQL after COLUMN. The libSQL alternative therefore has `kwcolumn_opt`, and a grammar check of `src/sqlite/libsql/dialect.ts` rejects it without COLUMN with the message of libSQL.
- The grammar check of `table_option` accepts only ROWID after RANDOM, as after WITHOUT, with the same message. The other errors of the libSQL actions come after the parse: CREATE FUNCTION and DROP FUNCTION need a build with WebAssembly, and the release in the npm package `libsql` rejects `USING` in CREATE INDEX in `sqlite3CreateIndex`.

The dialect reuses the lexer, the splitter, the checks, the AST builders and the format rules of SQLite with its own tables and keywords, and it loads no file that holds the SQLite tables. On the statements of the SQLite corpus, it gives the errors of the SQLite dialect. `test/fixtures/libsql-answers.json` holds the answers of the npm package `libsql`, which runs libSQL in the process, for the statements of libSQL; `node tools/corpus/libsql.ts <directory>` writes them with the package from a directory outside the repository. The package is a release on SQLite 3.45.1, so the file holds only statements that this release and the dialect share.

## The MySQL grammar

```
grammar/mysql/*.ts  --'  grammar/mysql.ts  --npm run generate:mysql-->  src/mysql/generated/tables.ts
```

The MySQL server is GPL-2.0, so nothing is imported. We write the rules from the syntax of the MySQL reference manual, and the answers of real servers decide each case. `docs/mysql-sources.md` names the pages and the data that come from the servers. The rule format is the format above, without an import: nobody overwrites these files, and a new server version is a change by hand.

The rules are split into files by topic, so that two people can add statements at the same time:

- `tokens.ts`: the tokens of the lexer that are no keywords, and the names of the functions that are keywords only before `(`.
- `keywords.ts`: one token for each word of `INFORMATION_SCHEMA.KEYWORDS` (`test/conformance/mysql/keywords.json`), and the rules of the keywords that can be names. `test/mysql-parse.test.ts` checks them against the list.
- `names.ts`: identifiers, qualified names and aliases.
- `expressions.ts`: the rule `expression` with the precedence levels, literals and variables.
- `functions.ts`: function calls, the functions with keywords between their arguments, aggregates, windows and the types of CAST.
- `queries.ts`: `select_no_parens`, `select_clause` and `simple_select`, FROM and joins, and the parts after a query.
- `writes.ts`: INSERT, REPLACE, UPDATE and DELETE.
- `statements.ts`: the start rule and the rule `statement`.
- `accounts.ts`: `account_name` and `definer_clause`.
- `definitions.ts`: databases, views, tablespaces, log file groups, servers, spatial reference systems, resource groups, DROP, RENAME and TRUNCATE, and the option rule of data definition.
- `types.ts`: the data types of a column.
- `tables.ts`: CREATE TABLE, ALTER TABLE, CREATE INDEX, columns, constraints and partitions.
- `programs.ts`: CREATE, ALTER and DROP of procedures, functions, loadable functions, triggers, events and libraries, the body language, SIGNAL, RESIGNAL and GET DIAGNOSTICS, and `parameter_type`, the data types of parameters, return values and local variables.
- `security.ts`: users, roles, GRANT, REVOKE, SET ROLE, SET DEFAULT ROLE and masking policies.
- `sessions.ts`: transactions, savepoints, LOCK and UNLOCK, XA, PREPARE, EXECUTE and DEALLOCATE, SET, CALL, DO, HANDLER, LOAD DATA and LOAD XML, IMPORT TABLE, USE, HELP, BINLOG and CLONE.
- `administration.ts`: SHOW, EXPLAIN and DESCRIBE, replication, FLUSH, RESET, PURGE, KILL, the key caches, SHUTDOWN, RESTART, the table maintenance statements, plugins, components and ALTER INSTANCE.

`grammar/mysql.ts` lists the files. The tokens and rules are numbered by file name and then by line. A file of another topic adds its statements with `continueRule(statement, () => choice(...))` and adds itself to that list, so it does not edit `statements.ts`.

A program body refers to `statement`, so every statement kind is a statement of a body too, and the grammar checks reject the kinds that a body cannot hold. BEGIN as the start of a transaction is no `statement`, because in a body BEGIN starts a block. It is an alternative of the start rule `statement_or_empty`.

Some statement families share one general rule and a grammar check that reads data from the manual: the options `name = value` of the replication statements (`option_setting`), the listings of SHOW (`show_listing` with `show_modifier_list`, `show_source` and `show_filter`), the table maintenance statements (`maintenance_statement`), the privileges and roles of GRANT and REVOKE (`grant_item`), the parts of the authentication of an account (`authentication_part`) and the data types of a program (`parameter_type`).

The structure follows the Postgres rules:

- One rule `expression` holds every operator, and the precedence levels decide the grouping, as `a_expr` does. Two restricted rules are needed. `bounded_expression` is the lower bound of BETWEEN, where an AND, a comparison or IS would be ambiguous with the AND of BETWEEN, as `b_expr` is in Postgres. `operand` is a value with its prefix operators and COLLATE, as `c_expr` is: the pattern of LIKE is an operand, because the servers reject `a LIKE b + 1`.
- A query is `select_no_parens` or `select_with_parens`. A query in parentheses inside parentheses is a query and not a parenthesized expression, by the precedence of `)`, as in Postgres. The parts after a query (ORDER BY, LIMIT, INTO and the locking clauses) are one list, and a grammar check decides their order.
- One rule `modifier_list` holds the words after SELECT, INSERT, REPLACE, UPDATE and DELETE, and a grammar check decides which words each statement takes, in which order. QUICK of DELETE has its own place, because some versions do not reserve it.
- A call is `function_name ( arguments )`, where the name is an identifier, a keyword that a supported version does not know, or a keyword of `callable_keyword`. The forms with FROM, FOR, USING, BOTH, LEADING and TRAILING are forms of the arguments. The grammar checks count the arguments from the data of `src/mysql/functions.ts` and decide which function takes which form. Only the functions with a syntax of their own have rules: CAST, CONVERT, EXTRACT, POSITION, TIMESTAMPADD, TIMESTAMPDIFF, GET_FORMAT, JSON_VALUE, MATCH, GROUP_CONCAT, NTH_VALUE, JSON_TABLE and the `JSON_DUALITY_OBJECT` of a JSON duality view, whose name is no keyword, so a grammar check rejects another name.

The rules of data definition follow the same idea:

- One rule `definition_option` holds the options of tables, partitions, databases, tablespaces, log file groups and indexes as `name [=] value`. A grammar check holds for each statement the names that it takes and the kinds of value that each name takes, from the answers of the servers to each name with each kind of value. An option that a statement does not take is a syntax error at its name. Table options can follow each other with or without a comma.
- One rule `drop_object_statement` holds DROP of tables, views, databases, tablespaces, log file groups and resource groups. A grammar check decides which kind takes a list, IF EXISTS, a name with a database and which options. DROP INDEX, DROP SERVER and DROP SPATIAL REFERENCE SYSTEM have rules of their own, because their targets differ.
- One rule `view_modifier_list` holds the words before VIEW: OR REPLACE, ALGORITHM, MATERIALIZED, DEFINER and SQL SECURITY. A grammar check decides their order, which is fixed.
- The attributes of a column are one list. A grammar check decides that a generated column has AS directly after its type and collation, that VIRTUAL and STORED follow AS, that [NOT] ENFORCED follows CHECK, that only the actions of a foreign key and CHECK follow REFERENCES, and the errors of the servers, such as a default of the wrong kind.
- The commands of ALTER TABLE keep apart a list that ends with a table option from one that ends with another command, because an option without a comma after a column would be ambiguous with an attribute of the column. A partition operation, DISCARD or IMPORT TABLESPACE and SECONDARY_LOAD stand alone, after ALGORITHM, LOCK and WITH or WITHOUT VALIDATION at most. PARTITION BY and REMOVE PARTITIONING end the commands without a comma, and ORDER BY ends them because the servers read a comma after it as a part of its list.
- ADDDATE, SESSION_USER, SUBDATE, SYSTEM_USER and ST_COLLECT are tokens only directly before `(`, and the servers take them as names there, so `identifier` takes them too, as in `CREATE TABLE subdate(a INT)`.

### Keywords and names

A keyword is reserved when every supported version reserves it. A word that some version does not reserve is a name, because the parser accepts what any supported version accepts. The rule `non_reserved_keyword` holds these words, and `identifier` is `IDENT` or one of them. The servers decided where a keyword can stand: each non-reserved keyword was asked as a column, an alias with and without AS, a table, a qualifier and a function. The answers gave these exceptions:

- SQL_BUFFER_RESULT and SQL_NO_CACHE are no names, because after SELECT they would be ambiguous with the options of SELECT.
- An alias without AS (`alias_keyword`) cannot be MEMBER or SOUNDS, which continue an expression, or QUALIFY or TABLESAMPLE.
- A function without a syntax of its own has the name `IDENT`, a keyword that a supported version does not know (`new_keyword`), or a keyword of `callable_keyword`.
- ROLLUP cannot name a common table expression. A grammar check reports a syntax error at WITH, as the servers do.

Some forms of different versions cannot be combined. 8.4 and 9.7 reserve QUALIFY and TABLESAMPLE and 8.0 does not, so `FROM t qualify` with qualify as an alias is a syntax error, and `FROM t QUALIFY expr` is a clause. 9.7 reserves EXTERNAL and LIBRARY, and 8.0 reserves MASTER_BIND and MASTER_SSL_VERIFY_SERVER_CERT. The parser takes all four as names.

### The lexer and the options

`parse` and `tokenize` take `{ sqlMode, version }`. The flags of sql_mode that change the parse are ANSI_QUOTES, NO_BACKSLASH_ESCAPES, PIPES_AS_CONCAT, HIGH_NOT_PRECEDENCE, IGNORE_SPACE and the combination ANSI. They choose token kinds in the lexer, so one set of tables serves every mode:

- `||` is OR_OPERATOR, or CONCAT_OPERATOR with PIPES_AS_CONCAT.
- With HIGH_NOT_PRECEDENCE, NOT is NOT2. As a prefix it binds like `!`, and the rules with NOT IN, NOT LIKE, IS NOT and the others take it through `not_keyword`. A rule that holds NOT, for example NOT NULL, must use `not_keyword` too.
- The functions of the manual page "Function Name Parsing and Resolution", such as COUNT, are keywords only directly before `(`, and everywhere with IGNORE_SPACE.
- The version (default 9.7.4) decides which version comments `/*!NNNNN ... */` hold SQL. 8.4 and later read six digits before white space. With fewer than five digits, the digits are SQL.
- A word directly after a dot, or before a dot and a name, is a name, also a reserved word.
- From 8.4 on, `$$ ... $$` and `$tag$ ... $tag$` are the token DOLLAR_QUOTED_STRING, the body of a JavaScript program. The tag is made of name characters and compares with its case. In 8.0, `$` is a character of a name.
- An optimizer hint `/*+ ... */` directly after SELECT, INSERT, REPLACE, UPDATE or DELETE is the token HINT, which the CST keeps. The grammar does not read its content, because the servers only warn about a bad hint.
- `?` is the token PARAM_MARKER, a parameter of a prepared statement. It can stand where an expression, a count of LIMIT or a frame offset can stand.

The token filter makes INTERVAL before parentheses with a comma the token INTERVAL_FUNCTION, because one token of lookahead cannot tell the function `INTERVAL(n, n1, ...)` from the value `INTERVAL (expr) unit`. It makes the name COUNT before a number the token COUNT, the count of files of a bulk load.

### The splitter

A statement ends at `;`. A line `DELIMITER text` of the mysql client sets another delimiter, which then ends a statement anywhere outside a string or a comment. The lexer keeps the line as a `line_comment` token. A program body of CREATE PROCEDURE, FUNCTION, TRIGGER or EVENT and of ALTER EVENT holds `;` between its statements. The splitter finds the kind of the program after an optional DEFINER clause, and then runs the tables of the grammar over the tokens of the program: the first `;` that the grammar cannot take ends it, as on the servers. So IF, REPEAT and CASE as functions and BEGIN and END as names, as in `DECLARE begin INT`, need no rule of their own. When a token of the body has no action, the splitter uses rules of the tokens for the rest of that statement, so that a body with a syntax error still ends where its END is: inside BEGIN ... END, IF ... END IF, CASE ... END, LOOP, WHILE and REPEAT, a `;` does not end the statement. IF and REPEAT open a block only where a statement can start, and END ends a block after `;`, directly after BEGIN, before IF, LOOP, WHILE, REPEAT or CASE, and inside a CASE expression. The servers reject a `;` that would end a statement inside a version comment that they read, such as `SELECT 1 /*!80000 ; SELECT 2 */`, so that `;` stays in the statement, which then has a syntax error. The comments after the last statement are an empty statement when they hold a version comment that the lexer skips, because a later server reads it as SQL. The splitter gets the source with the tokens, and it reads the comment texts there: the lexer gives the start of a version comment that it reads, such as `/*!80000`, and its end `*/` as tokens of their own, and a skipped version comment as one token.

### Conflicts and precedence

The table builder reports no conflict. Each shift/reduce choice is a precedence level with its reason next to it:

- The operators, in `expressionPrecedence` of `expressions.ts`, from the manual page "Operator Precedence" and the views of `structure.json`. The views show that BETWEEN, IN, LIKE, REGEXP and MEMBER OF bind tighter than the comparisons, although the page lists BETWEEN below them. The upper bound of BETWEEN can be another BETWEEN.
- NOT before IN, BETWEEN, LIKE, REGEXP, RLIKE and MEMBER binds like IN, and as a prefix it binds weaker. The token filter gives NOT_PREDICATE there, as Postgres gives NOT_LA.
- `)` binds tighter than a query in parentheses as an operand, so that `((SELECT 1))` is a query.
- A string after a string is one string, and DATE, TIME and TIMESTAMP before a string start a literal (`STRING_END`).
- ESCAPE after LIKE and its pattern is the escape clause, and elsewhere it can be an alias.
- ON and USING belong to the nearest join, and a join after an inner join without a condition joins on its right side, as `a JOIN b LEFT JOIN c ON x ON y` needs (`queryPrecedence` of `queries.ts`). So `a JOIN b JOIN c ON x` groups as `a JOIN (b JOIN c ON x)` in the CST. The AST groups it as the servers do, as `(a JOIN b) JOIN c ON x` (see `ast-design.md`).
- INTO after the select list belongs to the query block (`QUERY_BLOCK_END`).
- QUICK after DELETE is the option (`QUICK_OMITTED`).
- `UNIQUE KEY` in a column is one attribute and not UNIQUE and the attribute KEY (`UNIQUE_WITHOUT_KEY` of `tables.ts`).
- `(` after a partition clause starts the definitions of the partitions and not a query in parentheses, as the servers read it (`PARTITION_DEFINITIONS_OMITTED`).

The token filter gives WITH_CHECK_OPTION for WITH before CHECK, CASCADED or LOCAL that does not name a common table expression, because after the query of a view, WITH can also start WITH ROLLUP.

- The end of a data type binds weaker than its parentheses and its attributes (`TYPE_END` in `programs.ts`), so that a body after the type of a function cannot start there with `(` or with a label named like an attribute.
- PASSWORD binds weaker than `=`, so that `SET PASSWORD = 'text'` sets a password (`sessions.ts`). CONNECTION and QUERY bind weaker than `-` and `+`, so that KILL CONNECTION and KILL QUERY take the keyword (`administration.ts`). PROXY binds weaker than ON, so that GRANT PROXY ON names an account (`security.ts`).

Where END, a characteristic or a word of an option could also be a name, the rules have no empty alternative before it, so the parser needs no reduction there and no precedence: a block, IF and CASE end in their own branches, and a routine, a trigger and START REPLICA list their parts with and without the optional ones.

### Errors

A syntax error has the message `syntax error near "token"`, or `syntax error at the end of the statement`, and the code 42000, the SQLSTATE of error 1064. The servers quote the rest of the statement instead. Some grammar checks report a syntax error at the token where the servers stop: a wrong number of arguments of a function whose name is a keyword, a form of the arguments or a modifier that a statement does not take, an offset after LIMIT of UPDATE and DELETE, and a wrong order of the parts after a query. The other grammar checks of `src/mysql/checks.ts` report the errors that the servers raise while they parse when the text alone decides them, with the message of the server and its SQLSTATE: the number of arguments of a native function (1582, 1583), a rejected internal function (3566), ALL with DISTINCT (1221), a derived table without an alias (1248), a local variable at the top level (1327), a bad date or time literal (1525), a bad UTF-8 string after an introducer (1300), a column name above U+FFFF (3854), the precision of CAST (1425, 1426, 1427), LIMIT in an IN, ALL, ANY or SOME subquery (1235), ABSENT ON NULL (1235), INTO in a subquery or twice (3953, 3954), SQL_CALC_FOUND_ROWS outside the first query (1234), a repeated table name (1066) and an unknown table of a DELETE of several tables (1109). Errors that depend on the server, such as an unknown system variable (1193), are no checks.

The checks of data definition report the syntax errors of the servers at their node, for example an option that a statement does not take, a value of the wrong kind, or a wrong number of partitions. The servers raise their other errors of data definition after the whole statement parses, so these errors come from one pass over a statement when nothing but the terminator follows it: a default of the wrong kind (1067, 1101), ON UPDATE for a column that is not TIMESTAMP or DATETIME (1294), the attributes of a generated column, SRID and the order of a full-text index (1221), a collation of another character set (1253), two different character sets (1302), an unknown character set (1115), a bad size (1531), invalid JSON in ENGINE_ATTRIBUTE (3980), an unknown ALGORITHM or LOCK (1800, 1801), the values of partitions (1054, 1480, 1492, 1504, 1564, 1653, 1657), a key part of length 0 (1391), the precision and length of a type (1426, 1074, 1818), a stored function in a default (3770), the attributes of a spatial reference system (1690, 3708, 3709, 3710, 3714), INTO and variables in a view (1350, 1351), the forms that a JSON duality view does not take (6448, 6477, 6484) and an external table without its engine (6513). The checks are in four files by topic: `src/mysql/option-checks.ts` for the options, the character sets and the collations, `table-checks.ts` for tables, columns, indexes and partitions, `view-checks.ts` for views, and `object-checks.ts` for DROP, databases, tablespaces, servers and spatial reference systems. `definition-checks.ts` makes the pass over a whole statement. All check files take the SQLSTATE of an error from the one table of `src/mysql/checks.ts`.

`src/mysql/program-checks.ts` reports the errors of program bodies. It reads the parameters, the declarations of the open blocks and the labels from the parser stack, as the servers know them at that time: undeclared variables in LIMIT, INTO, FETCH and GET DIAGNOSTICS (1327), labels (1308, 1309, 1310), declarations (1330 to 1333, 1337, 1338), conditions, cursors and handlers (1319, 1324, 1407, 1413, 1525), RETURN (1313, 1320), the statements that a body or a function or trigger cannot hold (1303, 1314, 1336, 1357, 1415, 1422, 1445, 1576), the rows of a trigger (1363), the duplicate items of SIGNAL (1641), the length of a program name (1059) and the data types of a program (1063, 1074, 1291, 1425, 1426, 1427, 1439, 1818). `src/mysql/statement-checks.ts` reports the errors of the other statements: EXPLAIN formats (1791, 6006, 6007), account names (1105, 1470), REQUIRE (1225), factors (1525), character sets (1115) and START REPLICA UNTIL (1277), and the syntax errors of the general rules above at the token where the servers stop. The checks of both files on one rule both run.

`test/conformance/mysql-parser.test.ts` compares the parser with the servers on the statements of `test/conformance/mysql/`, and checks the grouping of the operators against `structure.json`. The README there describes the comparison.
