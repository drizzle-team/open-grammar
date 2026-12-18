# SQL Server

The SQL Server dialect parses the T-SQL that SQL Server 2016 to 2025 and Azure SQL accept. It has no option for the version: it takes the union of the versions. The older parsers of ScriptDOM accept 4 texts of the stored corpus that the parser of SQL Server 2025 rejects, and the server rejects all 4, because JSON_OBJECT and the AI functions became keywords. The parser of the next version accepts some more options. The grammar is our own. Its references are the Microsoft docs of T-SQL and the grammar `TSql180.g` of Microsoft ScriptDOM at the commit `3ea69b6` (MIT), and the judges of `tests/mssql/conformance` decide each case: the server decides the syntax of SQL Server, ScriptDOM the syntax of Azure SQL, and an error that depends on names or on the state of the server is no syntax error. `NOTICE` at the root of the repository holds the notice of ScriptDOM.

- `src/`: the dialect. The entry point `./mssql` gives `parse` and `tokenize`. The dialect has no AST, no document and no editor support yet.
- `grammar/`: the rules in files by topic, their grammar `mssql.ts` and the grammar definition `index.ts`.

The tests are in `tests/mssql/`. `tests/mssql/conformance/` compares the parser with the judges, and its README describes the judges and the data.

## Sources

