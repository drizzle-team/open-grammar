# The type analysis

`open-grammar/postgres/types` reads what a query means without a database: the columns of its result with their types, which of them can be NULL, the types of its parameters, and the places that Postgres rejects. It has the types, functions, operators and casts of PostgreSQL 19 and the rules by which Postgres chooses among them. It is for a tool that makes code from queries, for an ORM, and for an editor. Only Postgres has it.

```ts
import { createDocument } from 'open-grammar/postgres';
import { analyzeTypes, describeSchema } from 'open-grammar/postgres/types';

const schemaFile = createDocument(`
	create type mood as enum ('sad', 'happy');
	create table users (id int primary key, name text not null, mood mood);
	create table posts (id bigserial primary key, author int not null references users, title text not null);
`);
const schema = describeSchema(schemaFile.statements.map((_, index) => schemaFile.ast(index)));

const query = createDocument(`
	select u.id, u.mood, count(p.id) as posts, max(p.title) as last
	from users u left join posts p on p.author = u.id
	where u.name = $1 group by u.id
`);
const { columns, parameters, problems } = analyzeTypes(query.ast(0), { schema });

columns.map(({ name, type, isNullable }) => [name, type?.name, isNullable]);
// [['id', 'int4', false], ['mood', 'mood', true], ['posts', 'int8', false], ['last', 'text', true]]
parameters.map(({ number, type, isNullable }) => [number, type?.name, isNullable]);
// [[1, 'text', false]]
problems; // []
```

`analyzeTypes(statement, options)` takes the AST of a query, an INSERT, an UPDATE, a DELETE or a MERGE, or of a view or a table from a query. Another statement gives an empty result. The function throws no error for a statement that Postgres rejects.

## The result

- `columns`: the columns of the result or of RETURNING, with `name`, `type` and `isNullable`.
- `isComplete`: false when the result can have more columns, because the description does not give a table that `*` reads.
- `parameters`: `$1` and the others in the order of their numbers, with `type` and `isNullable`. A parameter has the type that Postgres gives it at its first use. `isNullable` is true when NULL has a meaning: the statement stores the parameter in a column that can hold NULL, or it tests the parameter, as in `$1 is null` and `coalesce($1, name)`.
- `problems`: the places that are wrong, each with `message`, `code` (the SQLSTATE), `start` and `end`. The messages, the codes and in most cases the places are those of Postgres. Postgres stops at the first error, and the analysis goes on.
- `typeOf(node)`: the type of an expression of the statement.

A `type` has the name of `pg_type`, so it is `int4` and not `integer`, and an array of it is `_int4`. `kind` says what it is, and `element`, `baseType`, `labels` and `fields` give the parts of an array, a domain, an enum and a composite type. A type that is `null` is not known.

## The schema

The description is the one of the [name problems](api.md#name-problems) with more fields, all optional: `isNotNull`, `hasDefault` and `isGenerated` of a column, the arguments and the result of a function, `operators` and `typeDefinitions` of a schema, and `casts`. A description for the name problems works here too. Then less is known and less is reported.

`describeSchema(statements, options)` makes the description from the statements that build the database, such as a schema file or the migrations in their order. It follows CREATE, ALTER and DROP of tables, views, types, functions, operators, casts and schemas. The columns of a view have the types of its query. A consumer with a database fills the description from the system catalog, as `tests/postgres/database-schema.ts` does.

## What is reported

- A function, an operator, a type or a cast that does not exist, and a call that fits several functions.
- A value whose type does not fit its place: a column of an INSERT or an UPDATE, a condition, CASE, COALESCE, UNION, VALUES, LIMIT and an array.
- A literal that its type refuses, for the integers, `boolean`, `uuid` and the enums.
- A column outside GROUP BY, and an aggregate, a window function or a set-returning function where Postgres allows none.
- An unknown or ambiguous column or table, and a wrong number of columns.
- An INSERT without a value for a column that refuses NULL and has no default. Postgres reports it only when the statement runs.

**A false alarm is worse than a missed problem.** The analysis reports nothing about a value whose type is not known. It reports a missing function, operator or type only when every schema that the name searches gives its list, and none has `hasUnlistedObjects`. `describeSchema` sets that flag for a statement whose objects the text does not show, such as CREATE EXTENSION.

Not everything that Postgres rejects is found. The main gaps:

- The text of other literals, such as `'32 Jan'::date`, and values that are out of range.
- Most rules of recursive queries, collations, and the rules of views that take writes.
- The names in the text of a `regclass` and its kind.

## What can be NULL

The catalog says whether a function runs for a NULL argument. It does not say whether the function gives NULL for other arguments. The lists in `dialects/postgres/src/types/nullability.ts` say it, and `tests/postgres/types-null.test.ts` calls their functions and all operators in Postgres. A function that no list has can always give NULL, also each function of a user.

The analysis reads outer joins, WHERE and JOIN conditions, GROUP BY, grouping sets and subqueries. `where age > 1` proves that `age` is not NULL in the result. `sum(id)` can be NULL without GROUP BY, because the table can be empty, and with GROUP BY it cannot.

Two cases count as never NULL and can give NULL: `extract`, `date_part` and `to_char` for a date or an interval that is `infinity`, and `to_char` and `to_number` with an empty format.

## Size

The entry point holds the system catalog of Postgres. Its minified bundle has 331 KB, 75 KB with gzip and 65 KB with brotli. It holds no parser, and no other entry point loads it.
