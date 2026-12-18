# Completion

An editor asks a `SqlDocument` for the completion (see [api.md](api.md)):

```ts
const document = createDocument(source, { schema });
document.suggest(offset); // SuggestionList
```

The result depends only on whether the document has a schema description. `setSchema` sets, replaces or removes it. Without a schema, the completion uses what the text shows. With a schema, it uses the schema and what the text shows.

## What the completion uses

1. The grammar at the cursor: the keywords and the kinds of name (`syntaxAt`).
2. The statement at the cursor: its aliases, CTEs, relations in scope, and the columns that the statement itself fixes, such as a column alias list or the output names of a CTE (`scopeAt`, see [The relations in scope](#the-relations-in-scope)).
3. All statements of the text: the relations with their columns, the functions, the types and the schemas (`knowledge`, and `knowledgeAt` without the word at the cursor).
4. The schema description, if it is given.

The word at the cursor is never read as a fact, so the word being typed does not suggest itself. Inside a string or a comment, the list is empty. The end of a line comment, of an unclosed block comment and of an unclosed string is inside them.

## The relations in scope

`scopeAt(offset).relations` holds the relations that a name at the cursor can see, with the rule of Postgres. The query at the cursor comes first, then each enclosing query. Inside one query, the relations are in source order.

- WHERE, the select list, GROUP BY, HAVING and ORDER BY see all FROM items of their query.
- ON and USING see only the two sides of their own join, also when the join is nested or in parentheses. In `from x, a join b on |`, ON does not see `x`, and in `a join b on | join c on true`, it does not see `c`.
- A subquery in FROM sees the items to its left only with LATERAL. A function in FROM always sees them, because it is lateral without the keyword. The right side of a RIGHT or FULL join does not see the left side.
- The name and the alias of a FROM item, as in `from users u join |`, get the items to their left. Postgres resolves no column there, but a consumer can relate a new table to the tables before it.
- A FROM item of UPDATE or DELETE, and the source of MERGE, does not see the target.
- A query inside an ON condition sees its own FROM items, and then what that ON sees.
- A statement that the person is still typing follows the same rule, as far as its parse shows the joins.

Each relation has `start` and `end`: the range of the whole FROM item, such as `users u` or `lateral (select ...) s`, of the target of a DML statement, or of a CTE definition in `commonTableExpressions`. A table or a CTE has `nameRange` too: the range of its name with the schema, such as `public.users`. The offsets belong to the text of the document, the same text as the offset of `scopeAt`, also for the relations after the cursor, of other statements and of enclosing queries. They stay right after `update`, because each call reads the current text.

A CTE or a subquery in FROM has its output names in `columns`. A star in its output list gives `starRelations`: the relations whose columns the star stands for. `select *, 1 as one from orders` has `columns: ['one']` and `orders` in `starRelations`. `suggest` reads the columns of these relations from the schema description and the text.

`scopeAt(offset).selectAliases` holds the aliases of the select list that the word at the cursor can name, so it is empty outside ORDER BY and GROUP BY. Each alias has its `name` and the range of its `expression`, for example `price * 2` in `price * 2 as total`.

A name with a database, such as `otherdb.public.users`, counts as a name in the database of the description, because Postgres accepts such a name only for the current database. So the completion after `otherdb.public.` offers the relations of `public`, and `otherdb.public.users.` offers the columns of `public.users`. The name check makes no claim about such a name.

## Definition and usage

Each fact of the text has an origin.

- `definition`: the text creates or changes the object. This covers CREATE TABLE (also LIKE, INHERITS, PARTITION OF and OF type, as far as the text holds the parent), CREATE TABLE AS, SELECT INTO, views, foreign tables, sequences, schemas with their elements, types, domains, functions, procedures and aggregates.
- `usage`: the text uses the object without a definition. A relation in FROM, JOIN, INSERT, UPDATE, DELETE, MERGE, TRUNCATE, COPY, LOCK, CREATE INDEX or REFERENCES exists.

The changes apply in text order: ALTER TABLE ADD, DROP, RENAME and ALTER COLUMN TYPE, RENAME TO, SET SCHEMA, and DROP of a table, view, type, function or schema. A use after a DROP brings the relation back as used.

A column is used when the text ties it to one relation:

- the column list of INSERT, the SET targets of UPDATE and MERGE, and ON CONFLICT;
- the columns of CREATE INDEX, REFERENCES, COMMENT ON COLUMN and ALTER TABLE;
- `alias.column` or `table.column`, where the qualifier stands for a real relation, not for a CTE, a subquery or a function;
- an unqualified column in a query whose FROM holds exactly one item, a real relation.

An unqualified column is not used when it can mean something else: an alias of the select list in ORDER BY or GROUP BY of the same query, an output name of a CTE or of a subquery in FROM, or a name in a function body, where it can be a parameter. An alias that repeats the name of the column that it selects, as in `id AS id`, does not hide the column. EXCLUDED, OLD and NEW are not relations.

A definition wins. A relation with a definition has the defined columns only. When the definition takes columns from an object that the text does not hold, for example LIKE of an unknown table, the used columns are added.

A schema-qualified function call is a used function. An unqualified call is not, because most of these calls are built-in functions.

Names are identifiers as Postgres sees them: downcased unless quoted. A relation without a schema in the text has no schema in the knowledge. The completion looks it up through the search path of the schema description, which is `public` by default.

## Merge with a schema

For a relation that both know, the schema gives the columns first. A column that the text defines follows, for example with ALTER TABLE ADD COLUMN, because the text can be ahead of the database. A column that the text only uses is left out, because it is most likely misspelled.

A relation that only the text defines is listed after the tables of the schema description. A relation that the text only uses is listed only when the description lacks a schema in which the name is looked up, or marks such a schema with `isPartial`. With `isSearchPathKnown: false`, an unqualified relation that the text uses is listed unless the description and all its schemas are complete. A column that the text only uses is listed when the relation of the description has no columns or has `isPartial`. Functions, types and schemas that only the text knows are listed after those of the schema. See [Incomplete descriptions](api.md#incomplete-descriptions).

Each suggestion has an `origin`: `schema`, `definition`, `usage`, or `statement` for a name of the statement at the cursor. A keyword has none. The `detail` of a fact from the text says where it comes from, for example `text, defined in this text` or `used in this text`. The details are English texts of the library: `<kind> in <schema>`, `defined in this text`, `used in this text`, `in <relation>`, `alias in the select list`, `prepared in this text`, `declared in this text` and `set in this text`. `arrangeSuggestions` can replace them, for example for a translation.

## Arrange the suggestions

The system relations of a schema description come last in the list, and the library does not hide them. The option `arrangeSuggestions` of `createDocument`, or `setArrangeSuggestions`, takes a function that gets the finished list and returns the list of `suggest`:

```ts
type ArrangeSuggestions = (suggestions: readonly Suggestion[], context: SuggestionContext) => readonly Suggestion[];
```

- The function runs last: after the merge, the prefix filter, the sort and the keyword case. It can remove, reorder, change and add entries.
- It runs for every `suggest` call, also when the list is empty.
- An error that it throws reaches the caller of `suggest` unchanged.
- The document caches nothing that depends on it.
- `context` holds `prefix`, `qualifier`, `positions` and `relations` as in `scopeAt`, and the `offset` of the call.

A suggestion carries the data for a decision. `schema` is the schema of a relation, a function or a type. `relation` is the relation of a column, with its schema when it is known. Both come from the schema description, or from the text when the text gives them.

This function hides the system relations, unless the person typed a system schema or a `pg_` prefix:

```ts
const systemSchemas = new Set(['pg_catalog', 'information_schema']);

const hideSystemRelations: ArrangeSuggestions = (suggestions, context) => {
	if (context.qualifier.some((name) => systemSchemas.has(name)) || context.prefix.toLowerCase().startsWith('pg_')) return suggestions;
	return suggestions.filter((suggestion) => suggestion.kind !== 'relation' || !systemSchemas.has(suggestion.schema ?? ''));
};

const document = createDocument(source, { schema, arrangeSuggestions: hideSystemRelations });
```

For Postgres, the demo also hides the system schemas, types and the columns of system relations that are not in scope, in `demo/src/system-objects.ts`.

Postgres always searches `pg_catalog`. When the schema description has a schema `pg_catalog` and `searchPath` does not name it, the completion looks it up before the other schemas, as Postgres does. Its relations are always listed after the other relations.

## Names of the session

PREPARE, DECLARE CURSOR and SAVEPOINT define a name, and LISTEN and NOTIFY use a channel. DEALLOCATE and CLOSE remove a name, and DEALLOCATE ALL and CLOSE ALL remove all of them. These facts apply in text order, like the other facts, and a definition after the cursor counts too. A broken statement gives no session name.

The completion offers these names where the grammar takes them:

- prepared statements after EXECUTE (also in EXPLAIN and CREATE TABLE AS), DEALLOCATE and DEALLOCATE PREPARE;
- cursors after FETCH and MOVE (with or without FROM or IN), CLOSE, and WHERE CURRENT OF;
- savepoints after RELEASE [SAVEPOINT] and ROLLBACK [WORK | TRANSACTION] TO [SAVEPOINT];
- channels after LISTEN, NOTIFY and UNLISTEN.

At these positions the names come before the keywords. The names of PREPARE, DECLARE and SAVEPOINT themselves are new names, so they get no suggestion.

## Order

At a column position: the join conditions first, then the columns of the relations in scope (schema and statement, then definition, then usage), then the aliases and relation names, the keywords, the functions, the types and the schemas. An alias of the select list comes before the columns, and a primary key before the other columns of its relation. A place that takes only a column name, such as the column list of INSERT, SET of UPDATE and USING of a join, gets only the columns, each name one time and without a qualifier, and the keywords of the grammar. When two relations in scope give a name, its entry is the one of the first relation, such as the target of MERGE, and its `detail` names that relation. In SQLite, the lists of PRIMARY KEY and UNIQUE count as such a place, because SQLite rejects an expression there after the parse. In CREATE TABLE, the lists of PRIMARY KEY, UNIQUE and FOREIGN KEY and the condition of CHECK get the columns of the table that the statement creates, also the columns after the cursor. The column list after REFERENCES gets the columns of the referenced table. In ALTER TABLE, RENAME COLUMN, DROP COLUMN and ALTER COLUMN get the columns of the table.

At a relation position: the CTEs, the relations that a foreign key links to the query, the other tables, the views, the system relations, then the keywords and the schemas. `relatedTo` of a suggestion names the linked relations of the query. A relation outside the search path is listed with its schema in the insert text, as in `billing.invoices`. Functions that can stand in FROM come only with a typed letter.

In all positions, an exact case wins: A match of the prefix with the same case comes before a match with another case. The relations, functions and types of the schema description follow the order of the search path, so with `pg_catalog` named first on the search path the system relations come before the user relations.

The keywords that people write most come before the other keywords: first the statement keywords (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `WITH`, `CREATE`, `ALTER`, `DROP` and some more), then the clause keywords (`FROM`, `WHERE`, `JOIN`, `LEFT`, `ON`, `AND`, `OR`, `AS`, `GROUP`, `ORDER`, `HAVING`, `LIMIT` and some more). The other keywords follow in alphabetical order. So `se` gives `SELECT`, `SET`, `SECURITY LABEL`.

A keyword comes with the keywords that must follow it: `ORDER BY`, `INSERT INTO`, `MATERIALIZED VIEW`. The grammar decides this: the words go on while it accepts a single keyword next. Where the grammar also takes other words, the list has the phrases that people write most: `LEFT JOIN`, `IS NULL`, `IS NOT NULL`, `NOT IN`, `NULLS FIRST`, `CREATE TABLE`. A word that the text already has after the cursor is not repeated, so `ord| by name` gives `ORDER`. `syntaxAt(offset).keywords` holds single keywords.

A keyword that is called, such as COALESCE or EXISTS, is a `function`. When neither the schema description nor the text names a function, the list has some common ones, such as `count` and `now`, in the case of the keywords.

## Columns at the cursor

- Right after SELECT, the first entry is `*`, with the kind `allColumns`.
- While a query has no FROM clause, the list has the columns of all relations outside the system schemas, about 1000 at most. The insert text holds the relation: `users.id`.

- An alias of the select list is a column in ORDER BY and GROUP BY, with the origin `statement`. Postgres takes it there only as a whole item, so `order by x` offers it and `order by x + 1`, WHERE and the ORDER BY of an aggregate do not. For a set operation, ORDER BY offers the aliases of the first query.
- A column name that two relations in scope give is ambiguous. It gets one entry per relation. The `detail` names the alias or the relation, and the insert text is qualified with it, for example `u.id`. A column of a USING join, such as `id` in `join orders using (id)`, keeps one plain entry, unless a relation outside that join has the name too. Then each relation gets a qualified entry, because Postgres rejects the plain name. The check uses all relations in scope, also those of the enclosing queries. `scopeAt(offset).usingJoins` gives the USING joins in scope, each with its range and its columns.
- After an opening quote, as in `"Ord`, the word starts at the quote, also when the quote is not closed. The prefix is the name after the quote, the list has no keywords, and each name is inserted with quotes, so the accepted text closes the quote. A closed name on one line is the whole word. For an unclosed quote, the lexer reads on to the next quote or to the end of the text, so the word ends after the letters, digits, `_` and `$` that follow the cursor. A closed name gets the same end when it spans a line break, or when the text ends in an unclosed quote, because its closing quote is then most likely the opening quote of a later name. A quote directly after those characters, as in `"|"`, is part of the word.

## Join conditions

Right after ON, the first suggestions are whole conditions from foreign keys, with the kind `join`: `o.user_id = u.id` after `from users u join orders o on |`. They come from `foreignKeys` of the relations in the schema description:

```ts
{
	name: 'orders',
	kind: 'table',
	columns: [{ name: 'id' }, { name: 'user_id' }],
	foreignKeys: [{ columns: ['user_id'], references: { schema: 'public', name: 'users', columns: ['id'] } }],
}
```

- The key can be on either side of the join. A condition relates the joined side to a table before it, the nearest table first.
- A key of several columns gives one condition with AND.
- A CTE or a subquery whose output list is a single star of one table keeps the keys of that table.
- The word at the cursor must be the whole condition, so `on o.id = |` and `on true and |` get none.
- `foreignKey` of the suggestion holds the two ends: the relation, its alias and the columns. `scopeAt(offset).joinSides` gives the relations of the two sides.

Foreign keys that only the text defines, as in `create table orders (user_id int references users)`, are not read.

## Broken statements

A statement with errors still gives its relations, its qualified columns, the unqualified columns of a query level with a single real relation, the column list of INSERT, the SET targets of UPDATE and the columns of CREATE TABLE. The statement at the cursor is often such a statement, for example `select id from categories where |`. The reader reads them from the CST. A statement that gives nothing is skipped.

## SQLite

The document of `open-grammar/sqlite` gives the same completion with the rules of SQLite. All of this page holds, with these differences.

Names compare without regard to the case of ASCII letters, as SQLite compares them, in the scope, the knowledge and the schema description: `U.` after `from Users u` gives the columns of `users`. A name gets quotes only when SQLite needs them: when it is not a plain word, or when it is a keyword, such as `"order"`. A name with capitals needs none. After an opening quote, `"`, `[` and `` ` `` all start a quoted name, and the names are inserted with the same quotes, such as `[Order Items]`. SQLite also reads a string in `'` as a name where no value can stand, as after FROM, so `'` starts a quoted name there too. Where a value can stand, `'` starts a string, which gets no suggestion.

The relations in scope follow the rules of SQLite:

- WHERE, the select list, GROUP BY, HAVING and ORDER BY see all FROM items of their query, also those in parentheses.
- ON sees the items before it and its own item. It also sees the items after it, unless its own join is LEFT, RIGHT or FULL, or a join of the same list is RIGHT or FULL. The items after it that it cannot see are in `hiddenRelations` of `scopeAt`, because a plain column name of one of them is still ambiguous there.
- A list in parentheses, as in `a join (b join c on |)`, sees only its own items. A subquery in FROM sees none of the items next to it, and a table function in FROM sees all of them.
- An alias of the select list is a column in ON, WHERE, GROUP BY, HAVING and ORDER BY, also inside an expression, but not in the select list itself.
- RETURNING of UPDATE sees only the target.
- In the WHEN clause and the steps of a trigger, the trigger table is visible as `new` and `old`. INSERT has no `old` row, and DELETE no `new` row. In DO UPDATE of an upsert, the target is visible as `excluded`. CREATE INDEX sees its table.

The grammar of SQLite reads most keywords as a name where a name can stand, and the join words and INDEXED also stand for a name in an expression. Such a keyword is not offered where the grammar reads it as a name, so the select list offers `CASE` and `CAST` but not `ABORT` or `LEFT`. The keywords of a conflict action, such as `REPLACE` after `INSERT OR`, are offered where the grammar takes them as keywords.

The parts of SQLite:

- The built-in functions, from `pragma function_list` of the package `@sqlite.org/sqlite-wasm` and the functions of FTS3, FTS4 and Geopoly, which the package lacks, are offered where a value goes, also with a schema description, in the case of the keywords. The table functions, such as `json_each` and the `pragma_` functions, are offered where a table goes, with a typed letter. `node dialects/sqlite/tools/completion-data.ts` writes both lists.
- `PRAGMA` offers the names of the pragmas, also after a schema. After `=` or `(`, it offers the values of the pragma, such as `WAL` for `journal_mode`, or the tables for a pragma that reads a table, such as `table_info`.
- A column definition and CAST offer the common type names, such as `INTEGER` and `TEXT`, because SQLite takes any words as a type. After the column list of CREATE TABLE come `STRICT` and `WITHOUT ROWID`.
- `rowid` is a column of each table in scope, but it is offered only when the prefix is its start, as in `ro`. A view, a subquery and a table with `hasSystemColumns: false` have none.
- `INSERT` comes as `INSERT INTO` and `INSERT`, because `INSERT OR REPLACE` is valid too.
- A name of a pragma, of a type and of a table option is a `keyword` or a `type` suggestion. At a value of a pragma, its values replace the keywords ON, DELETE and DEFAULT that the grammar takes for every pragma. DROP INDEX and DROP TRIGGER take a plain name, so they offer no tables.

## MySQL

The document of `open-grammar/mysql` gives the same completion with the rules of MySQL. All of this page holds, with these differences.

A schema of the description is a database. Table, database and alias names compare by the option `lowerCaseTableNames`, and column names always compare without regard to case. A name gets backticks only when a supported version needs them: when one of 8.0, 8.4 and 9.7 reserves the word, when the name has other characters than letters, digits, `_` and `$`, or when the lexer reads it as a number, such as `123` or `1e5`. `1a` and a name with capitals need none. After a backtick, the names are inserted in backticks. With ANSI_QUOTES, `"` opens a name too. Without it, `"` opens a string, which gets no suggestion.

Most keywords of MySQL are no reserved words, and the grammar takes them as names. Such a keyword is not offered where the grammar reads it as a name, so the select list offers `CASE` and `DISTINCT` but not `ACTION` or `COMMENT`. The words after SELECT, INSERT, REPLACE, UPDATE and DELETE are the ones that the statement still takes, in their order: `INSERT LOW_PRIORITY` offers `IGNORE` and not `DELAYED`.

The relations in scope follow the rules of MySQL:

- WHERE, the select list, GROUP BY, HAVING and ORDER BY see all FROM items of their query.
- ON sees the two sides of its join. A join without ON or USING joins the tables before it with the left side of the join after it, so in `a join b join c on |`, ON sees `a`, `b` and `c`. In `a, b join c on |`, it sees `b` and `c`. USING offers only the columns that both sides of its join have.
- A derived table sees the items to its left only with LATERAL. A LATERAL derived table on the left of a RIGHT JOIN also sees the table on the right. JSON_TABLE sees the items to its left, and its columns are the columns of its relation.
- An alias of the select list is a column in GROUP BY, HAVING and ORDER BY, also inside an expression, but not in WHERE and not in the select list itself.
- UPDATE and DELETE of several tables see all their tables. INSERT sees its target in the column list, in VALUES and in ON DUPLICATE KEY UPDATE, and there the row alias of `AS new` names the new row, with its own column list or with the columns of the target. A query of INSERT ... SELECT sees only its own FROM items.
- In the body of a trigger, the trigger table is visible as `NEW` and `OLD`. An INSERT trigger has no `OLD` row, and a DELETE trigger no `NEW` row.

The facts of the text come from the AST, and from the CST for a statement with a syntax error, which has no AST: ALTER TABLE (ADD, DROP, CHANGE, MODIFY and RENAME of a column, RENAME of the table), RENAME TABLE, DROP TABLE, DROP VIEW, CREATE VIEW, CREATE DATABASE, CREATE PROCEDURE and CREATE FUNCTION. A definition that only the CST shows stops the proof of the name problems for the whole text, as a broken definition does. CREATE DATABASE defines a schema and DROP DATABASE drops it, because a database of MySQL is a schema. A procedure of the text is offered after CALL, and not where a value goes, because no expression can call a procedure.

The parts of MySQL:

- The built-in functions of the server, from the help topics of each version, are offered where a value goes, in the keyword case. The option `version` decides which functions a version has. An aggregate function has the detail `aggregate function`, and a window function `window function`. A called keyword, such as `LEFT`, `IF` or `VALUES`, is a function where a value goes.
- A column definition, CAST and a parameter offer the type names as `type` suggestions. After the type come the attributes of a column, such as `NOT NULL`, `DEFAULT`, `AUTO_INCREMENT` and `PRIMARY KEY`.
- ENGINE offers the engines, CHARACTER SET, CHARSET, SET NAMES and CONVERT ... USING offer the character sets, and COLLATE offers the collations, each as the servers list them.
- After a table come the index hints `USE INDEX`, `FORCE INDEX` and `IGNORE INDEX`.
- `@` offers the user variables that the text sets with SET, `:=` or INTO outside strings and comments, with the kind `variable`. `@@` offers the system variables, and `@@global.` and `@@session.` the ones of that scope. SET offers the system variables of the session, and SET GLOBAL and SET PERSIST the global ones. `syntaxAt` gives the position `variable` after SET, INTO, LIMIT and `@@`.
- CALL and DROP, ALTER and SHOW CREATE of a PROCEDURE or a FUNCTION offer the routines of the schema description and of the text, with the kind `function`, and no built-in function. `syntaxAt` gives the position `routine` there.
- SHOW offers its forms, and after GLOBAL, SESSION, FULL, EXTENDED or STORAGE only the forms that take the word. SHOW TABLES FROM and USE offer the databases.
- GRANT and REVOKE offer the privileges of SHOW PRIVILEGES, also the dynamic ones such as `SYSTEM_VARIABLES_ADMIN`, and after ON the tables and the databases.
- In the body of a procedure, a function, a trigger or an event, `scopeAt(offset).localNames` holds the parameters, the local variables and the cursors that the body declares before the cursor, and the labels of the blocks and loops around it. The parameters and the variables are offered with the kind `variable` where a value or a variable goes, the cursors after OPEN, CLOSE and FETCH, and the labels after LEAVE and ITERATE with the kind `label` and the position `label`. A body without its END gets the same names.
- A text with DELIMITER lines is split as the mysql client splits it, so a body between `DELIMITER //` and `//` gets its suggestions.

## ClickHouse

The document of `open-grammar/clickhouse` gives the same completion with the rules of ClickHouse. All of this page holds, with these differences.

Names compare with their case. The clauses of a query see all its FROM items, ON sees the items up to its own join, and a subquery in FROM sees none of the items around it. An alias of the select list is a column in every clause outside FROM. INSERT, DELETE, ALTER TABLE and the other statements without a query see their table.

- The functions, the table functions and the types keep their spelling in every keyword case, because ClickHouse compares most of them with their case. A combinator, such as `If` or `State`, follows an aggregate function only when the prefix holds the whole name of the function, so `sum` offers `sumIf` and `su` does not.
- ENGINE offers the engines, FORMAT the output formats after a query and the input formats after INSERT, SETTINGS and SET the settings, and CODEC the codecs, as the server lists them.
- The virtual columns, such as `_part` and `_table`, come only when the prefix is their start.
- A name gets backquotes when it is not a plain word, or when the parser reads it as something else, such as `from`, `not`, `distinct` or a word that cannot be an alias without AS. `select` and `default` need none.
- Inside the inline data of an INSERT, the list is empty.
