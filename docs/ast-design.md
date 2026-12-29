# AST design

The AST follows ADR 0001. This document makes its rules concrete. `dialects/postgres/src/ast/index.ts` exports `buildAst(source, statement)`, `AstBuildError`, `AstNotImplementedError`, `hasStatementBuilder` and all types.

`buildAst` builds one statement of a parse result. It throws `AstBuildError` if the statement has errors, a repair or no content (the empty statement of `;;`), and if the statement repeats a clause and the server rejects the repeat (see "Clauses"). It throws `AstNotImplementedError` (with `cstKind`) if no builder covers the statement kind.

`dialects/sqlite/src/ast/index.ts` exports `buildAst` with the same errors for SQLite. The section "SQLite" below gives its forms, and the section "libSQL" the forms of `dialects/libsql/src/ast/index.ts`. `dialects/mysql/src/ast/index.ts` exports `buildAst(source, statement, options)` for MySQL, and the section "MySQL" gives its forms. `dialects/duckdb/src/ast/index.ts` exports `buildAst` for DuckDB, and the section "DuckDB" gives its forms. The rules of the sections "Nodes", "Shared nodes", "Positions" and "Deep statements" hold for all dialects, and the other sections are about Postgres.

## Nodes

- A node is a plain object. `kind` is the first field and is a camelCase noun, such as `select` or `binaryExpression`. Field names are camelCase full words.
- The schema of the dialect defines each node (see "The schema"). Each node type is an `interface` with the type of its schema entry, and has only `readonly` fields and `readonly T[]` lists.
- `NodeBase` gives `start` and `end` (UTF-16 offsets) and `cst`, the CST element of the node. `cst` is not enumerable, so `JSON.stringify` and `assert.deepStrictEqual` skip it.
- Every field is always present. An absent single child is `null`. An absent list is `[]`. Never use `undefined` or optional fields.
- A boolean reads as a yes/no question: `isNegated`, `isLateral`, `hasOrdinality`, `hasUniqueKeys`. It is `false` when the clause is absent, or null if the clause also has a form that says no (see "Clauses").
- A choice of more than two values is a string union of camelCase words, such as `'asc' | 'desc' | 'using'` or `'notMatchedBySource'`.
- A child type is narrow: a named union such as `Expression`, `FromItem` or `SelectStatement`, or one node type. There is no "any node" type.
- A field never uses the names `kind`, `start`, `end` or `cst` for data. A window frame has `startBound` and `endBound` for this reason.

## Clauses

A clause of a statement or of a column is a field with a name. The AST does not hold the order of the clauses, because the server ignores it. The clauses of `a int DEFAULT 1 NOT NULL` and `a int NOT NULL DEFAULT 1` give the same fields.

- A clause is a node if it can have a name, has more than one part, or can repeat. `columnDefinition.default` is a `columnDefault` node with `name` and `expression`. The presence of the node is the flag: `notNull` is a `columnNotNull` node or null.
- A clause that is one expression or one value in a fixed place is the expression or the value itself: `select.where`, `createRole.connectionLimit`.
- A clause that is only keywords is a boolean or a word. If the text can set it, unset it or say nothing, the field is `true`, `false` or null: `sequenceOptions.isCyclic` for CYCLE, NO CYCLE and no clause. Null always means that the text does not have the clause.
- A clause that the server accepts more than one time with different content is a list: `checks` and `references` of a Postgres column, `settings` of a function.
- A repeat that the server rejects throws `AstBuildError`, and the message names the clause: `a int DEFAULT 1 DEFAULT 2` in Postgres. DuckDB does this for the options of a sequence and for COLLATE.
- A repeat that the server accepts gives one value. The last clause decides where the server uses the last one: the modes of a Postgres transaction, DEFAULT and COLLATE of a column in SQLite and libSQL, `USING COMPRESSION` in DuckDB, and in MySQL the attributes of a column, the characteristics of a routine or a library, and the table options with a field. For the other clauses, such as two `NOT NULL` with different names in Postgres, the first one decides.
- If one of two equal clauses has a name, the AST has the clause with the name.
- A list stays a list where the order has a meaning or where the set of names is open: the actions of ALTER TABLE, `WITH (...)` options, and the MySQL table options without a field.

The same concept has the same field name and the same node kind in all dialects.

## The schema

`dialects/<name>/src/ast/schema.ts` is the only source of the node shapes of a dialect. The TypeScript types, the check of the node shape in the audit and the child fields of the walk come from it. ADR 0009 gives the reasons.

```ts
export const schema = defineNodes({
	groups: {
		fromItem: ['relation', 'subquerySource', 'functionSource', 'rowsFrom', 'xmlTable', 'jsonTable', 'join'],
	},
	nodes: {
		tableSample: {
			method: 'qualifiedName',
			arguments: 'expression[]',
			repeatable: 'expression?',
		},
	},
});
```

`nodes` has the fields of each kind. `groups` names the unions of kinds, and a group can hold other groups. The value of a field is one of these forms:

- A name: a kind, a group, or one of `string`, `number`, `boolean` and `qualifiedName`. After the name, `?` allows null and `[]` makes a list. `'number?[]'` is a list whose items can be null.
- `['asc', 'desc', null]`: one of these words, here with null.
- `{ listOf: ['insert', 'update'] }`: a list of words.
- `{ words: ['none', null], or: 'numberValue' }`: one of these words or the named type, here also with null.
- `{ anyOf: ['typeName', 'string'] }`: one of several named types.

The comment of a field is in the schema, and the editor shows it on the field of the type. The comment of a node is on its interface in `types/`, because TypeScript shows no comment of a schema key on an interface. `npm run build` runs `tools/add-field-comments.ts`, because TypeScript leaves the comments of a spread object from another file out of the published types.

To add a node:

1. Add the kind with its fields to `nodes`, and add the kind to its groups.
2. Add the interface to the type file of its family: `export interface TableSample extends NodeOf<'tableSample'> {}`. The compiler prints this name in messages.
3. Add a line for the kind to the map in `types/nodes.ts`. A missing line and a line with the type of another kind are compiler errors.

To change a field, change it in the schema. The compiler reports a wrong name in the schema at its field.

`childFields` in the same file lists the fields of each kind that can hold nodes. `childFieldsOf` computes it from the schema one time, when the module loads, and the walk reads it. Two children with the same start keep the order of the fields in the schema.

A bundle that walks an AST holds the schema, which takes about 11 KB gzip of each Postgres entry. A bundle without a walk, for example one that imports only `parse`, does not hold it. An import of `schema` from `src/` must be `import type`, except in the schema of another dialect. Code that walks imports `childFields`.

## Shared nodes

ADR 0006 gives the rules. The fields of the shared nodes are objects in `shared/ast/`: `expressions.ts`, `queries.ts`, `tables.ts` and `utility.ts`. The schema of a dialect spreads the object and adds the fields that only this dialect has:

```ts
relation: {
	...sharedRelation,
	isOnly: 'boolean',
	tableSample: 'tableSample?',
},
```

A name in a shared object means the kind or the group of the dialect that spreads the object. `alias: 'alias?'` in `sharedRelation` is the alias node of Postgres in the Postgres schema and the alias node of SQLite in the SQLite schema.

A shared node without fields of a dialect, such as `ColumnReference`, has its interface in `shared/ast/`, and the dialects re-export it. The shared constructs are the literals except bit strings, column references, `*`, parameters, the operators, AND, OR, NOT, IS NULL, IS DISTINCT FROM, LIKE, BETWEEN, IN, EXISTS, subqueries, rows, CASE, CAST, COLLATE, function calls, sort items and windows; SELECT, VALUES, the set operations, targets, WITH, FROM items (relation, subquery, function, join), the SET items, RETURNING, index elements, ON CONFLICT, INSERT, UPDATE and DELETE; column definitions with their constraints, CHECK in a table, CREATE TABLE, CREATE TABLE AS, CREATE VIEW, CREATE INDEX and CREATE TRIGGER; and BEGIN, COMMIT, ROLLBACK, the savepoint statements, DROP with its `objectName`, and EXPLAIN. A new shared construct moves the fields that all dialects have into a shared node, and each dialect with the construct must have a kind or a group for each name in the shared node.

## Names

The rules of this section are those of Postgres. SQLite keeps the spelling of a name (see "SQLite").

- An identifier is a `string` as Postgres sees it: downcased unless quoted, `U&"..."` decoded, a keyword in lower case.
- Every dotted name is a `QualifiedName`, which is `readonly string[]` with the object name last: `['public', 'users']`. This holds for relations, types, functions, collations, operator classes and operators. The raw parser accepts any number of parts in `any_name`, `func_name` and `columnref`, so a fixed `{ schema, name }` cannot hold all valid input.
- An absent dotted name is `null`, as for any single child.
- An operator name is a `QualifiedName` with the symbol last: `['+']`, `['pg_catalog', '+']`. `!=` is `<>`. `OPERATOR(+)` is `['+']`.

## Types

A `typeName` node has `name`, `modifiers` (expressions), `arrayBounds` (`null` for `[]`), `isSetOf`, `intervalFields` and `isColumnTypeReference` (`x%TYPE`). The keyword types use the internal names of `gram.y` without the `pg_catalog` schema:
`int`/`integer` -> `int4`, `smallint` -> `int2`, `bigint` -> `int8`, `real` and `float(1..24)` -> `float4`, `float`, `float(25..53)` and `double precision` -> `float8`, `decimal`/`dec`/`numeric` -> `numeric`, `boolean` -> `bool`, `char`/`character`/`nchar` -> `bpchar`, `varchar`/`character varying` -> `varchar`, `bit varying` -> `varbit`, `timestamp with time zone` -> `timestamptz`, `time with time zone` -> `timetz`, `json` -> `json`.

