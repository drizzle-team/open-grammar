# ClickHouse conformance data

The parser of a real ClickHouse server decides which statements are valid.
The data here holds statements of the ClickHouse tests with the answer of
that parser, the grouping of the operators, the keywords of the parser and
the names that the server knows. `tests/clickhouse/conformance/data.test.ts`
checks the data files, and `run.test.ts` compares the parser of
`dialects/clickhouse` with the answers.

ClickHouse is Apache-2.0. `NOTICE` here and the `NOTICE` at the root of the
repository hold its notice.

## Version

`tests/clickhouse/conformance/servers.ts` pins the official image
`clickhouse/clickhouse-server` by tag and digest: 26.11.23.9, the git tag
`v26.11.23.9-stable` (commit `b183bc947209`). On 2026-12-17 it was the
newest release of the image. The newest LTS release was 26.8.68.13. The
newest stable release has the newest syntax. The stateless tests are taken
from the same tag. The answers of the LTS release are not compared.

## Server

The tools start a container named `sql-oracle-clickhouse-26.11.23.9`, bound
to 127.0.0.1, with its data in memory. The container writes a configuration
file at its start that removes the system log tables and logs only
warnings: a run asks about hundreds of thousands of statements, and the log
tables would fill the memory. A container with that name that is already
running is used and left running.

## The judge

`tests/clickhouse/conformance/oracle.ts` asks the server function
`parseQueryToJSON` about each statement. The function parses the text with
`ParserQuery`, the parser of a statement at the top level, and gives the
tree as JSON. It never runs the statement. It reads the same parse settings
as clickhouse-client gives to its parser (`ClientBase::parseQuery`):
`allow_settings_after_format_in_insert`, `implicit_select`,
`max_query_size`, `max_parser_depth` and `max_parser_backtracks`
(`src/Functions/parseQueryToJSON.cpp` at the tag).

The other candidates:

- `clickhouse-format` parses any statement and gives the error position,
  but it shows no tree.
- `EXPLAIN AST` shows the tree, but it replaces the query parameters before
  it prints the tree, so `EXPLAIN AST SELECT {x:UInt8}` fails with error 456.
  Its prefix moves every error position, and it parses the statement
  without `implicit_select`.
- The WebAssembly build of `utils/wasm-parser` parses, gives the position
  and gives the tree, but it is not in the image and not in a release. Its
  README calls it an experiment and names CI builds of master and of pull
  requests as the only binaries. Its tree is the output of
  `parseQueryToJSON`, which the pinned image has.

The statement reaches the server as an external table in the format
RawBLOB, so no escape and no URL limit changes its bytes. A query parameter
would not do: the server reads a parameter value with escapes. The user of
the judge has `readonly = 2`, so it can set the parse settings and write
nothing.

An answer is `{ "accepted": true }` or
`{ "accepted": false, "code", "message", "position" }`. `code` is the
ClickHouse error code, 62 for a syntax error. `message` is the text of the
exception. `position` is a UTF-16 offset from 0 into the statement, or
`null` if the message gives none. The server counts the position in bytes
from 1, and the judge converts it.

- The server has no JSON form for an INSERT with inline data and for a few
  kinds of nodes, for example `SYSTEM INSTRUMENT` and `PARALLEL WITH`. It
  then gives error 36 or 48 after a complete parse, and the judge accepts
  the statement. For a statement without inline data, the judge proves the
  complete parse: the same text with an invalid tail is a syntax error.
- `max_query_size` is a limit of the server and no rule of the syntax. The
  judge parses every text with a limit that no statement reaches. The
  limits of depth and backtracks stay at their defaults, and a statement
  keeps a higher limit that its file sets.
- Every other error is a rejection. Besides 62, the parser raised these
  codes on the corpus, each from a check in the parser: 36 (for example
  `CREATE USER ... IDENTIFIED WITH jwt`), 27 and 72 (a value of a quota
  that is no number), and 476 (`WITH TIES` without `ORDER BY`).

Before and after a run, the judge checks a list of statements with known
answers, one for each kind of answer and one pair for each setting. It also
compares the databases, the tables, the users, the roles and the functions
of the server. A difference stops the run.

## Files

- `corpus.json` holds a part of the statements of
  `tests/queries/0_stateless/*.sql` at the tag, as
  `{ file, line, sql, settings?, hint? }`. `line` is the line where the
  statement starts in the file. `settings` holds the parse settings that
  the file set before the statement, where they differ from the default.
  `hint` holds the error hint of the test, the text between `{` and `}` of
  a comment such as `-- { serverError UNKNOWN_TABLE }`.
- `corpus-oracle.json` holds the answer of each statement, in the same
  order.
- `sources.json` names the tag, the commit, the license and the counts
  below.
