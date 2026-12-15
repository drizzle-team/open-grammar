# Dialects and grammar fragments

A dialect is a set of tables plus a lexer, a token filter, a splitter and grammar checks. The runtime in `src/core/` has no grammar edits. A new keyword, clause or statement is therefore a new dialect, built from `gram.y` and one or more grammar fragments.

## The fragment format

A fragment is a Bison file without C code. It has a declarations part, a `%%` line and rules:

```
%keyword purge PURGE unreserved bare-label
%token SOME_TOKEN
%left SOME_OPERATOR
%fallback IDENT SOME_TOKEN
%%
stmt: PurgeStmt ;
PurgeStmt: PURGE TABLE qualified_name ;
```

- `%keyword name TOKEN category label` declares a keyword and its token. The category is `unreserved`, `column_name`, `type_function_name` or `reserved`. The label is `bare-label` or `as-label`. The generator adds the token to the rule of its category (for example `unreserved_keyword`) and, for a bare label, to `bare_label_keyword`. The keyword can then still be a name where Postgres allows its category.
- A rule whose name exists in `gram.y` gets the new alternatives. A new name is a new rule.
- A fragment can use every token and rule of `gram.y` without a declaration.
- Action blocks `{ }` are accepted and ignored, because the CST needs no actions. `%expect` is an error.

## The command

```
node generator/main.ts --fragment purge.y --fragment other.y --output src/my-dialect
```

It writes `tables.ts` and `keywords.ts` into the output directory. The keyword list holds the Postgres keywords and the new ones. Without arguments, `node generator/main.ts` writes the plain Postgres dialect as before.

## A subset of the statement kinds

```
node generator/main.ts --statements SelectStmt,ViewStmt,CreateMatViewStmt --output src/postgres/query/generated
```

`--statements` keeps only the named alternatives of `stmt`, and its empty alternative. `TransactionStmtLegacy` stays in `toplevel_stmt` only if the list names it. The generator then removes every rule that the start rule no longer reaches. The tables are smaller: the subset above has 2,882 states and 1,885 rules, and gram.y has 6,574 states and 3,477 rules.

`--modes` chooses the alternatives of `parse_toplevel` that start with a `MODE_` token: a comma-separated list such as `MODE_TYPE_NAME,MODE_PLPGSQL_EXPR`, or `none`. No SQL text gives these tokens, so only a caller that pushes the token itself uses them. The default for a subset is `MODE_TYPE_NAME`, because `Typename` is in every subset with a query and the mode costs 2 states. The PL/pgSQL modes cost 28 more states, and their rules have the checks of `PLpgSQL_Expr` and `PLAssignStmt`.

- All tokens stay declared, because the keyword lists name them. The command reports how many tokens a rule of gram.y uses, but only the keyword category rules of the subset: 234 for the subset above. Four of them are the start tokens of the PL/pgSQL modes, and the others are keywords.
- Without `--fragment`, the command writes only `tables.ts`, and the dialect uses the Postgres keyword list. With fragments, it also writes `keywords.ts`. A statement kind of a fragment stays only if `--statements` names it.
- A rule keeps all its productions in their order, so the grammar checks and the AST builders work on a subset unchanged. They find a production by its alternative index or by its text, which they read from the tables of the dialect.
- `npm run generate` builds the Postgres tables and the tables of the query entry point. `npm run generate:query` builds only the second. `test/query-tables.test.ts` compares the query tables with Bison on gram.y with the same alternatives removed. It matches the states by their kernels and the rules by their text.

## The dialect object

```ts
import { createDocumentWith, createPostgresDialect } from 'pg-parser/postgres';
import { parseWith } from 'pg-parser/core';
import { tables } from './my-dialect/tables.ts';
import { keywords } from './my-dialect/keywords.ts';

export const myDialect = createPostgresDialect({ tables, keywords });
const result = parseWith(myDialect, 'PURGE TABLE events');
const document = createDocumentWith(myDialect, 'PURGE TABLE events');
```

The dialect uses the Postgres lexer with the new keyword list, and the Postgres token filter, splitter, error messages and recovery costs. `checks` is optional and defaults to the Postgres grammar checks. Several dialects can be used in one process, and they share no state. `parseWith` builds the grammar data of the tables on each call, which takes about half a millisecond, so an editor uses a document. A document of a derived dialect uses the dialect for the parse, the highlighting, the expected set and the keywords of the completion. The AST builders and the knowledge of the completion cover the rules of `gram.y` only.

## Order and conflicts

The merge does not depend on the order of the fragments:

- The terminals, rules and productions of `gram.y` keep their order and their numbers. The Postgres grammar checks therefore stay correct in a derived dialect.
- New terminals follow the terminals of `gram.y`, sorted by name. New rules follow the rules of `gram.y`, sorted by name. The nonterminal numbers of `gram.y` move up by the number of new terminals, because the table format puts all terminals first. State numbers change too.
- New productions follow the productions of `gram.y`, sorted by rule name and then by production text.
- The precedence levels of a fragment come above all levels of `gram.y`, in the order of the fragment. Fragments with precedence lines are sorted by the text of those lines.

The generator stops on any LALR conflict, and the message names the state, the token and the productions with their fragment file and line. Two fragments combine only if their union has no conflict. A production that is in `gram.y` or in two fragments is an error.

## Fallback tokens

`%fallback TARGET TOKEN...` gives each token a fallback to the target, as in the Lemon grammars of SQLite. The tables then hold `fallback`: for each terminal, the terminal to use when the terminal itself would not be shifted, or -1. The parser checks this before any reduction, with a trial on the state stack, and takes the first terminal of the chain that would be shifted. The token keeps its own kind in the CST. The expected set holds a token when its fallback is expected. Tables without `fallback` take no extra work. The Postgres grammar has no `%fallback`.
