# ClickHouse

The ClickHouse dialect parses the SQL that the parser of ClickHouse 26.11.23.9 accepts, the git tag `v26.11.23.9-stable` (commit `b183bc947209`). ClickHouse is Apache-2.0, so the lexer is a port of its lexer, and the grammar rules, the token filter and the grammar checks are written from its parsers in `src/Parsers`. `NOTICE` at the root of the repository holds the notice.

- `src/`: the dialect. The entry point `./clickhouse` gives `parse`, `tokenize`, `format`, `utils.ast` and `createDocument`, whose document gives the AST of a statement (`ast()`) and its summary (`summary()`). The rules of the name problems check nothing yet, and the completion has the functions, types and settings of the server but an empty scope.
- `tools/`: `completion-data.ts` writes `src/completion/data.ts` from `tests/clickhouse/conformance/catalog.json`, and `summary.ts` checks the summary on the server.
- `grammar/`: the rules in files by topic, their grammar `clickhouse.ts` and the grammar definition `index.ts`.

The tests are in `tests/clickhouse/`. `tests/clickhouse/conformance/` compares the parser with the official parser, and its README describes the judge and the data.

## Sources

The port of the lexer and of the inline data records the SHA-256 hash of each upstream file, after `normalizeSource` in `generator/upstream-hash.ts`, in `upstreamFiles` of `src/lexer.ts`:

| File | What the dialect takes from it |
| --- | --- |
| `src/Parsers/Lexer.cpp` | the tokens, in `src/lexer.ts` |
| `src/Parsers/ParserInsertQuery.cpp` | where the inline data of an INSERT starts |
| `src/Client/ClientBase.cpp` | where the data of a format other than Values ends: at an empty line |
| `src/Processors/Formats/Impl/ValuesBlockInputFormat.cpp`, `src/IO/ReadHelpers.cpp` | where the rows of VALUES end |

The rules are written from these parsers, which the dialect does not port line by line: `ExpressionListParsers.cpp` and `ExpressionElementParsers.cpp` (operators, layers of the special calls, aliases), `ParserSelectQuery.cpp`, `ParserSelectWithUnionQuery.cpp`, `ParserTablesInSelectQuery.cpp` and `ParserPipeOperators.cpp` (queries), `ParserDataType.cpp` (types), `ParserCreateQuery.cpp`, `ParserCreateQuery.h`, `ParserDropQuery.cpp`, `ParserRenameQuery.cpp`, `ParserUndropQuery.cpp` and `ParserCreateFunctionQuery.cpp` (definitions), `ParserAlterQuery.cpp` and `ParserPartition.cpp` (ALTER), `ParserInsertQuery.cpp`, `ParserDeleteQuery.cpp` and `ParserUpdateQuery.cpp` (writes), `ParserExplainQuery.cpp`, `ParserOptimizeQuery.cpp`, `ParserCheckQuery.cpp`, `ParserKillQueryQuery.cpp`, `ParserSystemQuery.cpp` and the SHOW parsers (administration), `src/Parsers/Access` (access management), `ParserSetQuery.cpp` and `ParserTransactionControl.cpp` (sessions), `ParserQuery.cpp` and `ParserQueryWithOutput.cpp` (the statement kinds), and `parseIntervalKind.cpp`.

The phrases of SYSTEM and of the forms of SHOW in `src/checks/phrases.ts` are the lists that the judge gives in the message of the syntax error of `SYSTEM FOO` and `SHOW FOO`.

## A new version

1. Set the tag in `tests/clickhouse/conformance/servers.ts` and run the tools of `tests/clickhouse/conformance/README.md`: `port.ts` checks the hashes of the files of the split and writes the full set of statements.
2. Compare the files of the table above with the hashes in `src/lexer.ts`. Review the port against a file that changed, then record its new hash.
3. Run `node tests/clickhouse/conformance/compare.ts`, which compares the parser with the judge on the full set, and read the changes of `src/Parsers` for each new difference.
4. Ask the judge for `SYSTEM FOO` and `SHOW FOO`, and update `src/checks/phrases.ts` with the lists of its messages.

## The grammar

```
dialects/clickhouse/grammar/*.ts  --'  dialects/clickhouse/grammar/clickhouse.ts  --npm run generate:clickhouse-->  dialects/clickhouse/src/generated/tables.ts
```

The rules are split into files by topic: `tokens.ts` (the tokens of the lexer and of the token filter), `keywords.ts` (the words that the grammar branches on), `names.ts`, `expressions.ts` (the rule `expression` with the precedence levels, the calls with keywords in their arguments, CASE and INTERVAL), `types.ts`, `queries.ts` (SELECT, set operations, FROM, joins, windows, the pipe syntax and the output clauses), `writes.ts` (INSERT, DELETE, UPDATE), `tables.ts` (columns, table elements, storage, TTL, ALTER), `definitions.ts` (CREATE, ATTACH, DROP, DETACH, TRUNCATE, UNDROP, RENAME, EXCHANGE, indexes, functions, named collections, workloads, resources, handlers), `security.ts` (access management), `administration.ts` (EXPLAIN, DESCRIBE, EXISTS, CHECK, OPTIMIZE, KILL, SHOW, SYSTEM, BACKUP, RESTORE), `sessions.ts` (SET, USE, transactions, settings) and `statements.ts`. The tables have 0 conflicts.

