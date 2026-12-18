# SQL Server conformance data

Two judges decide which SQL Server text is valid: Microsoft ScriptDOM, the
parser of the Microsoft tools, and a real SQL Server. The data here holds
batches of permissively licensed test suites with the answers of both
judges, the grouping of the operators, the keywords and the names that the
server knows. The parser of the dialect `mssql` is in `dialects/mssql`.
`data.test.ts` checks the data files, and `run.test.ts` compares the parser
with the judges.

## Versions

`tests/mssql/conformance/servers.ts` pins the versions:

- ScriptDOM is the NuGet package
  `Microsoft.SqlServer.TransactSql.ScriptDom` 180.154.0 of 2026-11-13, the
  newest release. Its nuspec names the commit `bbfdd03c`, which is not in
  the public repository. The newest public commit is `3ea69b6` of
  2026-10-21, and the tools read the test scripts and the grammar
  `TSql180.g` there.
- The judge program runs in the official image
  `mcr.microsoft.com/dotnet/sdk:10.0`, pinned by digest.
  `judge/packages.lock.json` pins the hashes of the packages.
- The server is `mcr.microsoft.com/mssql/server:2025-CU11-GDR1-ubuntu-24.04`,
  pinned by digest: SQL Server 2025 CU11 GDR, 17.0.5075.4, Enterprise
  Developer edition. On 2026-12-17 it was the newest release. The image
  exists for amd64 only, and it runs under emulation on arm64.

## The parsers of ScriptDOM

ScriptDOM has one parser for each version of SQL Server. The judge runs
these, each with quoted identifiers on and off:

| Name | Parser | Server |
| --- | --- | --- |
| `130` | `TSql130Parser` | SQL Server 2016 |
| `140` | `TSql140Parser` | SQL Server 2017 |
| `150` | `TSql150Parser` | SQL Server 2019 |
| `160` | `TSql160Parser` | SQL Server 2022 |
| `170` | `TSql170Parser` | SQL Server 2025 |
| `180` | `TSql180Parser` | the next version, without a release |
| `170 azure`, `180 azure` | the same with `SqlEngineType.SqlAzure` | Azure SQL |

The versioned parsers get `SqlEngineType.Standalone`. The base answer of the
corpus is the one of `170` with quoted identifiers on, because SQL Server
2025 is the newest release. The engine type changed no verdict on the
76,063 texts of the full set, so `170 azure` equals `170` and `180 azure`
equals `180` there. ScriptDOM accepts the syntax of all engines in one
parser, also of Azure SQL, Azure Synapse and Fabric.

## The judge program

`judge/Program.cs` reads one JSON request on each line and writes one JSON
answer on each line. `servers.ts` builds its image, named
`sql-oracle-mssql-judge:<hash of judge/>`, and runs it with
`docker run --interactive`. The requests:

- `parse`: the answer of each named parser for a text. An accepted text has
  its batches and their statements, each with its type of ScriptDOM, such as
  `SelectStatement`, and its range as UTF-16 offsets. With `tree`, the
  answer also holds the tree as JSON: each node with its type, its range and
  its own properties. A rejected text has its errors, each with the number,
  the message, the offset, the line and the column.
- `expression`: the tree of a scalar expression (`ParseExpression`) or of a
  boolean expression (`ParseBooleanExpression`).
- `batches`: the offsets of each `GO`, as the lexer of `180` finds them. A
  text that does not parse still splits.
- `catalog`: the version of the package, the names of its enums of hints,
  SET options and tokens, and its statement types.
- `server` and `query`: a text for the server, below.

## The server

The license terms of SQL Server 2025 Developer edition permit to "install
and use any number of copies of the software on any device ... to design,
develop, test and demonstrate your programs", and they forbid the use in a
production environment. This use is the test of a program, so the terms
permit it. The terms also forbid the disclosure of benchmark results without
the approval of Microsoft. The data holds no measure of the speed of the server. The terms let
the software send usage data to Microsoft. The container is on a Docker
network without a route to the outside, so it sends nothing. The image
shows the terms at `/usr/share/doc/mssql-server/license`, and the full text
is at aka.ms/useterms.

