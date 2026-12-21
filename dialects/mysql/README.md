# MySQL

The MySQL dialect parses the SQL that any of the MySQL servers 8.0.46, 8.4.13 and 9.7.4 accepts. The MySQL server is GPL-2.0, so the rules, the lexer and the checks are our own, written from the reference manual and the answers of real servers. `dialects/mysql/sources.md` names the pages of the manual and the data that come from the servers.

- `src/`: the dialect.
- `grammar/`: the rules in files by topic, their grammar `mysql.ts` and the grammar definition `index.ts`.
- `tools/`: the program that writes the names of the completion from the servers (`completion-data.ts`) and the check of the statement summary on a server (`summary.ts`). `node tests/kit/ast-audit.ts mysql` runs the audit of the AST builders.

The MariaDB dialect (`dialects/mariadb/`) is a change set on these rules and uses the lexer, the splitter, the token filter and the checks of this directory with its own words and tables. The tests are in `tests/mysql/`. `tests/mysql/conformance/` compares the parser with the servers, and its README describes the data and the method.

## The grammar

```
dialects/mysql/grammar/*.ts  --'  dialects/mysql/grammar/mysql.ts  --npm run generate -- mysql-->  dialects/mysql/src/generated/tables.ts
```

The MySQL server is GPL-2.0, so nothing is imported. We write the rules from the syntax of the MySQL reference manual, and the answers of real servers decide each case. `dialects/mysql/sources.md` names the pages and the data that come from the servers. The rule format is the format of `docs/dialects.md`, without an import: nobody overwrites these files, and a new server version is a change by hand.

The rules are split into files by topic, so that two people can add statements at the same time:

- `tokens.ts`: the tokens of the lexer that are no keywords, and the names of the functions that are keywords only before `(`.
- `keywords.ts`: one token for each word of `INFORMATION_SCHEMA.KEYWORDS` (`tests/mysql/conformance/keywords.json`), and the rules of the keywords that can be names. `tests/mysql/parse.test.ts` checks them against the list.
- `names.ts`: identifiers, qualified names and aliases.
- `expressions.ts`: the rule `expression` with the precedence levels, literals and variables.
- `functions.ts`: function calls, the functions with keywords between their arguments, aggregates, windows and the types of CAST.
- `queries.ts`: `select_no_parens`, `select_clause` and `simple_select`, FROM and joins, and the parts after a query.
- `writes.ts`: INSERT, REPLACE, UPDATE and DELETE.
- `statements.ts`: the start rule and the rule `statement`.
- `accounts.ts`: `account_name` and `definer_clause`.
- `definitions.ts`: databases, views, tablespaces, log file groups, servers, spatial reference systems, resource groups, DROP, RENAME and TRUNCATE, and the option rule of data definition.
- `types.ts`: the data types of a column.
- `tables.ts`: CREATE TABLE, ALTER TABLE, CREATE INDEX, columns, constraints and partitions.
- `programs.ts`: CREATE, ALTER and DROP of procedures, functions, loadable functions, triggers, events and libraries, the body language, SIGNAL, RESIGNAL and GET DIAGNOSTICS, and `parameter_type`, the data types of parameters, return values and local variables.
- `security.ts`: users, roles, GRANT, REVOKE, SET ROLE, SET DEFAULT ROLE and masking policies.
- `sessions.ts`: transactions, savepoints, LOCK and UNLOCK, XA, PREPARE, EXECUTE and DEALLOCATE, SET, CALL, DO, HANDLER, LOAD DATA and LOAD XML, IMPORT TABLE, USE, HELP, BINLOG and CLONE.
- `administration.ts`: SHOW, EXPLAIN and DESCRIBE, replication, FLUSH, RESET, PURGE, KILL, the key caches, SHUTDOWN, RESTART, the table maintenance statements, plugins, components and ALTER INSTANCE.

`dialects/mysql/grammar/mysql.ts` lists the files. The tokens and rules are numbered by the place of their file in that list and then by line, so the path of a file does not change a number. The list follows the order of the file names. A file of another topic adds its statements with `continueRule(statement, () => choice(...))` and adds itself to that list, so it does not edit `statements.ts`.

