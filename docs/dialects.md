# Dialects and grammar changes

A dialect is a set of tables plus a lexer, a token filter, a splitter and grammar checks. The runtime in `src/core/` has no grammar edits. A new keyword, clause or statement is therefore a grammar change, and a dialect is built from the imported Postgres rules and its grammar changes.

## The layers

```
src/core/      the parse runtime: tables, parser, recovery, expected set, trace
src/shared/    the shared parts: document, name logic, completion, tree helpers, layout printer
src/postgres/  the Postgres dialect: lexer, token filter, splitter, checks, AST, and the data of the shared parts
```

- `src/core/` knows no AST and imports nothing from the other layers.
- `src/shared/` imports only `src/core/` and itself. The AST types still live in `src/postgres/ast/types/`, and the shared parts import them as types only. `test/layers.test.ts` checks both rules.
- A dialect gives the shared parts a document dialect (`DocumentDialect` in `src/shared/dialect.ts`): the parse dialect plus the AST builder, the token values, the quoting of names, the scope reader of the CST, and the rules of the completion, the highlighting, the statement summary, the name analysis and the name problems. For Postgres, `documentDialectOf` in `src/postgres/document.ts` builds it.
- The Postgres entry points bind the shared parts to the Postgres data, so their functions take no dialect: `createDocument`, `utils.names.analyze` and `utils.names.findRelation`. The name data of Postgres is in `src/postgres/names.ts`, apart from the dialect, so that the query entry point loads no full tables.

## Where the rules live

```
gram.y + kwlist.h + scan.l  --npm run grammar:import-->  grammar/postgres.ts   --npm run generate-->  tables
                                                         grammar/changes/*.ts  --'
```

- `grammar/postgres.ts` holds the imported rules. `npm run grammar:import` writes it from `upstream/postgres/REL_19_0/gram.y`, `kwlist.h` and `scan.l`. Nobody edits this file: `test/grammar-import.test.ts` fails when it differs from a new import. A new Postgres version is a new import that overwrites it.
- `grammar/changes/` holds our grammar changes. `grammar/changes/index.ts` lists them. The list is empty today.
- `grammar/dialects/postgres.ts` defines the grammar of the Postgres dialect: the imported rules with our changes. `grammar/dialects/query.ts` defines the query entry point.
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

The dialect uses the Postgres lexer with the new keyword list, and the Postgres token filter, splitter, error messages and recovery costs. `checks` is optional and defaults to the Postgres grammar checks. Several dialects can be used in one process, and they share no state. `parseWith` builds the grammar data of the tables on each call, which takes about half a millisecond, so an editor uses a document. A document of a derived dialect uses the dialect for the parse, the highlighting, the expected set and the keywords of the completion. The AST builders and the knowledge of the completion cover the rules of Postgres only.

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

## Fallback tokens

The imported grammar can give a token a fallback, as the Lemon grammars of SQLite do: `fallbacks` in the grammar definition maps a token to the token to use when the parser cannot shift it. The tables then hold `fallback`: for each terminal, the terminal to use when the terminal itself would not be shifted, or -1. The parser checks this before any reduction, with a trial on the state stack, and takes the first terminal of the chain that would be shifted. The token keeps its own kind in the CST. The expected set holds a token when its fallback is expected. Tables without `fallback` take no extra work. The Postgres grammar has no fallbacks, and a change set cannot add one yet.