The tools start a container named `sql-oracle-mssql-2025` with
`ACCEPT_EULA=Y` and `MSSQL_PID=EnterpriseDeveloper`, on the internal network
`sql-oracle-mssql-net`, with no published port and no volume. A container
with that name that is already running is used and left running. The judge
checks the version and the Developer edition of the server before it asks.

The judge sends each batch alone, because the server never sees `GO`. It
sets the options in their own batches before each text: `SET PARSEONLY ON`
to parse without running, or `SET NOEXEC ON` to compile without running,
and `SET QUOTED_IDENTIFIER ON` or `OFF`. Measured facts:

- A batch that holds `SET PARSEONLY OFF` or `SET NOEXEC OFF` runs the
  statements after it. The judge does not send a text that names
  `PARSEONLY` or `NOEXEC`, and it answers `skipped`.
- `SET QUOTED_IDENTIFIER` stays in force for the session, also after the
  batch ends. ScriptDOM returns to the setting of the start at each `GO`.
- Both judges apply `SET QUOTED_IDENTIFIER` when they parse it, to the
  tokens after it. In `IF 1 = 0 SET QUOTED_IDENTIFIER OFF; SELECT "x"`, the
  `"x"` is a string, although the SET never runs. In
  `SELECT "x" SET QUOTED_IDENTIFIER OFF`, the `"x"` is a name.
- With quoted identifiers on, the server reads `""` as an empty name and
  rejects it (error 1038). ScriptDOM reads it as an empty string.
- PARSEONLY also checks names that the text defines itself: an undeclared
  variable is error 137 and an unknown built-in function is error 195.
  `USE` with a database that does not exist is error 911.
- NOEXEC also resolves names. In a plain statement, the name of a table or
  of a function that returns rows waits until the batch runs, so an unknown
  name is no error. In a view, an inline function and a natively compiled
  procedure, an unknown table is error 208.

`server-oracle.ts` compares the databases, the logins and the objects of
`master` before and after a run, and it stops when they differ.

## Statements without a semicolon

The statements of `own.sql` and a few more texts show where a statement can
end without `;`:

- The server requires `;` after a statement that THROW, SEND, RECEIVE,
  GET, MOVE, ENABLE, DISABLE, COPY or RENAME follows (error 102 or 156).
  MERGE needs no `;` before it. ScriptDOM accepts several of these
  statements without `;`, such as `SELECT 1 THROW 50000, 'x', 1`. In
  `SELECT 1 THROW`, both judges read THROW as an alias.
- The server requires `;` before a CTE after SELECT, PRINT, SET, IF and
  `BEGIN … END` (error 319). It needs none after DECLARE, after a label,
  after `AS` of a procedure or a view, and as the body of IF or BEGIN.
  ScriptDOM reads WITH after a table name as table hints, so it rejects
  `SELECT * FROM t` followed by a CTE, and it accepts
  `SELECT * FROM t WITH (NOLOCK)` followed by a CTE.
- Both judges require `;` after MERGE, `DROP FULLTEXT STOPLIST` and
  `DROP SEARCH PROPERTY LIST`.
- `CREATE PROCEDURE` and `CREATE TRIGGER` take the rest of the batch as
  their body. `CREATE VIEW`, `CREATE FUNCTION`, `CREATE DEFAULT`,
  `CREATE RULE` and `CREATE SCHEMA` must be the only statement of their
  batch, and both judges reject a statement after them.
- `COMMIT` and `ROLLBACK` followed by MERGE are two statements in both
  judges. They do not take MERGE as the name of the transaction.

## ScriptDOM and the server