A program body refers to `statement`, so every statement kind is a statement of a body too, and the grammar checks reject the kinds that a body cannot hold. BEGIN as the start of a transaction is no `statement`, because in a body BEGIN starts a block. It is an alternative of the start rule `statement_or_empty`.

Some statement families share one general rule and a grammar check that reads data from the manual: the options `name = value` of the replication statements (`option_setting`), the listings of SHOW (`show_listing` with `show_modifier_list`, `show_source` and `show_filter`), the table maintenance statements (`maintenance_statement`), the privileges and roles of GRANT and REVOKE (`grant_item`), the parts of the authentication of an account (`authentication_part`) and the data types of a program (`parameter_type`).

The structure follows the Postgres rules:

- One rule `expression` holds every operator, and the precedence levels decide the grouping, as `a_expr` does. Two restricted rules are needed. `bounded_expression` is the lower bound of BETWEEN, where an AND, a comparison or IS would be ambiguous with the AND of BETWEEN, as `b_expr` is in Postgres. `operand` is a value with its prefix operators and COLLATE, as `c_expr` is: the pattern of LIKE is an operand, because the servers reject `a LIKE b + 1`.
- A query is `select_no_parens` or `select_with_parens`. A query in parentheses inside parentheses is a query and not a parenthesized expression, by the precedence of `)`, as in Postgres. The parts after a query (ORDER BY, LIMIT, INTO and the locking clauses) are one list, and a grammar check decides their order.
- One rule `modifier_list` holds the words after SELECT, INSERT, REPLACE, UPDATE and DELETE, and a grammar check decides which words each statement takes, in which order. QUICK of DELETE has its own place, because some versions do not reserve it.
- A call is `function_name ( arguments )`, where the name is an identifier, a keyword that a supported version does not know, or a keyword of `callable_keyword`. The forms with FROM, FOR, USING, BOTH, LEADING and TRAILING are forms of the arguments. The grammar checks count the arguments from the data of `dialects/mysql/src/checks/functions.ts` and decide which function takes which form. Only the functions with a syntax of their own have rules: CAST, CONVERT, EXTRACT, POSITION, TIMESTAMPADD, TIMESTAMPDIFF, GET_FORMAT, JSON_VALUE, MATCH, GROUP_CONCAT, NTH_VALUE, JSON_TABLE and the `JSON_DUALITY_OBJECT` of a JSON duality view, whose name is no keyword, so a grammar check rejects another name.

The rules of data definition follow the same idea:

- One rule `definition_option` holds the options of tables, partitions, databases, tablespaces, log file groups and indexes as `name [=] value`. A grammar check holds for each statement the names that it takes and the kinds of value that each name takes, from the answers of the servers to each name with each kind of value. An option that a statement does not take is a syntax error at its name. Table options can follow each other with or without a comma.
- One rule `drop_object_statement` holds DROP of tables, views, databases, tablespaces, log file groups and resource groups. A grammar check decides which kind takes a list, IF EXISTS, a name with a database and which options. DROP INDEX, DROP SERVER and DROP SPATIAL REFERENCE SYSTEM have rules of their own, because their targets differ.
- One rule `view_modifier_list` holds the words before VIEW: OR REPLACE, ALGORITHM, MATERIALIZED, DEFINER and SQL SECURITY. A grammar check decides their order, which is fixed.
- The attributes of a column are one list. A grammar check decides that a generated column has AS directly after its type and collation, that VIRTUAL and STORED follow AS, that [NOT] ENFORCED follows CHECK, that only the actions of a foreign key and CHECK follow REFERENCES, and the errors of the servers, such as a default of the wrong kind.
- The commands of ALTER TABLE keep apart a list that ends with a table option from one that ends with another command, because an option without a comma after a column would be ambiguous with an attribute of the column. A partition operation, DISCARD or IMPORT TABLESPACE and SECONDARY_LOAD stand alone, after ALGORITHM, LOCK and WITH or WITHOUT VALIDATION at most. PARTITION BY and REMOVE PARTITIONING end the commands without a comma, and ORDER BY ends them because the servers read a comma after it as a part of its list.
- ADDDATE, SESSION_USER, SUBDATE, SYSTEM_USER and ST_COLLECT are tokens only directly before `(`, and the servers take them as names there, so `identifier` takes them too, as in `CREATE TABLE subdate(a INT)`.

