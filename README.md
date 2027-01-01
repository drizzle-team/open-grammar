# open-grammar

A SQL lexer and parser for JS/TS runtimes. It reads SQL the way the database reads it: the Postgres dialect uses the grammar of PostgreSQL 19, and the SQLite dialect uses the grammar of SQLite 3.55. The package has no runtime dependencies and runs in Node, in a browser and in a worker.

```sh
npm install open-grammar
```

## What it does

- It parses SQL text into a syntax tree and an AST, with the error messages and error positions of the database.
- It splits a script into statements, lists its tokens and formats it.
- It finds unknown and ambiguous table and column names when you give it a description of the schema.
- It walks, rewrites and builds AST nodes, so that a tool can apply its own rules to SQL.
- It gives completion, highlighting and diagnostics to a CodeMirror 6 editor.

## Dialects

| Dialect | Entry point | In the npm package |
| --- | --- | --- |
| Postgres | `open-grammar/postgres`, `open-grammar/postgres/query`, `open-grammar/postgres/types` | Yes |
| SQLite | `open-grammar/sqlite` | Yes |
| libSQL | `open-grammar/libsql` | Yes |
| MySQL, MariaDB, SingleStore, ClickHouse, DuckDB, SQL Server | | Not yet. The code is in `dialects/`. |

## Parse

```ts
import { parse } from 'open-grammar/postgres';

const result = parse('select id from users where id = $1; select 1 +');
result.statements.length; // 2
result.errors[0].message; // 'syntax error at end of input'
```

A document keeps the parse of a text and answers questions about it:

```ts
import { createDocument } from 'open-grammar/postgres';

const document = createDocument('select emial from users', { schema });
document.ast(0); // { kind: 'select', ... }
document.nameProblems()[0].message; // 'column "emial" does not exist'
document.highlight(); // one token with its class for each word and each comment
```

[docs/api.md](docs/api.md) describes the document, the schema description and every entry point. [docs/ast-design.md](docs/ast-design.md) describes the AST, and [docs/format.md](docs/format.md) the formatter.

## Queries and parts of statements

`open-grammar/postgres/query` is a small entry point for a tool that reads view definitions and parts of a schema. It parses a query or a view definition, and with a definition of `ast` one part of a statement, such as an expression or a type name.

```ts
import { ast, parse, parseAst } from 'open-grammar/postgres/query';

parse('select id from users').ast; // { kind: 'select', ... }
parseAst('lower(email)', ast.expression).ast; // { kind: 'functionCall', ... }
parseAst('id > 0', ast.createIndex.parts.where).ast; // { kind: 'binaryExpression', ... }
```

## Types of a query

`open-grammar/postgres/types` gives the columns and the parameters of a Postgres query with their types, says which can be NULL, and reports what Postgres would reject. It needs no database.

```ts
import { createDocument } from 'open-grammar/postgres';
import { analyzeTypes, describeSchema } from 'open-grammar/postgres/types';

const schema = describeSchema([createDocument('create table users (id int primary key, age int)').ast(0)]);
const query = createDocument('select age from users where id = $1').ast(0);
const { columns, parameters } = analyzeTypes(query, { schema });
columns[0]; // { name: 'age', type: { name: 'int4', ... }, isNullable: true }
parameters[0]; // { number: 1, type: { name: 'int4', ... }, isNullable: false }
```

[docs/types.md](docs/types.md) describes the result, the schema and the limits.

## Editor

The editor extension needs CodeMirror 6, which you install yourself.

```ts
import { EditorView, basicSetup } from 'codemirror';
import { sqlEditor } from 'open-grammar/codemirror';
import { postgresEditorDialect } from 'open-grammar/postgres';

const view = new EditorView({
	parent: document.body,
	doc: 'select * from users',
	extensions: [basicSetup, sqlEditor(postgresEditorDialect, { schema }).extension],
});
```

[docs/codemirror.md](docs/codemirror.md) describes the options.

## Size

A bundle holds only the dialects that it imports. The sizes of a minified bundle, with brotli: `open-grammar/postgres` 185 KB, `open-grammar/postgres/query` 96 KB, `open-grammar/postgres/types` 65 KB, `open-grammar/sqlite` 74 KB.

## License

Apache-2.0. The grammars of the dialects come from the source of the databases, and `NOTICE` holds their licenses.

## The repository

- `dialects/`: one directory for each dialect: `postgres`, `mysql`, `mariadb`, `singlestore`, `sqlite`, `libsql`, `clickhouse`, `duckdb` and `mssql`. Each holds its code in `src/`, its grammar rules in `grammar/`, its tools in `tools/` and a README. An imported grammar also has its upstream snapshot in `upstream/` and its import in `import/`. `dialects/index.ts` lists the dialects for the tests, the tools and the demo, and `docs/dialects.md` says how to add one.

- `shared/`: the code that every dialect uses. `shared/parser/` is the parse runtime.
- `codemirror/`: the editor extension for CodeMirror 6.
- `generator/`: the build that turns grammar rules into tables.
- `tests/`: the tests and their data, in one directory for each dialect, and `shared`, `codemirror`, `generator`, `package` and `kit` for the rest.
- `tools/`: the measurements of all dialects.
- `docs/`: what applies to every dialect, the guides for users, and the decisions in `docs/adr/`.
- `demo/`: the demo page.
