# AST design

The AST follows ADR 0001. This document makes its rules concrete. `src/postgres/ast/index.ts` exports `buildAst(source, statement)`, `AstBuildError`, `AstNotImplementedError`, `hasStatementBuilder` and all types.

`buildAst` builds one statement of a parse result. It throws `AstBuildError` if the statement has errors, a repair or no content (the empty statement of `;;`). It throws `AstNotImplementedError` (with `cstKind`) if no builder is registered for the statement kind.

## Nodes

- A node is a plain object. `kind` is the first field and is a camelCase noun, such as `select` or `binaryExpression`. Field names are camelCase full words.
- Each node type is an `interface` that extends `NodeBase` and has only `readonly` fields and `readonly T[]` lists.
- `NodeBase` gives `start` and `end` (UTF-16 offsets) and `cst`, the CST element of the node. `cst` is not enumerable, so `JSON.stringify` and `assert.deepStrictEqual` skip it.
- Every field is always present. An absent single child is `null`. An absent list is `[]`. Never use `undefined` or optional fields.
- A boolean reads as a yes/no question: `isNegated`, `isLateral`, `hasOrdinality`, `hasUniqueKeys`. It is `false` when the clause is absent.
- A choice of more than two values is a string union of camelCase words, such as `'asc' | 'desc' | 'using'` or `'notMatchedBySource'`.
- A child type is narrow: a named union such as `Expression`, `FromItem` or `SelectStatement`, or one node type. There is no "any node" type.
- A field never uses the names `kind`, `start`, `end` or `cst` for data. A window frame has `startBound` and `endBound` for this reason.

## Names

- An identifier is a `string` as Postgres sees it: downcased unless quoted, `U&"..."` decoded, a keyword in lower case.
- Every dotted name is a `QualifiedName`, which is `readonly string[]` with the object name last: `['public', 'users']`. This holds for relations, types, functions, collations, operator classes and operators. The raw parser accepts any number of parts in `any_name`, `func_name` and `columnref`, so a fixed `{ schema, name }` cannot hold all valid input.
- An absent dotted name is `null`, as for any single child.
- An operator name is a `QualifiedName` with the symbol last: `['+']`, `['pg_catalog', '+']`. `!=` is `<>`. `OPERATOR(+)` is `['+']`.

## Types

A `typeName` node has `name`, `modifiers` (expressions), `arrayBounds` (`null` for `[]`), `isSetOf`, `intervalFields` and `isColumnTypeReference` (`x%TYPE`). The keyword types use the internal names of `gram.y` without the `pg_catalog` schema:
`int`/`integer` → `int4`, `smallint` → `int2`, `bigint` → `int8`, `real` and `float(1..24)` → `float4`, `float`, `float(25..53)` and `double precision` → `float8`, `decimal`/`dec`/`numeric` → `numeric`, `boolean` → `bool`, `char`/`character`/`nchar` → `bpchar`, `varchar`/`character varying` → `varchar`, `bit varying` → `varbit`, `timestamp with time zone` → `timestamptz`, `time with time zone` → `timetz`, `json` → `json`.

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
- When parentheses are dropped, the inner node keeps its own range. A select with clauses outside its parentheses covers the whole `select_no_parens`.

## Adding a statement family

Files of a family (here `tables` as an example):

- `src/postgres/ast/types/tables.ts`: the node interfaces and the union `TableStatement`. The union is part of `Statement` in `types/statement.ts`, and `types/index.ts` exports the file. Replace `never` with the union of the family.
- `src/postgres/ast/statements/tables.ts`: the builders and their registration. `index.ts` imports this file, so the registration runs on load.
- `test/ast/tables.test.ts`: the tests. A new helper of shared use goes into `src/postgres/ast/build/`.

Register a builder for each statement kind, the child kind of `stmt`:

```ts
registerStatementBuilder('CreateStmt', (ctx, node) => buildCreateTable(ctx, node));
```

A builder is `(ctx: BuildContext, node: CstNode) => Statement`. Pass `ctx` down to every builder.

CST helpers in `src/postgres/ast/cst.ts`:

- `productionOf(node)` gives the right side of the production, such as `'a_expr IS NOT NULL_P'` or `''` for an empty one. Switch on it, and end every switch with `throw unexpectedNode(node)`.
- `childOf(node, kind)` returns a child or throws. `findChild` returns a child or `null`. `findFilledChild` also gives `null` for an empty optional rule.
- `hasToken(node, ...kinds)` tests the direct child tokens. Name the lookahead kinds too: `NOT_LA`, `WITH_LA`, `WITHOUT_LA`, `NULLS_LA`, `FORMAT_LA`.
- `tokenAt(node, index)` and `sourceText(ctx, element)`.
- `createNode<T>(cst, fields)`, `createNodeAt<T>(cst, start, end, fields)` and `createImpliedNode<T>(cst, fields)` make nodes.

CST helpers in `src/postgres/cst-helpers.ts`, which the grammar checks share:

- `childrenOfKind(list, itemKind)` gives the items of a list without the separators. A list rule gives one flat node.
- `wordOf(ctx.source, node)` gives the value of a one-token rule (`ColId`, `ColLabel`, `name`, `Sconst`, ...). `valueOf(ctx.source, token)` gives the value of a token, also for `U&` tokens. `integerOf(ctx.source, node)` parses an `Iconst`.
- `nodeAt(node, index)` takes a child node by index. Use `nodeAt` and `tokenAt` only where a kind lookup cannot tell two children apart.

Shared builders: `buildQualifiedName`, `buildNameList`, `buildQualifiedNameList`, `buildOperatorName` (`build/names.ts`); `buildTypeName`, `buildFunctionType` (`build/type-names.ts`); `buildExpression`, `buildExpressionList`, `buildOptionalExpression`, `buildIndirectionSteps` (`build/expressions.ts`); `buildFunctionExpression`, `buildFunctionArgument`, `buildSortClause`, `buildSortList`, `buildNullsOrder` (`build/functions.ts`); `buildSelectStatement`, `buildPreparableStatement`, `buildFromList`, `buildRelationExpression`, `buildTargetList`, `buildWhere`, `buildOptionalWithClause`, `buildFunctionColumns`, `buildLockingStrength` (`build/queries.ts`); `buildIndexElement`, `buildSetClauses`, `buildReturning` (`build/dml.ts`); `buildDefinition`, `buildRelationOptions`, `buildDefinitionElement`, `buildDefinitionArgument`, `buildNumericOnly` (`build/options.ts`). A statement that holds another statement, such as `EXPLAIN` or `CREATE SCHEMA`, calls `buildPreparableStatement` or `buildStatementNode` from `registry.ts`.

Rules that several families use have one owner. The owner writes the types into its family type file and the builder into its own file under `build/`, such as `build/roles.ts`. The other families import them. Type names must be unique across all type files, because `types/index.ts` exports them all.

- A: column definitions (`columnDef`), table constraints (`TableConstraint`, `ColConstraint`), also for domains and foreign tables.
- B: function signatures (`function_with_argtypes`, `func_args`), also for GRANT, COMMENT and DROP.
- C: role names (`RoleSpec`, `role_list`) and privileges, also for OWNER TO and policies.
- D: setting values (`var_value`, `var_list`, `set_rest`), also for ALTER ROLE SET and function SET clauses, and the object types of DROP, COMMENT and SECURITY LABEL (`object_type_any_name`, `object_type_name`).

Testing: use `test/ast/helpers.ts`. Compare `statementData(sql)` or `expressionData(text)` (the AST without offsets) with the expected data written out, add a few offset checks, and use `assertSameAst` for spellings that must give one AST. Then run `node tools/ast-coverage.ts`. An exception other than `AstNotImplementedError` on SQL that Postgres accepts is a bug, and the count for the family must be zero. `node tools/ast-coverage.ts --kinds` lists every statement kind with its corpus count and builder state.

## Statement families

Built: `DeleteStmt`, `InsertStmt`, `MergeStmt`, `SelectStmt`, `UpdateStmt`. The number after a kind is its count in the corpus.

