# DuckDB conformance corpus

The corpus measures the parser against both parsers of DuckDB 2.0.1: the PEG parser, which is the default parser of DuckDB 2.0, and the legacy parser, the extension `legacy_parser` at the commit `bcdf276132`, in strict mode.

## Files

- `corpus.json` holds statements of the sqllogictest files `test/sql/**/*.test` and `*.test_slow` of DuckDB `v2.0.1`, which are MIT, and the statements of `extra.sql.json`. It maps each file to its statements, each as `[line, sql, legacy, peg]`. The `line` is the line of the first line of the statement, from 1. An answer is `true` when the parser accepts the statement, `{"syntax": message, "at": position}` for an error of the grammar, the lexer or the C code of the actions, and `{"other": message}` for an error of the transformer, which runs after the parse. The position counts code points, and DuckDB leaves it out for some errors.
- `extra.sql.json` holds statements that we wrote for the grammar checks, the lexer and the token filter, which the test files of DuckDB lack, with rejected statements near the new syntax.
- `differences.json` lists the statements where the parser differs from the parsers of DuckDB, each with a reason. `run.test.ts` fails on a difference that the list does not have, and on an entry of the list that is no longer a difference.

## What counts as the same

- One of the two parsers parses the statement, that is it accepts it or only its transformer rejects it after the parse, and the parser accepts it.
- Both parsers have a syntax error, and the parser gives the first message of one of them at the same position. The legacy parser stops at the start of a syntax that only the PEG parser has, and the parser stops where the PEG parser stops. DuckDB counts the position in code points, and it counts a Unicode space outside quotes with its UTF-8 length, because it replaces each byte of it with a space before the parse.

## The operators

`structure.json` holds the trees that both parsers give for `SELECT <expression>` through `json_serialize_sql`, with each operator call in parentheses: each pair of operators of the same or of neighboring levels of `expression.gram` in three groupings, each prefix and postfix operator with each binary operator, and the arrow `->` against each level. `structure.ts` writes it: `node tests/duckdb/conformance/structure.ts <extension directory>`, with the extension directory of the build below. `run.test.ts` compares the grouping of the CST of two cases with the same tokens: they must group in the same way exactly when the PEG parser gives the same tree. Where the PEG parser rejects one of the two texts, the legacy parser decides, and also for an expression with `->` that the two parsers read in different ways, because the parser binds the arrow as the legacy parser does.

## How the corpus is built

```sh
git clone --filter=blob:none --sparse https://github.com/duckdb/duckdb.git duckdb
git -C duckdb sparse-checkout set test/sql
git -C duckdb checkout v2.0.1
node tests/duckdb/conformance/oracle.ts duckdb <scratch directory>/full.json
node tests/duckdb/conformance/oracle.ts --report
node tests/duckdb/conformance/oracle.ts --peg-only
```

`tests/duckdb/conformance/oracle.ts` reads the statements of each test file as the sqllogictest parser of DuckDB does: the lines after `statement` and `query` up to an empty line, a line that starts with `#`, or `----`. A `loop` takes its first value, because its values are numbers. A `foreach` takes each of its values, with the groups such as `<integral>` and `<all_types_columns>`, and without a value that `!value` removes. Two `foreach` lines take the values of a variable of the test runner (`<variable:...>`), which the tool keeps as text. The tool replaces no other part of the text, such as `{TEST_DIR}` or `__TEST_DIR__`: they stand in strings, and both parsers read the same text. It reads no `include` file, because each included file is a test file of its own. Each statement text is kept once. Both parsers answer with `json_serialize_sql`, which parses the text and runs nothing. Each parser runs in a child process, because DuckDB can stop the process on the two statements of `test/sql/parser/test_deep_expression_nesting.test`, which nest an expression 1,000 levels deep. It does not do so on each run, so a build has none, one or two of them, and a statement on which it stops has no answer.

The full set has about 89,086 statements and 18 MB, so the tool writes it to the path of the command, outside the repository. `corpus.json` keeps the first statement of each sequence of token kinds with the same answers of both parsers: 38,420 statements and about 6 MB. The kinds are those after the token filter, which reads the text of some tokens. The parser sees only these kinds, so the statements of one sequence take the same path through the tables. The answers in the key keep each statement whose answer depends on the text of a token, such as a grammar check. The full set and `corpus.json` show the same differences, and `--report <full.json>` compares the full set.

`--peg-only` counts by kind the statements that the legacy parser rejects with a syntax error and that the PEG parser parses, with examples, and with the part that the PEG transformer rejects after the parse.

## The format

```sh
node tests/duckdb/conformance/oracle.ts --format <scratch directory>/duckdb-extensions [<scratch directory>/full.json]
```

The command formats each statement that a parser of DuckDB parses, with each option set of the corpus check of the format and with lower case keywords, and asks both parsers about each format that changes the text. It reads the stored corpus, or the full set of the path. For a statement that `json_serialize_sql` serializes, the tree of the format must equal the tree of the source, without the positions and with the case of each name. For the other statements, each parser must give the format the answer of the source, apart from the position of a syntax error and the case of the keyword that its message quotes. The extension directory is the one of the build, so the command needs the network only when the directory has no extension `legacy_parser` yet. A format on which DuckDB stops the process has no answer, and the command counts it. DuckDB 2.0.1 finds no difference: on the stored corpus, 104,088 formats change the text and 66,251 of them have a tree, and on the full set 230,289 formats change the text and 143,386 of them have a tree. DuckDB stops on a format of a statement of `test/sql/parser/test_deep_expression_nesting.test` on some runs.