- `structure.json` holds expressions and the tree that the judge gave for
  each, as `{ expression, tree }`.
- `keywords.json` holds the keyword texts of the parser.
- `catalog.json` holds the names that the server knows.
- `trees.json` holds the tree of the judge for each accepted statement of
  the stored corpus and of `extra.json`, in the compact text of `trees.ts`.
- `NOTICE` holds the notice of the statements.

## The split

The tests run with `clickhouse-client --multiquery`, and the client splits
a file by parsing it. `tests/clickhouse/conformance/port.ts` follows the
client (`executeMultiQuery` and `analyzeMultiQueryText` of
`src/Client/ClientBase.cpp`) and asks the judge where each statement ends.
It records the SHA-256 hash of each upstream file whose rules it ports, and
it stops when a file changed:

- The first lines that start with `-- Tags:` and the `--` lines after them
  are skipped (`TestTags.cpp`). White space before a statement is skipped,
  and comments before it stay with it. The file ends when only comments are
  left.
- A semicolon ends a statement unless it is inline data, because no other
  token of a statement can be a semicolon. The judge parses the text up to
  the next semicolon.
- If the parse fails, the client checks the hint up to the end of the line
  of the token that failed, and it continues after that line.
- An INSERT with inline data ends after its rows for `VALUES`, by the row
  skip of `ValuesBlockInputFormat.cpp`, and at the first empty line for any
  other format. The data starts after `VALUES` before any SELECT, or after
  the name of the first `FORMAT` (`ParserInsertQuery.cpp`). For each such
  INSERT, the judge proves the start: the text before the data is a
  complete INSERT with a tree.
- After a statement, the semicolons and the rest of the line belong to it,
  if the next statement starts on a later line (`adjustQueryEnd`). The hint
  comes from that text (`TestHint.cpp`).
- A successful `SET` changes the settings of the client. The tool follows
  `dialect` and the parse settings. A `SET` with an error hint changes
  nothing, because the client applies a SET only after it succeeded. The
  statements under another dialect, such as `kusto` or `prql`, go to
  another parser, and the tool leaves them out.

## Counts

At the tag, `0_stateless` has 13,938 `.sql` files. 9 of them are not valid
UTF-8, and the tool leaves them out. The others give 296,101 statements.
4,274 more statements stand under another dialect. 14,689 statements are
INSERT with inline data, and the judge confirms the start of the data of
each. 244,646 statements are distinct, by the text and the settings
together, and the judge accepts 244,204 of them. 32 statements have
settings: 13 `allow_settings_after_format_in_insert`, 13 `implicit_select`
and 6 a higher `max_parser_depth`.

## The part in the repository

The full set is too large for the repository. The tool writes it, `corpus-full.json` and `corpus-full-oracle.json`, next to the download,
and the repository keeps a part by this rule:

- The constructs of an accepted statement are each node type of its tree
  with the field that holds it and the type of its parent, each enum value
  and each true flag of a node, each operator, and each keyword and symbol
  of its text with the one before it. A word that is no keyword counts as a
  name.
- Every rejected statement is kept, because each shows an error position.
- The statements are read from the shortest to the longest, and a statement
  is kept when it has a construct that no statement before it has.

The server has no tree for 4,413 accepted statements and for the INSERT
statements with inline data, so only their keywords and symbols choose
them.

The repository keeps 6,304 statements of 3,100 files: 5,862 accepted and
all 442 rejected ones. 1,130 of them have a hint.

## The hints

The upstream tests pass, so every statement without a hint for a syntax
error must be accepted, and every statement with `clientError
SYNTAX_ERROR` must be rejected. The judge rejects all 374 statements with
such a hint. Each of the 68 rejections with another code has a
`clientError` hint with that code, so every rejection matches a hint. 7 statements with
the hint are accepted, and each has the reason that the parser does not
read the rows of `VALUES`. The input format reads them when the statement
runs, and the hint expects its error, for example for
`INSERT INTO t VALUES (1 + x)` and for the number `0b10000` in a row.

## Structure

`tests/clickhouse/conformance/structure.ts` asks the judge for
`SELECT <expression>` and prints the first item of the select list with
every operator as its function, for example `plus(a, multiply(b, c))`. A
literal keeps its value, so `-1` is a literal and `negate(1)` is an
operator. A rejected expression has the tree `error <code> at <offset>`.
The levels of the operator table in `ExpressionListParsers.cpp`, from the
weakest binding: `->` (1), `?` (2), `:` and `OR` (3), `AND` (4), `NOT` (5),
the `IS` tests (6), `BETWEEN` (7), `|` (8), the comparisons, `LIKE`,
`ILIKE`, `REGEXP`, `~`, `IN` and `SIMILAR TO` (9), `||` (10), `+` and `-`
(11), `*`, `/`, `%`, `MOD` and `DIV` (12), unary `-` and `AT TIME ZONE`
(13), and `.`, `[` and `::` (14). The data shows these facts:

- `OR`, `AND` and `||` make one function of a chain: `a or b or c` is
  `or(a, b, c)`. The other binary operators are left-associative, also the
  comparisons: `a = b = c` is `equals(equals(a, b), c)`.
- `BETWEEN` becomes `and(greaterOrEquals(...), lessOrEquals(...))` and
  `NOT BETWEEN` becomes `or(less(...), greater(...))`. The `AND` after
  `BETWEEN` belongs to it, and the next `AND` is a conjunction.
- `NOT` binds weaker than the comparisons and the `IS` tests:
  `not a = b` is `not(equals(a, b))` and `not a is null` is
  `not(isNull(a))`.
- `|` is function composition (`__compose`) at level 8, so `a | b = c` is
  `__compose(a, equals(b, c))`.
- `-1` and `- 1` are the literal `-1`, and `-(1)` is `negate(1)`. `-1::Int8`
  casts the text `'-1'`, while `-a::Int8` is `negate(CAST(a, 'Int8'))`.
  `::` stores its type as a string argument of `CAST`, and a literal before
  `::` becomes a string too: `[1]::Array(UInt8)` is
  `CAST('[1]', 'Array(UInt8)')`.
- `AT TIME ZONE` binds tighter than `*`: `a * b at time zone 'UTC'` is
  `multiply(a, toTimeZone(b, 'UTC'))`.
- The ternary has no nesting without brackets: `a ? b : c ? d : e`,
  `a ? b ? c : d : e` and `a ? b : c or d` are syntax errors.
- A lambda takes a name or a tuple of names, also with an alias, and its
  body has no lambda: `x -> y -> x`, `(x + 1) -> x` and `1 -> x` are syntax
  errors.
- An alias can stand inside any expression in brackets: `(a AS x) + x`,
  `f(a AS x, x)` and `[a AS x, x]`.
- `a.1` is a tuple element, `a.b.c` is one compound name, and `a.b.1` is
  `tupleElement(a.b, 1)`. `a.1e2` is the name part `1e2`.
- `(1)` is the literal `1`, `(a,)` and `(a, b)` are tuples, `()` is
  `tuple()`, and a list of literals in brackets is one literal:
  `(1, 2)` and `[1, 2]`.
- `INTERVAL` takes an expression and a unit: `interval 1 + 2 day` is
  `toIntervalDay(plus(1, 2))`. `interval '1 day 2 hour'` is a tuple of two
  intervals, and `interval '2' hour to minute` is a syntax error.

## Keywords and names

`tests/clickhouse/conformance/keywords.ts` writes the texts of the list
`APPLY_FOR_PARSER_KEYWORDS` in `src/Parsers/CommonParsers.h` at the tag:
671 texts, many of them phrases such as `ADD COLUMN`. A few are in lower or
mixed case, such as `base_backup` and `Protobuf`. The list equals the table
`system.keywords` of the server. The lexer reads every word as a bare word,
and the parser compares the text, so none of the words is reserved in the
lexer.

`tests/clickhouse/conformance/catalog.ts` writes from the server the
functions with their case sensitivity and whether they aggregate, the
combinators of the aggregate functions, the data types with their case
sensitivity, the table functions, the table engines, the settings, the
formats with their direction, the codecs, and the virtual columns of the
engines and of the system tables: 2,033 functions, 15 combinators, 141 data
types, 99 table functions, 85 engines, 2,052 settings, 117 formats, 19
codecs and 39 virtual columns. For the virtual columns it creates one table
of each engine family in a scratch database and drops it. The file holds
names only.

## The comparison

`tests/clickhouse/conformance/compare.ts` gives the difference of the
parser from the judge for a statement: a statement that only one of them
accepts, or an error at another position. The judge parses one statement,
so a second statement in the text is an error at its start. The position
is compared only when the message of the judge gives one.

- `run.test.ts` compares the stored corpus and the statements of
  `extra.json`, our own statements with the answers of the judge in
  `extra-oracle.json`: the cases that the corpus does not reject, and each
  keyword of the grammar in ten places of a name and an alias.
  `differences.json` holds each difference with its reason, and a new
  difference or a difference that is gone fails the test.
- `run.test.ts` also prints the tree of each expression of
  `structure.json` from the CST, in the notation of `structure.ts`, and
  compares it with the tree of the judge. All 255 trees and error
  positions are equal.
