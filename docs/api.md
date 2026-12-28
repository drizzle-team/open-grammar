# The document API

The library gives one object per SQL text, a `SqlDocument`. An editor creates it one time, calls `update` when the text changes, and asks it for statements, errors, highlighting, trees and suggestions.

```ts
import { createDocument } from 'open-grammar/postgres';

const document = createDocument('select id from users;', { schema });
document.update('select id, e from users;');

document.statements; // one ParsedStatement per statement, with its CST
document.errors; // all parse errors, in input order
document.nameProblems(); // unknown and ambiguous names, apart from the errors
document.highlight(); // one HighlightToken per token and piece of trivia
document.ast(0); // the AST of the first statement
document.suggest(12).suggestions; // the suggestions for the word "e"
document.setSchema(undefined); // the completion now uses only the text
```

## Members

- `source`, `update(source)`: the current text, and the call that replaces it.
- `schema`, `setSchema(schema)`: the schema description of the completion. `undefined` removes it.
- `keywordCase`, `setKeywordCase(keywordCase)`: the case of the keyword suggestions. The option `keywordCase` of `createDocument` sets it first. It changes only the label of a keyword suggestion. The prefix filter ignores the case.
  - `'upper'` (the default): `SELECT`.
  - `'lower'`: `select`.
  - `'typed'`: the case of what the person typed. If the prefix at the cursor has a letter, a prefix in lower case gives lower case, and any other prefix gives upper case. Without a letter in the prefix, the nearest keyword before the cursor decides by its first letter: first in the statement, then in the text before it. A text without a keyword before the cursor gives upper case.