**A. Tables** (10 kinds, 9049 statements): AlterSeqStmt 27, AlterStatsStmt 4, AlterTableStmt 2618, CreateAsStmt 148, CreateMatViewStmt 57, CreateSeqStmt 78, CreateStatsStmt 160, CreateStmt 4608, IndexStmt 861, ViewStmt 488.

**B. Routines and types** (34 kinds, 3450 statements): AlterCollationStmt 3, AlterCompositeTypeStmt 66, AlterDomainStmt 48, AlterEnumStmt 48, AlterEventTrigStmt 8, AlterExtensionContentsStmt 5, AlterExtensionStmt 2, AlterFunctionStmt 29, AlterOpFamilyStmt 50, AlterOperatorStmt 29, AlterTSConfigurationStmt 14, AlterTSDictionaryStmt 3, AlterTypeStmt 4, CreateAmStmt 7, CreateCastStmt 36, CreateConversionStmt 10, CreateDomainStmt 192, CreateEventTrigStmt 29, CreateExtensionStmt 2, CreateFunctionStmt 1105, CreateOpClassStmt 23, CreateOpFamilyStmt 22, CreatePLangStmt 4, CreateTransformStmt 2, CreateTrigStmt 388, DefineStmt 612, DropCastStmt 17, DropOpClassStmt 9, DropOpFamilyStmt 21, DropTransformStmt 1, RemoveAggrStmt 17, RemoveFuncStmt 470, RemoveOperStmt 31, RuleStmt 143.

**C. Access** (39 kinds, 2152 statements): AlterDatabaseSetStmt 2, AlterDatabaseStmt 5, AlterDefaultPrivilegesStmt 33, AlterFdwStmt 23, AlterForeignServerStmt 13, AlterGroupStmt 9, AlterPolicyStmt 14, AlterPublicationStmt 182, AlterRoleSetStmt 4, AlterRoleStmt 44, AlterSubscriptionStmt 70, AlterTblSpcStmt 5, AlterUserMappingStmt 12, CreateFdwStmt 27, CreateForeignServerStmt 34, CreateForeignTableStmt 31, CreateGroupStmt 5, CreatePolicyStmt 131, CreatePublicationStmt 119, CreateRoleStmt 184, CreateSchemaStmt 129, CreateSubscriptionStmt 49, CreateTableSpaceStmt 7, CreateUserMappingStmt 29, CreateUserStmt 65, CreatedbStmt 4, DropOwnedStmt 22, DropRoleStmt 273, DropSubscriptionStmt 24, DropTableSpaceStmt 5, DropUserMappingStmt 14, DropdbStmt 6, GrantRoleStmt 64, GrantStmt 326, ImportForeignSchemaStmt 5, ReassignOwnedStmt 12, RevokeRoleStmt 27, RevokeStmt 135, SecLabelStmt 9.

**D. Utility** (38 kinds, 12928 statements): AlterObjectDependsStmt 4, AlterObjectSchemaStmt 64, AlterOwnerStmt 99, AlterSystemStmt 3, AnalyzeStmt 344, CallStmt 43, CheckPointStmt 10, ClosePortalStmt 39, CommentStmt 120, ConstraintsSetStmt 18, CopyStmt 394, CreateAssertionStmt 0, DeallocateStmt 48, DeclareCursorStmt 120, DiscardStmt 6, DoStmt 121, DropStmt 2876, ExecuteStmt 252, ExplainStmt 2383, FetchStmt 283, ListenStmt 3, LoadStmt 2, LockStmt 63, NotifyStmt 3, PrepareStmt 93, RefreshMatViewStmt 45, ReindexStmt 155, RenameStmt 217, RepackStmt 55, TransactionStmt 1121, TransactionStmtLegacy 770, TruncateStmt 192, UnlistenStmt 4, VacuumStmt 208, VariableResetStmt 745, VariableSetStmt 1889, VariableShowStmt 134, WaitStmt 2.

`TransactionStmtLegacy` is the child of `toplevel_stmt` for `BEGIN ...` and `END ...`, and it is registered like a `stmt` child. `CreateAssertionStmt` has no valid input, because Postgres rejects it in the grammar.