- A written generic name stays as written: `int4` is `['int4']`, quoted `"char"` is `['char']`, `pg_catalog.int4` is `['pg_catalog', 'int4']`.
- `char` and `bit` without a length have the implied modifier `1`, as in Postgres. A typed literal such as `char 'x'` has no length.
- `interval day to second(3)` has `intervalFields: 'dayToSecond'` and `modifiers: [3]`.

## Canonical forms

One construct has one form. These spellings give the same AST:

- Keyword case, white space, comments and redundant parentheses (in expressions, around selects and around joins).
- `x::t`, `CAST(x AS t)` and typed literals `t 'x'` (all `cast`). `TREAT` is its own node.
- String forms `'x'`, `E'x'`, `$$x$$`, `U&'x'`; integers `16`, `0x10`, `1_6`. `X'1F'` is `B'00011111'`. A minus before a numeric literal folds into it.
- `AND` and `OR` chains are flattened. `ISNULL` is `IS NULL`. `IS JSON` is `IS JSON VALUE`. `IS NORMALIZED` and `NORMALIZE(x)` use the form `nfc`.
- `SOME` is `ANY`. `x LIKE ANY (...)` uses the operator `~~` (`!~~`, `~~*`, `!~~*` for the other forms).
- `TRIM(x)` has the side `both`. `EXTRACT('YEAR' FROM x)` is `EXTRACT(year FROM x)`.
- `OVERLAY(a, b, c)`, `SUBSTRING(a, b)` and `JSON_OBJECT('k', v)` with commas are function calls of `pg_catalog.overlay`, `pg_catalog.substring` and `pg_catalog.json_object`.
- `ROW(a, b)` is `(a, b)`. `ARRAY[[1], [2]]` has inner `arrayConstructor` nodes.
- `SELECT ALL`, `UNION DISTINCT`, `LIMIT ALL`, `FOR READ ONLY`, `ASYMMETRIC`, `OUTER`, `INNER`, `AS` before an alias, `t *` and `ONLY (t)` add nothing.
- `TABLE t` is `SELECT * FROM t`. `LIMIT n`, `FETCH FIRST n ROWS ONLY` and `OFFSET n ROWS` are one form. `FETCH FIRST ROW` has the implied count 1.
- An outer `ORDER BY`, `LIMIT`, `WITH` or locking clause of `(SELECT ...)` goes into the select inside the parentheses.
- A frame with one bound has the implied end `CURRENT ROW`. `EXCLUDE NO OTHERS` is `exclusion: null`.
- `CYCLE ... SET c USING p` has the implied values `true` and `false`.
- `TEMP`, `LOCAL TEMP` and `GLOBAL TEMP` are `temporary`. `WHEN NOT MATCHED` is `notMatchedByTarget`.
- `EMPTY` is `EMPTY ARRAY`. `isAbsentOnNull` is false for `JSON_OBJECT` and true for `JSON_ARRAY` without a clause. `WITH WRAPPER` is `WITH UNCONDITIONAL ARRAY WRAPPER`.
- `(a)` in an index element is the column `a`. Named arguments `=>` and `:=` are one form.

The AST keeps what changes meaning, also when it looks like spelling: `(a).b` (field of a composite) differs from `a.b` (column of a table), `SET (a) = ...` (`multipleAssignment`) differs from `SET a = ...`, `OVER w` differs from `OVER (w)`, and `CROSS JOIN` differs from `JOIN ... ON true`. `USER`, `CURRENT_USER` and `CURRENT_ROLE` stay apart, because their result columns have different names. A missing JSON `wrapper` or `quotes` clause is `null`, because a JSON_TABLE column without them works as JSON_VALUE.

## Positions

- A node has the range of its CST element, without the trivia before the first token.
- A node built from part of a CST element has an explicit range (`createNodeAt`), such as the column reference `t.a` in `t.a[1]`.
- A node that the SQL implies but does not write (`createImpliedNode`) has zero width at the end of the CST element that implies it.
- The target of INSERT is an `insertTarget` node with the range of the written table name. Its alias is the `alias` field of `insert`.
- When parentheses are dropped, the inner node keeps its own range. A select with clauses outside its parentheses covers the whole `select_no_parens`.

## Deep statements

The parser builds the CST without recursion, so a long statement gives a deep CST. A builder that recurses once per level overflows the stack of the runtime at a few thousand levels.

- A chain that the parser nests on one side is a loop with an explicit list: the rows of `VALUES` (`childrenOfKind`), a left-deep chain of joins, set operations, binary operators, `AND` and `OR`, casts and redundant parentheses. `expressionLocation` follows the first operand in a loop for the same reason. These chains work at 100,000 levels.
- Nesting that the SQL writes, such as a subquery in a subquery, a function call in a function call or a right-deep join, recurses. In Node 24 with the default stack, the build fails at about 700 to 2,300 levels, depending on the construct.
- `JSON.stringify` and `assert.deepStrictEqual` recurse too. They overflow on the AST of a chain of about 6,000 casts or joins, although the AST builds. This is a limit of the runtime. A consumer of such an AST needs a walk with an explicit stack.

## Adding a statement family

Files of a family (here `tables` as an example):

- `dialects/postgres/src/ast/schema.ts`: the fields of the nodes and the group `tableStatement`, which is part of the group `statement`.
- `dialects/postgres/src/ast/types/tables.ts`: the interface of each node with its comment, and the type `TableStatement` of the group. `types/index.ts` exports the file.
- `dialects/postgres/src/ast/statements/tables.ts`: the builders of the statement kinds of the family, as the record `tableBuilders`. `index.ts` puts the records of all families into `postgresBuilders`. Nothing registers on load, so the package has no side effects, and an entry point imports only the families that it needs.
- `tests/postgres/ast/tables.test.ts`: the tests. A new helper of shared use goes into `dialects/postgres/src/ast/build/`.

Add a builder for each statement kind, keyed by the child kind of `stmt`:

```ts
export const tableBuilders: BuildersByKind = {
	CreateStmt: buildCreateTable,
};
```

A builder is `(ctx: BuildContext, node: CstNode) => Statement`. Pass `ctx` down to every builder. `createAstBuilder(tables, builders)` in `builder.ts` makes the AST build for the CSTs of one set of tables, with the builders of an entry point. The context holds the source, the production texts of these tables and the builders.

The shared CST helpers are in `shared/ast/cst.ts`, and `dialects/postgres/src/ast/cst.ts` gives the `BuildContext` of Postgres. The shared helpers:

- `productionOf(ctx, node)` gives the right side of the production, such as `'a_expr IS NOT NULL_P'` or `''` for an empty one. Switch on it, and end every switch with `throw unexpectedNode(node)`.
- `childOf(node, kind)` returns a child or throws. `findChild` returns a child or `null`. `findFilledChild` also gives `null` for an empty optional rule.
- `hasToken(node, ...kinds)` tests the direct child tokens. Name the lookahead kinds too: `NOT_LA`, `WITH_LA`, `WITHOUT_LA`, `NULLS_LA`, `FORMAT_LA`.
- `tokenAt(node, index)` and `sourceText(ctx, element)`.
- `createNode<T>(cst, fields)`, `createNodeAt<T>(cst, start, end, fields)` and `createImpliedNode<T>(cst, fields)` make nodes.

The CST helpers of Postgres in `dialects/postgres/src/ast/cst.ts`, which the grammar checks share:

- `childrenOfKind(list, itemKind)` gives the items of a list without the separators, in the written order. Most list rules give one flat node. Some list rules nest once per item, because their recursive production has a nonterminal between the items or more than 3 symbols: `values_clause`, `opt_array_bounds`, `transform_type_list`, `pub_except_obj_list` and `routine_body_stmt_list`. `childrenOfKind` walks into the nested node of the same kind, so it gives all items for these rules too. `opt_array_bounds` needs its own walk, because `[]` has no `Iconst`.
- `wordOf(ctx.source, node)` gives the value of a one-token rule (`ColId`, `ColLabel`, `name`, `Sconst`, ...). `valueOf(ctx.source, token)` gives the value of a token, also for `U&` tokens. `integerOf(ctx.source, node)` parses an `Iconst`.
- `nodeAt(node, index)` takes a child node by index. Use `nodeAt` and `tokenAt` only where a kind lookup cannot tell two children apart.

Shared builders: `buildQualifiedName`, `buildNameList`, `buildQualifiedNameList`, `buildOperatorName` (`build/names.ts`); `buildTypeName`, `buildFunctionType` (`build/type-names.ts`); `buildExpression`, `buildExpressionList`, `buildOptionalExpression`, `buildIndirectionSteps` (`build/expressions.ts`); `buildFunctionExpression`, `buildFunctionArgument`, `buildSortClause`, `buildSortList`, `buildNullsOrder` (`build/functions.ts`); `buildSelectStatement`, `buildPreparableStatement`, `buildFromList`, `buildRelationExpression`, `buildTargetList`, `buildWhere`, `buildOptionalWithClause`, `buildFunctionColumns`, `buildLockingStrength` (`build/queries.ts`); `buildIndexElement`, `buildSetClauses`, `buildReturning` (`build/dml.ts`); `buildDefinition`, `buildRelationOptions`, `buildDefinitionElement`, `buildDefinitionArgument`, `buildNumericOnly` (`build/options.ts`). A statement that holds another statement, such as `EXPLAIN` or `CREATE SCHEMA`, calls `buildPreparableStatement` or `buildStatementNode` from `builder.ts`.

Rules that several families use have one owner. The owner writes the types into its family type file and the builder into its own file under `build/`, such as `build/roles.ts`. The other families import them. Type names must be unique across all type files, because `types/index.ts` exports them all.