The server answers each of the 3,309 texts of the corpus under PARSEONLY.
It skips 2 texts. 2,875 of the other 3,307 texts get the same verdict as
from ScriptDOM `170`. 118 texts have an answer of ScriptDOM that depends on
QUOTED_IDENTIFIER, and 114 of them get the same verdicts from both judges
for both settings.

The texts where the verdicts differ, by the first error:

- ScriptDOM accepts and the server rejects: 374 texts. 134 of them are
  syntax errors (102, 155 and 156). Most of these are syntax of Azure SQL,
  Azure Synapse, PDW or Fabric, such as `CREATE DATABASE d
  (EDITION = 'web')`, `DISTRIBUTION = ROUND_ROBIN`, `COPY INTO`, federations
  and `ALTER TABLE t MERGE RANGE (1)`. A few are rules that ScriptDOM does
  not check: the server rejects `THROW` after a statement without `;`, and
  `BEGIN ATOMIC` outside of a natively compiled procedure. 121 are checks of
  names and state at parse time: errors 137, 195, 911 and 1087, and `BREAK`
  or `CONTINUE` outside of a loop (135 and 136). The other 119 are other
  errors of the server, such as 343, 1003, 1036 and 7609.
- The server accepts and ScriptDOM rejects: 58 texts. 31 of them are
  checks that ScriptDOM makes in the parser and the server makes later or
  never: an option given twice (46049), a value out of range (46087), a
  length for `int` (46008, `int(10)`), or a constraint given twice. NOEXEC
  rejects 18 of the 58. The other 27 are syntax that the lexer or the
  parser of ScriptDOM lacks (46010 and 46016): a currency sign other than
  the 18 signs of its lexer before a money literal (`₱100`), `DBCC` with a name that ScriptDOM
  does not know, `INNER REPLICATE JOIN`, and `.a` as a column name.

Which judge decides:

- For the syntax of SQL Server, the server decides under PARSEONLY.
- An error that depends on names or on the state of the server, such as 137,
  195 and 911, is no syntax error.
- For the syntax of Azure SQL, Azure Synapse and Fabric, no server here can
  answer, so ScriptDOM decides.
- ScriptDOM alone gives the statements of a batch, their ranges and the
  tree.

## Files

- `corpus.json` holds a part of the batches, as
  `{ source, file, line, sql }`. `line` is the line where the batch starts
  in the file.
- `corpus-oracle.json` holds the answers of ScriptDOM, in the same order, as
  `{ answer, quotedIdentifierOff?, parsers? }`. `answer` is the answer of
  `170` with quoted identifiers on, without the tree. `quotedIdentifierOff`
  is the answer of `170` with quoted identifiers off, where it differs.
  `parsers` maps each other parser whose verdict differs to its verdict.
- `server-oracle.json` holds the answers of the server, in the same order,
  as `{ parseonly, noexec, parseonlyOff? }`. A verdict is `true`, the errors
  as `[number, line]`, or `"skipped"`. `parseonlyOff` is the answer with
  quoted identifiers off, for the texts that have `quotedIdentifierOff`. The
  data holds the numbers of the errors of the server, not its messages.
- `sources.json` names the commit, the license and the counts of each
  source, and the result of the check of the judge.
- `own.sql` holds statements of our own, for the families that the suites
  show seldom and for the places where a statement ends without `;`.
- `structure.json`, `keywords.json` and `catalog.json` are described below.
- `compare.ts` compares the parser with the deciding judge, and
  `differences.json` gives the reason of each difference of the stored
  corpus. The last section describes both.
- `format.ts` checks the format. `docs/format.md`, section SQL Server,
  describes it.
- `NOTICE` holds the notices of the sources.

## The sources

- `scriptdom`: the 492 files of `Test/SqlDom/TestScripts` of ScriptDOM, and
  the texts of the calls of `ParserTestUtils.ErrorTest…` in
  `Test/SqlDom/*.cs`. The tool reads a C# string `"…"` or `@"…"`, also
  joined with `+`. It counts 330 calls whose text is a variable or
  another form, and it leaves them out.
