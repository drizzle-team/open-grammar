# Helpers for the trees

`utils` holds helpers for rule authors, such as the checks of a migration linter. Both `pg-parser/postgres` and `pg-parser/postgres/query` export it, with the same code. It has three groups:

- `utils.ast`: walk the AST and find nodes.
- `utils.cst`: walk the CST, and read tokens, comments and text.
- `utils.names`: ask what a name of a statement means, with the rules of Postgres.

A node has no parent link. A visitor gets the parent through the path.

## Find all function calls

```ts
import { createQueryDocument, utils } from 'pg-parser/postgres/query';

const document = createQueryDocument('select lower(name), count(*) from users');
const calls = utils.ast.findAll(document.ast(0), 'functionCall');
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

The other helpers: `find(node, kind)`, `some(node, test)`, `nodeAt(node, offset)` (the deepest node with its path), and `childrenOf(node)`. A child is any field value that is a node, or a list that holds nodes. The children are in source order, also where the field order differs. Nodes of a derived dialect work too, because the helpers read only `kind`, `start`, `end` and the fields.

## The CST

`utils.cst` has `walk`, `find`, `findAll`, `some` and `nodeAt` in the same shape, with rule names as kinds. The functions by rule name are called for nodes only. `enter` and `exit` are called for tokens too.

- `tokensOf(element)`: the tokens, without the zero-width tokens of the recovery.
- `commentsOf(source, element)`: the comments inside the element and directly before it.
- `textOf(source, element)`: the text from the first token to the last. `cstText` of `pg-parser/core` also gives the trivia before the first token.
- `cstOf(node)`: the CST element of an AST node.

## List the tables that a view reads

```ts
const view = createQueryDocument('create view active as select u.id from users u join public.orders o using (id)');
const analysis = utils.names.analyze(view.ast(0), { schema });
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

Two options describe a schema that is not exact. `partialRelations` holds relations of the description whose columns are not all listed: a name that such a relation does not list is `unknown`. `unorderedRelations` holds relations whose columns are all listed, but not in their order: a column alias list on such a relation gives `unknown` columns. The document uses both for the relations that its text defines.

For the problems of a whole text, with the messages of Postgres, use `nameProblems()` of the document (see [api.md](api.md#name-problems)).

The search path comes from `SchemaDescription.searchPath`, and the default is `public`. Postgres searches `pg_catalog` first. When the schema does not describe `pg_catalog`, a relation name that starts with `pg_` is `unknown`.

## Limits

- A function in FROM has unknown columns unless the query gives a column definition list, because the schema has no result types. The fields of a composite type are unknown too, so `(t.c).*` has unknown columns.
- The queries in a function body or a rule can see other names, such as parameters or the rows of the rule. A name there that no relation holds is `unknown`. A name outside all queries, such as in a CHECK constraint, is `unknown` too.
- A four-part name `database.schema.table.column` is `unknown`, because the analysis does not know the database name.
- The names of a `JOIN ... USING` list are strings in the AST, so `resolve` does not take them. A USING name that one side does not have gives no merged column.

## Bundle size

The groups are namespace re-exports, so Rollup and Rolldown keep only the helpers that a consumer uses. esbuild keeps all of `utils` (about 8 kB brotli) when a consumer uses any part of it. A consumer of `pg-parser/postgres/query` that does not use `utils` gets none of it from any bundler. `pg-parser/postgres` always holds `utils.names`, because `nameProblems()` of the document uses it.