- A: column definitions (`columnDef`), table constraints (`TableConstraint`, `ColConstraint`), also for domains and foreign tables.
- B: function signatures (`function_with_argtypes`, `func_args`), also for GRANT, COMMENT and DROP.
- C: role names (`RoleSpec`, `role_list`) and privileges, also for OWNER TO and policies.
- D: setting values (`var_value`, `var_list`, `set_rest`), also for ALTER ROLE SET and function SET clauses, and the object types of DROP, COMMENT and SECURITY LABEL (`object_type_any_name`, `object_type_name`).

Testing: use `tests/postgres/ast/helpers.ts`. Compare `statementData(sql)` or `expressionData(text)` (the AST without offsets) with the expected data written out, add a few offset checks, and use `assertSameAst` for spellings that must give one AST. Then run `node tests/kit/ast-audit.ts postgres`. The audit checks that every value token of the source (identifiers, strings, numbers, parameters and operators) is in the AST, after the normalizations in the tables of `tests/postgres/kit.ts`. It checks the node shape against the schema, and it finds keywords that the AST ignores. After a change of the schema, run `npm run generate -- <dialect>`. Add a row to these tables only for a normalization that the design describes. An exception other than `AstNotImplementedError` on SQL that Postgres accepts is a bug, and the count for the family must be zero. `node tests/kit/ast-audit.ts postgres --kinds` lists every statement kind with its corpus count and builder state, and `node tests/postgres/conformance/mutate.ts --audit` runs the audit on the broken statements that Postgres accepts.

## Statement families

Built: `DeleteStmt`, `InsertStmt`, `MergeStmt`, `SelectStmt`, `UpdateStmt`. The number after a kind is its count in the corpus.

**A. Tables** (10 kinds, 9049 statements): AlterSeqStmt 27, AlterStatsStmt 4, AlterTableStmt 2618, CreateAsStmt 148, CreateMatViewStmt 57, CreateSeqStmt 78, CreateStatsStmt 160, CreateStmt 4608, IndexStmt 861, ViewStmt 488.

**B. Routines and types** (34 kinds, 3450 statements): AlterCollationStmt 3, AlterCompositeTypeStmt 66, AlterDomainStmt 48, AlterEnumStmt 48, AlterEventTrigStmt 8, AlterExtensionContentsStmt 5, AlterExtensionStmt 2, AlterFunctionStmt 29, AlterOpFamilyStmt 50, AlterOperatorStmt 29, AlterTSConfigurationStmt 14, AlterTSDictionaryStmt 3, AlterTypeStmt 4, CreateAmStmt 7, CreateCastStmt 36, CreateConversionStmt 10, CreateDomainStmt 192, CreateEventTrigStmt 29, CreateExtensionStmt 2, CreateFunctionStmt 1105, CreateOpClassStmt 23, CreateOpFamilyStmt 22, CreatePLangStmt 4, CreateTransformStmt 2, CreateTrigStmt 388, DefineStmt 612, DropCastStmt 17, DropOpClassStmt 9, DropOpFamilyStmt 21, DropTransformStmt 1, RemoveAggrStmt 17, RemoveFuncStmt 470, RemoveOperStmt 31, RuleStmt 143.

**C. Access** (39 kinds, 2152 statements): AlterDatabaseSetStmt 2, AlterDatabaseStmt 5, AlterDefaultPrivilegesStmt 33, AlterFdwStmt 23, AlterForeignServerStmt 13, AlterGroupStmt 9, AlterPolicyStmt 14, AlterPublicationStmt 182, AlterRoleSetStmt 4, AlterRoleStmt 44, AlterSubscriptionStmt 70, AlterTblSpcStmt 5, AlterUserMappingStmt 12, CreateFdwStmt 27, CreateForeignServerStmt 34, CreateForeignTableStmt 31, CreateGroupStmt 5, CreatePolicyStmt 131, CreatePublicationStmt 119, CreateRoleStmt 184, CreateSchemaStmt 129, CreateSubscriptionStmt 49, CreateTableSpaceStmt 7, CreateUserMappingStmt 29, CreateUserStmt 65, CreatedbStmt 4, DropOwnedStmt 22, DropRoleStmt 273, DropSubscriptionStmt 24, DropTableSpaceStmt 5, DropUserMappingStmt 14, DropdbStmt 6, GrantRoleStmt 64, GrantStmt 326, ImportForeignSchemaStmt 5, ReassignOwnedStmt 12, RevokeRoleStmt 27, RevokeStmt 135, SecLabelStmt 9.

**D. Utility** (38 kinds, 12928 statements): AlterObjectDependsStmt 4, AlterObjectSchemaStmt 64, AlterOwnerStmt 99, AlterSystemStmt 3, AnalyzeStmt 344, CallStmt 43, CheckPointStmt 10, ClosePortalStmt 39, CommentStmt 120, ConstraintsSetStmt 18, CopyStmt 394, CreateAssertionStmt 0, DeallocateStmt 48, DeclareCursorStmt 120, DiscardStmt 6, DoStmt 121, DropStmt 2876, ExecuteStmt 252, ExplainStmt 2383, FetchStmt 283, ListenStmt 3, LoadStmt 2, LockStmt 63, NotifyStmt 3, PrepareStmt 93, RefreshMatViewStmt 45, ReindexStmt 155, RenameStmt 217, RepackStmt 55, TransactionStmt 1121, TransactionStmtLegacy 770, TruncateStmt 192, UnlistenStmt 4, VacuumStmt 208, VariableResetStmt 745, VariableSetStmt 1889, VariableShowStmt 134, WaitStmt 2.

`TransactionStmtLegacy` is the child of `toplevel_stmt` for `BEGIN ...` and `END ...`, and it has a builder like a `stmt` child. `CreateAssertionStmt` has no valid input, because Postgres rejects it in the grammar.

## Tables

The forms of family A. The shared rules are in `build/columns.ts`.

- Some booleans are true by default, because the clause that changes them is a negation: `isInheritable` (`NO INHERIT`), `isEnforced` (`NOT ENFORCED`), `isValidated` (`NOT VALID`), `areNullsDistinct` (`NULLS NOT DISTINCT`), `hasData` (`WITH NO DATA`). The positive clause and a missing clause give one AST.
- `deferral` is `notDeferrable`, `deferrable` or `initiallyDeferred`. `INITIALLY DEFERRED` implies `DEFERRABLE`, `INITIALLY IMMEDIATE` adds nothing, and `NOT DEFERRABLE` is the default. `NOT ENFORCED` implies `NOT VALID`, as in Postgres.
- `createTable` and `createForeignTable` have the lists `columns`, `constraints` and `likes`.
- A `columnDefinition` has `default`, `generated`, `identity`, `notNull`, `explicitNull`, `primaryKey` and `unique`, each a node or null, and the lists `checks` and `references`. `explicitNull` is the clause `NULL`, a `columnNull` node. `createDomain` has `default`, `notNull`, `explicitNull` and `checks`.
- The attribute clauses of a column (`DEFERRABLE`, `NOT ENFORCED`, ...) belong to the clause before them, as in the analysis of Postgres: `deferral` of `unique`, `primaryKey` and `references`, and `isEnforced` of `checks` and `references`. An attribute without such a clause before it throws `AstBuildError`, because Postgres rejects it. The nodes of the table constraints have the same fields.
- A repeat of `UNIQUE`, and of `NOT NULL` with the same `NO INHERIT`, gives one node. The other repeats of single clauses and `NULL` with `NOT NULL` throw `AstBuildError`.
- `COLLATE` between the clauses of a column is the `collation` of the column. `name WITH OPTIONS ...` is `name ...`.
- `MATCH SIMPLE`, `ON UPDATE NO ACTION` and `ON DELETE NO ACTION` are the defaults. `WITH OPERATOR(op)` in EXCLUDE is `WITH op`.
- A missing index method of CREATE INDEX and EXCLUDE is `btree`. A missing table access method is null, because Postgres reads its default from a setting.
- `LIKE t INCLUDING ... EXCLUDING ...` is the set of included options in a fixed order. `INCLUDING ALL` gives all of them.
- `(a)` in `PARTITION BY` and in CREATE STATISTICS is the column `a`. The partition strategy is in lower case, also when it is quoted. `MODULUS` and `REMAINDER` can come in either order.
- `GENERATED ALWAYS AS (e)` is `virtual`, as in the 19.0 grammar. `WITH CHECK OPTION` is `cascaded`. `WITHOUT OIDS` adds nothing in CREATE TABLE. `SET WITHOUT OIDS` is its own action in ALTER TABLE.
- The options of CREATE SEQUENCE, ALTER SEQUENCE and an identity column are one `sequenceOptions` node with `dataType`, `startValue`, `restart`, `increment`, `minValue`, `maxValue`, `cache`, `isCyclic`, `ownedBy`, `sequenceName` and `persistence`. `options` is null in a CREATE SEQUENCE without options. `NO MAXVALUE` and `NO MINVALUE` are the word `none`, and `RESTART` without a number is the word `start`. `INCREMENT BY`, `START WITH` and `RESTART WITH` are `INCREMENT`, `START` and `RESTART`. `SET` before an identity option adds nothing. `SET GENERATED` is the `generation` of the `setIdentity` action.
- `ADD COLUMN` is `ADD`, `SET DATA TYPE` is `TYPE`, `RESTRICT` is a missing drop behavior, and an option in `OPTIONS (...)` without `ADD`, `SET` or `DROP` is `add`.
- `ALTER CONSTRAINT` has null fields for the properties that it does not change. `ALTER CONSTRAINT c INHERIT` is `isInheritable: true`.
- `ALTER TABLE`, `ALTER INDEX`, `ALTER SEQUENCE` with ALTER TABLE actions, `ALTER VIEW`, `ALTER MATERIALIZED VIEW` and `ALTER FOREIGN TABLE` are one `alterTable` node with an `objectType`. The `ALL IN TABLESPACE` forms are `alterTableMoveAll`.
- A recursive view keeps the query as written. Postgres rewrites it into a `WITH RECURSIVE` select in the grammar.

