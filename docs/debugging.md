# Debugging the parser

The parser runs generated tables, and the tables are only numbers. Two tools make them readable: the grammar reference shows the rules, and the trace shows each step of one parse.

## The grammar reference

`docs/grammar/postgres.md` holds the final grammar of the Postgres dialect: the imported rules with our changes. `docs/grammar/query.md` holds the subset of the query entry point. `npm run generate` writes both, and `test/grammar-reference.test.ts` fails when a committed file differs from a new run.

- Each rule has a heading, the line of the rule in `gram.y`, and links to the rules that use it. A rule that a grammar change changes says that it differs from Postgres, and a new rule names its file and line.
- Each bullet is one alternative. A link is a rule, and a word in code style is a token.
- The file starts with the notation, the precedence table and a table of contents. The statements come first, then the shared parts: names, types, expressions and queries. The keyword categories come last.
- The node kind of a CST node is a rule name, so you can look up any node of a CST there.

## The trace

```
node tools/trace.ts "select a from t where b > 1"
node tools/trace.ts --rules 5 "select a from t"
node tools/trace.ts --query "select 1"
```

The parser does two actions. It reads a token and puts it on a stack, or it takes the top items of the stack and builds one node from them by an alternative of a rule. The output has one line per step. A deeper indentation means a higher stack. After `in:`, a read line shows the rules in progress, with a dot where the parser is in each rule.

The text form writes a keyword as a person writes it, as the grammar reference does: `ABORT` for the terminal `ABORT_P`. The step data keeps the terminal names of the tables.

In code, `trace(source)` from `pg-parser/trace` returns the steps as plain data, and `traceWith(dialect, source)` does the same for any dialect. A step is `shift`, `reduce`, `error`, `repair`, `stop` or `accept`. Each step points at the top of the stack after it.

- `stackSymbols(step.stack)` gives the stack, and `stackDepth(step.stack)` its height.
- `itemsInProgress(tables, step.stack)` gives the rules in progress as data: a production and the position of the dot. `rulesInProgress(tables, step.stack)` gives them as text.
- `stepText(step, tables, texts)` gives one step in one line, and `formatTrace(steps)` gives the whole text form.
- `terminalTexts()` gives the map from a keyword terminal to its text. The text functions take it as their last argument.

The trace runs its own loop, so the normal parse does not get slower, and no other entry point contains the trace. The loop repeats the loop of the normal parse. A shared loop would put calls to an observer into the normal parse and make its bundle larger.

The demo page has a Trace tab with the same steps for the selected statement. It shows the rules in progress and the stack of the selected step, and each rule name links to the grammar reference.

## A worked example

The output below is shortened.

```
$ node tools/trace.ts "select a from from t"
  read SELECT "select"                    in: simple_select: SELECT • opt_all_clause opt_target_list ...
    built opt_all_clause from nothing  (alternative 2, at 7)
      read IDENT "a"                      in: ColId: IDENT •  |  type_function_name: IDENT •
      built ColId from 1 part: IDENT  (alternative 1, text 7-8)
      ...
          read FROM "from"                in: from_clause: FROM • from_list
          error at FROM "from": the grammar expects IDENT, ABORT, ABSENT, ABSOLUTE, ... and 429 more
          repair: delete FROM "from"
            read IDENT "t"                in: ColId: IDENT •  |  type_function_name: IDENT •
```

1. After the first `FROM`, the rule in progress is `from_clause: FROM • from_list`, so the parser waits for a `from_list`.
2. Look up `from_list` in the reference. It is `table_ref, ...`, and a `table_ref` starts with a name, a `(`, `LATERAL` or a function. A second `FROM` is none of them.
3. The recovery deletes the second `FROM`, and the parse continues with `t`. The CST keeps the deleted token in an `error` node, and the statement gets the error `syntax error at or near "from"`.

## Changing the grammar

The imported rules in `grammar/postgres/` are never edited by hand. A change is a change set in `grammar/changes/`, as `docs/dialects.md` describes. This example adds the statement `ARCHIVE TABLE a, b [CASCADE]` with the change set of `test/fixtures/changes/archive.ts`:

```ts
export const ARCHIVE = keyword('archive', 'unreserved', 'bare label');

export const ArchiveStmt = rule(() => sequence(ARCHIVE, TABLE, list(qualified_name, { separator: ',' }), optional(CASCADE)));

export const archiveStatement = addAlternatives(stmt, ArchiveStmt);
```

`test/fixtures/changes/dialects.ts` defines the dialect `archiveOnly` with this change set. Build it, then trace a statement:

```
$ node generator/main.ts --grammar test/fixtures/changes/dialects.ts --export archiveOnly --output /tmp/archive --reference /tmp/archive/grammar.md
Built 6585 states and 3485 rules in 1418 ms.
Wrote /tmp/archive/tables.ts and /tmp/archive/keywords.ts and /tmp/archive/grammar.md.

$ node tools/trace.ts --dialect /tmp/archive "archive table a, b cascade"
  read ARCHIVE "archive"                  in: ArchiveStmt: ARCHIVE • TABLE ArchiveStmt_qualified_name_list ArchiveStmt_optional_CASCADE
    read TABLE "table"                    in: ArchiveStmt: ARCHIVE TABLE • ArchiveStmt_qualified_name_list ArchiveStmt_optional_CASCADE
      read IDENT "a"                      in: ColId: IDENT •
      built ColId from 1 part: IDENT  (alternative 1, text 14-15)
      built qualified_name from 1 part: ColId  (alternative 1, text 14-15)
      built ArchiveStmt_qualified_name_list from 1 part: qualified_name  (alternative 1, text 14-15)
        read ',' ","                      in: ArchiveStmt_qualified_name_list: ArchiveStmt_qualified_name_list ',' • qualified_name
          ...
      built ArchiveStmt_qualified_name_list from 3 parts: ArchiveStmt_qualified_name_list ',' qualified_name  (alternative 2, text 14-18)
        read CASCADE "cascade"            in: ArchiveStmt_optional_CASCADE: CASCADE •
        built ArchiveStmt_optional_CASCADE from 1 part: CASCADE  (alternative 1, text 19-26)
  built ArchiveStmt from 4 parts: ARCHIVE TABLE ArchiveStmt_qualified_name_list ArchiveStmt_optional_CASCADE  (alternative 1, text 0-26)
  built stmt from 1 part: ArchiveStmt  (alternative 127, text 0-26)
```

1. The inline `list` and `optional` became the helper rules `ArchiveStmt_qualified_name_list` and `ArchiveStmt_optional_CASCADE`. The trace shows them as rules in progress, and the CST has a node for each.
2. `stmt` got the new alternative 127, after the 126 alternatives of Postgres. The grammar checks of Postgres keep their alternative indexes.
3. `/tmp/archive/grammar.md` shows the new rules with their file and line, and `stmt` says that it differs from Postgres.
4. The generator stops with a message if the change adds an LALR conflict. The message names the state, the token and the productions with their file and line.

To put the change into the Postgres dialect, copy the file to `grammar/changes/`, fix its import paths, add it to `grammar/changes/index.ts`, and run `npm run generate`. Then `git diff docs/grammar` shows which rules changed. The Bison tests in `test/tables-bison.test.ts` compare every rule that no change touches with `gram.y`, and `node tools/corpus/report.ts` shows the effect on the conformance corpus.

For a new Postgres version, copy the new upstream files into `upstream/`, then run `npm run grammar:import` and `npm run generate`. A change set that quotes alternatives that no longer exist stops the build with the alternatives that the rule has now.