- `samples`: the `.sql` files of microsoft/sql-server-samples (MIT) below
  300 KB. The larger files load the rows of the sample databases. The lines
  of sqlcmd, such as `:setvar` and `:r`, end a batch and are left out. A
  batch with a variable of sqlcmd, `$(name)`, is left out, because it has no
  value outside of sqlcmd.
- `babelfish`: the `.sql` files of `test/JDBC/input` of Babelfish
  `BABEL_6_1_0` (Apache-2.0 or PostgreSQL License). The lines of the test
  runner, such as `prepst#!#`, and the sections from `-- psql` to `-- tsql`
  end a batch and are left out.
- `own`: `own.sql`.

The example files of antlr/grammars-v4 `sql/tsql` are not used: their
folder and the repository name no license for them. The MIT header of the
grammar files covers the grammar files only.

A file is read as UTF-8, or as UTF-16 with a byte order mark. Line ends
become `\n`. A `.sql` file below a folder with a license file of its own is
left out, because that folder holds code of another project. The lexer of
ScriptDOM finds each `GO`, and a batch ends there. The page "GO" of the docs
gives the syntax `GO [count]` and permits a comment after it on the line, so
the rest of the line belongs to the `GO`. The parser of ScriptDOM rejects
the count (46010 at `3` in `GO 3`). A batch keeps the comments in it. A batch that ScriptDOM accepts with
no statement holds only comments, and the tool leaves it out. A text that
appeared before is left out.

## The part in the repository

The full set has 76,063 distinct texts, and the judges accept 72,574 of
them. The tool writes it, `corpus-full.json` and
`corpus-full-oracle.json`, next to the download, and the repository keeps a
part by this rule:

- Every text of `own.sql` is kept, and every text whose answer depends on
  QUOTED_IDENTIFIER.
- The constructs of an accepted text are each node type of its tree with
  the property and the type of its parent, each value of an enum property,
  such as `JoinHint=Hash`, each name of a flags value, such as each option of
  `SET ANSI_NULLS, QUOTED_IDENTIFIER ON`, each true flag of a node, and each
  statement type with the verdicts of the other parsers and of the other
  setting of quoted identifiers. The judge names the enum properties of each
  node in its field `enums`. A text with more than one batch has the construct
  `batches`.
- The constructs of a rejected text are its first error number with the word
  at the error, the same number with the first word of the text, and the
  first word with the verdicts of the other parsers.
- The texts are read from the shortest to the longest, and a text is kept
  when it has a construct that no text before it has.

The repository keeps 3,309 texts: 2,450 accepted and 859 rejected ones.
188 of them have a verdict of an older or newer parser that differs.

## The check of the judge

The C# tests of ScriptDOM state what the parsers must answer, and
`port.ts` compares the judge with them:

- For each test script, a `ParserTestNNN` declares that the parser `NNN`
  and the later ones accept it, and it gives the error count of older
  parsers. 998 of 1,000 counts for our parsers agree. Two differ:
  `JsonFunctionTests170.sql` gives 40 errors in `160` where the test expects
  54, and `AlterDatabaseScopedConfigTxnPriorityTests180.sql` gives 7 errors
  in `130` where the test expects 1. The package is newer than the public
  tests, which can explain both.
- For each error test, the expected errors are the number and the offset.
  2,072 of 2,080 comparisons agree. 4 of the other 8 are an error at the
  end of the text, whose offset moves by one because the tool removes the
  white space at the end. The other 4 come from calls whose error list the
  tool takes from another place of the C# file.

## Structure