## Routines and types

The forms of family B. The shared rules are in `build/signatures.ts`.

- A function signature has `parameters: null` when the name has no parentheses, so any argument list matches. `f()` has an empty list.
- A parameter without a written mode has the mode null, because Postgres looks up procedures differently for an explicit `IN`. `IN OUT` is `inOut`, and `= value` is `DEFAULT value`. `NONE` in an operator signature is a null type.
- An aggregate signature has `parameters` and `orderedParameters`: `(*)` gives two empty lists, `(ORDER BY t)` gives only ordered parameters. A repeated `VARIADIC` item of an ordered-set aggregate stays in both lists.
- `createFunction` and `alterFunction` have a field for each option: `isStrict`, `volatility`, `security` (`definer` or `invoker`), `isLeakproof`, `cost`, `rows`, `support` and `parallel`, and the list `settings` for SET and RESET, the only options that can repeat. `createFunction` also has `language`, `transforms`, `isWindow` and `definition`. `createExtension` has `schema`, `version` and `hasCascade`. `STRICT` is `RETURNS NULL ON NULL INPUT`, `EXTERNAL SECURITY x` is `SECURITY x`, `LANGUAGE 'x'` is `LANGUAGE x`, and `RESTRICT` after ALTER FUNCTION adds nothing.
- A function has no body (a string in `AS` stays a string), a `functionReturn` body, or an `atomicBlock` body. An empty `BEGIN ATOMIC END` is an `atomicBlock` without statements. `RETURNS TABLE (...)` is a `returnsTable` node whose columns have the mode `table`.
- Each construct of DefineStmt has its own node: `createAggregate`, `createOperator`, `createShellType`, `createBaseType`, `createCompositeType`, `createEnumType`, `createRangeType`, four `createTextSearch...` nodes and `createCollation`. The old CREATE AGGREGATE syntax has `isOldStyle` and keeps `basetype` in its options, because Postgres reads the type only later.
- In `ALTER TYPE ... SET (...)` and `ALTER OPERATOR ... SET (...)`, `name = NONE` is an option without a value, as in Postgres. `SET DATA TYPE` of an attribute is `TYPE`.
- Triggers: `EXECUTE PROCEDURE` is `EXECUTE FUNCTION`, `FOR ROW` is `FOR EACH ROW`, and no `FOR` clause is `FOR EACH STATEMENT`. The events are in the fixed order insert, update, delete, truncate. The arguments are strings, as Postgres stores them: `f(0x10)` is `f('16')`. A constraint trigger has the `deferral` of family A.
- Rules: `DO ALSO` is `DO`, and `NOTHING` and `()` give no actions. Empty statements in a rule or an atomic block are not in the list.
- `CREATE LANGUAGE name` without `HANDLER` is `createExtension`, and its `OR REPLACE` is `IF NOT EXISTS`, as in Postgres. `PROCEDURAL` adds nothing, and `NO VALIDATOR` is a null validator.
- `WITHOUT FUNCTION` of CREATE CAST is the method `binary`, and no `AS` clause is the context `explicit`. `FOR SEARCH` of an operator class item adds nothing. The two functions of CREATE TRANSFORM can come in either order.
- The seven DROP statements of the family, the object of `ALTER EXTENSION ... ADD | DROP` and the cast, transform and operator class nodes use the field names and the `ObjectReference` nodes of family D.
- `ALTER DOMAIN ... ADD` gives a `checkConstraint` or a `columnNotNull` of family A, because only these two can follow `ADD`.

## Utility

The forms of family D. The shared rules are in `build/settings.ts` and `build/object-types.ts`.

- A setting value that is a word, a string, `TRUE`, `FALSE` or `ON` is a string literal, as in Postgres. A number stays a number.
- The special SET, RESET and SHOW forms use the name of their parameter: `TIME ZONE` is `timezone`, `NAMES` is `client_encoding`, `SCHEMA` is `search_path`, `ROLE` is `role`, `SESSION AUTHORIZATION` is `session_authorization`, `XML OPTION` is `xmloption`, `TRANSACTION ISOLATION LEVEL` is `transaction_isolation`, `SHOW ALL` is `all`. `TIME ZONE LOCAL`, `TIME ZONE DEFAULT` and `NAMES` without a value are `setDefault`. `SET SESSION` is `SET`.
- `BEGIN` and `START TRANSACTION` are `beginTransaction`, `COMMIT` and `END` are `commitTransaction`, `ROLLBACK` and `ABORT` are `rollbackTransaction`. `beginTransaction` and `setTransaction` have `isolationLevel`, `isReadOnly` and `isDeferrable`, and a mode that the text does not set is null. `WORK`, `TRANSACTION`, `SAVEPOINT` after `RELEASE` and `ROLLBACK TO`, and `AND NO CHAIN` add nothing.
- EXPLAIN, VACUUM, ANALYZE, CLUSTER, REPACK, REINDEX, CHECKPOINT, WAIT and COPY have a list of `utilityOption` nodes. A keyword of the old syntax is the option of the list syntax: `EXPLAIN ANALYZE VERBOSE` is `EXPLAIN (ANALYZE, VERBOSE)`, `VACUUM FULL` is `VACUUM (FULL)`, and `REINDEX TABLE CONCURRENTLY t` is `REINDEX (CONCURRENTLY) TABLE t`. `ANALYSE` is `analyze`.
- The old COPY options are the options of the list syntax, in the order of Postgres: a leading `BINARY` (`format binary`), `USING DELIMITERS`, then the others. `CSV` is `format csv`, `HEADER` and `FREEZE` have no value, `FORCE QUOTE a, b` is `force_quote` with a list, and `*` is `allColumns`. `STDIN` and `STDOUT` are a null file name.
- `CLUSTER index ON table` is `CLUSTER table USING index`. CLUSTER and REPACK are one `repack` node with a `command`.
- FETCH has a direction and a count: `NEXT`, `FORWARD` and no direction are `forward` 1, `PRIOR` is `backward` 1, `FIRST` is `absolute` 1, `LAST` is `absolute` -1, and `ALL` is a null count.
- `LOCK t` has the mode `accessExclusive`. `TRUNCATE ... CONTINUE IDENTITY`, `WITHOUT HOLD`, `DEALLOCATE PREPARE` and `opt_column` in RENAME add nothing.
- DROP, COMMENT, RENAME, SET SCHEMA, OWNER TO and DEPENDS ON have an `objectType` and an object of the union `ObjectReference`. The object is a `relation` where the grammar takes a relation (RENAME, SET SCHEMA, DEPENDS ON) and an `objectName` where it takes a name list (DROP, COMMENT). A column, constraint, trigger, policy or rule is an `objectMember` with its table. `ALTER ROLE`, `ALTER USER` and `ALTER GROUP` are the object type `role`, and `PROCEDURAL LANGUAGE` is `language`.
- `CREATE TABLE ... AS EXECUTE` is `createTableAsExecute`, with the fields of `createTableAs` and an `execute` node.
- The cursor options of DECLARE are a set in a fixed order, so a repeated option counts once. `SCROLL` with `NO SCROLL` keeps both, because the grammar accepts it.
- A DO statement has `bodies` and `languages` lists in the written order. The grammar accepts any number of each, and Postgres rejects a missing body or a repeat only when it runs the statement.

## Access

The forms of family C. The shared rules are in `build/roles.ts` and `build/privileges.ts`.

- A role is a `roleSpecification` with a `roleType`. The name `public` is PUBLIC, also when it is quoted, as in Postgres. `USER` in a user mapping is `currentUser`, and `GROUP` before a grantee adds nothing.
- `ALL` and `ALL PRIVILEGES` are one privilege with the name null, and `ALL (a)` keeps its columns. `ALTER SYSTEM` is the privilege `alter system`. A role grant reads its roles as privileges, because the grammar does: `GRANT a(b) TO c` keeps the columns.
- `GRANT ... ON t` is `ON TABLE t`. In ALTER DEFAULT PRIVILEGES, `ROUTINES` is `function`, as in Postgres, and `FOR USER` is `FOR ROLE`. `alterDefaultPrivileges` has the lists `roles` and `schemas`, and its action is a `grant` or `revoke` node with a `defaultPrivilegesTarget`.
- `ADMIN OPTION` is `ADMIN TRUE`. `REVOKE x OPTION FOR` is the option `x` with `isEnabled: false`.
- CREATE ROLE, CREATE USER and CREATE GROUP are `createRole`. CREATE USER has `canLogin: true` when the text has neither LOGIN nor NOLOGIN, so `CREATE USER u` is `CREATE ROLE u LOGIN`. ALTER ROLE, ALTER USER and ALTER GROUP are `alterRole`, and `ALTER GROUP g ADD USER u` is `ALTER ROLE g USER u`. DROP ROLE, DROP USER and DROP GROUP are `dropRole`.
- `createRole` and `alterRole` have a field for each option: `isSuperuser`, `canCreateDatabase`, `canCreateRole`, `canInherit`, `canLogin`, `canReplicate`, `canBypassRowLevelSecurity`, `password`, `connectionLimit`, `validUntil`, `members`, `adminMembers`, `memberOf` and `systemId`. `ENCRYPTED PASSWORD` is `PASSWORD`, `ROLE` and `USER` are `members`, `IN ROLE` and `IN GROUP` are `memberOf`. The password is a `stringLiteral`, a `nullLiteral` for `PASSWORD NULL`, or null without the option.
- A boolean of `IF EXISTS` and `IF NOT EXISTS` is `hasIfExists` and `hasIfNotExists`.
- CREATE POLICY without `AS`, `FOR` and `TO` is `AS PERMISSIVE FOR ALL TO PUBLIC`, with an implied PUBLIC. ALTER POLICY without `TO` has no roles.
- A database option has its name in lower case, and `CONNECTION LIMIT` is `connection_limit`. A word, `TRUE` and a string are a string, as in Postgres. `=` and `WITH` add nothing, and `ALTER DATABASE d SET TABLESPACE t` is the option `tablespace`. `DROP DATABASE d (FORCE)` is `isForced`.
- A publication object without `TABLE` or `TABLES IN SCHEMA` takes the kind of the object before it. `t *` is `t`, and `CURRENT_SCHEMA` is a schema with the name null. `ALL TABLES` and `ALL SEQUENCES` are objects of the same list. `TABLE` before an except table adds nothing.
- `ALTER SUBSCRIPTION s ENABLE` is the action `enable`. It differs from `SET (enabled = true)`, because Postgres runs a different command for it.
- `OPTIONS (...)` of a create statement is a list of `definitionElement` nodes, and of an alter statement a list of `genericOptionChange` nodes, as in family A. The nodes of CREATE and ALTER FOREIGN DATA WRAPPER have `handler`, `validator` and `connection`, each null or a `foreignDataWrapperFunction` whose `function` is null for `NO HANDLER`, `NO VALIDATOR` and `NO CONNECTION`. `CREATE SERVER ... VERSION NULL` is no version, but `ALTER SERVER ... VERSION NULL` sets `hasVersion`.
- The object of SECURITY LABEL has the same nodes as the object of COMMENT.