`statements.ts` keeps apart the statements of ParserQueryWithOutput, which take INTO OUTFILE, FORMAT and SETTINGS after them (`query_body`), from the others (`non_query_statement`). Statements can be joined by PARALLEL WITH.

### Keywords and names

The lexer reserves no word. `keywords.ts` declares a token for each word that the grammar branches on, and every other word is IDENT. A keyword that the parser cannot shift falls back to a name (`fallbacks` of `clickhouse.ts`): the 47 words of `ParserAlias::restricted_keywords` fall back to KEYWORD_NAME, which can be a name but no alias without AS, and every other keyword falls back to IDENT, which can be both. So `SELECT select FROM where` and `CREATE TABLE t (default UInt8)` parse, `SELECT x where FROM t` does not, and `SELECT x key FROM t` has the alias `key`. The tokens of the calls with keywords in their arguments, such as CAST_FUNCTION, fall back to IDENT, as in `CREATE TABLE cast (...)`.

An alias without AS stands after an item of the select list and after a table. In brackets, a call and an array, an alias needs AS, as `(a AS x) + x`. The checks for LOCAL before a join and COMMENT before a string are in the token filter.

### The token filter

The upstream parser tries the construct of a keyword and reads the word as a name when the construct fails. `src/token-filter.ts` decides these cases by the tokens around the word:

- NOT before IN, LIKE, ILIKE and SIMILAR becomes NOT_LA, before BETWEEN NOT_BETWEEN, and GLOBAL before IN GLOBAL_LA, because there they bind like the comparison. NOT where an operand starts stays the prefix operator.
- INTERVAL is the keyword when an interval kind follows an expression or a string, and INTERVAL_TEXT before a string that holds the kinds. CASE is the keyword when WHEN follows at the same level of brackets.
- DATE and TIMESTAMP are keywords only before a string, EXISTS, COLUMNS and LATERAL only before `(`, ARRAY before JOIN and before `[` with a comma, and the names of CAST, EXTRACT, SUBSTRING, OVERLAY, TRIM, POSITION and the calls of dates only before `(`.
- IF, PRIMARY, FOREIGN, UNIQUE, ID, GROUPING and TEMPORARY are keywords only before the rest of their phrase, such as IF EXISTS.
- IN before PARTITION, FROM before INFILE and SETTINGS before PROFILE become one token, and SETTINGS before `(` becomes SETTINGS_BRACKET, the settings of a column.
- With the setting implicit_select, a statement that does not start with the word of a statement gets the token IMPLICIT_SELECT without text before it.

### Inline data

The lexer follows an INSERT as ParserInsertQuery reads it: after VALUES before any query, and after the name of the format when the INSERT has no query or its query reads the table function `input`, the rest is data. The data is one token INSERT_DATA, which the CST holds as text, so a formatter and the highlighting can keep it. The rows of VALUES end at a `;` between rows, and the data of another format at an empty line, as clickhouse-client splits a text. With the setting allow_settings_after_format_in_insert, SETTINGS after the format are tokens and the data follows them.

### Precedence

`expressionPrecedence` of `expressions.ts` follows the priorities of `operators_table`: the lambda, `?`, `:` with OR, AND, NOT, IS, BETWEEN, `|`, the comparisons and IN and LIKE, `||`, `+` and `-`, `*` and the others, the prefix minus with AT TIME ZONE, and `.`, `[` and `::`. `PART_END` of `queries.ts` is the weakest level: an optional part that ends before a keyword which can continue it binds like it, so the keyword continues the part. This makes SETTINGS after a query part of the query, a comma after a list of ARRAY JOIN or USING part of the list, and EXCEPT after `*` a transformer, as the upstream parser reads them.

### General rules with checks from data

- SYSTEM, SHOW, BACKUP, RESTORE, the statements of access management, named collections, workloads, resources and handlers take the words of their clauses (`word_list`). The checks read the phrases of SYSTEM and SHOW from `src/checks/phrases.ts`, and some clauses of access management.
- The attributes of a column are one list, and a check decides their order, as IParserColumnDeclaration reads them.
- A type is a name with arguments, and a type argument can be a literal, a type, a named element, an enum element, a parameter or a path of JSON.
- The words before JOIN are one list, and a check decides their combinations and the condition.
- The commands of ALTER share the forms `verb object [IF [NOT] EXISTS] name`.

## Checks