- `arrangeSuggestions`, `setArrangeSuggestions(fn)`: a function that gets the finished suggestion list and returns the list of `suggest`. It can remove, reorder, change and add entries. The option `arrangeSuggestions` of `createDocument` sets it first. `undefined` removes it. See [completion.md](completion.md#arrange-the-suggestions).
- `statements`, `errors`, `trailing`: the parse result, with absolute offsets.
- `highlight()`: the tokens and the trivia with a class for each. See [Highlighting](#highlighting).
- `statementAt(offset)`: the last statement that starts at or before the offset.
- `ast(statement)`: the AST of a statement, by object or by index. It throws `AstBuildError` for a statement with errors or a repair and for one that repeats a clause when the server rejects the repeat, such as `a int DEFAULT 1 DEFAULT 2`, and `AstNotImplementedError` for a statement kind without a builder.
- `summary(statement)`: what a statement does, for a consumer that runs it. `command` is the command with the kind of its object: `SELECT`, `INSERT`, `CREATE VIEW`. `writes` lists what makes it more than a read, each with its own `command`: `DELETE` for `with d as (delete from t) select 1`, and `FOR UPDATE` with `isLock`. It is undefined for a statement with an error. `returnsRows` tells whether rows come back.
- `nameProblems()`: the names that Postgres rejects. See [Name problems](#name-problems).
- `knowledge`: what all statements show about the database and the session: relations, functions, types, schemas, and the names of prepared statements, cursors, savepoints and notification channels. `knowledgeAt(offset)` is the same without the word at the offset, as the completion sees it.
- `suggest(offset)`: the suggestion list. Its `syntax` holds the grammar result at the offset, as `syntaxAt` gives it. `syntaxAt(offset)` and `scopeAt(offset)` give the lower-level results, and `expectedAt(offset)` gives the expected set. The relations of `scopeAt` have `start`, `end` and `nameRange` as offsets of `source` (see [completion.md](completion.md#the-relations-in-scope)).

Both postgres entry points also export `utils`: helpers that walk a CST or an AST, find nodes in it and resolve names. See [utils.md](utils.md).

`format(source, options?)` formats a text. See [format.md](format.md).

The CodeMirror 6 editor extensions are in [codemirror.md](codemirror.md).

The objects that the document returns stay valid until the next `update`. An update can move the offsets of a statement that it keeps, so take the statements again after each update.

## What is cached

`update` lexes the whole text and splits it into statements. The key of a statement is the text from the end of the previous `;` to the end of its own `;`, or to the end of the text for a last statement without one. The parse of a statement depends only on this key. A statement with a key of the previous text keeps its CST, its errors, its AST, its highlight tokens and its facts for the knowledge. When text before it changes, its offsets move in place. Only a statement with a new key is parsed.

`statements` and `errors` are ready after `update`. These results are computed on first use and kept:

| Result | Dropped by |
| --- | --- |
| `highlight()` | `update` (the tokens of kept statements stay) |
| `knowledge` | `update` (the facts of kept statements stay) |
| the AST of a statement | an update that changes the key of the statement |
| the schema lookup maps | `setSchema` |
| the name problems of a statement | an update that changes the key of the statement, `setSchema`, or a change of the definitions of the text |

No cached result depends on `keywordCase` or `arrangeSuggestions`, so `setKeywordCase` and `setArrangeSuggestions` apply to the next `suggest` call.

`suggest` lexes and parses nothing of the whole text. It parses the statement at the cursor up to the cursor, parses that statement once more with a placeholder for the word at the cursor, and reads the facts of that one statement again without the word. The facts of all other statements come from the cache.

Two documents share nothing that changes.

## Highlighting

Each `HighlightToken` has a `class`: a lexer class (`keyword`, `identifier`, `quoted_identifier`, `string`, `number`, `operator`, `punctuation`, `parameter`, `comment`, `whitespace`, `invalid`), or one that the parse gives:

- `identifier` for a keyword that the statement uses as a name, as `name` in `select name from t`.
- `function` for the name of a called function, and `type` for the words of a type name.
- `boolean` for TRUE and FALSE, and `null` for NULL, where the word stands for a value: a constant (`select true`, `default null`, `a = null`), the test `IS [NOT] NULL` or `IS [NOT] TRUE`, the value of a setting or an option (`set x = true`, `explain (analyze false)`, `comment on table t is null`), and the result of a JSON function, as in `null on empty`. The SQL language of CodeMirror and highlight.js both color TRUE and FALSE as values in all places. For NULL they differ: CodeMirror colors every NULL as a value, and highlight.js colors none. This library colors `x is null` as a value, as CodeMirror does, because a reader reads it like `x = null`. Where the word is part of a fixed phrase of keywords, it is a `keyword`: `NOT NULL` and `NULL` as a column constraint, `SET NULL` of a foreign key, `RETURNS NULL ON NULL INPUT`, `NULL ON NULL` and `ABSENT ON NULL` of JSON, and the COPY options `NULL` and `FORCE_NULL`. `NULLS FIRST` holds the keyword `NULLS`, not `NULL`.
- `data` for text that the database reads with an input format, as the inline data of an INSERT in ClickHouse.

`highlightFragment(source, kind?)` highlights a piece of SQL that need not be a statement, for example the expression of a select item in a tooltip. It needs no document and keeps nothing between calls.

```ts
import { highlightFragment } from 'open-grammar/postgres';

highlightFragment("a::text || 'x'"); // { kind: 'expression', tokens: [...], errors: [] }
highlightFragment('numeric(12, 2)').kind; // 'type'
highlightFragment('upper(name').errors[0].message; // 'syntax error at end of input'
```

- Without `kind`, it reads the text as statements, then as an expression or a list of select items, then as a type name. The first reading that parses without an error, and that covers the whole text, gives the classes. `kind` (`'statement'`, `'expression'` or `'type'`) makes it try only that reading.
- A name that can also be a column, such as `text`, reads as an expression. Pass `'type'` for a type name.
- When no reading parses, `kind` is `tokens` and the classes are the lexer classes. `errors` then holds the errors of the reading as an expression, or of the reading that the call names. A text that parses only as something longer than an expression, such as `1 from t`, has no error.
- The offsets of the tokens and of the errors are offsets of the given text. The tokens cover the whole text.

## Name problems

`nameProblems()` gives the unknown and ambiguous names of all statements, in input order. They are never in `errors`, because `errors` holds exactly what the parser of Postgres reports. A migration linter can use the same call without an editor.

```ts
const document = createDocument('select emial from users', { schema });
document.nameProblems();
// [{ kind: 'unknownColumn', code: '42703', message: 'column "emial" does not exist',
//    hint: 'Perhaps you meant to reference the column "users.email".', start: 7, end: 12, statement: 0,
//    replacements: [{ start: 7, end: 12, text: 'email', label: 'users.email' }] }]
```

Each problem has these fields:

- `kind`: `unknownColumn`, `unknownRelation`, `ambiguousColumn` or `ambiguousRelation`.
- `message` and `code`: the message and the SQLSTATE of Postgres. SQLite has no codes, so its problems have no `code`. The messages are `column "x" does not exist`, `column t.x does not exist`, `column "x" of relation "t" does not exist`, `relation "x" does not exist`, `table "x" does not exist` (and `view`, `sequence` and the other kinds of DROP), `missing FROM-clause entry for table "x"`, `invalid reference to FROM-clause entry for table "x"`, `column reference "x" is ambiguous`, `ORDER BY "x" is ambiguous` (and `GROUP BY`, `DISTINCT ON`) and `table reference "x" is ambiguous`. The codes are 42703, 42P01, 42702 and 42P09.
- `start` and `end`: the range of the name. `start` is the position that Postgres reports.
- `statement`: the index of the statement.
- `hint`: the hint of Postgres, when there is one. The hint of an unknown relation is the one text that does not come from Postgres (see below).
- `replacements`: the closest existing names, none, one or two. Each has the range to replace, the text to insert (with quotes where the name needs them) and a `label` as the hint writes it.

The closest column follows one rule in every dialect: the Levenshtein distance with cost 1 for an insertion, a deletion and a substitution, at most 3, and at most half the length of the written name in bytes. It is the rule of the hints of Postgres, so the hints of Postgres come out the same. A qualifier adds its distance to the name of each relation. Two columns at the best distance give two hints, and three or more give none. An unknown relation gets a hint of the same rule, `Perhaps you meant the relation "users".`. Postgres gives no hint there, so this hint is the only text that is not from Postgres. A column of an INSERT or UPDATE list gets replacements without a hint, as in Postgres.

### What counts as a problem

A false alarm is worse than a missed problem. So a problem is reported only when the schema description and the text prove it. A name that the analysis gives as `unknown` is never a problem.

- The text can be ahead of the database. A relation that any statement of the text creates counts, with every column that any statement defines, adds or renames to. A column that the text drops or renames stays. A relation that the text drops or renames stays too. The position in the text does not matter, because an editor often holds statements in any order. This rule misses a use before the `CREATE TABLE` in a script that runs from top to bottom.
- A definition that does not list all its columns (LIKE of an unknown table, INHERITS, `CREATE TABLE AS` with `SELECT *` from an unknown source, a statement with errors) gives a relation with unknown columns.
- A relation that more than one statement defines, or that the text changes, has columns in an unknown order. A column alias list on it gives unknown columns, and a statement that reads it gives no ambiguity.
- Without a schema description, only the text proves a problem: a qualifier that no relation of the query has, a column of a CTE or a subquery, or an unqualified column of a table that the text defines completely.
- A missing relation needs a schema description that holds every schema that the name searches, and each of them complete. A schema that the description does not hold proves nothing, also in a qualified name such as `auth.users`, so neither the relation nor its columns give a problem. A description without `pg_catalog` gives no problem for `pg_` names, and `information_schema` names give none either.
- A schema that the text creates holds the relations that the text creates in it, and nothing else is proven missing there.
- A name with a database, such as `otherdb.public.users` or `otherdb.public.users.nick`, gives no problem. The library does not know the name of the database, and Postgres accepts such a name only for the current database.
- The flags of an incomplete description apply. See [Incomplete descriptions](#incomplete-descriptions).
- `t.name` can call a function `name(t)`. Without a function list of the schema, such a name is no problem. A function that the text creates counts as a function of every schema.
- `search_path` anywhere in the text, or `SET SCHEMA`, makes every unqualified name of the database uncertain. Then only the text proves a problem.
- `DO`, `CALL`, `CREATE EXTENSION`, `ALTER EXTENSION`, `IMPORT FOREIGN SCHEMA` and `ALTER SCHEMA ... RENAME` can create relations that the text does not name. With one of them in the text, no relation is missing.
- A statement with errors or a repair gives no problem. So do function bodies, rules, CHECK constraints and the elements of `CREATE SCHEMA`, and `CREATE TABLE AS` and `CREATE MATERIALIZED VIEW` with `IF NOT EXISTS`.
- A sequence has the columns `last_value`, `log_cnt` and `is_called`, also when the description lists none.

The statements outside queries that name a relation or a column follow the same rules as the queries, with the message of Postgres for each statement: TRUNCATE, LOCK, COPY with its columns, VACUUM and ANALYZE with their columns, REFRESH MATERIALIZED VIEW, REINDEX TABLE, CLUSTER, DROP of a table, view, materialized view, foreign table or sequence without IF EXISTS, ALTER TABLE with the columns of its actions, the tables of its foreign keys, INHERIT and ATTACH PARTITION, ALTER VIEW, ALTER MATERIALIZED VIEW and ALTER FOREIGN TABLE ... RENAME, RENAME COLUMN, SET SCHEMA, COMMENT ON a relation or a column, GRANT and REVOKE on tables with their columns, CREATE INDEX with its columns and expressions, CREATE TRIGGER with the columns of UPDATE OF, the tables and columns of REFERENCES, LIKE, INHERITS and PARTITION OF of CREATE TABLE and CREATE FOREIGN TABLE, CREATE POLICY with its expressions, ALTER POLICY, CREATE RULE, CREATE STATISTICS, CREATE PUBLICATION, and OWNED BY of a sequence. A statement with IF EXISTS or IF NOT EXISTS gives no problem for a missing relation. These give no problem: an index, a constraint, a type, a function and a role, which the description does not hold; ALTER TABLE of an action that an index takes too, such as RENAME TO; ALTER SEQUENCE and a renamed sequence, because a serial or identity column creates a sequence without a statement that names it; LIKE and COMMENT ON COLUMN when the description lists no types of the schema, because the name can be a composite type. GRANT and COMMENT ON COLUMN take the system columns of a table. The names of `JOIN ... USING` are strings in the AST, so an unknown USING column is not covered.

### Incomplete descriptions

A consumer often cannot load the whole catalog: a filter leaves out schemas, a list leaves out relations, or the columns of a relation are loaded later. The description says so with plain data. Each flag is optional, and a description without flags is complete.

```ts
const schema: SchemaDescription = {
	isPartial: true, // the database can have more schemas
	isSearchPathKnown: false, // the search path of the session can differ from `searchPath`
	searchPath: ['public'],
	schemas: [
		{
			name: 'public',
			isPartial: true, // the schema can have more relations
			relations: [{ name: 'events', kind: 'table', columns: [], isPartial: true }], // the columns are not loaded
		},
	],
};
```

- `SchemaRelation.isPartial`: the relation can have more columns than `columns` lists. No column of it is unknown, and no column hint is given while it is in the query, because the closest column could be one that the list lacks. An unqualified column that it lists is not proven ambiguous either.
- `SchemaRelation.isColumnOrderKnown: false`: `columns` lists all columns, but not in their order. A column alias list on the relation gives unknown columns. The document sets it for a relation that the text defines more than once or changes.
- The lists of a description are read-only. Replace a list to change it. The name lookup keeps a map of each list of relations, and it builds the map again only when the length of the list changes.
- `SchemaRelation.hasSystemColumns: false`: the table has none of the system columns of the dialect. A SQLite table WITHOUT ROWID has no `rowid`, `oid` and `_rowid_`, and a consumer reads this from the column `wr` of `PRAGMA table_list`. A view never has system columns, so it needs no flag. The document sets the flag for a table WITHOUT ROWID of the text.
- `SchemaNamespace.isPartial`: the schema can have more relations than `relations` lists. A relation name that the lookup searches in it is never missing.
- `SchemaDescription.isPartial`: the database can have more schemas. A schema that the description does not hold proves nothing in any case, so this flag matters only where the lookup does not name its schemas: with `isSearchPathKnown: false`, an unqualified name that no schema has is missing only when the description is not partial.
- `SchemaDescription.isSearchPathKnown: false`: the search path of the session can differ from `searchPath`, for example through a setting of the role or of the database. An unqualified relation name that one schema of the description has means that relation, also when its schema is not on `searchPath`. A name that more than one schema has is unknown, so its columns give no problem. A name that no schema has is missing only when the description and all its schemas are complete.

The completion uses all that the description gives. The flags change only what the completion takes from the text: see [completion.md](completion.md#merge-with-a-schema). `utils.names.analyze` reads the same flags (see [utils.md](utils.md)).

### Cost

The problems of a statement are computed on the first call and kept. A change of one statement analyzes only that statement, unless it changes the definitions of the text: a CREATE, ALTER, RENAME or DROP of a relation, a function definition, or one of the statements above that make names uncertain. Then all statements are analyzed again. The times with the schema of the regression tests (`node dialects/postgres/tools/names.ts --measure`):

| Statements | First call | First call, ASTs built | After one character in a query | After a pasted `CREATE TABLE` | After `setSchema` |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 300 | 9.5 ms | 2.9 ms | 0.1 ms | 2.9 ms | 2.6 ms |
| 5,000 | 90.8 ms | 34.5 ms | 1.1 ms | 29.4 ms | 24.1 ms |

Against the regression scripts of Postgres (`node dialects/postgres/tools/names.ts`), each script run in PGlite: 43,153 statements that Postgres runs without an error give no problem, both with the schema of the database right before each statement and with the whole script in one document and the schema before the script.

## Entry points

- `open-grammar/postgres`: `createDocument`, `createDocumentWith`, `postgresEditorDialect` for the editor extension (see [codemirror.md](codemirror.md#the-dialect)), all public types, `AstBuildError` and `AstNotImplementedError`, `createPostgresDialect` and `postgresDialect`, `parse` and `tokenize` for Postgres SQL, the token helper `tokenValue`, and `highlightFragment`. A consumer needs `tokenize` and `tokenValue` for the text of a token.
- `open-grammar/postgres/query`: `parse` for a query or a view definition, `parseAst` and `isSameAst` for a text that one definition of `ast` describes, for example an expression or a type name, `isSameNode` for two nodes, `isSameQuery` for two queries, `readNames` for the names that a text uses, `walk` and `childrenOf` for the nodes of a tree, `tokenize` and `tokenValue` for the tokens of a text, `applyEdits` for changes of a text, `utils` with `utils.ast`, the core types, the AST types of these statements and `AstBuildError`. See below.
- `open-grammar/sqlite`: `createDocument` for SQLite SQL, all public types of the document, `parse`, `tokenize` and `format` for SQLite SQL, with the results of the same shape as for Postgres, the core types, the AST types of SQLite, `utils` with `utils.ast`, `AstBuildError`, `AstNotImplementedError`, `sqliteEditorDialect` for the editor extension, and `sqliteDialect` for `parseWith`. See below.
- `open-grammar/mysql`: `createDocument` for MySQL SQL, all public types of the document, `parse`, `tokenize` and `format` for MySQL SQL, the core types, the AST types of MySQL, `utils` with `utils.ast`, `AstBuildError`, `AstNotImplementedError`, `mysqlEditorDialect` and `createMysqlEditorDialect` for the editor extension, and `mysqlDialect` and `createMysqlDialect` for `parseWith`. See below.
- `open-grammar/libsql`: the same as `open-grammar/sqlite` for libSQL SQL, with the AST types of libSQL, `libsqlEditorDialect` and `libsqlDialect`. See below.
- `open-grammar/clickhouse`: `createDocument` for ClickHouse SQL, all public types of the document, `parse`, `tokenize` and `format` for ClickHouse SQL, the core types, the AST types of ClickHouse, `utils` with `utils.ast`, `AstBuildError`, `AstNotImplementedError`, `clickhouseEditorDialect` for the editor extension, and `clickhouseDialect` and `createClickhouseDialect` for `parseWith`. See below.
- `open-grammar/duckdb`: `parse`, `tokenize` and `format` for DuckDB SQL, the core types, and `duckdbDialect` and `duckdbGrammar` for `parseWith`. See below.
- `open-grammar/singlestore`: `parse` and `tokenize` for SingleStore SQL, the core types, and `singlestoreDialect` for `parseWith`. See below.
- `open-grammar/mssql`: `parse` and `tokenize` for SQL Server T-SQL, the core types, and `mssqlDialect` and `createMssqlDialect` for `parseWith`. See below.
- `open-grammar/parser`: the dialect-neutral parts: the types, `lineColumnAt`, `cstText`, the `Dialect` interface, `parseWith` and the parser runtime for a dialect author.
- `open-grammar/trace`: the trace of a parse for any dialect (see [debugging.md](debugging.md#the-trace)).

`createDocumentWith(dialect, source, options)` makes a document for a dialect from `createPostgresDialect`. The parse, the highlighting, the expected set and the keywords of the completion use that dialect. The AST builders and the knowledge cover the rules of `gram.y` only.

## The query entry point

`open-grammar/postgres/query` is for a consumer that only reads view definitions, such as drizzle-kit. It parses three statement kinds: a query (`SelectStmt`: `SELECT`, `VALUES`, `TABLE`, set operations and `WITH`, also with `INSERT`, `UPDATE`, `DELETE` and `MERGE` inside `WITH`), `CREATE VIEW` and `CREATE MATERIALIZED VIEW`.

```ts
import { parse } from 'open-grammar/postgres/query';

const { cst, ast, errors } = parse('create view v as select id from users');
ast; // { kind: 'createView', name: ['v'], query: { kind: 'select', ... }, ... }
errors; // []
parse('select id from users where').errors[0].message; // 'syntax error at end of input'
```

`parse(source)` parses a text that holds one statement, with an optional semicolon after it. The result has these fields:

- `ast`: the AST as a `QueryStatement`: `Select`, `Values`, `SetOperation`, `CreateView` or `CreateMaterializedView`. It is null if the text has an error or no statement.
- `cst`: the root node of the CST, with absolute offsets.
- `errors`: the first error, or an empty list. A text without a statement has no error. A second statement gives the error `the text has more than one statement`, with the range of the second statement.

### Definitions

The grammar rules turn a text into a CST. An AST node is written by hand, and its definition says how the node comes from a text: the definition names the rule where the parse starts and the function that builds the AST node from the CST node of that rule. The object `ast` holds all definitions. A key is the `kind` of the node, or the name of the SQL part if the part is a list or has no node of its own.

`parseAst(source, definition)` parses a text that holds what the definition describes and nothing else. The result has `ast`, `cst` and `errors`, and the definition gives the type of `ast`. `ast` is null if the text has an error. A text that repeats a clause when Postgres rejects the repeat, such as `a int DEFAULT 1 DEFAULT 2`, also has an error in `errors` and a null `ast`. `buildAst(definition, node, source)` builds the result of a definition from a CST node that the caller already has, for example one clause inside the CST of a column. The node must be a node of the rule where the definition starts, and it must come from a parse of this entry point. A definition whose comment says "or no text", for example `ast.with`, accepts an empty text. The `ast` of an empty text is null, an empty list or, for `intervalFields` and `jsonBehaviorClause`, an object without values, and `errors` is empty.

The definitions are:

- Expressions: `expression`, `expressionList`, `stringLiteral`, `numericLiteral`, `indirection`, `indirectionStep`, `whenClause`.
- Functions and windows: `functionExpression`, `functionArgument`, `labeledExpressionList`, `windowSpecification`, `windowDefinition`, `over`, `windowFrame`, `frameBound`.
- Types: `typeName`, `intervalFields`.
- Names and operators: `qualifiedName`, `qualifiedNameList`, `nameList`, `operator`, `qualifiedOperator`.
- Statements: `select`, `insert`, `update`, `delete`, `merge`, `preparableStatement`, `createView`, `createMaterializedView`, `createIndex`, `createPolicy`.
- Parts of a query: `with`, `commonTableExpression`, `searchClause`, `cycleClause`, `distinct`, `targetList`, `into`, `groupByList`, `orderBy`, `locking`.
- Items of a `FROM` clause: `fromList`, `fromItem`, `relation`, `alias`, `tableSample`, `functionColumnList`, `rowsFromItem`, `xmlTableColumn`, `xmlNamespace`, `jsonTableColumnList`.
- Parts of `INSERT`, `UPDATE`, `DELETE` and `MERGE`: `insertTarget`, `assignmentList`, `assignmentTarget`, `currentOf`, `onConflict`, `conflictTarget`, `mergeWhenClause`, `mergeUpdate`, `mergeDelete`, `mergeInsert`, `returning`, `returningAlias`.
- Constraints of a table: `tableConstraint`, `checkConstraint`, `uniqueConstraint`, `primaryKeyConstraint`, `foreignKeyConstraint`, `exclusionConstraint`, `notNullConstraint`, `exclusionElement`.
- Columns of a table: `columnDefinition`, `columnDefault`, `columnGenerated`, `columnIdentity`, `columnCheck`, `columnCheckList`, `columnForeignKey`, `columnForeignKeyList`, `columnUnique`, `columnPrimaryKey`, `columnNotNull`, `columnNull`, `sequenceOptions`.
- Parts of an index, a policy or a view: `indexElement`, `indexElementList`, `roleList`, `definitionArgument`, `definitionElement`, `relationOptions`, `tablespace`, `accessMethod`.
- Parts of a JSON function: `jsonInput`, `jsonKeyValue`, `jsonFormat`, `jsonReturning`, `jsonPassing`, `jsonOnError`, `jsonBehaviorClause`.

The comment of each definition has an example text. Some details:

- `currentOf` takes `CURRENT OF c` without the word `WHERE`. Any other condition of a `WHERE` clause is an `expression`, which also has no `WHERE`. `orderBy` takes the words `ORDER BY` and gives the list of its items.
- `nameList` takes a list without parentheses, such as `a, b`.
- `qualifiedName` takes at most three names, such as `database.app.users`.
- `relationOptions` takes the word `WITH`, such as `WITH (fillfactor = 70)`.
- `typeName` does not accept `users.id%TYPE`.
- `insertTarget` accepts an alias, but its node holds only the name, because the alias is a field of the `insert` node.
- A definition can give more than one kind. For example, `select` gives `select`, `values` or `setOperation`, and `conflictTarget` gives `conflictTarget` or `conflictConstraint`.

- `tableConstraint` accepts a constraint of any kind. The definition of one kind, such as `checkConstraint`, accepts only that kind. Another kind gives `ast: null` and an error of the kind `check`, for example `expected checkConstraint but found uniqueConstraint`. The definitions of the column constraints, such as `columnDefault`, work in the same way.
- `columnCheckList` and `columnForeignKeyList` take the clauses of one kind, such as `CHECK (a > 0) CHECK (a < 9)`, and accept an empty text.
- `sequenceOptions` takes a list without parentheses, such as `START WITH 10 CACHE 5`.

Each node kind that the definitions and the statements of this entry point can give is the root of the AST of at least one definition, or an item of its list. `mergeDoNothing` is the only exception: it has no grammar rule of its own, and `mergeWhenClause` is the smallest definition that holds it. A test fails if another node kind has no definition.

`isSameAst(left, right, definition, options)` is true if the two texts mean the same. It is for a comparison of a schema with a database, which gives an expression in another form than the schema has it. It accepts only a definition that gives a node or a list of nodes, so `qualifiedName` and `intervalFields` are type errors.

```ts
import { ast, isSameAst, parseAst } from 'open-grammar/postgres/query';

parseAst("lower(email) <> 'x'", ast.expression).ast; // { kind: 'binaryExpression', operator: ['<>'], ... }
parseAst('timestamp(3) with time zone', ast.typeName).ast; // { kind: 'typeName', name: ['timestamptz'], ... }
parseAst('lower(a), (a + b)', ast.expressionList).ast; // [{ kind: 'functionCall', ... }, { kind: 'binaryExpression', ... }]

isSameAst("status in ('a', 'b')", "(status = ANY (ARRAY['a'::text, 'b'::text]))", ast.expression); // true
isSameAst("'2026-01-01'", "'2026-01-01'::date", ast.expression, { type: 'date' }); // true
isSameAst("email <> 'x'", "((email)::text <> 'x'::text)", ast.expression, { columnTypes: { email: 'varchar(255)' } }); // true
isSameAst('int', 'integer', ast.typeName); // true
```

These differences do not count:

- Parentheses, whitespace, comments, the case of keywords and of names without quotes, `!=` and `<>`, `CAST(a AS t)` and `a::t`, and the spellings of one type.
- The forms in which Postgres stores an expression: `IN (list)` as `= ANY (ARRAY[list])`, `BETWEEN` as two comparisons, `LIKE` and `ILIKE` as operators.
- A cast of a literal, because Postgres stores a literal with a cast to the type that its place needs. A number that Postgres stores as a string with a cast, such as `'-5'::integer`, is equal to the number. A change of only the type of a literal is therefore not seen. The spelling of a `jsonb` value and of an `interval` value does not count either: `'1 day 3 second'` is `'1 day 00:00:03'`.
- With `options.type`, the spelling of a value of a type that Postgres stores as a value: the white space and the order of the keys of `json` and `jsonb`, the time zone and the zeros at the end of `timestamptz` and `timetz`, also in an array. `numeric(6)` is `numeric(6, 0)`.
- A cast of the whole expression to `options.type`, the type of the column that owns it. A cast of a column to its own type, when `options.columnTypes` gives that type.
- The name of `options.table` before a column, the alias that Postgres adds to a column or a function call in a subquery, and the alias `name_1` that it gives a table of a subquery.
- The old and the new name of a column of `options.renamedColumns`, because Postgres renames a column in the expressions that use it.
- For `indexElement`, an option and its default: `name` is `name ASC NULLS LAST`, and `name DESC` is `name DESC NULLS FIRST`.

The comparison does not evaluate anything: `1 + 2` and `3` are different, and so are `a + b` and `b + a`. A text with an error is equal only to the same text. The order of the clauses of a column does not count.

`isSameNode(left, right, options)` compares two nodes that the caller already has, with the rules and the options of `isSameAst`. A node can come from `parseAst`, from `parse` or from `walk`, for example the `expression` of two columns of an index.

```ts
import { ast, isSameNode, parseAst } from 'open-grammar/postgres/query';

const left = parseAst('lower(email)', ast.indexElement).ast!.expression!;
const right = parseAst('lower((email)::text) DESC', ast.indexElement).ast!.expression!;
isSameNode(left, right, { columnTypes: { email: 'varchar' } }); // true
isSameNode(left, right); // false: without the type of the column, the cast counts
```

#### Parts of a definition

A definition of one node kind has the object `parts`, which holds the definitions of the parts of the node, by the names of its fields. An entry is a member of `ast` under a second name: `ast.select.parts.where` is the same object as `ast.expression`. A consumer can then say which part of a statement a text is.

```ts
parseAst('id > 0', ast.createIndex.parts.where).ast; // { kind: 'binaryExpression', ... }
isSameAst("status in ('a', 'b')", "(status = ANY (ARRAY['a'::text, 'b'::text]))", ast.checkConstraint.parts.expression); // true
```

| Text of a schema | Definition |
| --- | --- |
| The default of a column | `ast.columnDefinition.parts.default.parts.expression` |
| The expression of a generated column | `ast.columnDefinition.parts.generated.parts.expression` |
| The type of a column | `ast.columnDefinition.parts.type` |
| The condition of a check | `ast.checkConstraint.parts.expression` |
| The columns and the predicate of an index | `ast.createIndex.parts.elements` and `ast.createIndex.parts.where` |
| The conditions of a policy | `ast.createPolicy.parts.using` and `ast.createPolicy.parts.withCheck` |

- An entry parses the value of the field, so `where` takes `id > 0` without the word `WHERE`. An entry whose own definition starts with a keyword needs that keyword: `ast.select.parts.orderBy` is `ast.orderBy` and takes `ORDER BY id`. The other definitions of this form are `with`, `distinct`, `into`, `locking`, `returning`, `onConflict`, `searchClause`, `cycleClause`, `tableSample` and `jsonFormat`, and the clauses of a column: `ast.columnDefinition.parts.default` takes `DEFAULT 0` and gives the `columnDefault` node, and `ast.columnDefinition.parts.default.parts.expression` takes `0`. An entry for a field that holds a list takes the whole list, so `ast.columnDefinition.parts.checks` is `ast.columnCheckList`. A field with options, a tablespace or an access method has no entry, because `relationOptions`, `tablespace` and `accessMethod` take a keyword that is no part of the node.
- `parts` is empty for a definition that gives a list, a value or a node of many kinds, such as `expression` and `tableConstraint`. A definition with the name of a kind has the parts of that kind, also if it can give other kinds: `ast.select.parts` has the parts of the `select` node, and `ast.conflictTarget.parts` those of the `conflictTarget` node.
- A field without an entry has no definition that parses its text. Most of these fields are single names, flags and words of a fixed set. The lists without a definition are `with.queries`, `select.windows`, the `columns` of `insert` and `mergeInsert`, `merge.whenClauses`, `returning.aliases`, `exclusionConstraint.elements`, `columnDefinition.options` and `indexElement.operatorClassOptions`.
- The `where` entry of `update` and `delete` does not accept `CURRENT OF c`. `ast.currentOf` parses that condition.

#### Adding a definition

A new definition is one line in `startRules` of `dialects/postgres/grammar/changes/start-rules.ts` and one constant in `dialects/postgres/src/query/ast.ts`, after the definitions of its parts. After the change, run `npm run generate -- postgres`. A test fails if the start tokens of the two files differ. A definition for a rule that the query statements already use costs two states of the tables in most cases. The most expensive one of these is `operator`, which costs 11 states. A definition for another rule adds the rules below it too: `tableConstraint` costs 137 states, the definitions of a column 125, `createPolicy` with `roleList` 45 and `createIndex` 43. All tables of the entry point have 3,413 states.

The tables of this entry point hold only these statement kinds and the rules of the definitions, and `npm run generate -- postgres` builds them (see `dialects.md`). The parse runs the grammar checks of the rules that these statements reach, so the entry point rejects what Postgres rejects. A statement with an error has the first error as Postgres reports it, and its CST has an `error` root, because this entry point has no error recovery. A statement of another kind is a syntax error, `syntax error at or near "<word>"`. The word is the first token of the statement, but a `CREATE` or `WITH` statement fails at the first token that no view or query allows, for example `table` in `create table t (a int)`.

### Names of a text

`readNames(kind, source)` gives the names that a text uses, for a tool that orders statements by what they read. A `query` is one query or one view definition. An `expression` is one expression or one column of an index.

```ts
import { readNames } from 'open-grammar/postgres/query';

readNames('query', 'with c as (select 1) select u.id from app.users u join c using (k)');
// { relations: [['app', 'users']], columns: [['u', 'id'], ['k']], sequences: [] }
readNames('expression', "nextval('seq') + price")?.sequences; // ['seq']
```

- `relations`: the relations of FROM clauses and the type names. A CTE is no relation.
- `columns`: the column references, the fields of a row, the plain columns of an index and the columns of `JOIN ... USING`.
- `sequences`: the texts of the first argument of `nextval`, `currval` and `setval`, and of a literal with a cast to `regclass`. Each text is in the list one time.
- The result is null for a text with a syntax error.

### Nodes, tokens and edits

A consumer can write its own logic from these parts:

- `walk(node, visitor)` visits a node and its descendants depth-first in source order. The visitor has a function per node kind, or `{ enter, exit }`, and the types `Visitor`, `NodePath` and `VisitResult` describe it. A function that returns `'skip'` does not visit the children, and `'stop'` ends the walk.
- `childrenOf(node)` gives the child nodes in source order. `walk` and `childrenOf` throw an error for a node kind that Postgres does not have, such as `pragma` of SQLite.
- `tokenize(source)` splits a text into tokens, as the lexer of Postgres does. Each token has `kind`, `start` and `end`, and whitespace and comments are tokens with `isTrivia: true`. `tokenValue(source, token)` gives the value of a token as the lexer passes it to the grammar, for example the content of a string without quotes and with its escapes applied.
- `applyEdits(source, edits)` replaces the range of each `TextEdit` (`start`, `end`, `text`) with its text. The edits can come in any order. Two insertions at one offset keep their order. Edits that overlap throw an error.

```ts
import { applyEdits, ast, parseAst, tokenize, walk } from 'open-grammar/postgres/query';

const columns: string[][] = [];
walk(parseAst('a + t.b * f(c)', ast.expression).ast!, { columnReference: (node) => void columns.push([...node.name]) });
columns; // [['a'], ['t', 'b'], ['c']]

const source = "select  'two  spaces'  ,  1";
const spaces = tokenize(source).tokens.filter((token) => token.kind === 'whitespace');
applyEdits(source, spaces.map((token) => ({ start: token.start, end: token.end, text: ' ' }))); // "select 'two  spaces' , 1"
```

### The AST is public API

The AST node types of an entry point are public API. Every node has `kind`, `start` and `end`, and `start` and `end` are UTF-16 offsets of the text. A change of the shape of a node is a breaking change and follows semver.

### Queries of views

`isSameQuery(left, right, options)` compares two queries by meaning. It is for the query of a view as the schema has it and as `pg_get_viewdef` gives it. The result is `true` for the same meaning, `false` for a difference, and `null` if the comparison cannot tell.

```ts
import { isSameQuery, type SchemaDescription } from 'open-grammar/postgres/query';

const schema: SchemaDescription = { schemas: [{ name: 'public', relations: [{ name: 'users', kind: 'table', columns: [{ name: 'id' }, { name: 'name' }] }] }] };
isSameQuery('select * from users', 'SELECT id, name FROM users', { schema }); // true
isSameQuery('select * from users', 'SELECT id FROM users', { schema }); // false
isSameQuery('select * from users', 'SELECT id FROM users'); // null
```

A caller must decide what `null` means for it. `null` is falsy, so `if (!isSameQuery(left, right))` treats a query that the comparison cannot read as a difference. Write the comparison with `true` or `false` instead:

```ts
if (isSameQuery(left, right, { schema }) !== false) keepView(); // keeps the view unless a difference is known
if (isSameQuery(left, right, { schema }) === true) skipCheck(); // skips the check only if the queries are known to be the same
```

- `options.schema` gives the tables with their columns in order. The comparison needs it for `*` and for a column without a qualifier in a query with more than one relation.
- These rewrites of Postgres make no difference: `*` as the list of columns, the relation before the name of a column, the name of every output column as its alias, the expression in place of a number or an output name in `GROUP BY` and `ORDER BY`, the casts that Postgres adds, a schema of the search path, and the rewrites of `isSameAst`.
- A cast that only one side has makes no difference, unless it is the whole expression of an output column. So `where age::text = '5'` is equal to `where age = '5'`.
- Two texts of one date or time are equal. A text without a time zone is equal to a text with the same date and time in any time zone, because Postgres stores the time zone of the session.
- The result is `null` if a text has a syntax error or is no single query, if a name cannot be resolved, and for the forms that Postgres stores in a way that the comparison does not build: `NATURAL JOIN`, `*` over `JOIN ... USING`, a column alias list of a table, `SIMILAR TO` and a locking clause.

The entry point has no completion, no knowledge, no highlighting, no schema and no expected set. Its bundle holds no code of these and no recovery. Of the other statements, it holds only what the definitions need. The sizes with esbuild (`--bundle --minify --format=esm --target=es2022`), measured with `node tools/measure-entry.ts`:

| Entry point | Raw | gzip -9 | brotli -q 11 | Of it, the tables (brotli) |
| --- | ---: | ---: | ---: | ---: |
| `open-grammar/postgres` | 1,087,207 | 225,134 | 185,303 | 76,763 |
| `open-grammar/postgres/query` | 451,867 | 117,496 | 99,474 | 39,376 |

The view statements cost 1,148 bytes brotli of the query entry point.

## Typed CST nodes

`CstNodes` of a dialect entry point, such as `open-grammar/postgres` or `open-grammar/sqlite`, has one type for each grammar rule of the dialect. Every dialect has its own `CstNodes`, and the readers are the same functions in all of them. The type of a rule is a union over the productions of the rule, and each member states the kind, the production and the children. `parse` returns the untyped `CstNode`, because a text with an error gives a repaired tree that the types do not describe. Cast a node of a text without errors one time, and every later read is typed.

```ts
import { childOf, createCstTransform, findChild, parse, utils, type CstNodes } from 'open-grammar/postgres';

const source = 'CREATE TABLE t (id int[], name text)';
const columns = utils.cst.findAll(parse(source).statements[0].cst, 'columnDef') as CstNodes['columnDef'][];

childOf(columns[0], 'ColId'); // CstNodes['ColId']
findChild(columns[0], 'Typename'); // CstNodes['Typename'] | null
// childOf(columns[0], 'where_clause') is a compile error, because columnDef has no such child.
```

`createCstTransform` builds any result from a CST. It takes one function for each rule that the result needs. A function gets the typed node of its rule and `transform`, which it calls on a child.

```ts
interface Results {
	columnDef: { name: string; type: string };
	ColId: string;
	Typename: string;
}
const transform = createCstTransform<CstNodes, Results>({
	columnDef: (node, transform) => ({ name: transform(childOf(node, 'ColId')), type: transform(childOf(node, 'Typename')) }),
	ColId: (node) => source.slice(node.start, node.end),
	Typename: (node) => source.slice(node.start, node.end),
});
columns.map((column) => transform(column)); // [{ name: 'id', type: 'int[]' }, { name: 'name', type: 'text' }]
```

A token keeps its own kind when the grammar reads it as something else. For example, SQLite reads the keyword `KEY` as a name in `select key from t`. The type of such a position lists every kind that can stand there, so `kind` of the token has a union type.

The transform calls itself for each level of the tree, so a very deep tree can exceed the call stack.

## The SQLite entry point

`open-grammar/sqlite` parses the SQL of SQLite 3.55.0 in its default build. It loads no code of the Postgres dialect.

```ts
import { createDocument, parse, tokenize } from 'open-grammar/sqlite';

parse('select a from t; select').errors[0].message; // 'incomplete input'
parse('selec 1').errors[0].message; // 'near "selec": syntax error'
tokenize('select 1').tokens.length; // 3
createDocument('select a from t').ast(0); // { kind: 'select', targets: [...], from: [{ kind: 'relation', name: ['t'], ... }], ... }
```

- `parse(source)` gives a `ParseResult`: one CST per statement and the errors. The root of a CST is `input`, and its terminator `;` is apart from it, as in Postgres. A syntax error has the message of SQLite and the range of the token that it names. A lexical error says `unrecognized token: "<text>"`. A check error comes from a check of the C code of parse.y, such as `unknown table option: x` or `LIMIT clause should come after UNION not before`. SQLite has no error codes, so the errors have no `code`. The parse repairs a statement after a syntax error, as the Postgres document does.
- `tokenize(source)` gives the tokens with the kinds of parse.y, such as `SELECT`, `ID`, `STRING` and `LP`, including whitespace and comments.
- `createDocument(source, options)` gives the `SqlDocument` of the Postgres document, with the same members and options: the statements, the errors, the AST, the summary, the name problems, the knowledge, the highlighting, the expected set and the completion. `update` parses only the statements whose text changed. `ast` gives the AST of every statement of SQLite. It throws `AstBuildError` for a statement with errors and for a statement that SQLite rejects in a way that the AST cannot hold. `ast-design.md` describes the nodes. [completion.md](completion.md#sqlite) describes the completion of SQLite.
- `summary(statement)` gives the `StatementSummary` of the Postgres document: the command, the writes and `returnsRows`. A statement without an AST has `writes` undefined, so it never looks like a read.

The summary of SQLite counts as a write every statement but a query, EXPLAIN and a PRAGMA that only reads. BEGIN, SAVEPOINT, ATTACH, DETACH, VACUUM, REINDEX, ANALYZE and the DDL write. The rules of PRAGMA come from SQLite 3.55.0:

- A PRAGMA without a value only reads its setting, but `optimize`, `wal_checkpoint`, `incremental_vacuum` and `shrink_memory` act, so they write.
- A PRAGMA with a value sets it, so it writes. The pragmas whose value is the object to read only read: `table_info(t)`, `table_xinfo`, `table_list`, `index_info`, `index_xinfo`, `index_list`, `foreign_key_list`, `foreign_key_check`, `integrity_check` and `quick_check`.
- A PRAGMA of another name writes, because the text cannot tell what it does.
- EXPLAIN does not run its statement, so it only reads. But SQLite applies some pragmas when it prepares them, such as `cache_size` and `query_only`, so EXPLAIN of a PRAGMA that writes also writes.
- A query that reads the table `pragma_optimize` writes, because SQLite runs the optimization. The write has the command `PRAGMA`.
- `returnsRows` of a PRAGMA tells whether SQLite gives rows for its name and form: `pragma user_version` gives rows, `pragma user_version = 1` gives none.

A function that a query calls, such as `load_extension` or the `writefile` of the shell, can still write, and the summary does not see it. A test compares the summary with the authorizer of SQLite on the corpus: no statement that SQLite prepares with a write action has a summary without writes.

The highlighting follows the classes of [Highlighting](#highlighting). A keyword that the statement uses as a name is an `identifier`, as `key` in `select key from t`. The name before `(` of a call is a `function`, also a table function in FROM. `true` and `false` in an expression are `boolean`, and the words that the grammar reads as names but a reader reads as keywords are `keyword`: STRICT and WITHOUT ROWID of a table, and STORED and VIRTUAL of a generated column. `format` with `keywordCase` changes the case of these words too.

The size of the bundle with esbuild, measured with `node tools/measure-entry.ts`:

| Entry point | Raw | gzip -9 | brotli -q 11 | Of it, the tables (brotli) |
| --- | ---: | ---: | ---: | ---: |
| `open-grammar/sqlite` | 261,804 | 86,048 | 73,779 | 9,600 |

The completion and the highlighting take about 15,800 bytes brotli of it, and the name problems about 14,900.

### Name problems of SQLite

`nameProblems()` follows the rules of [Name problems](#name-problems), with the name rules of SQLite. The messages are the ones of SQLite: `no such column: x`, `no such column: t.x`, `no such table: x`, `ambiguous column name: x` and `table t has no column named x`. A name keeps the spelling of the text in the message. The problems have no `code` and no `hint`, because SQLite gives neither. A replacement quotes a name with `"` when the lexer of SQLite would read it as something else, such as `"first name"` or the keyword `"order"`.

```ts
const document = createDocument('select emial from Users', { schema });
document.nameProblems();
// [{ kind: 'unknownColumn', message: 'no such column: emial', start: 7, end: 12, statement: 0,
//    replacements: [{ start: 7, end: 12, text: 'email', label: 'Users.email' }] }]
```

The description holds the schemas `main` and `temp`, and each attached database, with the names that `PRAGMA database_list` gives. `PRAGMA table_list` and `PRAGMA table_xinfo` give the relations and their columns. A relation is missing only when every schema that the name searches is described, so describe `temp` too, also when it is empty. Without `searchPath`, an unqualified name searches `temp`, then `main`, then the other schemas of the description in their order.

The rules of SQLite that differ from Postgres:

- Names compare without regard to the case of ASCII letters, also in quotes. `Users`, `USERS` and `"users"` are one name.
- `rowid`, `oid` and `_rowid_` are columns of every table, except a table WITHOUT ROWID (`hasSystemColumns: false`) and a table that has a column of that name, which hides only that name. A view and a subquery have no `rowid`. An unqualified `rowid` of a join is the `rowid` of the one table of the join that has it, and ambiguous when more tables have it.
- A name in double quotes that no column has is a string, and `true` and `false` are booleans when no column has the name. This is the setting of the default build of SQLite. A database with double-quoted strings off rejects such a name, and the document does not report it.
- An alias of the select list counts in WHERE, HAVING, ON, GROUP BY and ORDER BY, also inside an expression, when no column has the name. When two output columns have the name, ORDER BY takes the first one.
- A CTE sees every CTE of its WITH clause, also without RECURSIVE. SQLite does not look at the names of a CTE that no query uses.
- The ORDER BY of a compound select can name a column of any of its selects, or repeat the expression of one, so its names are never a problem.
- A table name alone is no value, `t.name` never calls a function, RETURNING has no `old` and `new`, and the columns of `excluded` need the qualifier.
- An output column without an alias that is not a column has the text of its expression as its name, such as `count(*)`. The document does not see that text, so a subquery or a CREATE TABLE AS with such a column has unknown columns.
- CREATE VIEW does not check the names of its query. SQLite checks them when a statement uses the view.
- `sqlite_schema`, `sqlite_master`, the other `sqlite_` tables, the `pragma_` functions, `json_each`, `json_tree`, `jsonb_each`, `jsonb_tree` and `dbstat` exist in every database, so their names are never missing.
- ATTACH in the text makes every unqualified name uncertain. CREATE VIRTUAL TABLE in the text makes every relation uncertain, because its module gives its columns.
- With a CREATE TABLE, CREATE VIEW, CREATE VIRTUAL TABLE or ALTER TABLE that has errors in the text, the document gives no name problems, because it cannot read what the statement defines.
- The names of queries, INSERT, UPDATE, DELETE and EXPLAIN are checked, the table of DROP TABLE and DROP VIEW without IF EXISTS, and the table of `x IN t`.
- CREATE INDEX checks its table and the columns of its keys and its WHERE, and CREATE TRIGGER checks its table. A missing table is named with the schema of the new object, as in `no such table: main.t`, except for a temporary trigger. SQLite checks the names of the steps of a trigger when the trigger runs, so they give no problems.
- ALTER TABLE checks its table and the column of DROP COLUMN and RENAME COLUMN, as in `no such column: "a"`. A table that the text only changes, and that neither the text nor the description defines, is missing.
- ANALYZE and REINDEX can name an index or a collation, which the description does not hold, so they give no problems. SQLite does not check the table of REFERENCES. PRAGMA and a table-valued function in FROM give no problems either.

`tests/sqlite/conformance/names.test.ts` compares the problems with SQLite on the statements of its test files (see the README there).

## The ClickHouse entry point

`open-grammar/clickhouse` parses and formats the SQL of ClickHouse 26.11. It loads no code of another dialect.

```ts
import { createDocument, parse, tokenize } from 'open-grammar/clickhouse';

parse("INSERT INTO t FORMAT CSV\n1,2\n\nSELECT 1").statements.length; // 2: the CSV data is one token of the INSERT
createDocument("SELECT * FROM url('http://example.com', CSV)").summary(0).writes; // one write: url sends a request
```

- `parse(source, options)` and `tokenize(source, options)` take `{ settingsAfterFormatInInsert, implicitSelect }`, the parse settings `allow_settings_after_format_in_insert` and `implicit_select` of the server. Both are false by default, as on the server.
- The inline data of an INSERT, after VALUES or after the name of the format, is one token `INSERT_DATA`, which the CST holds as text. `dialects/clickhouse/README.md` describes where it starts and ends.
- `format(source, options)` takes the options of [format.md](format.md) and the two parse settings. It keeps the inline data of an INSERT.
- `createDocument(source, options)` gives a document with the members of the Postgres document. The options are the options of the Postgres document and the two parse settings. `ast` gives the AST of every statement and throws `AstBuildError` for a statement with errors. `ast-design.md` describes the nodes. The rules of the name problems check nothing yet, and the completion offers the functions, types and settings of the server, but no names of the text.
- `summary` follows rules that come from runs on the server with readonly = 1 and readonly = 2. Queries, SHOW, DESCRIBE, EXISTS, CHECK and EXPLAIN without ANALYZE read. A call of a function that the server does not know, a table function that sends requests to another system or runs a program, such as `url`, `remote` and `executable`, the functions AI* and INTO OUTFILE are writes. KILL, BACKUP, SET and USE are writes too. A statement without an AST has `writes` undefined, so it never looks like a read.

## The SingleStore entry point

`open-grammar/singlestore` parses the SQL of SingleStore: MySQL with the syntax that SingleStore adds, written from the SingleStore documentation. No rule is checked against a SingleStore server yet (see `dialects/singlestore/README.md`). It loads the code of the MySQL dialect without its tables, and a consumer of `open-grammar/mysql` loads no code of SingleStore. It has no document, AST or format yet.

```ts
import { parse } from 'open-grammar/singlestore';

parse('SELECT data::address::$city, price :> INT FROM orders').errors; // []
```

- `parse(source)` and `tokenize(source)` take no options. The lexer reads the text as MySQL 5.7.32 with the default sql_mode, the version that SingleStore reports.
- A body of the procedural language, `AS [DECLARE ...] BEGIN ... END`, holds its semicolons without a DELIMITER line, as a body of MySQL does.
- An error has the message and the code `42000` of the MySQL dialect.

## The SQL Server entry point

`open-grammar/mssql` parses the T-SQL of SQL Server 2016 to 2025 and Azure SQL. It loads no code of another dialect, and it has no document, AST or format yet.

```ts
import { parse } from 'open-grammar/mssql';

parse('SELECT 1 SELECT 2\nGO\nPRINT 3').statements.length; // 4: two statements, GO, and PRINT in the next batch
```

- `parse(source, options)` and `tokenize(source, options)` take `{ quotedIdentifier }`, the setting of SET QUOTED_IDENTIFIER at the start of the text, on by default. `SET QUOTED_IDENTIFIER` in the text changes the reading of double quotes after it.
- A statement ends at `;` or where the next token cannot continue it, so a statement that is not the last one can have no terminator. GO at the start of a line is a statement of its own, `go_command`, with its count.
- `parse` reports the rules of a batch, such as `;` before THROW or CREATE VIEW alone in its batch, as the error of the statement that breaks them. `parseWith(mssqlDialect, source)` gives the statements without these rules. An error has the number of the error of the server as its `code`, such as `102` for a syntax error.

## The MySQL entry point

`open-grammar/mysql` parses the SQL of MySQL 8.0, 8.4 and 9.7. It loads no code of another dialect.

```ts
import { createDocument, parse, tokenize } from 'open-grammar/mysql';

const document = createDocument('SELECT a FROM t1 JOIN t2 JOIN t3 ON t1.id = t3.id', { sqlMode: 'ANSI_QUOTES' });
document.ast(0); // a select whose join tree is (t1 JOIN t2) JOIN t3 ON ...
```

- `parse(source, options)` and `tokenize(source, options)` take `{ sqlMode, version }`. `docs/dialects.md` describes the flags of sql_mode that change the parse.
- `createDocument(source, options)` gives a document with all the members of the Postgres document: the statements, the errors, the AST, the name problems, the highlighting and the completion (see [completion.md](completion.md#mysql)). The options are the options of the Postgres document, the options of `parse`, and `lowerCaseTableNames` (see below). The options of `parse` also decide what the text means: with ANSI_QUOTES `"x"` is a name, with PIPES_AS_CONCAT `||` joins strings, with NO_BACKSLASH_ESCAPES a backslash in a string is a backslash, and with REAL_AS_FLOAT the type REAL is FLOAT. The version decides which built-in functions and system variables the completion offers. `ast` gives the AST of every statement and throws `AstBuildError` for a statement with errors. `ast-design.md` describes the nodes. `summary` follows the rules of the summary of MySQL below. A statement without an AST has `writes` undefined, so it never looks like a read.
- `format(source, options)` formats MySQL SQL. It takes the options of `format.md` and the options of `parse`, because sql_mode and the version decide what the text means.
- `utils` has `utils.ast` and `utils.names` (see [utils.md](utils.md#mysql)).

### Name problems of MySQL

`nameProblems()` follows the rules of [Name problems](#name-problems), with the name rules of MySQL. The messages and the codes are the ones of the server, with the clause where the server names one: `Unknown column 'x' in 'field list'` (and `'where clause'`, `'on clause'`, `'group statement'`, `'having clause'`, `'order clause'`, `'window partition by'`, `'window order by'` and `'a table function argument'`), `Unknown column 't.x' in 'field list'`, `Column 'x' in field list is ambiguous`, `Table 'db.t' doesn't exist` and `Unknown table 't'` for `t.*`. The codes are the SQLSTATE values 42S22, 23000 and 42S02, as for the other MySQL errors of this library. MySQL gives no hints. A replacement and a suggestion quote a name with backticks when a supported version reserves the word, when the name has other characters than letters, digits, `_` and `$`, or when the lexer reads it as a number, such as `123` or `1e5`. SQL_BUFFER_RESULT and SQL_NO_CACHE get backticks too, because SELECT reads them as options.

```ts
const document = createDocument('select emial from users', { schema, lowerCaseTableNames: 0 });
document.nameProblems();
// [{ kind: 'unknownColumn', code: '42S22', message: "Unknown column 'emial' in 'field list'", start: 7, end: 12, statement: 0,
//    replacements: [{ start: 7, end: 12, text: 'email', label: 'users.email' }] }]
```

A schema of the description is a database. The first item of `searchPath` is the current database, which holds the tables of an unqualified name. Without `searchPath`, a description with one database besides `information_schema`, `mysql`, `performance_schema` and `sys` makes that database the current one. Else the current database is unknown, and no unqualified table is missing. A database that the description does not hold proves nothing, so a table of `information_schema` is never missing unless the description holds that database. The server compares the names of `information_schema` without regard to case for every value of lower_case_table_names, so with `lowerCaseTableNames: 0` no name of it is missing.

The rules of MySQL that differ from Postgres:

- Column names, aliases of the select list and window names compare without regard to case. Database, table, alias and CTE names follow `lowerCaseTableNames`: with 0 they compare with their case, as on Linux, and with 1 and 2 without it. The default is 1. With 0, a server with the value 1 or 2 would get a false problem for every name in another case, and with 1, a server with the value 0 gets one only for two tables whose names differ only in case.
- A column can have a database and a table before it, as in `db.t.c`. `t.*` of two tables named `t` means the first one.
- An alias of the select list counts in GROUP BY, HAVING and ORDER BY, also inside an expression and in a subquery of these clauses and of the select list, and not in WHERE, ON and the windows. HAVING takes the alias before the columns, and a bare GROUP BY name that more than one column has means the alias. ORDER BY of a bare name that two different output columns have is ambiguous, and so is GROUP BY.
- MySQL limits HAVING to the columns of GROUP BY, of the select list and of the aggregates. The document does not check this limit, so such a name is a miss and never a false problem.
- ON sees the tables of its join only, and a comma joins more loosely than JOIN. A derived table sees no other item of its FROM list, LATERAL and JSON_TABLE see the items before them. USING and NATURAL merge the columns of the same name.
- A CTE sees the CTEs before it in its WITH clause, also with RECURSIVE, and itself only with RECURSIVE. The document does not look at the names of a CTE that no query uses. A query of a set operation or in parentheses that has its own WITH sees no CTE of the WITH around it, and the WITH of the first query of a set operation counts for the whole set operation.
- The columns of VALUES are `column_0`, `column_1` and so on. An output column without an alias that is not a column has the text of its expression as its name, which the document does not see.
- The rows of INSERT ... VALUES and the values of INSERT ... SET see the columns of the target. The query of INSERT ... SELECT does not. ON DUPLICATE KEY UPDATE sees the target, the row alias with its column list, and the FROM items of an INSERT ... SELECT whose query is one select without GROUP BY. VALUES(a) there names a column of the target.
- Each SET item of an UPDATE finds the table of its column in the list of tables, also through an alias. ORDER BY of UPDATE and DELETE sees the table. The parser itself reports a table of a DELETE of several tables that the list does not have (error 1109).
- User variables, system variables, interval units, the type of GET_FORMAT and the strings of the default sql_mode are no columns. With ANSI_QUOTES, `"x"` is a column.
- The names of queries, INSERT, REPLACE, UPDATE, DELETE, CREATE TABLE ... SELECT without IF NOT EXISTS, CREATE VIEW, ALTER VIEW, and the queries of SET, DO and CALL are checked. The statements outside queries check the tables and columns that the server checks, each with the message of the server: LOAD DATA with its columns, HANDLER ... OPEN, ANALYZE, CHECK, OPTIMIZE and REPAIR TABLE, CACHE INDEX and LOAD INDEX (the server reports these in a row of the result), SHOW COLUMNS, SHOW INDEX, SHOW CREATE TABLE and VIEW, DESCRIBE, LOCK TABLES, FLUSH TABLES with a lock, ALTER TABLE with the columns of its actions and of AFTER, the keys of CREATE TABLE and the tables of its foreign keys for InnoDB, CREATE TABLE ... LIKE, CREATE INDEX, CREATE TRIGGER with the columns of NEW and OLD in its body, RENAME TABLE, TRUNCATE, DROP INDEX, DROP TABLE and DROP VIEW without IF EXISTS, and GRANT on a table with its columns, except a grant of CREATE or ALL. An index, a procedure, a handler and a grant are not in the description, so they give no problem. The other statements give no problems, also the statements in the bodies of stored programs and events.
- CREATE TABLE, CREATE TABLE ... SELECT and CREATE TABLE ... LIKE in the text define tables. CREATE VIEW and ALTER VIEW define views, and ALTER TABLE and RENAME TABLE change tables. A CREATE, ALTER or RENAME that the document cannot read, such as one with a syntax error, stops all name problems of the text, because the document does not know what it defines. USE makes every unqualified table uncertain, and CALL, PREPARE, EXECUTE and IMPORT TABLE make every table uncertain.

`tests/mysql/conformance/names.test.ts` compares the problems with MySQL 9.7.4 on the queries, the writes and the statements that name tables outside a query of the corpus (see the README in `tests/mysql/conformance/`).

### Summary of MySQL

The summary of MySQL counts as a write every statement but a query, SHOW, DESCRIBE, HELP, EXPLAIN of a query, EXPLAIN FOR CONNECTION and HANDLER ... READ. So CALL, DO, PREPARE, EXECUTE, HANDLER ... OPEN and CLOSE, SET of any variable (also SET GLOBAL, PERSIST and PASSWORD), LOAD DATA, LOCK TABLES, the transaction statements, KILL, FLUSH, RESET, ANALYZE TABLE and the other maintenance statements, the statements of administration and replication, and the DDL write. In a query, these parts write:

- A locking clause, such as `FOR UPDATE`, `FOR SHARE` and `LOCK IN SHARE MODE`, with `isLock`.
- `INTO OUTFILE` and `INTO DUMPFILE`, which write a file of the server.
- `INTO @variable` and `@variable := value`. A user variable is no part of the database, but a later statement of the session reads it, so the summary counts it as a write, as SET.
- A call of a function that is not built into all three supported versions, also a call with a database name such as `db.f()`. Such a name is a stored function or a loadable function, which can write. The write has the command `FUNCTION` and the range of the call.
- A call of a built-in function that changes the session or the server: `GET_LOCK`, `RELEASE_LOCK`, `RELEASE_ALL_LOCKS`, `LAST_INSERT_ID` with an argument and `UUID_SHORT`. `SLEEP` and `BENCHMARK` are reads.
- A table reference to a view that a statement before it in the text defines, when the query of the view calls such a function, also through another view of the text. The write has the command `FUNCTION` and the range of the reference.

EXPLAIN of INSERT, REPLACE, UPDATE and DELETE is a write, because a server with super_read_only refuses it, although EXPLAIN does not run the statement. EXPLAIN ANALYZE runs the query, so its locking clauses and INTO write. EXPLAIN without ANALYZE evaluates the assignments and the function calls of the query, so these write there too. `EXPLAIN ... INTO @variable` writes the variable. An optimizer hint `SET_VAR` changes a variable for one statement only, as the manual page "Optimizer Hints" says, so it makes no read a write.

What the text cannot decide counts as a write:

- Without the option `version`, a version comment `/*!NNNNN ... */` with a number above 80000 is a write of the command `VERSION COMMENT`, also when the parse with 9.7.4 skips it: the supported servers read such a comment differently, and a later server reads a comment with a higher number as SQL. A comment with a lower number, such as `/*!40101 ... */`, is SQL for every supported server, and the parse reads it. With the option, the parse reads the version comments as a server of that version does, and a skipped comment adds nothing. The splitter keeps the comments after the last statement as an empty statement of their own when they hold a version comment that the parse skips, also for a text of comments only, so `SELECT 1; /*!99999 DROP TABLE t */` has a second statement with the write `VERSION COMMENT`. Such a comment before or between statements is a write of the statement after it. Plain comments, hints and the version comments that the parse reads keep the statements that they have without it. With the option `version`, such an empty statement has the writes undefined, as any empty statement.
- Without the option `sqlMode`, a statement with a backslash or a double quote is parsed again with NO_BACKSLASH_ESCAPES and with ANSI_QUOTES, which can move the end of a string. The writes of such a reading count, and another split into statements is a write of the command `SQL_MODE`, also when a later statement of the split has an error, because a server with multi-statements runs the statements before it. A reading whose first statement has a parse error adds nothing, because the server then rejects the text.

A view whose definition is not in the text can call a function that writes. The summary cannot see it, so a query of such a view is a read. `dialects/mysql/tools/summary.ts` compares the summary with servers of the three versions: no statement of the corpus that the summary calls a read is refused by a server with super_read_only.

## The libSQL entry point

`open-grammar/libsql` parses the SQL of libSQL: SQLite 3.55.0 with the syntax that libSQL adds. libSQL itself is on SQLite 3.47.0, so the entry point also accepts the syntax that SQLite added after that version, such as `ALTER TABLE t ALTER COLUMN a DROP NOT NULL`. It loads no code of the Postgres dialect, and no tables of SQLite. `open-grammar/sqlite` loads no code of libSQL.

```ts
import { createDocument, format, parse } from 'open-grammar/libsql';

createDocument('create function f language wasm as x\'0061736d\'').ast(0).kind; // 'createUserFunction'
```

It has the exports of the SQLite entry point with the behavior of SQLite: the document with the schema option, the name problems, the completion and the highlighting, `parse`, `tokenize`, `format`, `utils` with `utils.ast`, the core types and the AST types of libSQL, `libsqlEditorDialect` and `libsqlDialect`. The words FUNCTION, LANGUAGE, RANDOM and READONLY are keywords, and each can still be a name. The summary of CREATE FUNCTION and DROP FUNCTION has the command `CREATE FUNCTION` and `DROP FUNCTION`, and each writes. The knowledge of the text follows the statements of libSQL: `ALTER TABLE t ALTER COLUMN a TO b ...` renames the column `a` to `b` when the names differ and gives it the type of the definition, CREATE FUNCTION defines a function, and DROP FUNCTION removes it. `ast-design.md` describes the nodes of libSQL.

| Entry point | Raw | gzip -9 | brotli -q 11 | Of it, the tables (brotli) |
| --- | ---: | ---: | ---: | ---: |
| `open-grammar/libsql` | 266,270 | 87,581 | 74,500 | 9,599 |

## The DuckDB entry point

`open-grammar/duckdb` parses the SQL of the legacy parser of DuckDB, the grammar of DuckDB 1.5 that DuckDB 2.0 keeps in the extension `legacy_parser`. A statement gets the first error as that parser reports it. The entry point has no AST, document, completion or highlighting yet. It loads no code of another dialect. `format(source, options)` takes the options of [format.md](format.md).

```ts
import { parse } from 'open-grammar/duckdb';

parse('select x -> x + 1 from t').errors.length; // 0
parse('select 1 from').errors[0].message; // 'syntax error at end of input'
```

| Entry point | Raw | gzip -9 | brotli -q 11 | Of it, the tables (brotli) |
| --- | ---: | ---: | ---: | ---: |
| `open-grammar/duckdb` | 741,951 | 138,825 | 114,495 | 58,399 |