`tests/mssql/conformance/structure.ts` asks ScriptDOM for the tree of each
expression of `structure.json` and prints it with each operator in
brackets, for example `(a + (b * c))`. A bracket of the source is
`paren(...)`, a method call on a name is `[a.b].c()`, and a property of a
user-defined type is `property(@g.Prop)`. The tool also asks the server
under PARSEONLY about `SELECT <expression>` or
`SELECT 1 WHERE <expression>`, and it runs the queries of `values`, whose
results depend on the grouping. The page "Operator precedence" of the docs
gives these levels, from the strongest binding: `~`; `*`, `/`, `%`; unary
`+` and `-`, `+`, `-`, `&`, `^`, `|`, `<<`, `>>`; the comparisons; `NOT`;
`AND`; `ALL`, `ANY`, `BETWEEN`, `IN`, `LIKE`, `OR`, `SOME`. Operators of one
level are evaluated from left to right. The data shows these facts:

- The binary operators of one level group from the left:
  `a - b + c` is `((a - b) + c)` and `a & b + c` is `((a & b) + c)`. The
  server agrees: `2 + 3 & 1` is 1.
- ScriptDOM binds unary `-` and `+` tighter than `*`: `-a * b` is
  `((-a) * b)`. The grouping of unary minus and `*` gives the same value, so
  no query of the server can tell the difference.
- `||` (string concatenation, new in SQL Server 2025) is on the level of
  `+`. `1 + 1 || 'x'` gives `2x` on the server.
- `<<` and `>>` differ. ScriptDOM puts them on the level of `*`:
  `a + b << c` is `(a + (b << c))` and `a << b * c` is `((a << b) * c)`.
  The server puts them on the level of `+` and `&`, as the docs do:
  `1 + 1 << 2` gives 8, `6 & 3 << 1` gives 4 and `1 << 1 * 3` gives 8. The
  server decides.
- `COLLATE` binds to the operand before it: `a + b COLLATE x` is
  `(a + (b COLLATE x))`, and `-a COLLATE x` is `(-(a COLLATE x))`. Two
  `COLLATE` in a row are an error.
- `AT TIME ZONE` takes the whole expression before it:
  `a + b AT TIME ZONE 'UTC'` is `((a + b) AT TIME ZONE 'UTC')`, and
  `a AT TIME ZONE 'UTC' + b` is `((a AT TIME ZONE 'UTC') + b)`. The server
  agrees: the type of `CAST('2020-01-01' AS datetime) + 1 AT TIME ZONE 'UTC'`
  is `datetimeoffset`. A `COLLATE` after the zone belongs to the zone.
- `NOT` binds weaker than a comparison and tighter than `AND`:
  `NOT a = 1 AND b = 2` is `((NOT (a = 1)) AND (b = 2))`.
- The `AND` after `BETWEEN` belongs to it, and the next `AND` is a
  conjunction. `a BETWEEN 1 AND 2 BETWEEN 3 AND 4` is an error.
- A comparison takes no comparison: `a = b = c` is an error in both judges.
- `IN`, `LIKE`, `IS NULL`, `IS DISTINCT FROM` and `= ANY (...)` take a whole
  additive expression on each side: `a + 1 IN (1, 2)` is
  `((a + 1) IN (1, 2))`. `SOME` is stored as `ANY`.
- `a.b.c.d.e` is one column name of 5 parts. `a.b()` calls `b` on `[a]`, and
  `a.b.c()` calls `c` on `[a.b]`. `geography::Point(...)` calls a static
  method of a type.

## Keywords and names

`tests/mssql/conformance/keywords.ts` writes the reserved keywords, the
ODBC reserved keywords and the future keywords of the page "Reserved
Keywords (Transact-SQL)" of the docs, and the 169 keyword tokens of
`TSqlTokenTypes.g` of ScriptDOM. For each of these words, it asks both
judges whether `CREATE TABLE w (w int)` and `SELECT 1 AS w` are valid. The
judges agree on every word. Each keyword token of ScriptDOM is also
reserved in the docs. The docs reserve 16 more words, which the lexer of
ScriptDOM reads as identifiers. Of these, `DISK`, `DUMP`, `LABEL`, `LOAD`,
`PRECISION` and `SECURITYAUDIT` are valid names in both judges. The other
10 are no valid names in both judges: `EXTERNAL`, `MERGE`, `PIVOT`,
`REVERT`, `SEMANTICKEYPHRASETABLE`, `SEMANTICSIMILARITYDETAILSTABLE`,
`SEMANTICSIMILARITYTABLE`, `TABLESAMPLE`, `TRY_CONVERT` and `UNPIVOT`.