| Source | License | What the dialect takes from it |
| --- | --- | --- |
| `SqlScriptDom/Parser/TSql/TSql180.g` of [microsoft/SqlScriptDOM](https://github.com/microsoft/SqlScriptDOM) at `3ea69b6` | MIT | the lexer rules, which `src/lexer.ts` ports, and the forms of the statements, which the rules follow where the docs give no syntax |
| The pages of T-SQL of the Microsoft docs, such as "Operator precedence" and "GO" | CC BY 4.0 | the syntax of the statements, the precedence levels, GO with a count |

`upstreamFiles` of `src/lexer.ts` records the SHA-256 hash of `TSql180.g`, after `normalizeSource` in `generator/upstream-hash.ts`. The reserved words are the 169 keyword tokens of `TSqlTokenTypes.g` and the 10 words that the docs reserve and both judges reject as names (`tests/mssql/conformance/keywords.json`).

## A new version

1. Set the versions in `tests/mssql/conformance/servers.ts` and run the tools of `tests/mssql/conformance/README.md`.
2. Compare `TSql180.g`, or the grammar of the newer parser, with the hash in `src/lexer.ts`, and review the lexer against the lexer rules of the file.
3. Run `node tests/mssql/conformance/compare.ts`, which compares the parser with ScriptDOM on the full set, and read the changes of the grammar of ScriptDOM for each new difference.

## The grammar

```
dialects/mssql/grammar/*.ts  --'  dialects/mssql/grammar/mssql.ts  --npm run generate -- mssql-->  dialects/mssql/src/generated/tables.ts
```

The rules are split into files by topic: `tokens.ts` (the tokens of the lexer and of the token filter), `keywords.ts`, `names.ts`, `types.ts`, `expressions.ts` (the rule `expression` of scalar values and the rule `condition` of search conditions, with the precedence levels), `queries.ts` (SELECT, the set operations, FROM with joins, APPLY, PIVOT and table hints, and the CTEs, in the rule names of the queries of Postgres), `writes.ts` (INSERT, UPDATE, DELETE, MERGE and the bulk statements), `programs.ts` (control of flow, variables, EXECUTE, cursors, transactions, and the procedures, functions, triggers and views), `tables.ts` (tables, columns, constraints, indexes, statistics and types), `definitions.ts` (DROP, and CREATE and ALTER of the other objects), `security.ts` (GRANT, DENY, REVOKE, keys, Service Broker), `options.ts` (the option lists in brackets and the phrases) and `statements.ts` (the statement kinds and the start rule). The tables have 0 conflicts.

### Statements without a semicolon

Inside a batch, `;` is optional, and a statement ends where the next token cannot continue it. The start rule is one statement, and the splitter in `src/split.ts` runs the token filter over the whole batch and the tables as a recognizer: it shifts each token that the statement can take, and a statement ends before a token that the statement cannot take when the statement is complete there. So the statements of the splitter are the statements of the grammar, and the parse of a statement alone reads the same tokens as in its batch. A document can therefore parse each statement alone after an edit. The splitter runs over the whole text at each edit, as the splitters of the other dialects do, and the parse of the statements that did not change is kept.

A block (BEGIN ... END, BEGIN TRY ... END CATCH, BEGIN ATOMIC), IF ... ELSE and WHILE are one statement each, and their statements are a list without separators. A procedure and a trigger take the rest of the batch as their body. Where a statement could end or continue, it continues, as the rules of ScriptDOM read greedily: `STATEMENT_END` of `statements.ts` is the weakest precedence level, and an alternative that ends a statement early binds like it. So `RETURN (SELECT 1)` returns the value of the query, and `;` after the branch of an IF belongs to the branch, so that ELSE can follow it.

GO at the start of a line ends a batch. It is a command of the client, and the server never sees it, but the parse keeps it as a statement of its own, `go_command`, with its count, for the editor. A statement after a syntax error runs to the next `;` or to the next word that starts a statement.

### The rules of a batch

`src/checks/batches.ts` gives the rules of the server that one statement does not show, with the numbers of the errors of the server: a `;` before THROW and the other statements that start with a word that is no reserved word (102), a `;` before CTEs after a statement other than DECLARE and a label (319), a `;` after MERGE (10713), DROP FULLTEXT STOPLIST (10736) and the statements of a search property list (10740), a module such as CREATE PROCEDURE or CREATE VIEW as the first statement of its batch (111), no statement after CREATE VIEW, CREATE FUNCTION, CREATE SCHEMA, CREATE RULE and CREATE DEFAULT in their batch, and a procedure call without EXECUTE only as the first statement. A grammar check applies them to the statement lists of a block and of a module, and `parse` to the statements of the text.

### Keywords and names

The lexer reserves the 179 reserved words. Every other word that the grammar branches on is an unreserved keyword, which falls back to IDENT where the parser cannot shift it, so `SELECT type, role FROM sequence` parses. An unreserved word that starts a statement, such as THROW, is an alias after a statement that ends with a value: `SELECT 1 THROW` selects 1 with the alias THROW, as both judges read it.

### QUOTED_IDENTIFIER

Text in double quotes is a name while QUOTED_IDENTIFIER is on, and a string while it is off. The option `quotedIdentifier` of `parse` and `tokenize` gives the setting at the start of the text, on by default. The lexer follows `SET ... QUOTED_IDENTIFIER ON|OFF` in the text, as both judges apply it when they parse it: from the token after ON or OFF, also in a branch that never runs, and across GO, as the server keeps the setting for the session. `""` is an empty string. The lexer decides it and not the token filter, because the filter sees one statement and the setting crosses statements.

### The token filter

`src/token-filter.ts` gives the tokens that one token of lookahead cannot decide:

- WITH before a name, its columns and `AS (`, or before XMLNAMESPACES, becomes WITH_CTE. Every other WITH stays itself, so WITH after a table or a query is no start of a statement.
- `(` before SELECT becomes QUERY_PARENTHESIS, which tells a query in brackets from a list in brackets, as in `INSERT t (a) SELECT` and `INSERT t (SELECT ...)`.
- `(` after a name and before an old table hint, such as `t (NOLOCK)`, becomes HINT_PARENTHESIS, or HINT_PARENTHESIS_BEFORE_ALIAS when an alias follows the hints.
- AT TIME ZONE, NEXT VALUE FOR, WITHIN GROUP, IGNORE NULLS, RESPECT NULLS, NULL ON NULL, ABSENT ON NULL, FOR SYSTEM_TIME, FOR PATH, WITH CHECK OPTION, IF EXISTS before a name, END CONVERSATION, START UPDATE and MERGE RANGE become one token each, because their first word alone can be a name or start another construct.
- DROP before a word that names no kind of object becomes DROP_CLAUSE, a clause of an ALTER such as `ALTER ROLE r DROP MEMBER u`, and ALTER before COLUMN, FILTER or BLOCK becomes ALTER_CLAUSE. SET before `(` becomes SET_OPTIONS, and AFTER or BEFORE before INSERT, UPDATE or DELETE outside of a trigger becomes DML_EVENT.

### Precedence

`expressionPrecedence` of `expressions.ts` follows the page "Operator precedence" and the server: OR, AND, NOT, AT TIME ZONE, then `+`, `-`, `&`, `|`, `^`, `<<`, `>>` and `||` on one level, `*`, `/` and `%`, and the prefix operators. The server puts `<<` and `>>` on the level of `+`, and ScriptDOM on the level of `*`; the server decides. COLLATE binds to the operand before it. A comparison is no value: `expression` holds the scalar operators and `condition` the predicates, so `SELECT a = 1` gives the alias `a`.

### General rules with checks from data

- DROP takes every kind of object in one rule, `drop_object_kind`, with its names and the clauses of some kinds.
- The objects without rules of their own, such as logins, keys, endpoints, audits, event sessions, external data sources and availability groups, and BACKUP, RESTORE, KILL and the options of ALTER DATABASE, take a phrase (`options.ts`): the words, values and brackets of their clauses. A phrase takes no word that starts a statement, so the next statement ends it.
- The options in brackets, such as `WITH (FILLFACTOR = 80)`, the hints of OPTION and the arguments of OPENROWSET are one rule, `option_list`, which takes any word inside the brackets.

`src/checks/statements.ts` reads names from data: the table hints, the query hints and the SET options of `tests/mssql/conformance/catalog.json` (the pages of the docs and the enums of ScriptDOM), and the options of an index and of a key constraint of `IndexOptionHelper.cs` of ScriptDOM. It also rejects ORDER BY in a view, a derived table, a subquery and a CTE without TOP, OFFSET or FOR XML (1033), and OUTPUT after a constant in EXECUTE (179). The other options of the phrases and of the option lists have no check yet, so the parser accepts an unknown option there. `tests/mssql/conformance/differences.json` lists the texts of the stored corpus where this differs from the judges.

## Differences from the judges

`tests/mssql/conformance/compare.ts` compares the parser with the deciding judge, and `tests/mssql/conformance/differences.json` gives the reason of each difference of the stored corpus. The largest groups are the unknown options that the phrases and the option lists take, the checks of values and of options that ScriptDOM makes and the server makes later or never, the rules of a batch where the server needs a `;` and ScriptDOM does not, and the statements whose range in ScriptDOM leaves out their last tokens.
