# Debugging the parser

The parser runs generated tables, and the tables are only numbers. Two tools make them readable: the grammar reference shows the rules, and the trace shows each step of one parse.

## The grammar reference

`docs/grammar/postgres.md` holds the full grammar, and `docs/grammar/query.md` holds the subset of the query entry point. `npm run generate` writes both, and `test/grammar-reference.test.ts` fails when a committed file differs from a new run.

- Each rule has a heading, the line of the rule in `gram.y`, and links to the rules that use it.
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

`upstream/postgres/REL_19_0/gram.y` is an unmodified copy of the Postgres grammar. Change it only for an experiment. A lasting change is a grammar fragment, as `docs/dialects.md` describes.

To see the effect of a fragment:

```
node generator/main.ts --fragment test/fixtures/fragments/purge.y --output /tmp/purge --reference /tmp/purge/grammar.md
node tools/trace.ts --dialect /tmp/purge "purge table t"
```

1. The generator stops with a message if the fragment adds an LALR conflict. The message names the state, the token and the productions.
2. `/tmp/purge/grammar.md` shows the new alternatives with their fragment file and line, for example `` `PURGE` `TABLE` qualified_name (from purge.y line 5) ``.
3. The trace of the new dialect shows how the parser reads the new statement.

For an experiment in `gram.y` itself, run `npm run generate`, then `git diff docs/grammar` to see which rules changed. The Bison tests in `test/tables-bison.test.ts` compare the new tables with Bison, and `node tools/corpus/report.ts` shows the effect on the conformance corpus.
