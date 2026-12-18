# SingleStore

No rule of this dialect is checked against a SingleStore server. SingleStore has no public grammar, and its free Dev Image runs without an account, but the download of the image is the acceptance of a license for the organization of the person who downloads it. Nobody has accepted it for this work, so the rules come from the documentation alone, and the judge that will check them is written and ready (see [The judge](#the-judge)).

The SingleStore dialect is MySQL with the syntax that SingleStore adds. It imports the MySQL dialect: the grammar is the grammar of the MySQL dialect with change sets, and the code reuses the lexer, the token filter, the splitter and the checks of MySQL with its own tables and keywords. It has the parse only: no document, no AST and no format yet.

- `src/`: the dialect. `index.ts` is the entry point `open-grammar/singlestore` with `parse`, `tokenize` and `singlestoreDialect`.
- `grammar/`: the change sets in `changes/` and the grammar definition `index.ts`.
- `sources.md`: the pages of the SingleStore documentation that the rules come from.

The tests are in `tests/singlestore/`. `tests/singlestore/conformance/README.md` describes the data and the judge.

## The judge

`tests/singlestore/conformance/oracle.ts` asks a SingleStore server about each statement of `tests/singlestore/conformance/statements.json`, page by page, and writes the answers to a file. It reads the connection from the environment variables `SINGLESTORE_HOST`, `SINGLESTORE_PORT`, `SINGLESTORE_USER` and `SINGLESTORE_PASSWORD`, it never writes them to a file, and it starts no container and names no image.

Before somebody runs it, a person must decide whether to accept the SingleStore Free License Agreement of 2025-07-22, which the download of the Dev Image accepts for the organization of the person who downloads it, and which permits development and testing. The same person must decide whether clause 2.2(e), which forbids attempts to "derive the structure, sequence, or organization of source code or APIs", permits a comparison of the parser with the server, and whether the consent to telemetry that the use of the software gives is acceptable.

The method of the tool is not checked either. SingleStore does not support all server-side prepared statements (page "Unsupported MySQL Features"), so the tool first runs a self-test with statements that every version accepts and rejects. It then takes the first method that answers the self-test right: the prepare of the protocol, or a temporary procedure that holds the statement and that it never calls. A statement that neither method can decide is left undecided, so the tool never runs a statement of the cluster, such as REMOVE LEAF.

## The grammar

```
dialects/mysql/grammar/index.ts + dialects/singlestore/grammar/changes/*.ts  --npm run generate -- singlestore-->  dialects/singlestore/src/generated/tables.ts
```

`dialects/singlestore/grammar/index.ts` adds the change sets to the grammar of the MySQL dialect, as libSQL adds its change set to SQLite. `npm run generate -- singlestore` writes the tables and the keyword list `src/generated/keywords.ts`. The grammar has 0 conflicts. The choices of shift or reduce that precedence decides are in [Precedence](#precedence).

The change sets are split by topic:

- `keywords.ts`: the words that SingleStore adds to the keywords of MySQL. Each one stays a name and an alias without AS, and the name of a function, such as `VERSION()`. The page "List of Restricted Keywords" names words that need quotes, but it also names functions such as ABS, so it does not say which words are reserved, and no server can tell.
- `tables.ts`: CREATE TABLE with ROWSTORE, REFERENCE, TEMPORARY and GLOBAL TEMPORARY, SHARD KEY, SORT KEY, `KEY () USING CLUSTERED COLUMNSTORE`, COLUMN GROUP, FULLTEXT USING VERSION, VECTOR INDEX, MULTI VALUE INDEX, computed columns with PERSISTED, SPARSE, SERIES TIMESTAMP, `AUTO_INCREMENT AS SEQUENCE`, the index options and the AUTOSTATS table options, `LIKE ... WITH DEEP COPY`, ALTER TABLE with ONLINE, TIMEOUT, `CHANGE old new` and the commands of column groups and indexes, CREATE and DROP PROJECTION, the options of OPTIMIZE TABLE, CREATE and ALTER DATABASE, SCHEMA_BINDING of a view, the types GEOGRAPHY, GEOGRAPHYPOINT, BSON and `VECTOR(n, type)`, and DROP of pipelines, resource pools and links.
- `expressions.ts`: the operators `::`, `::$`, `::%`, `::?`, `:>`, `!:>`, `<*>` and `<->`, arrays `[1, 2]` and elements `a[i]`, `MATCH (TABLE t) AGAINST`, HIGHLIGHT, TO_QUERY, COLLECT and SCALAR, the hints `WITH (...)` after SELECT and `OPTION (...)` after a query, SAMPLE_RATIO, the targets of SELECT ... INTO, table functions and `TABLE(...)` in FROM, PIVOT, `NULLS FIRST` and `NULLS LAST`, `GROUP BY ALL` and `ORDER BY ALL`, `ON DUPLICATE KEY DELETE WHEN ... ELSE UPDATE` of INSERT, and LIMIT after DELETE of the tables of a join.
- `pipelines.ts`: CREATE and ALTER PIPELINE with their sources and formats, START, STOP, TEST, PROFILE and DETACH PIPELINE, and LOAD DATA with SKIP ... ERRORS, FORMAT JSON, AVRO, PARQUET, ICEBERG and CSV, and the parts after the columns.
- `programs.ts`: the procedural language: CREATE PROCEDURE and FUNCTION with `AS [DECLARE ...] BEGIN ... END`, OR REPLACE and TEMPORARY, RETURNS of a procedure, AUTHORIZE AS and DEFINER, table-valued functions, CREATE AGGREGATE, external functions and Wasm functions, the types QUERY, ARRAY, RECORD, `%ROWTYPE` and `%TYPE`, assignments with `=`, `:=` and `+=`, IF with ELSIF, LOOP, WHILE and FOR with labels, EXIT and CONTINUE with WHEN, RAISE, EXCEPTION WHEN, ECHO, EXECUTE IMMEDIATE, INSERT_ALL, CALL with `name => value`, anonymous blocks `DO ...`, and DROP of routines with `WITH ID` and FORCE.
- `administration.ts`: the statements of the cluster, BACKUP and RESTORE, ATTACH and DETACH DATABASE, milestones, replication, resource pools, links, groups and roles, the privileges of SingleStore, KILL and KILLALL, the plan cache, the forms of EXPLAIN, ANALYZE and SET AGGREGATOR, CLUSTER and LEAF, and the listings of SHOW.

Where the docs leave a choice, the rules decide as follows:

- The parts of LOAD DATA after the format stand in the order of the page LOAD DATA: the parts of CSV, the columns, then SET, WHERE and the rest, and the parts of each group in any order. The page CREATE PIPELINE puts NULL DEFINED BY last, and the rule takes it only among the parts of CSV.
- The changes of ALTER PIPELINE and the settings after `SET` stand in any order.
- A body of the procedural language and a body of MySQL both stay. `AS` before `DECLARE` or `BEGIN` starts the procedural language, and a body without `AS` is MySQL.

The token filter adds four tokens to the filter of MySQL: MINUS before a query is EXCEPT, the comma before `QUERY(` in COLLECT and SCALAR is `QUERY_FIELDS_COMMA`, DO before DECLARE or BEGIN at the start of a statement is `DO_BLOCK`, and REVERSE after `FOR name IN` is `REVERSE_RANGE`. Each needs more than one token of lookahead.

## Precedence

Each shift or reduce choice that precedence decides has its reason next to its level. The levels of `tablePrecedence` in `grammar/changes/tables.ts` and of `expressionPrecedence` in `grammar/changes/expressions.ts` come above the levels of MySQL:

- The docs give no precedence of the new operators. The vector operators `<*>` and `<->` bind tighter than every operator of MySQL, the casts `:>` and `!:>` tighter still, and the JSON keys and `[` tightest, so `a + b :> INT` casts `b`.
- RAISE, ELSIF and DO before `[` start an array, and are no names of a variable whose element is set, as in `raise[1] = 0`.
- REBALANCE and RESTORE after EXPLAIN start EXPLAIN REBALANCE and EXPLAIN RESTORE REDUNDANCY, and name no table (levels of RESTORE and REBALANCE below REDUNDANCY and PARTITIONS).
- EXTENDED after SHOW AGGREGATORS, SHOW AGGREGATES and SHOW PARTITIONS belongs to the listing, which can go on with FROM or ON, and is no filter.
- BEGIN after the variables of a DECLARE section starts the block, and is no name of one more variable (levels of BEGIN and DECLARE).
- COMPILE after KILL QUERY starts KILL QUERY COMPILE, and is no name of a column (levels of COMPILE and NUM).
- AS after AUTO_INCREMENT starts AS SEQUENCE (`AUTO_INCREMENT_ALONE` below AS). The checks of MySQL already reject AS after AUTO_INCREMENT, because AS of a generated column follows the type directly.

These levels give tokens of MySQL a precedence too, such as AS, BEGIN, NUM and PARTITIONS. Precedence decides only a choice that would else be a conflict, and the grammar of MySQL has none, so the tables of MySQL stay the same.

## The lexer and the splitter

The lexer is the lexer of MySQL with the keywords of `src/generated/keywords.ts` and the operators of SingleStore before those of MySQL, so that `::$` is no `:` and `:`. It reads the text as MySQL 5.7.32, the version that SingleStore reports by default (engine variable `compat_version`): `$` is a character of a name, and a version comment `/*!NNNNN ... */` holds SQL up to 50732. This is an inference. No page says which version comments SingleStore reads, and the page EXPLAIN shows SingleStore writing `/*!90623 OPTION(...)*/`, which suggests that the version of the engine decides. `..` is a token only where no name stands directly before it, so a FOR loop needs `1 .. n` and not `1..n`. `<-` of a mapping is `<` and `-`.

The splitter is the splitter of MySQL with the tables of SingleStore. A program also starts with `CREATE [OR REPLACE] [TEMPORARY] PROCEDURE`, FUNCTION or AGGREGATE, and with DO before DECLARE or BEGIN. After a syntax error in a body, a `;` of a DECLARE section before BEGIN does not end the statement.

## The checks

The grammar checks of MySQL decide what MySQL servers accept. No server confirms a check for SingleStore, so the dialect keeps less of them:

- Only the syntax errors of a check stay. The other errors of the checks of MySQL are the errors of the MySQL servers after the parse, such as a length above the limit of a type or the number of arguments of a function, and SingleStore has its own limits and functions.
- A check gives no error for a node that holds a token or a rule of SingleStore outside of the values below it, so `::` in a value leaves the checks of its statement on, and a hint `WITH (...)` after SELECT turns off the check of the words after SELECT. A new keyword that is a name, such as a table `test`, does not count.
- The checks of MySQL program bodies give none inside a body of the procedural language, whose variables they do not know.
- `src/checks/index.ts` lists the rules of SingleStore that hold only tokens of MySQL, and the statements of MySQL that SingleStore extends with words of MySQL, such as FORCE after DROP TABLE.

Two checks of SingleStore reject what the rules take for more than SingleStore needs: empty key parts `()` for other keys than SHARD KEY, SORT KEY and `KEY () USING CLUSTERED COLUMNSTORE`, in CREATE INDEX and after REFERENCES, and the options of OPTIMIZE TABLE and ANALYZE TABLE after the other maintenance statements.

On the 14,900 statements of the MySQL corpus without a sql_mode and without a client delimiter, the dialect accepts and rejects what the MySQL dialect does without its errors of the servers, apart from 26 statements of the syntax of SingleStore that MySQL rejects. `tests/singlestore/conformance/differences.json` lists them with their reasons.

## The parts of MySQL that stay

Without a server, no syntax of MySQL is removed. These parts are not supported by SingleStore, or the docs do not name them, and they still parse:

- From the page "Unsupported MySQL Features": triggers, foreign keys, server-side prepared statements (PREPARE, EXECUTE and DEALLOCATE), `LIKE ... ESCAPE`, the geospatial types and functions of MySQL, and `get_lock()`. With `warn_level` at its default, SingleStore takes some of these and ignores them, so a server could reject them only with `warn_level` set to errors.
- The body language of MySQL: BEGIN ... END without AS, DECLARE inside a block, ELSEIF, REPEAT, CASE as a statement, handlers, cursors, SIGNAL, RESIGNAL and GET DIAGNOSTICS.
- The statements of MySQL that the SQL Commands List of SingleStore does not name: events, libraries, tablespaces, log file groups, servers, spatial reference systems, resource groups, replication of MySQL (CHANGE REPLICATION SOURCE, START REPLICA), XA, HANDLER, CLONE, plugins and components, IMPORT TABLE, LOAD XML, the key caches, SHUTDOWN, RESTART and ALTER INSTANCE.
- The options of MySQL in CREATE TABLE and other data definition, such as ENGINE and the partitions, and the sql_mode flags of MySQL, which SingleStore does not take as options of the parse.

## What the rules do not cover

- `VECTOR(n, type)` is a column type only. A parameter takes `VECTOR(n)`, because the arguments of a parameter type are numbers and strings in MySQL, and a name there would change the CST that the check of MySQL reads.
- The remote tables `link::db.table`, `CREATE TABLE ... AS INFER PIPELINE`, `CREATE ROLE ... WITH`, and the statements of the pages without a syntax block (REPAIR DATABASE, REOPTIMIZE MARK, `_SYNC_PLANS`, SHOW DISTRIBUTED_PLANCACHE STATUS, and the deprecated SHOW LOAD ERRORS and SHOW LOAD WARNINGS).
- The statements of `tests/singlestore/conformance/statements.json` cover each page with one or a few statements of our own, and not each alternative of a syntax block.
- A JSON key after `::` that is a reserved word needs backticks, as a column does.
- Workspaces of SingleStore Helios have no statements in the docs. The forms of ATTACH DATABASE of Helios (`AS`, `STORAGEID`, `COMPUTEID` and `READ ONLY`) are covered.
- EXPLAIN takes one word of SingleStore, such as JSON or EXTENDED, before the statement, as the page gives it.

## A new version of the docs

1. Read the pages of `sources.md` again, and the SQL Commands List for new statements.
2. Change the rules of `grammar/changes/`, add each new page to `sources.md` and statements of your own for it to `tests/singlestore/conformance/statements.json`.
3. Run `npm run generate -- singlestore` and `npm test`.
