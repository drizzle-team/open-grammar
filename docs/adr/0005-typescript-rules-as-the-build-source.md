---
status: accepted
---

# The tables are built from one imported TypeScript file, and our grammar changes live in separate files

ADR 0004 builds the tables from `gram.y` directly. We decided that the syntax rules are TypeScript, and that the build reads only TypeScript. For each new Postgres version, an import writes the rules of `gram.y`, `kwlist.h` and `scan.l` into one file, `dialects/postgres/grammar/postgres.ts`. Nobody edits this file. Our own changes and extensions are change sets in other TypeScript files, which add, replace or remove rules, alternatives, keywords and precedence levels. A dialect combines the imported rules with any number of change sets.

```
gram.y + kwlist.h + scan.l  --npm run grammar:import-->  dialects/postgres/grammar/postgres.ts   --npm run generate-->  tables
                                                         dialects/postgres/grammar/changes/*.ts  --'
```

The imported file follows the source:

- It has the order of `gram.y`: the token declarations, the precedence levels, then all rules, and at the end `postgresGrammar`. The line of each declaration gives its number in the tables, so the file needs no separate list of numbers.
- It uses the names of the source. A rule has its `gram.y` name, and a token has its `gram.y` name, such as `IDENT`, `Op` or `NOT_LA`. A keyword is named by its text in `kwlist.h`, such as `NULL` for the token `NULL_P`. A token that rules write as a literal, such as `'::'` for `TYPECAST`, gets its text from `scan.l`.
- It keeps every comment of `gram.y` outside the C code at its place: section comments, comments above a rule, comments in the declarations, and comments next to an alternative. Only the marker `/*EMPTY*/` is left out, because `optional` and `nothing` say the same.
- The import has no hand-written tables of file parts or token names, and the build writes no separate grammar reference. The file is the readable form of the grammar.

The reasons:

- A rule is easy to read and is typed. It uses the words `sequence`, `choice`, `optional` and `list`, and it refers to other rules and tokens through exported constants. "Go to definition" and "find references" work, and a misspelled name is a type error.
- A reader who knows `gram.y` finds each rule and each comment at the same place, under the same name.
- A change set and a dialect are normal TypeScript modules. A dialect imports the change sets that it needs, and the result does not depend on their order.
- The Bison proof stays. Bison still reads `gram.y`, and the tables from the imported rules must equal its parser. For a dialect with changes, every rule that no change touches must still have the productions of `gram.y`, and Bison builds the parser of the changed rules for a second comparison.
- A new Postgres version is a clean overwrite of the imported file. A change set quotes the alternatives that it removes or replaces, so the build stops when a new version changes them.

## Considered Options

- **Edit the imported rules in place, and merge a new Postgres version with a three-way merge.** One place holds each rule. We rejected it because every new version needs a manual merge, and nothing marks our edits apart from the history.
- **Keep `gram.y` as the build source, with Bison grammar fragments for our changes.** We rejected it because fragments are untyped text and cannot replace or remove a rule.
- **Write the rules as plain arrays that map one to one to the productions of `gram.y`.** We rejected it because a reader sees nested arrays instead of the optional parts and the lists of the SQL.
- **Split the imported rules into files by topic, with readable token names.** This was the first form of this decision. We dropped it because the split and the names were hand-written tables in the import, and the order of `gram.y` was lost.

## Consequences

- A reader looks in two places for a changed rule: in the imported file and in the change set. The trace shows the final productions, changes included.
- The file has about 6,350 lines. The full type check and the first "go to definition" take as long as with the split files. After an edit, the editor checks the whole file again, which takes about 0.35 seconds.
- The import is the only step that reads the C actions. It writes the production hashes and the report of the grammar checks. The comments inside the C actions are not in the imported file.
- A change can remove or replace alternatives of a Postgres rule. The grammar checks find their production by its text, so a check of a kept alternative still runs, and a check of a removed alternative does not.