## Keywords and names

A keyword is reserved when every supported version reserves it. A word that some version does not reserve is a name, because the parser accepts what any supported version accepts. The rule `non_reserved_keyword` holds these words, and `identifier` is `IDENT` or one of them. The servers decided where a keyword can stand: each non-reserved keyword was asked as a column, an alias with and without AS, a table, a qualifier and a function. The answers gave these exceptions:

- SQL_BUFFER_RESULT and SQL_NO_CACHE are no names, because after SELECT they would be ambiguous with the options of SELECT.
- An alias without AS (`alias_keyword`) cannot be MEMBER or SOUNDS, which continue an expression, or QUALIFY or TABLESAMPLE.
- A function without a syntax of its own has the name `IDENT`, a keyword that a supported version does not know (`new_keyword`), or a keyword of `callable_keyword`.
- ROLLUP cannot name a common table expression. A grammar check reports a syntax error at WITH, as the servers do.

Some forms of different versions cannot be combined. 8.4 and 9.7 reserve QUALIFY and TABLESAMPLE and 8.0 does not, so `FROM t qualify` with qualify as an alias is a syntax error, and `FROM t QUALIFY expr` is a clause. 9.7 reserves EXTERNAL and LIBRARY, and 8.0 reserves MASTER_BIND and MASTER_SSL_VERIFY_SERVER_CERT. The parser takes all four as names.

## The lexer and the options

`parse` and `tokenize` take `{ sqlMode, version }`. The flags of sql_mode that change the parse are ANSI_QUOTES, NO_BACKSLASH_ESCAPES, PIPES_AS_CONCAT, HIGH_NOT_PRECEDENCE, IGNORE_SPACE and the combination ANSI. They choose token kinds in the lexer, so one set of tables serves every mode:

- `||` is OR_OPERATOR, or CONCAT_OPERATOR with PIPES_AS_CONCAT.
- With HIGH_NOT_PRECEDENCE, NOT is NOT_HIGH_PRECEDENCE. As a prefix it binds like `!`, and the rules with NOT IN, NOT LIKE, IS NOT and the others take it through `not_keyword`. A rule that holds NOT, for example NOT NULL, must use `not_keyword` too.
- The functions of the manual page "Function Name Parsing and Resolution", such as COUNT, are keywords only directly before `(`, and everywhere with IGNORE_SPACE.
- The version (default 9.7.4) decides which version comments `/*!NNNNN ... */` hold SQL. 8.4 and later read six digits before white space. With fewer than five digits, the digits are SQL.
- A word directly after a dot, or before a dot and a name, is a name, also a reserved word.
- From 8.4 on, `$$ ... $$` and `$tag$ ... $tag$` are the token DOLLAR_QUOTED_STRING, the body of a JavaScript program. The tag is made of name characters and compares with its case. In 8.0, `$` is a character of a name.
- An optimizer hint `/*+ ... */` directly after SELECT, INSERT, REPLACE, UPDATE or DELETE is the token HINT, which the CST keeps. The grammar does not read its content, because the servers only warn about a bad hint.
- `?` is the token PARAM_MARKER, a parameter of a prepared statement. It can stand where an expression, a count of LIMIT or a frame offset can stand.

The token filter makes INTERVAL before parentheses with a comma the token INTERVAL_FUNCTION, because one token of lookahead cannot tell the function `INTERVAL(n, n1, ...)` from the value `INTERVAL (expr) unit`. It makes the name COUNT before a number the token COUNT, the count of files of a bulk load.

## The splitter

