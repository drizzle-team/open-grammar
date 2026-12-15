---
status: accepted
---

# The tables are built from TypeScript rules, and our grammar changes live in separate files

ADR 0004 builds the tables from `gram.y` directly. We decided that the syntax rules are TypeScript files, and that the build reads only these files. An import writes the rules of `gram.y` and `kwlist.h` into `grammar/postgres/` for each new Postgres version. Nobody edits these imported files. Our own changes and extensions are change sets in other TypeScript files, which add, replace or remove rules, alternatives, keywords and precedence levels. A dialect combines the imported rules with any number of change sets.

```
gram.y + kwlist.h  --npm run grammar:import-->  grammar/postgres/*.ts  --npm run generate-->  tables
                                                grammar/changes/*.ts   --'
```

The reasons:

- A rule is easy to read and is typed. It uses the words `sequence`, `choice`, `optional` and `list`, and it refers to other rules and tokens through exported constants. "Go to definition" and "find references" work, and a misspelled name is a type error.
- A change set and a dialect are normal TypeScript modules. A dialect imports the change sets that it needs, and the result does not depend on their order.
- The Bison proof stays. Bison still reads `gram.y`, and the tables from the imported rules must equal its parser. For a dialect with changes, every rule that no change touches must still have the productions of `gram.y`, and Bison builds the parser of the changed rules for a second comparison.
- A new Postgres version is a clean overwrite of the imported files. A change set quotes the alternatives that it removes or replaces, so the build stops when a new version changes them.

## Considered Options

- **Edit the imported rules in place, and merge a new Postgres version with a three-way merge.** One place holds each rule. We rejected it because every new version needs a manual merge, and nothing marks our edits apart from the history.
- **Keep `gram.y` as the build source, with Bison grammar fragments for our changes.** We rejected it because fragments are untyped text and cannot replace or remove a rule.
- **Write the rules as plain arrays that map one to one to the productions of `gram.y`.** We rejected it because a reader sees nested arrays instead of the optional parts and the lists of the SQL.

## Consequences

- A reader looks in two places for a changed rule: in the imported file and in the change set. The grammar reference shows the final rule and says that it differs from Postgres.
- The import is the only step that reads the C actions. It writes the production hashes and the report of the grammar checks.
- A change can remove or replace alternatives of a Postgres rule. The grammar checks find their production by its text, so a check of a kept alternative still runs, and a check of a removed alternative does not.
