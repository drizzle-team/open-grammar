# Helpers for the trees

`utils` holds helpers for rule authors, such as the checks of a migration linter. Both `open-grammar/postgres` and `open-grammar/postgres/query` export it, with the same code. It has three groups:

- `utils.ast`: walk the AST and find nodes.
- `utils.cst`: walk the CST, and read tokens, comments and text.
- `utils.names`: ask what a name of a statement means, with the rules of Postgres.

`open-grammar/sqlite` exports `utils` with `utils.ast` only, which takes and gives SQLite nodes. `open-grammar/libsql` exports the same with libSQL nodes. `open-grammar/mysql` exports `utils` with `utils.ast`, which takes and gives MySQL nodes and whose `writesOf` follows the rules of the summary of MySQL (see `api.md`), and `utils.names` with the rules of MySQL (see [MySQL](#mysql) below). `open-grammar/clickhouse` exports `utils` with `utils.ast`, which takes and gives ClickHouse nodes and whose `writesOf` follows the rules of the summary of ClickHouse. The helpers of `utils.ast` are the same code in all entry points, and each entry point gives them the node types of its dialect.

A node has no parent link. A visitor gets the parent through the path.

## Find all function calls

```ts
import { parse, utils } from 'open-grammar/postgres/query';

const ast = parse('select lower(name), count(*) from users').ast!;
const calls = utils.ast.findAll(ast, 'functionCall');
calls.map((call) => call.name.join('.')); // ['lower', 'count']
```

`walk(node, visitor)` visits the node and its descendants depth-first in source order. A visitor has a function per node kind, and TypeScript gives the node its type: in `columnReference(node, path)`, `node` is a `ColumnReference`. A function for a kind can also be `{ enter, exit }`. `enter` and `exit` of the visitor are called for every node. A function returns `'skip'` to leave out the children of the node, or `'stop'` to end the walk.

```ts
utils.ast.walk(ast, {
	columnReference(node, path) {
		if (path.closest('join') !== null) console.log(node.name, path.parent?.kind, path.field, path.index);
	},
	subquerySource: () => 'skip',
});
```

The path has `parent`, `field`, `index` (null for a single child), `ancestors` (the root first) and `closest(kind)`. `ancestors` is built on use, so a walk over a deep tree stays fast. The walk uses its own stack, so a chain of 10,000 `UNION` items does not overflow.

`rewrite(node, rules)` returns a changed copy of a tree, and `nodeFrom(source, kind, fields)` creates a node for it. See "Nodes, tokens and edits" in [api.md](api.md).

The other helpers: `find(node, kind)`, `some(node, test)`, `nodeAt(node, offset)` (the deepest node with its path), and `childrenOf(node)`. A child is any field value that is a node, or a list that holds nodes. The children are in source order, also where the field order differs. The helpers read the child fields of a node kind from the schema of the dialect, so walk an AST with the helpers of the dialect that built it. A node of a kind that the dialect does not have, such as a node that a caller made, is walked by all its fields.

## Check that a statement only reads

`writesOf(statement)` gives the nodes that make a statement more than a read, in source order. An empty list means a query, SHOW, or EXPLAIN of a statement that it does not run.

```ts
utils.ast.writesOf(ast).map((node) => node.kind);
// select * from users                                       []
// with x as (delete from users returning *) select * from x  ['delete']
// select * into copy from users for update                   ['into', 'lockingClause']
// set x = 1                                                  ['set']
```

A function that a query calls can still write. Only a read-only transaction stops that.

In `open-grammar/sqlite` and `open-grammar/libsql`, `writesOf` follows the rules of the summary (see `api.md`): a PRAGMA that only reads, such as `pragma table_info(t)`, gives an empty list, a PRAGMA that sets a value is its own node, also inside EXPLAIN, and a query that reads the table `pragma_optimize` gives the node of that table.

## The CST

`utils.cst` has `walk`, `find`, `findAll`, `some` and `nodeAt` in the same shape, with rule names as kinds. The functions by rule name are called for nodes only. `enter` and `exit` are called for tokens too.

- `tokensOf(element)`: the tokens, without the zero-width tokens of the recovery.
- `commentsOf(source, element)`: the comments inside the element and directly before it.
- `textOf(source, element)`: the text from the first token to the last. `cstText` of `open-grammar/parser` also gives the trivia before the first token.
- `cstOf(node)`: the CST element of an AST node.

## List the tables that a view reads

```ts
const view = parse('create view active as select u.id from users u join public.orders o using (id)').ast!;
const analysis = utils.names.analyze(view, { schema });
analysis.relations().map((usage) => `${usage.schema}.${usage.name} ${usage.access}`);
// ['public.users read', 'public.orders read']
```

`relations()` gives the relations of the database that the statement reads and writes. CTE names are not in the list. Each entry has its `status` in the schema (`found`, `missing` or `unknown`), its `access` and its `references`.

## Report a column that the schema does not have

```ts
const analysis = utils.names.analyze(ast, { schema });
for (const reference of utils.ast.findAll(ast, 'columnReference')) {
	const result = analysis.resolve(reference);
	if (result.kind === 'unresolved') report(reference, `Column ${reference.name.join('.')} does not exist.`);
	if (result.kind === 'ambiguous') report(reference, `Column ${reference.name.join('.')} is ambiguous.`);
}
```

`resolve` of a column reference gives one of these results:

- `column`: the relation that holds the column, the column name and the field names after it, as in `(t.c).f`. Through a join, the relation is the joined relation. A column that `JOIN ... USING` merges also has `mergedWith`.
- `wholeRow`: a relation name used as a value, as in `select t from t`.
- `output`: a name in ORDER BY, GROUP BY or DISTINCT ON that means an output column.
- `ambiguous` with the candidates, or `unresolved`.
- `unknown`: the statement and the schema do not give enough information. Without a schema, a name that depends on the columns of a table is `unknown`. The analysis never guesses.

`resolve` of a relation in FROM, of the target of UPDATE, DELETE or MERGE, or of an INSERT statement gives a `cte`, or a `relation` with its status in the schema. `resolve` of `t.*`, of an INSERT or SET column, and of a window name works too.

`scopeOf(node)` gives the query level of a node: its relations in order, its CTEs and its parent level. Each relation has a `kind` (`table`, `cte`, `subquery`, `function`, `tableFunction`, `join`, `excluded`, `old` or `new`), a `role` (`from`, `target` or `mergeSource`), its names, and its `columns` with `isComplete`. `referencesTo(target)` gives the nodes that refer to a CTE, to a relation of a scope, or to a relation of the database.

The rules follow Postgres, and a test compares them with Postgres itself: CTE visibility, a CTE that hides a table, LATERAL, FROM items to the left only, the namespace of `ON`, `JOIN ... USING` and join aliases, output names in ORDER BY and GROUP BY, RETURNING with OLD and NEW, `excluded`, UPDATE ... FROM, DELETE ... USING, MERGE, system columns, column alias lists, VALUES and set operations. `t.f` can call a function `f(t)`. So a missing column after a relation name is `unknown` when the schema has a function with that name. It is `unknown` too when a schema of the search path has no `functions` list, so give that list for this check.

The description says itself where it is not complete (see [Incomplete descriptions](api.md#incomplete-descriptions)). A relation with `isPartial` gives `unknown` for a name that it does not list. A relation with `isColumnOrderKnown: false` lists all its columns, but not in their order, so a column alias list on it gives `unknown` columns. A schema with `isPartial` gives `unknown` for a relation that it does not list. With `isSearchPathKnown: false`, an unqualified relation name that more than one schema has is `unknown`. The document sets these flags on the relations and the schemas that its text defines.

For the problems of a whole text, with the messages of Postgres, use `nameProblems()` of the document (see [api.md](api.md#name-problems)).

The search path comes from `SchemaDescription.searchPath`, and the default is `public`. Postgres searches `pg_catalog` first. When the schema does not describe `pg_catalog`, a relation name that starts with `pg_` is `unknown`. A relation in a schema that the description does not hold is `unknown`, and so is a name with a database, such as `otherdb.public.users`.

`findRelation(name, schema)` looks up a relation name in a description by the same rules, without a statement. It gives the same result as `resolve` of a relation that no CTE hides: `found` with the relation, `missing`, or `unknown`.

## Name an output column

`outputColumnName(expression)` of Postgres gives the name of a select list column without an alias. It takes an `Expression` node.

```ts
import { ast, parseAst, utils } from 'open-grammar/postgres/query';

const nameOf = (source: string) => utils.names.outputColumnName(parseAst(source, ast.expression).ast!);
nameOf('count(*)'); // 'count'
nameOf("'x'::text"); // 'text'
nameOf('a + 1'); // null
nameOf('(select * from t)'); // undefined
```

The result is `null` when Postgres names the column `?column?`. It is `undefined` when the expression does not show the name: for `*`, which can give many columns, and for a subquery that selects `*` from a table.

## Limits

- A function in FROM has unknown columns unless the query gives a column definition list, because the schema has no result types. The fields of a composite type are unknown too, so `(t.c).*` has unknown columns.
- The queries in a function body or a rule can see other names, such as parameters or the rows of the rule. A name there that no relation holds is `unknown`. A name outside all queries, such as in a CHECK constraint, is `unknown` too.
- A relation name with a database, `database.schema.table`, and a four-part column name `database.schema.table.column` are `unknown`, because the analysis does not know the database name.
- The names of a `JOIN ... USING` list are strings in the AST, so `resolve` does not take them. A USING name that one side does not have gives no merged column.

## MySQL

`utils.names` of `open-grammar/mysql` has `analyze(statement, options)` and `findRelation(name, schema, lowerCaseTableNames)` with the rules of MySQL. The options of `analyze` take `lowerCaseTableNames` besides `schema`, with the default 1 (see [Name problems of MySQL](api.md#name-problems-of-mysql)). A schema of the description is a database, and the first item of `searchPath` is the current database. An UPDATE or DELETE of MySQL has no single target: `resolve` of a SET column gives the table of the list that has the column, and `relations()` gives `write` for the tables that a SET item changes, for the tables that a DELETE names, and for the one table of a DELETE without names.

```ts
import { createDocument, utils } from 'open-grammar/mysql';

const ast = createDocument('update t as v join u on v.a = u.a set v.b = d').ast(0);
const analysis = utils.names.analyze(ast, { schema });
analysis.relations().map((usage) => `${usage.name} ${usage.access}`); // ['t write', 'u read']
```

## Bundle size

The groups are namespace re-exports, so Rollup and Rolldown keep only the helpers that a consumer uses. esbuild keeps all of `utils` (about 8 kB brotli) when a consumer uses any part of it. A consumer of `open-grammar/postgres/query` that does not use `utils` gets none of it from any bundler. `open-grammar/postgres` always holds `utils.names`, because `nameProblems()` of the document uses it.