A statement ends at `;`. A line `DELIMITER text` of the mysql client sets another delimiter, which then ends a statement anywhere outside a string or a comment. The lexer keeps the line as a `line_comment` token. A program body of CREATE PROCEDURE, FUNCTION, TRIGGER or EVENT and of ALTER EVENT holds `;` between its statements. The splitter finds the kind of the program after an optional DEFINER clause, and then runs the tables of the grammar over the tokens of the program: the first `;` that the grammar cannot take ends it, as on the servers. So IF, REPEAT and CASE as functions and BEGIN and END as names, as in `DECLARE begin INT`, need no rule of their own. When a token of the body has no action, the splitter uses rules of the tokens for the rest of that statement, so that a body with a syntax error still ends where its END is: inside BEGIN ... END, IF ... END IF, CASE ... END, LOOP, WHILE and REPEAT, a `;` does not end the statement. IF and REPEAT open a block only where a statement can start, and END ends a block after `;`, directly after BEGIN, before IF, LOOP, WHILE, REPEAT or CASE, and inside a CASE expression. The servers reject a `;` that would end a statement inside a version comment that they read, such as `SELECT 1 /*!80000 ; SELECT 2 */`, so that `;` stays in the statement, which then has a syntax error. The comments after the last statement are an empty statement when they hold a version comment that the lexer skips, because a later server reads it as SQL. The splitter gets the source with the tokens, and it reads the comment texts there: the lexer gives the start of a version comment that it reads, such as `/*!80000`, and its end `*/` as tokens of their own, and a skipped version comment as one token.

## Conflicts and precedence

The table builder reports no conflict. Each shift/reduce choice is a precedence level with its reason next to it:

- The operators, in `expressionPrecedence` of `expressions.ts`, from the manual page "Operator Precedence" and the views of `structure.json`. The views show that BETWEEN, IN, LIKE, REGEXP and MEMBER OF bind tighter than the comparisons, although the page lists BETWEEN below them. The upper bound of BETWEEN can be another BETWEEN.
- NOT before IN, BETWEEN, LIKE, REGEXP, RLIKE and MEMBER binds like IN, and as a prefix it binds weaker. The token filter gives NOT_PREDICATE there, as Postgres gives NOT_LA.
- `)` binds tighter than a query in parentheses as an operand, so that `((SELECT 1))` is a query.
- A string after a string is one string, and DATE, TIME and TIMESTAMP before a string start a literal (`STRING_END`).
- ESCAPE after LIKE and its pattern is the escape clause, and elsewhere it can be an alias.
- ON and USING belong to the nearest join, and a join after an inner join without a condition joins on its right side, as `a JOIN b LEFT JOIN c ON x ON y` needs (`queryPrecedence` of `queries.ts`). So `a JOIN b JOIN c ON x` groups as `a JOIN (b JOIN c ON x)` in the CST. The AST groups it as the servers do, as `(a JOIN b) JOIN c ON x` (see `docs/ast-design.md`).
- INTO after the select list belongs to the query block (`QUERY_BLOCK_END`).
- QUICK after DELETE is the option (`QUICK_OMITTED`).
- `UNIQUE KEY` in a column is one attribute and not UNIQUE and the attribute KEY (`UNIQUE_WITHOUT_KEY` of `tables.ts`).
- `(` after a partition clause starts the definitions of the partitions and not a query in parentheses, as the servers read it (`PARTITION_DEFINITIONS_OMITTED`).

The token filter gives WITH_CHECK_OPTION for WITH before CHECK, CASCADED or LOCAL that does not name a common table expression, because after the query of a view, WITH can also start WITH ROLLUP.

- The end of a data type binds weaker than its parentheses and its attributes (`TYPE_END` in `programs.ts`), so that a body after the type of a function cannot start there with `(` or with a label named like an attribute.
- PASSWORD binds weaker than `=`, so that `SET PASSWORD = 'text'` sets a password (`sessions.ts`). CONNECTION and QUERY bind weaker than `-` and `+`, so that KILL CONNECTION and KILL QUERY take the keyword (`administration.ts`). PROXY binds weaker than ON, so that GRANT PROXY ON names an account (`security.ts`).

Where END, a characteristic or a word of an option could also be a name, the rules have no empty alternative before it, so the parser needs no reduction there and no precedence: a block, IF and CASE end in their own branches, and a routine, a trigger and START REPLICA list their parts with and without the optional ones.

## Errors