## SQLite

The builders are in `dialects/sqlite/src/ast/`, with the layout of `dialects/postgres/src/ast/`: `types/` holds the nodes and `SqliteNodes`, `build/` the builders of the clauses, and `statements/` the builders of the statement kinds. Every SQLite statement is a production of `cmd`, so a statement kind is the text of that production, such as `create_table create_table_args`, and `explain cmdx` is the kind of EXPLAIN. Every statement kind has a builder.

SQLite has no field of Postgres, such as `isOnly`, `into` or `locking`, and Postgres has none of SQLite. The nodes and fields of SQLite only:

- `blobLiteral` with the hexadecimal digits in lower case. `patternMatch` for GLOB, REGEXP and MATCH, with `operator`, `pattern`, `escape` and `isNegated`: SQLite calls the function of the operator, so these are no LIKE. `raise` with the action and the message. `sqlValueFunction` for CURRENT_DATE, CURRENT_TIME and CURRENT_TIMESTAMP.
- `inTable` for `x IN t` and `x IN f(...)`. It has the table name and `arguments`: null for a table, a list for a table-valued function, and `[]` for `f()`. SQLite reads the whole table here, which no other IN form can say.
- A type is free text: `typeName` has `name`, the words without quotes and with one space between them in the spelling of the source (`UNSIGNED BIG INT`), and `modifiers`, the numbers in parentheses. A column without a type has the type null. `CAST(x AS)` has the empty text, because SQLite gives the empty type another affinity than no type.
- `parameter` has `name`: `:a`, `@a`, `$a` and `#a` keep their first character, and `?` and `?5` have no name. The number is the one that SQLite binds: `?` takes the number after the highest one before it, and a name takes a number at its first use.
- `conflictAction` of INSERT, UPDATE and of NOT NULL, NULL, PRIMARY KEY, UNIQUE: `rollback`, `abort`, `fail`, `ignore` or `replace`, and null when the text has none, because a statement without `OR ...` takes the action of the constraint. `REPLACE` is `INSERT OR REPLACE`.
- INSERT has `upserts`, the list of its ON CONFLICT clauses in the written order. Each has a `target` or null, and the action `nothing` or `update`.
- `relation` has `indexedBy`, and `canUseIndex`, which is false for NOT INDEXED.
- `values` has only `rows` and `with`, because SQLite has no ORDER BY or LIMIT on VALUES. `select` has `isDistinct`. `createTable` has `isTemporary`, `hasRowid` (false for WITHOUT ROWID) and `isStrict`. A column PRIMARY KEY has `direction` and `isAutoIncrement`, and the PRIMARY KEY and UNIQUE of a table have `indexElement` columns, because their columns can have COLLATE, ASC and DESC.
- The foreign key of a column and of a table has `isDeferred`. SQLite applies the `DEFERRABLE ...` clause of a column to the last foreign key before it, and the clause adds nothing in a column without one. Only `DEFERRABLE INITIALLY DEFERRED` defers the check in SQLite, so the other forms are not deferred.

- The other statements: `createView` with `isTemporary` and `hasIfNotExists`; `createIndex` with a `name` that can have a schema; `createTrigger` with `isTemporary`, `hasIfNotExists`, `name`, one `event` and the `steps` of its body; `createVirtualTable` with the `module` and its `arguments`; `alterTable`; `drop`; `beginTransaction` with its `mode`; `pragma`; `attach` and `detach`; `vacuum` with its `schema` and `into`; `reindex` and `analyze` with a name or null; `explain` with `isQueryPlan`.
- `alterTable` has the list `actions`, as in Postgres, but SQLite has one action in a statement. The actions `addColumn`, `dropColumn` and `addConstraint` have the shapes of Postgres. The other actions are `renameTable`, `renameColumn`, `dropConstraint` and `alterColumnNotNull` with `isNotNull` and its `conflictAction`. `drop` has the list `objects` with one `objectName`, as in Postgres.
- A step of a trigger body is an `insert`, `update`, `delete` or a query. It has no WITH, and the grammar checks reject an index clause there. SQLite rejects RETURNING in a step in build.c, but not when the trigger exists and the statement has IF NOT EXISTS, so the step keeps it.

Names and the forms that depend on the schema:

- A name keeps the spelling of the source without its quotes: `Foo`, `"Foo"`, `[Foo]` and `` `Foo` `` are `Foo`. SQLite compares names without regard to the case of ASCII letters, so a consumer compares them that way. The AST keeps the spelling because generated code keeps it, and the case of a name is a fact of the text.
- A name written as a string, such as `CREATE TABLE 't'` or `SELECT a 'x'`, is the name, as `"t"` is. The parser of SQLite takes the token as a name there, and the quotes say nothing more. In the keys of PRIMARY KEY and UNIQUE, SQLite also reads a string as a column name (`sqlite3StringToId` in build.c), so `PRIMARY KEY ('a')` has the column `a`. In an ON CONFLICT target a string stays a string, because SQLite matches it with no key there.
- SQLite reads a column name of one part as a value when no column has the name: `true` and `false` without quotes are booleans, and a name in double quotes is a string. Only the schema tells which it is, so the AST keeps the column reference, as the parser of SQLite does, and `withoutColumn` says what the name is without a column: `booleanLiteral`, `stringLiteral` or null. In `DEFAULT`, where no column can be meant, a word is a string and `true` and `false` are booleans, as SQLite makes them there.
- A table-valued function in FROM, such as `json_each(x)`, is a `functionCall` of a `functionSource`. Its production allows only a name and arguments, so `hasStar`, `isDistinct`, `orderBy`, `filter` and `over` are always empty there. The node stays a function call, because the name analysis reads the name of every function in FROM from one node kind in all dialects.
- A comma in FROM is a join of the chain, as JOIN is: `FROM a, b` is `FROM a JOIN b`, an inner join without a condition, and `FROM a, b ON x` is a join with a condition. A later join sees `a` in its condition. So the FROM list of SQLite has one item at most, and the chain is a left-deep tree of `join` nodes. Postgres has a list here, because there a comma separates FROM items that do not see each other.

The canonical forms of SQLite:

- `a IS b` is `a IS NOT DISTINCT FROM b`, and `a IS NOT b` is `a IS DISTINCT FROM b`. `IS NULL` and `IS NOT NULL` are null tests, as are `ISNULL`, `NOTNULL` and `NOT NULL`, but `IS DISTINCT FROM NULL` stays, as in SQLite.
- `==` is `=`, and `!=` is `<>`. `LIMIT a, b` is `LIMIT b OFFSET a`. ALL after SELECT, AS before an alias, INNER and OUTER add nothing.
- A hexadecimal integer is a 64-bit integer, so `0xffffffffffffffff` is -1. A decimal integer that does not fit 64 bits is a real number in SQLite, and an integer that JavaScript cannot hold exactly is a `numericLiteral` with its digits. A minus before a number folds into it, and `DEFAULT +1` is `DEFAULT 1`.
- In a compound select, the ORDER BY and LIMIT of the last select belong to the `setOperation`, as in SQLite, and the last select ends before them.
- The table of CREATE INDEX is in the schema of the index, so it has the schema of the index name when it has one: `CREATE INDEX s.i ON t (a)` has the table `['s', 't']`. A string in the elements is a column name, as in PRIMARY KEY.
- A trigger without a timing is `before`, and `FOR EACH ROW` adds nothing, because every trigger of SQLite runs for each row. BEGIN without a mode is `deferred`. The name of `BEGIN TRANSACTION name`, `TRANSACTION`, `SAVEPOINT` after RELEASE and ROLLBACK TO, `COLUMN` in ALTER TABLE and `DATABASE` in ATTACH and DETACH add nothing.
- A PRAGMA has `value` as `sqlite3Pragma` gets it: `= v` and `(v)` are one form, a name or a string loses its quotes, `+5` is `5`, and `-5` keeps the minus. In ATTACH and DETACH, a whole name is a string, as `resolveAttachExpr` of attach.c makes it, so `AS s` is `AS 's'`.
- An argument of CREATE VIRTUAL TABLE is its text from its first token to its last, as SQLite passes it to the module. SQLite skips an empty argument, so `USING m`, `USING m()` and `USING m(,)` have no arguments.
- ON CONFLICT after a CHECK of ALTER TABLE ADD adds nothing, as in CREATE TABLE. ON CONFLICT after SET NOT NULL is the `conflictAction`, because SQLite writes it into the schema.
- Parentheses around a join keep the alias after them. When the parentheses hold one item and something comes before or after them, SQLite moves the item out with the alias after the parentheses and drops the alias and the index clause inside them: `x JOIN (t AS y)` has the relation `t` without alias.
- `CONSTRAINT name` names the constraint after it, also with a COLLATE clause between them. Of two CONSTRAINT clauses in a row the second wins, and one without a constraint after it names nothing. The constraint node covers its CONSTRAINT clause. Of two COLLATE or two DEFAULT clauses of a column, the last one counts.
- `MATCH name` and `ON INSERT action` of a foreign key and ON CONFLICT of a CHECK in a table add nothing, because SQLite parses and ignores them. A generated column without STORED is `virtual`. SQLite rejects another word than STORED and VIRTUAL there in `sqlite3AddGenerated` of build.c. The errors of build.c are no grammar checks (see `dialects.md`), so the parse accepts the word, and the AST of the statement throws `AstBuildError`.