`src/checks/expressions.ts` rejects a lambda whose parameters are no names, a nested ternary without brackets, a ternary before OR, a compound interval whose text does not fit its kinds, and a wrong lambda of APPLY. `src/checks/statements.ts` rejects the other forms that the upstream parser rejects after the syntax: unknown SYSTEM commands and SHOW forms, a CTE whose name is no name, the joins without a condition and the wrong combinations of join words, the parts of an ordinary or temporary view that only a materialized view has, the wrong order of column attributes, a type name that is no word, a partition that is no literal, two primary keys, a Nil UUID in ATTACH, the bounds of a window frame, EXPLAIN of another statement in a subquery, WITH TIES without ORDER BY, and some values of access management. They also reject `()`, a statement after a query in brackets of INSERT, a map with other values than strings in a setting that is no query parameter, `FROM 'path'` of CREATE TABLE, a dotted name in a type other than JSON, a cast as a type argument outside an aggregate type, `MODIFY COLUMN name` without more, commands of ALTER with and without brackets in one statement, one table alone in brackets, a repeated option of a dictionary attribute, the wrong clauses of a WebAssembly function, an element of BACKUP with another first word, DESCRIBE TEMPORARY of a query, and a comment of a view both before AS and after the query. An error that the upstream parser raises after a complete parse has its code, such as 36 for BAD_ARGUMENTS. A syntax error has the code 62.

## Not in scope

`SET dialect = 'kusto'`, `'prql'` and the other dialects of ClickHouse choose another parser in the client and the server. The dialect parses ClickHouse SQL only, and the corpus leaves out the statements under another dialect.

## Differences from the judge

On the full set of 244,646 statements of the stateless tests, the parser differs on 147 statements: 70 that only the judge accepts, 50 that only the parser accepts, and 27 errors at another position. `tests/clickhouse/conformance/differences.json` gives the reason of each difference of the stored corpus and of the statements of `extra.json`. The largest groups of the full set are the forms that the grammar does not take (pieces of ALTER after a partition list, the assignments of TTL GROUP BY, EXPLAIN TABLE OVERRIDE, a map of a query parameter with maps in tuples), the forms that SHOW, SYSTEM and the statements of access management take as words, and errors where the upstream parser stops after a word that it first reads as an alias.

## The AST and the summary

`docs/ast-design.md` describes the nodes of ClickHouse and the forms that the server rewrites. `tests/clickhouse/conformance/trees.test.ts` compares the AST of each accepted statement of the stored corpus with the tree of the judge (`parseQueryToJSON`), through the mapping of `trees.ts`.

The summary decides the writes from runs on the server with readonly = 1 and readonly = 2 (`tools/summary.ts`). Queries, SHOW, DESCRIBE, EXISTS, CHECK and EXPLAIN without ANALYZE read. A call counts as a write when the server does not know its function or when it sends requests to another system or runs a program, such as `url`, `remote`, `executable` and the functions AI*. INTO OUTFILE writes a file. KILL, BACKUP, SET and USE are writes, although the server runs them with readonly.

## Names, completion and highlighting

`src/names.ts` holds the name rules. Names compare with their case, and an unqualified name searches the current database, `default` without a search path. An alias counts before a column in every clause and in the subqueries, because prefer_column_name_to_alias is 0 by default. The aliases inside expressions, the names of `WITH expr AS name`, the aliases of ARRAY JOIN and the parameters of a lambda are defined names, and the names inside a WITH expression are resolved where its alias is used. A name with dots can be a column with a path, such as `n.a` of a nested column, `arr.size0` or a field of a tuple, so a name with three or more parts is not checked. A column that two tables of a join have is not proven ambiguous, because the server takes the left one for two tables. The arguments of a table function, the set of `x IN name`, the names of EXCEPT and APPLY after a star and the pipe syntax are not checked. A query without FROM reads `system.one`, and some functions, such as `now` and `currentDatabase`, need no brackets. The virtual columns of the engines and of the system tables count for every table.

`statementNames` says for each statement kind what the server checks: the queries, INSERT, DELETE, CREATE VIEW and CREATE TABLE AS SELECT, and outside a query the table of DROP, DETACH, TRUNCATE, OPTIMIZE, CHECK, DESCRIBE, RENAME, EXCHANGE, CREATE INDEX, DROP INDEX and ALTER TABLE, with the columns of the column actions of ALTER TABLE. The messages are the ones of the server without the scope that it appends. Known limits: a star of the description gives the MATERIALIZED and ALIAS columns, which the server leaves out, the output names of a qualified column in a subquery are not known, and a star of a join keeps the qualified names of the right tables on the server.

The completion reads the scope from the CST (`src/completion/scope.ts`) and offers the functions, the types, the engines, the formats, the settings, the codecs and the virtual columns of `src/completion/data.ts`, which `tools/completion-data.ts` writes from `tests/clickhouse/conformance/catalog.json`. The names keep their spelling in every keyword case. A combinator follows an aggregate function only after its whole name, as `sumIf` for `sum`. A name gets backquotes when it is not a plain word or when the parser reads it as something else, such as `from` or `distinct`. The words of SHOW, SYSTEM, BACKUP, RESTORE and access management are keywords for the highlighting and the keyword case, apart from the names among them (`src/highlight.ts`). The inline data of an INSERT has the highlight class `data`, and the completion offers nothing inside it.

The parser reads `JOIN t USING (a), u` as two items of USING, and the server as a comma join after USING. The tests avoid that form.
