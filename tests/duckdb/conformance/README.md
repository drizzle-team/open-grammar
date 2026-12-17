# DuckDB conformance corpus

The corpus measures the parser against the legacy parser of DuckDB 2.0.1, the extension `legacy_parser` at the commit `bcdf276132`, in strict mode. It also stores the answers of the PEG parser, which is the default parser of DuckDB 2.0, for the syntax that the dialect does not have yet.

## Files

- `corpus.json` holds statements of the sqllogictest files `test/sql/**/*.test` and `*.test_slow` of DuckDB `v2.0.1`, which are MIT, and the statements of `extra.sql.json`. It maps each file to its statements, each as `[line, sql, legacy, peg]`. The `line` is the line of the first line of the statement, from 1. An answer is `true` when the parser accepts the statement, `{"syntax": message, "at": position}` for an error of the grammar, the lexer or the C code of the actions, and `{"other": message}` for an error of the transformer, which runs after the parse. The position counts code points, and DuckDB leaves it out for some errors.
- `extra.sql.json` holds statements that we wrote for the grammar checks and the lexer, which the test files of DuckDB lack.
- `differences.json` lists the statements where the parser and the legacy parser differ, each with a reason. `run.test.ts` fails on a difference that the list does not have, and on an entry of the list that is no longer a difference.

## What counts as the same

- The legacy parser accepts the statement, or only its transformer rejects it, and the parser accepts it.
- The legacy parser has a syntax error, and the parser gives the same first message at the same position. DuckDB counts the position in code points, and it counts a Unicode space outside quotes with its UTF-8 length, because it replaces each byte of it with a space before the parse.

## How the corpus is built

```sh
git clone --filter=blob:none --sparse https://github.com/duckdb/duckdb.git duckdb
git -C duckdb sparse-checkout set test/sql
git -C duckdb checkout v2.0.1
node tests/duckdb/conformance/oracle.ts duckdb <scratch directory>/full.json
node tests/duckdb/conformance/oracle.ts --report
node tests/duckdb/conformance/oracle.ts --peg-only
```

`tests/duckdb/conformance/oracle.ts` reads the statements of each test file as the sqllogictest parser of DuckDB does: the lines after `statement` and `query` up to an empty line, a line that starts with `#`, or `----`. A `loop` takes its first value, because its values are numbers. A `foreach` takes each of its values, with the groups such as `<integral>` and `<all_types_columns>`, and without a value that `!value` removes. Two `foreach` lines take the values of a variable of the test runner (`<variable:...>`), which the tool keeps as text. The tool replaces no other part of the text, such as `{TEST_DIR}` or `__TEST_DIR__`: they stand in strings, and both parsers read the same text. It reads no `include` file, because each included file is a test file of its own. Each statement text is kept once. Both parsers answer with `json_serialize_sql`, which parses the text and runs nothing. Each parser runs in a child process, because DuckDB stops the process on two statements of `test/sql/parser/test_deep_expression_nesting.test`, which nest an expression 1,000 levels deep. These two have no answer.

The full set has 89,085 statements and 18 MB, so the tool writes it to the path of the command, outside the repository. `corpus.json` keeps the first statement of each sequence of token kinds with the same answers of both parsers: 38,189 statements and about 6 MB. The parser sees only the kinds of the tokens, so the statements of one sequence take the same path through the tables. The answers in the key keep each statement whose answer depends on the text of a token, such as a grammar check. The full set and `corpus.json` show the same differences, and `--report <full.json>` compares the full set.

`--peg-only` counts by kind the statements that the legacy parser rejects with a syntax error and that the PEG parser parses, with examples, and with the part that the PEG transformer rejects after the parse.