The chains that the parser nests on one side are loops, as in Postgres: the operators with a left operand (also COLLATE, IS and the null tests), AND and OR, redundant parentheses, the joins of FROM, compound selects, and the lists that nest once per item (`selcollist`, `sortlist`, `setlist`, `columnlist`, `conslist`, `mvalues`, `case_exprlist`) and the ON CONFLICT clauses, which nest on the right. Nesting that the SQL writes recurses, and the builders reach deeper than SQLite itself allows: SQLite stops at 43 nested subqueries, 831 nested calls and 415 nested subqueries in FROM.

`node tests/kit/ast-audit.ts sqlite` runs the builders on the SQLite corpus. It lists the statement kinds with their counts, the productions of the built kinds that no corpus statement reaches, the values of the source that the AST does not hold, the shape errors and the keywords that the AST ignores. The tables of `tests/sqlite/kit.ts` name each normalization above. `tests/sqlite/ast/audit.test.ts` runs the audit on a sample of the corpus, and checks that the corpus and a few more statements reach every production of the built kinds. The tests of the constructs check the AST of these statements. `collate` in a list of column names and an index clause in a trigger step are not reachable, because grammar checks reject them.

## libSQL

The schema of libSQL in `dialects/libsql/src/ast/schema.ts` spreads the schema of SQLite and replaces the groups and nodes that differ. The names in an inherited node then mean the groups of libSQL: `alterTable` has the fields of SQLite, and its `actions` can hold the `alterColumn` of libSQL. The types with `LibsqlNodes` are in `dialects/libsql/src/ast/types/nodes.ts`, and the builders are in `dialects/libsql/src/ast/index.ts`. A libSQL statement has the node of SQLite, except where libSQL adds a field or a node:

- `beginTransaction` has `isReadOnly`, true for `BEGIN READONLY`. Its `mode` is then `deferred`, because libSQL starts it as a DEFERRED transaction.
- `createTable` has `hasRandomRowid`, true for the option `RANDOM ROWID`.
- `createIndex` has `indexType`, the names of `USING name, ...`, and the empty list without USING.
- `alterTable` can have the action `alterColumn` for `ALTER COLUMN name TO definition`, with the old `column` name and the new `definition`, a `columnDefinition`. A type after the old name adds nothing, because libSQL reads only the name there.
- `drop` has the object type `function` for DROP FUNCTION. The name has one part.
- `createUserFunction` is CREATE FUNCTION with `hasIfNotExists`, `name`, `language` and `body`, a `stringLiteral` or a `blobLiteral`. It is no `createFunction` of Postgres, because it has no parameters and no return type.
- `explain` holds a libSQL statement.

`node tests/kit/ast-audit.ts libsql` runs the audit of SQLite on the stored statements of libSQL, with one more normalization in `tests/libsql/kit.ts`: the type after the old name of ALTER COLUMN. `tests/libsql/ast/audit.test.ts` runs it, and checks that these statements and the SQLite corpus reach every production that libSQL adds.

## MySQL

The builders are in `dialects/mysql/src/ast/`, with the layout of `dialects/sqlite/src/ast/`: `types/` holds the nodes and `MysqlNodes`, `build/` the builders of the clauses, and `statements/` the builders of the statement kinds. A statement kind is the rule name of the child of `statement`, such as `select_statement`. A statement that a file adds to `statement` without a rule of its own, such as SAVEPOINT or KILL, has the builder of the kind `statement`, which reads its first words. BEGIN at the top level is a production of the start rule. Every statement kind has a builder, also in a program body. The CST helpers of `dialects/mysql/src/ast/cst.ts` open the helper rules of the rule format, such as `table_ref_optional_alias_clause`, without recursion.

The build takes the sql_mode and the version of the parse, because they decide what the text means. The lexer decides `"x"` (a string, or a name with ANSI_QUOTES), `||` (OR, or `||` with PIPES_AS_CONCAT) and the version comments. The build decides the value of a string, which has no escapes with NO_BACKSLASH_ESCAPES, and the type REAL, which is FLOAT with REAL_AS_FLOAT.

MySQL has none of some fields of Postgres and SQLite, so these fields are in the nodes of Postgres and SQLite and not in the shared nodes: WITH, RETURNING and the alias of INSERT, the single `table` and `from` of UPDATE and the `table` of DELETE, MATERIALIZED of a common table expression, FILTER of a call, NULLS FIRST of a sort item, COLLATE of an index element, the name of every attribute of a column but CHECK, the columns of REFERENCES, which are key parts in MySQL, and IF NOT EXISTS and WHERE of CREATE INDEX, and the timing, `UPDATE OF` and WHEN of CREATE TRIGGER. The `joinType` of a join and the `unit` of a window frame are fields of each dialect, because their values differ: MySQL has no FULL JOIN and no GROUPS frame.

The nodes and fields of MySQL only:

- `hexadecimalLiteral` and `bitValueLiteral`, with the character set of an introducer. A string has `characterSet` too, which is `utf8mb3` for `N'x'`. `temporalLiteral` for `DATE 'x'`, `TIME 'x'` and `TIMESTAMP 'x'`, and `odbcEscape` for `{ d 'x' }`.
- `userVariable`, `systemVariable` with its `scope`, `variableAssignment` for `@a := x`, and `localVariable` for a name in INTO and LIMIT, where the grammar takes only a variable. `default` for DEFAULT in a row and in SET.
- `<=>` is a `binaryExpression`, because MySQL has no IS DISTINCT FROM. `booleanTest`, `regexpMatch`, `soundsLike`, `memberOf`, `subqueryComparison`, `interval`, `extract`, `timestampAdd`, `timestampDiff`, `getFormat`, `trim`, `jsonValue`, `fullTextMatch` and `convertUsing`. A call has `separator` (GROUP_CONCAT), `characterSet` (`CHAR(... USING x)`), `nullTreatment` and `isFromLast` (window functions). An argument can be an `aliasedArgument` (`f(x AS name)`) or a `typedArgument` (`WEIGHT_STRING(x AS CHAR(4))`). A cast has `timeZone` for `AT TIME ZONE`.
- `select` has `hint`, the text of the optimizer hint, `isDistinct`, `modifiers` in a fixed order, `hasRollup`, `qualify`, `into` and `locking`. `values` has ORDER BY, LIMIT, INTO and locking too. `parenthesizedQuery` holds a query in parentheses with clauses of its own and the clauses after the parentheses, such as `(SELECT ... LIMIT 2) ORDER BY a LIMIT 1`.
- `relation` has `partitions`, `indexHints` and `tableSample`. `subquerySource` has `isLateral`, and the alias has the column list of a derived table. `jsonTable` has its columns. `join` has `isStraight` for STRAIGHT_JOIN.
- `insert` has `isReplace`, `hint`, `modifiers`, `partitions`, `assignments` (INSERT ... SET), `rowAlias` and `onDuplicateKeyUpdate`. An `assignmentTarget` has the `qualifier` of `t.a`. `update` has the list `tables`, and ORDER BY and LIMIT without an offset, which a grammar check rejects as the servers do. `delete` has `targets` and the list `from`: a DELETE of one table has no targets and one relation in `from`.
- `typeName` has `name`, `length`, `scale`, `isUnsigned`, `isZerofill`, `characterSet`, `isBinary`, the `values` of ENUM and SET, and `isArray`. A column always has a type.
- A `columnDefinition` has the shared fields and `isAutoIncrement`, `comment`, `format`, `storage`, `engineAttribute`, `secondaryEngineAttribute`, `isVisible`, `onUpdate`, `srid`, `maskingPolicy` and `isInSecondaryEngine`. A CHECK has `isEnforced`, a DEFAULT has `isExpression` for a value in parentheses, and REFERENCES has `match` and key parts. The constraints of a table are `indexConstraint` (INDEX, KEY, FULLTEXT, SPATIAL), `primaryKeyConstraint`, `uniqueConstraint`, `foreignKeyConstraint` and `checkConstraint`, with the method, the options, the parser and the visibility of the index.
- `createTable` and `createTableAs` have `isTemporary`, `isExternal`, `options` and `partitionBy`, and `createTableAs` has the columns, the constraints and `duplicates` (IGNORE or REPLACE). Both have `engine`, `characterSet`, `collation`, `comment` and `autoIncrement` for these table options, and `options` holds the others. `createTableLike` is `CREATE TABLE t LIKE u`. An option is a `definitionOption` with its name in camelCase and its value. `partitionBy` has the methods, the counts and the definitions of the partitions.

The other statements:

- Data definition: `createDatabase`, `alterDatabase` (a null name changes the default database), `createView` (the shared node, with the modifiers, `isMaterialized`, `isJsonDuality` and `checkOption`), `alterView`, `drop`, `dropIndex`, `renameTables`, `truncate`, `createTablespace`, `alterTablespace`, `logfileGroup`, `createServer`, `alterServer`, `createSpatialReferenceSystem`, `dropSpatialReferenceSystem`, `createResourceGroup` and `alterResourceGroup`. `drop` has an `objectType` and the list `objects` of `objectName` nodes, as in Postgres, for tables, views, databases, tablespaces, log file groups, resource groups, servers, the programs and masking policies. An option of a tablespace or a log file group is a `definitionOption`, also `USE LOGFILE GROUP` (`useLogfileGroup`), `RENAME TO` (`renameTo`), `SET ACTIVE` (`set`) and NO_WAIT (`noWait`).
- `alterTable` has the list `actions` in the written order: `addColumn` with its `columnPosition`, `addColumns`, `addConstraint`, `dropConstraint` (CHECK, CONSTRAINT, INDEX, PRIMARY KEY and FOREIGN KEY), `alterConstraint`, `alterColumnAttribute` (SET DEFAULT, DROP DEFAULT, the visibility and the masking policy), `alterIndex`, `changeColumn`, `modifyColumn`, `convertCharacterSet`, `alterKeys`, `dropColumn`, `forceRebuild`, `renameColumn`, `renameIndex`, `renameTable`, `validation`, a table option as a `definitionOption`, `alterOrderBy`, a `partitionBy`, `removePartitioning` and the partition operations `addPartition`, `dropPartition`, `tablespaceAction`, `partitionMaintenance`, `coalescePartition`, `reorganizePartition`, `exchangePartition` and `secondaryEngineAction`. `addColumn`, `addConstraint`, `dropColumn` and `renameColumn` have the shapes of Postgres. `createIndex` is the shared node with the name, `indexType` and the options of an index.
- Programs: `createProcedure`, `createStoredFunction`, `createLoadableFunction`, `createTrigger` (the shared node), `createEvent`, `alterEvent`, `createLibrary`, `alterLibrary` and `alterRoutine`. `createStoredFunction` is no `createFunction` of Postgres, because its body is a program statement and its return type has a collation. A parameter is a `routineParameter` with its mode, its type and its collation. The characteristics of a routine are the fields `comment`, `language`, `isDeterministic`, `dataAccess`, `security` and `libraries`, and a library has `language` and `comment`. A body is a program statement or the text after AS, a string for `$$ ... $$`. A program statement is a statement, a `block` with its label, declarations and statements, `ifStatement` and `caseStatement` with their `conditionalBranch` nodes and the statements of ELSE, `loopStatement`, `whileStatement`, `repeatStatement`, `labelJump` (LEAVE and ITERATE), `return`, `cursorStatement` (OPEN and CLOSE) or `fetchCursor`. The declarations are `declareVariables`, `declareCondition`, `declareCursor` and `declareHandler` with its conditions. `signal`, `resignal` and `getDiagnostics` stand also outside a body.
- Accounts: an `accountName` has `user` and `host`. `user@host` has the host, a lone `@` the empty host, a name alone the host null, and CURRENT_USER the user null. `createUser` and `alterUser` hold `userSpecification` nodes with `identification`, `additionalFactors` (after AND), `initialAuthentication`, `currentPassword` (after REPLACE), `secondaryPassword` and `factorActions`, the `tlsRequirement` of REQUIRE and the `accountOption` nodes of the resource limits, the password and lock options and COMMENT or ATTRIBUTE. Also `alterUserDefaultRole`, `dropAccount`, `createRole`, `renameUser`, `grantPrivileges`, `grantRoles`, `grantProxy`, `revokePrivileges`, `revokeRoles`, `revokeProxy`, `createMaskingPolicy`, `setRole`, `setDefaultRole` and `setResourceGroup`. A privilege has its name in upper case. With ON, an item of the list is a privilege, also a word that reads like a role, such as `BACKUP_ADMIN`, and without ON it is a role.
- Sessions: `beginTransaction`, `commitTransaction` and `rollbackTransaction` are the shared nodes, with `isReadOnly`, and with `isChained` and `hasRelease`. A missing AND CHAIN or RELEASE is null, because the variable completion_type decides it. Also the shared savepoint nodes, `lockTables`, `lockInstance`, `unlock`, `xa` with its `xid`, `prepare`, `execute`, `deallocate`, `setVariables`, `setTransaction`, `setPassword`, `call`, `doExpressions`, `handlerOpen`, `handlerRead`, `handlerClose`, `loadData`, `importTable`, `use`, `help`, `binlog`, `cloneLocal` and `cloneInstance`. An item of SET is a `variableSetting`, `setNames` or `setCharacterSet`. The target of a `variableSetting` is a `settingVariable` with its scope (null without one, and then SET sets the session value), a user variable, or a local variable.
- Administration has a few general nodes with typed data: `show` for every listing of SHOW with its `object`, `showCreate`, `showLogEvents`, `showEngine`, `showDiagnostics`, `showGrants` and `showProfile`; `explain`, `explainConnection` and `describe`; `changeReplication`, `startReplica`, `stopReplica` and `groupReplication` with `replicationOption` nodes; `purgeBinaryLogs`, `resetReplication`, `resetPersist`, `kill`, `flush`, `flushTables`, `cacheIndex`, `loadIndex`, `serverCommand` (SHUTDOWN and RESTART), `maintenance` (ANALYZE, CHECK, CHECKSUM, OPTIMIZE and REPAIR TABLE with their options and the histogram), `install`, `uninstall` (plugins and components) and `alterInstance`.
- `jsonDualityObject` is `JSON_DUALITY_OBJECT(...)` with its annotations and its `jsonDualityPair` nodes. A call has `isAbsentOnNull` for ABSENT ON NULL of JSON_ARRAYAGG.

In a program body, a name of one part that a parameter or a declared local variable has is a `localVariable`, in an expression, in SET, INTO, LIMIT and FETCH. The manual page "Local Variable Scope and Resolution" says that the servers read such a name as the variable, also when a column has it. A declaration is seen by the declarations after it and by the statements of its block.

Names and the canonical forms of MySQL:

- A name keeps the spelling of the source without its quotes: `` `Foo` `` and, with ANSI_QUOTES, `"Foo"` are `Foo`. A keyword that is a name or the name of a function keeps the case in which it is written.
- A string loses its quotes, and its escapes apply, unless NO_BACKSLASH_ESCAPES is on. `\%` and `\_` keep their backslash, as the manual says. Adjacent strings are one string. A minus before a number folds into it. A hexadecimal value has its digits in lower case, and an odd count gets a leading 0, as `0xaaa` is `0x0aaa`.
- `!=` is `<>`, `MOD` is `%`, `&&` is AND, `||` without PIPES_AS_CONCAT is OR, `!` is NOT, RLIKE is REGEXP, SOME is ANY, `ROW(a, b)` is `(a, b)`, and `BINARY x` and `CONVERT(x, t)` are casts. `SUBSTRING(a FROM b FOR c)` is `SUBSTRING(a, b, c)`, and TRIM without a side trims both sides. `@@local.x` is `@@session.x`. DISTINCTROW is DISTINCT, and LOCK IN SHARE MODE is FOR SHARE.
- JOIN, INNER JOIN and CROSS JOIN are one join, and OUTER adds nothing. `TABLE t` is `SELECT * FROM t`. INTO after the select list and after the query are one form. `VALUE` is `VALUES` in INSERT, INTO after INSERT adds nothing, and `:=` in SET is `=`. `DELETE t FROM ...` and `DELETE FROM t USING ...` are one form. `(SELECT ...) ORDER BY a` is `SELECT ... ORDER BY a` when the query in parentheses has none of ORDER BY, LIMIT, INTO and locking.
- A type is the MySQL type in lower case after its synonyms, as the manual pages of the data types give them: `integer` is `int`, `bool` is `tinyint` with the length 1, `numeric` is `decimal`, `double precision` and `real` are `double` (`real` is `float` with REAL_AS_FLOAT), `long varchar` is `mediumtext`, `char byte` is `binary`, and the NATIONAL types have the character set utf8mb3. ASCII is the character set latin1 and UNICODE is ucs2. SERIAL stays `serial`, because it also implies attributes of the column. ZEROFILL implies UNSIGNED, and SIGNED adds nothing.
- The words of the other statements that add nothing: SCHEMA is DATABASE, TABLES is TABLE, DESCRIBE and DESC are EXPLAIN, RESTRICT and CASCADE of DROP TABLE do nothing (manual page "DROP TABLE Statement"), `ALTER TABLE t ADD COLUMN` is ADD, TO, AS and `=` after RENAME add nothing, BEGIN [WORK] is START TRANSACTION, WORK, `XA BEGIN` is `XA START`, `DROP PREPARE` is DEALLOCATE PREPARE, KILL is KILL CONNECTION, `:=` in SET is `=`, LOCAL is SESSION, SLAVE is REPLICA, CHANGE MASTER TO is CHANGE REPLICATION SOURCE TO, PURGE MASTER LOGS is PURGE BINARY LOGS, SQLSTATE VALUE is SQLSTATE, FETCH NEXT FROM is FETCH, ALL PRIVILEGES is ALL, and JSON RELATIONAL DUALITY VIEW is JSON DUALITY VIEW. In SHOW, SCHEMAS is DATABASES, CHARSET is CHARACTER SET, FIELDS is COLUMNS, INDEX and KEYS are INDEXES, IN is FROM, STORAGE before ENGINES adds nothing, MASTER LOGS is BINARY LOGS, SLAVE STATUS is REPLICA STATUS, SLAVE HOSTS is REPLICAS, and `SHOW COLUMNS FROM t FROM db` is `SHOW COLUMNS FROM db.t`, as the manual pages of these statements say. MASTER STATUS stays apart from BINARY LOG STATUS. The name of a replication option keeps its words in upper case, and a FORMAT of EXPLAIN keeps its spelling.
- `SERIAL DEFAULT VALUE` is `NOT NULL AUTO_INCREMENT UNIQUE`, and KEY in a column is PRIMARY KEY. ENFORCED belongs to the CHECK before it, ON DELETE and ON UPDATE to the REFERENCES before them, and VIRTUAL and STORED to the generated column before them. A CHECK is enforced and a generated column is VIRTUAL without the word. COLLATE is the `collation` of the column.
- `[DEFAULT] CHARACTER SET`, `CHARSET` and `CHAR SET` are the option `characterSet`, and `[DEFAULT] COLLATE` is `collate`, or the field `collation` of CREATE TABLE. STORAGE ENGINE is `engine`, and `=` and a comma between options add nothing. UNIQUE KEY, UNIQUE INDEX and UNIQUE are one constraint. The servers ignore a name of the index after PRIMARY KEY, so the AST has none.