`tests/mssql/conformance/catalog.ts` writes names only:

- The functions and the global variables are the subjects of the pages of
  `docs/t-sql/functions` of the docs, and of the pages of COALESCE and
  NULLIF among the language elements. The tool prints the headings that name
  no function, such as "Aggregate Functions". For each function, the server answers
  whether it knows it: a call in the select list that is no error 195, or a
  call in FROM that rejects the empty list of arguments. The docs name 14
  functions of Azure SQL and Fabric that the server does not know, such as
  `AI_CLASSIFY` and `ANY_VALUE`.
- The data types, the system stored procedures and the system functions
  come from `sys.types` and `sys.all_objects` of the server. The types of
  ScriptDOM, which also have `Rowversion`, `Cursor` and `Table`, are in
  `scriptDomEnums.SqlDataTypeOption`.
- The table hints and the query hints are the alternatives of the syntax
  blocks of the pages of the hints, and the SET statements are the links of
  the page "SET Statements". The enums of ScriptDOM with the same subjects
  are in `scriptDomEnums`.

## Regenerate

```sh
node tests/mssql/conformance/port.ts [download directory]
node tests/mssql/conformance/server-oracle.ts
node tests/mssql/conformance/structure.ts
node tests/mssql/conformance/keywords.ts [download directory]
node tests/mssql/conformance/catalog.ts [download directory]
```

The download directory must be outside of the repository. The default is
`~/.cache/open-grammar-mssql-tests`. `port.ts` checks out the sources there
with a sparse Git checkout and writes the full set and `summary.json`, which
lists the differences of the check of the judge and the statement types of
ScriptDOM without a text. The tools need Docker and a network for the
download and for the build of the judge.

## The parser and the judges

`compare.ts` decides for each text what the deciding judge says, in
`verdictOf`:

- A text that the server accepts under PARSEONLY is valid.
- An error of the server that depends on names or on the state of the
  server (135, 136, 137, 195, 448, 911, 1087, 7609) is no syntax error, and
  ScriptDOM decides.
- Where ScriptDOM accepts a text and the server rejects it with another
  error, both answers count: the acceptance of ScriptDOM, because ScriptDOM
  decides the syntax of Azure SQL, and the error of the server with its
  number and its line, because the server decides the syntax of SQL Server.
- Where both reject a text, the error of the parser must be at the offset of
  the first error of ScriptDOM.
- A text without an answer of the server has the answer of ScriptDOM.

For a text that ScriptDOM accepts, the batches and the statements of the
parser must have the ranges of ScriptDOM, with the `;` after a statement in
its range. Each text with an answer that depends on QUOTED_IDENTIFIER is
compared with the setting off too.

`node tests/mssql/conformance/compare.ts` compares the full set, and
`node tests/mssql/conformance/compare.ts corpus.json corpus-oracle.json
<output> server-oracle.json` the stored corpus. The server can also judge
the full set: `node tests/mssql/conformance/server-oracle.ts
corpus-full.json corpus-full-oracle.json <answers>` asks it under
PARSEONLY about the texts that ScriptDOM rejects, because there its verdict
can change what counts, and writes null for the other texts. The answers
are the fourth argument of `compare.ts` with the paths of the full set. On
2026-12-18 the server rejected 3,374 of the 3,489 texts of the full set
that ScriptDOM rejects and accepted 115 of them. `run.test.ts` compares the
stored corpus with `differences.json` and the trees of `structure.json`
with the trees of the parser. The trees are the ones of ScriptDOM, apart
from the grouping of `<<` and `>>`, where the server decides.