- `node tests/clickhouse/conformance/compare.ts` compares the full set
  that `port.ts` writes and prints the differences by the leading words of
  the statement. On the full set of 244,646 statements, of which the judge
  accepts 244,204, the parser differs on 147: 70 statements that only the
  judge accepts, 50 that only the parser accepts, and 27 errors at another
  position.

## The trees

`tests/clickhouse/conformance/trees.ts` writes a tree of the AST and a tree
of `parseQueryToJSON` in one compact text: the node types of the judge with
their fields, as `SELECT c1 FROM [t] WHERE isNotNull(c1)`. Without
arguments, it asks the judge for the trees of the accepted statements of the
stored corpus and of `extra.json` and writes `trees.json`. `trees.test.ts`
maps the AST of each statement to the same text and compares it with the
stored tree. `tree-differences.json` holds each known difference with its
reason, mostly the forms that the judge rewrites into other queries, such
as the pipe syntax and a comparison with ANY of a subquery. A new difference or a
difference that is gone fails the test.

## The format

`tests/clickhouse/conformance/format.ts` checks the format of ClickHouse
outside of the tests. Without arguments, it runs the format checks of
`tests/kit` on the full set that `port.ts` writes: each accepted statement
keeps its tokens, its comments and its tree, a second run changes nothing,
and the result parses. On the 244,134 statements that the judge and the
parser both accept, no statement fails.

With `--judge`, it asks the judge for the tree of each accepted statement
of the stored corpus and of its format, with the default options and with
narrow lines, upper case keywords and tabs. The trees must be equal. For
an INSERT with inline data, the server has no tree, so the tool compares
the trees of the text before the data. The server has no JSON form for
the tree of 380 other statements of the stored corpus, and the tool
compares them by the acceptance only. No statement differs. The tool takes
the full set as its arguments, too.

## Name problems

`tests/clickhouse/conformance/names.ts --oracle` replays each test file
that has a query of the stored corpus, in its order, in a fresh database
`sql_names`. The statements that build tables run there: CREATE TABLE,
VIEW, DICTIONARY and DATABASE, DROP, DETACH, RENAME, EXCHANGE and the
column actions of ALTER TABLE. A statement runs only when its engines keep
their data on the server, a dictionary reads only from ClickHouse, and its
summary shows no call that reaches another system. SET passes its settings
to the later statements, apart from the analyzer and readonly. After USE,
the rest of the file is skipped. Each query of the stored corpus at its
place gets `EXPLAIN QUERY TREE` from a user with readonly = 2, a time
limit of 5 s and the query parameters `CLICKHOUSE_DATABASE` and
`CLICKHOUSE_DATABASE_1`. EXPLAIN QUERY TREE resolves the names with the
analyzer. It runs the scalar subqueries of the query, which the readonly
user and the time limit keep harmless, and a query whose summary reaches
another system or writes is not asked. The tool stores the answer, the
columns of the tables that the query names from system.columns (without
EPHEMERAL columns, which no query can read) and the views among them in
`names-oracle.json`. Errors 47, 60, 207, 81, 16, 10 and 390 are errors of
names. `names.test.ts` gives the same tables to the document as a
complete description and compares its name problems: 1 false problem on
2,695 resolved queries (it is in `name-differences.json` with its reason),
and 30 misses of 191 queries that the server rejects for a name, most of
them for databases of the datasets, which do not exist, or for tables that
a table function reads. The rules of the statements outside a query come
from the answers of the server that `tests/clickhouse/names.test.ts`
records.

## Completion

`tests/clickhouse/conformance/completion.ts --oracle` builds 200 joins with
ON, USING, commas, subqueries and ARRAY JOIN, each with one cursor in ON or
WHERE. For each cursor it asks the server about a reference to each column
of each alias, and about each column that the completion offers there,
with EXPLAIN QUERY TREE. It also creates a table with a column for each
keyword and for names that need quotes, and reads back the value of each
column as the completion inserts its name. `completion.test.ts` compares
the scope and the inserted names with the answers.

## Regenerate

```sh
node tests/clickhouse/conformance/port.ts [download directory]
node tests/clickhouse/conformance/structure.ts
node tests/clickhouse/conformance/keywords.ts [download directory]
node tests/clickhouse/conformance/catalog.ts
node dialects/clickhouse/tools/completion-data.ts
node tests/clickhouse/conformance/oracle.ts input.json output.json
node tests/clickhouse/conformance/names.ts --oracle [download directory]
node tests/clickhouse/conformance/completion.ts --oracle
```

The download directory must be outside of the repository. The default is
`~/.cache/open-grammar-clickhouse-tests`. `port.ts` downloads the `.sql` files
of the tests and the ported upstream files with a sparse Git checkout, and
it writes the full set, `hint-mismatches.json` and
`unconfirmed-inline-data.json` there.