A syntax error has the message `syntax error near "token"`, or `syntax error at the end of the statement`, and the code 42000, the SQLSTATE of error 1064. The servers quote the rest of the statement instead. Some grammar checks report a syntax error at the token where the servers stop: a wrong number of arguments of a function whose name is a keyword, a form of the arguments or a modifier that a statement does not take, an offset after LIMIT of UPDATE and DELETE, and a wrong order of the parts after a query. The other grammar checks of `dialects/mysql/src/checks/queries.ts` report the errors that the servers raise while they parse when the text alone decides them, with the message of the server and its SQLSTATE: the number of arguments of a native function (1582, 1583), a rejected internal function (3566), ALL with DISTINCT (1221), a derived table without an alias (1248), a local variable at the top level (1327), a bad date or time literal (1525), a bad UTF-8 string after an introducer (1300), a column name above U+FFFF (3854), the precision of CAST (1425, 1426, 1427), LIMIT in an IN, ALL, ANY or SOME subquery (1235), ABSENT ON NULL (1235), INTO in a subquery or twice (3953, 3954), SQL_CALC_FOUND_ROWS outside the first query (1234), a repeated table name (1066) and an unknown table of a DELETE of several tables (1109). Errors that depend on the server, such as an unknown system variable (1193), are no checks.

The checks of data definition report the syntax errors of the servers at their node, for example an option that a statement does not take, a value of the wrong kind, or a wrong number of partitions. The servers raise their other errors of data definition after the whole statement parses, so these errors come from one pass over a statement when nothing but the terminator follows it: a default of the wrong kind (1067, 1101), ON UPDATE for a column that is not TIMESTAMP or DATETIME (1294), the attributes of a generated column, SRID and the order of a full-text index (1221), a collation of another character set (1253), two different character sets (1302), an unknown character set (1115), a bad size (1531), invalid JSON in ENGINE_ATTRIBUTE (3980), an unknown ALGORITHM or LOCK (1800, 1801), the values of partitions (1054, 1480, 1492, 1504, 1564, 1653, 1657), a key part of length 0 (1391), the precision and length of a type (1426, 1074, 1818), a stored function in a default (3770), the attributes of a spatial reference system (1690, 3708, 3709, 3710, 3714), INTO and variables in a view (1350, 1351), the forms that a JSON duality view does not take (6448, 6477, 6484) and an external table without its engine (6513). The checks are in four files by topic: `dialects/mysql/src/checks/options.ts` for the options, the character sets and the collations, `tables.ts` for tables, columns, indexes and partitions, `views.ts` for views, and `objects.ts` for DROP, databases, tablespaces, servers and spatial reference systems. `definitions.ts` makes the pass over a whole statement. All check files take the SQLSTATE of an error from the one table of `dialects/mysql/src/checks/helpers.ts`.

`dialects/mysql/src/checks/programs.ts` reports the errors of program bodies. It reads the parameters, the declarations of the open blocks and the labels from the parser stack, as the servers know them at that time: undeclared variables in LIMIT, INTO, FETCH and GET DIAGNOSTICS (1327), labels (1308, 1309, 1310), declarations (1330 to 1333, 1337, 1338), conditions, cursors and handlers (1319, 1324, 1407, 1413, 1525), RETURN (1313, 1320), the statements that a body or a function or trigger cannot hold (1303, 1314, 1336, 1357, 1415, 1422, 1445, 1576), the rows of a trigger (1363), the duplicate items of SIGNAL (1641), the length of a program name (1059) and the data types of a program (1063, 1074, 1291, 1425, 1426, 1427, 1439, 1818). `dialects/mysql/src/checks/statements.ts` reports the errors of the other statements: EXPLAIN formats (1791, 6006, 6007), account names (1105, 1470), REQUIRE (1225), factors (1525), character sets (1115) and START REPLICA UNTIL (1277), and the syntax errors of the general rules above at the token where the servers stop. The checks of both files on one rule both run.

`tests/mysql/conformance/run.test.ts` compares the parser with the servers on the statements of `tests/mysql/conformance/`, and checks the grouping of the operators against `structure.json`. The README there describes the comparison.