The joins group as the servers group them. One token of lookahead makes the CST group `a JOIN b JOIN c ON x` as `a JOIN (b JOIN c ON x)`, and the servers group it as `(a JOIN b) JOIN c ON x`: a join without ON or USING joins the table on its left. The builder moves such a join to the first table of the join on its right, also through a chain of these joins and through NATURAL, LEFT, RIGHT and STRAIGHT_JOIN on the right. A join with ON or USING keeps its right side, as `a JOIN b JOIN c ON x ON y` is `a JOIN (b JOIN c ON x) ON y`, and written parentheses keep the join inside them. `tests/mysql/conformance/joins.json` holds the views of the three versions for these cases, and a test compares the AST with them. A comma in FROM separates items, which do not see each other, as in Postgres, and `(a, b)` is `a JOIN b`.

The chains that the parser nests on one side are loops: the operators with a left operand, AND and OR, the upper bound of BETWEEN, the prefix operators, `:=`, `INTERVAL ... + x`, redundant parentheses around expressions and queries, set operations, both sides of a chain of joins, and the lists. They build at 50,000 levels. The commands of ALTER TABLE, which nest once per command, and the branches of IF and CASE, which nest to the right, are loops too. Blocks and loops that the body writes inside each other recurse.

`node tests/kit/ast-audit.ts mysql` runs the builders on the statements of `tests/mysql/conformance/`. It lists the statement kinds, the productions of the built kinds that no statement reaches, the values of the source that the AST does not hold, the shape errors and the keywords that the AST ignores. The tables of `tests/mysql/kit.ts` name each normalization above. `tests/mysql/ast/audit.test.ts` runs the audit on a sample, and lists the productions that only grammar checks keep out of these statements.

## DuckDB

The builders are in `dialects/duckdb/src/ast/`, with the layout of `dialects/mysql/src/ast/`. A statement kind is the child kind of `stmt`, such as `SelectStmt`, and every kind has a builder. Names keep the spelling of the source without their quotes, as DuckDB keeps them, and DuckDB compares them without regard to case.

- The shared nodes, with the fields of DuckDB: `select` has `isDistinct`, `distinctOn`, `into`, `isGroupByAll`, `qualify`, `sample`, `isLimitPercent` and `locking`; `relation` has `at` and `sample`; `join` has `isAsof`, `nearest` and the join types `semi`, `anti`, `positional` and the types of `JOIN BY (TYPE ...)`; a function call has `filter`, `withinGroup`, `nullTreatment`, `isExportState` and `variadic`; `allColumns` has `exclude`, `replace` and `rename`.
- `createTable` has `columns`, `constraints` and `likes`. A `columnDefinition` has the fields of Postgres that DuckDB has, and `compression`. `unique`, `primaryKey` and `references` have the list `attributes` for `DEFERRABLE` and the words like it. The options of a sequence are the `sequenceOptions` node of Postgres without `persistence`.
- The nodes of DuckDB: `columns`, `unpack`, `lambda`, `listLiteral`, `arrayConstructor`, `structLiteral`, `mapLiteral`, `listComprehension`, `subscript`, `slice`, `fieldAccess`, `positionalReference`, `quantifiedComparison`, `inExpression`, `interval`, `pivot`, `unpivot`, `showSource`, the types `structType`, `unionType`, `mapType`, `tupleType`, `listType`, `arrayType` and `enumType`, and the statements of macros, secrets, triggers, ATTACH, COPY, EXPORT, IMPORT, INSTALL, LOAD, PRAGMA, CALL, SET, RESET, CHECKPOINT, VACUUM, the external resources and the extension repositories.
- `FROM t SELECT a` is `SELECT a FROM t`, and `FROM t` and `TABLE t` select `*`. SHOW, DESCRIBE, SUMMARIZE and the PIVOT and UNPIVOT statements select `*` from a `showSource`, `pivot` or `unpivot`, as DuckDB reads them. `ORDER BY ALL` orders by `COLUMNS(*)`, `GROUP BY *` is GROUP BY ALL, `VALUES ... alias` in FROM is a subquery, and `name: expression` is `expression AS name`.
- `==` is `=`, `!=` is `<>`, `EXCEPT` after `*` is `EXCLUDE`, `FUNCTION` is `MACRO`, and `->` stays an operator, because DuckDB decides by the call whether it is a lambda. The CST groups `->` as the legacy parser does, and the builder gives the grouping of DuckDB 2.0: the arrow takes the last operand of the weaker operators on its left, as in `a = (b -> c)`, its body takes the rest of the chain unless `->>` follows on the path of the first operands, and `a -> b -> c` is `(a -> b) -> c`.
- A method call `x.f(y)` on an expression is `f(x, y)`. `EXTRACT`, `POSITION`, `SUBSTRING`, `OVERLAY`, `TRIM` and `NULLIF` are calls of the DuckDB functions. Keyword types have the names that DuckDB gives them, such as `INTEGER` for `INT`.
- AND and OR are flattened also through parentheses, as DuckDB does. A word as the value of an option, such as `csv` of `FORMAT csv`, is a string, and the name of an option is in lower case.
- The chains that the parser nests on one side are loops: operators, casts, AND and OR, parentheses, set operations, joins and the rows of VALUES.

`tests/duckdb/ast/judge.test.ts` compares the AST with the trees of DuckDB, and `node tests/kit/ast-audit.ts duckdb` runs the audit with the normalizations of `tests/duckdb/kit.ts`.

## ClickHouse

The builders are in `dialects/clickhouse/src/ast/`, with the layout of MySQL: `types/` holds the nodes and `ClickhouseNodes`, `build/` the builders of the clauses, and `statements/` the builders of the statement kinds. The parser gives a list that the grammar writes with left recursion in one of two shapes, flat or nested on the left, and `chainOf` of `cst.ts` reads both. A builder that reads a part of the text again, such as the rows after VALUES, parses it with the options of the statement.

ClickHouse has none of some fields of the shared nodes, so these fields are in the nodes of the other dialects: ORDER BY of a call, the exclusion of a window frame, WITH of VALUES, UPDATE and DELETE, and the clauses after a set operation. ORDER BY, LIMIT and SETTINGS after the last query of UNION belong to that query, as the server reads them.

The AST takes the forms that the server rewrites when it parses, as `parseQueryToJSON` shows them:

- `DATE_ADD(DAY, 1, d)` is `d + INTERVAL 1 DAY`, and `position(a IN b)` is `position(b, a)`.
- SEMI and ANTI without a kind are LEFT SEMI and LEFT ANTI, and ANY JOIN without a kind is ANY INNER JOIN.
- `inf`, `infinity` and `nan` are numbers, in lower case. `ARRAY[1, 2]` is `[1, 2]`.
- Names before a lambda without brackets are its parameters: `arrayMap(x, y -> x + y, a, b)` is `arrayMap((x, y) -> x + y, a, b)`.
- `a = SOME (array)` and `a = ALL (array)` are an `arrayComparison`, and SOME and ALL of a subquery a `subqueryComparison`.
- `(EXPLAIN ...)` in FROM or as a subquery is `SELECT * FROM viewExplain('EXPLAIN kind', 'settings', (query))`.
- In GRANT and REVOKE, `db *` is the prefix `db*`, with the space or without it.

Names keep the spelling of the source without their quotes, and a string keeps its bytes: an unknown escape keeps its backslash, and the bytes decode as UTF-8 with a byte order mark kept. A name with a query parameter, such as `{db:Identifier}.t`, keeps the parameter as its text. TOP, DISTINCT ON and `* LIKE 'x'` stay as they are written, and the mapping of the trees below gives the forms of the server.

SHOW, SYSTEM, BACKUP, RESTORE, the statements of access management and the named objects have a grammar of words. Their builders read the words into fields, such as the form and the LIKE of SHOW, the command of SYSTEM, the elements and the destination of BACKUP and the privileges of GRANT. The words that have no field stay in `clauses`, a list of `wordClause` nodes. The rows after VALUES of an INSERT are the inline data that the input format reads, and the builder reads them again as rows of expressions. The data of another format stays text.

`tests/clickhouse/conformance/trees.ts` writes the AST and the tree of `parseQueryToJSON` as one compact text for each accepted statement of the stored corpus, and `trees.json` holds the trees of the judge. `trees.test.ts` compares them, apart from the known differences with their reasons in `tree-differences.json`. `node tests/kit/ast-audit.ts clickhouse` runs the audit, and `tests/clickhouse/ast/audit.test.ts` adds the statements that reach the productions that no corpus statement reaches.
