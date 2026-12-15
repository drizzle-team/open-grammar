# The document API

The library gives one object per SQL text, a `SqlDocument`. An editor creates it one time, calls `update` when the text changes, and asks it for statements, errors, highlighting, trees and suggestions.

```ts
import { createDocument } from 'pg-parser/postgres';

const document = createDocument('select id from users;', { schema });
document.update('select id, e from users;');

document.statements; // one ParsedStatement per statement, with its CST
document.errors; // all parse errors, in input order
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
- `highlight()`: the tokens and the trivia with a class for each.
- `statementAt(offset)`: the last statement that starts at or before the offset.
- `ast(statement)`: the AST of a statement, by object or by index. It throws `AstBuildError` for a statement with errors or a repair, and `AstNotImplementedError` for a statement kind without a builder.
- `knowledge`: what all statements show about the database and the session: relations, functions, types, schemas, and the names of prepared statements, cursors, savepoints and notification channels. `knowledgeAt(offset)` is the same without the word at the offset, as the completion sees it.
- `suggest(offset)`: the suggestion list. Its `syntax` holds the grammar result at the offset, as `syntaxAt` gives it. `syntaxAt(offset)` and `scopeAt(offset)` give the lower-level results, and `expectedAt(offset)` gives the expected set.

Both postgres entry points also export `utils`: helpers that walk a CST or an AST, find nodes in it and resolve names. See [utils.md](utils.md).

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

No cached result depends on `keywordCase` or `arrangeSuggestions`, so `setKeywordCase` and `setArrangeSuggestions` apply to the next `suggest` call.

`suggest` lexes and parses nothing of the whole text. It parses the statement at the cursor up to the cursor, parses that statement once more with a placeholder for the word at the cursor, and reads the facts of that one statement again without the word. The facts of all other statements come from the cache.

Two documents share nothing that changes.

## Entry points

- `pg-parser/postgres`: `createDocument`, `createDocumentWith`, all public types, `AstBuildError` and `AstNotImplementedError`, `createPostgresDialect` and `postgresDialect`, and the stateless token helpers `tokenize` and `tokenValue`. A consumer needs the helpers for the text of a token.
- `pg-parser/postgres/query`: `createQueryDocument` for queries and view definitions, the core types, the AST types of these statements, `AstBuildError` and `tokenValue`. See below.
- `pg-parser/core`: the dialect-neutral parts: the types, `lineColumnAt`, `cstText`, the `Dialect` interface, `parseWith` and the parser runtime for a dialect author.

`createDocumentWith(dialect, source, options)` makes a document for a dialect from `createPostgresDialect`. The parse, the highlighting, the expected set and the keywords of the completion use that dialect. The AST builders and the knowledge cover the rules of `gram.y` only.

## The query entry point

`pg-parser/postgres/query` is for a consumer that only reads view definitions, such as drizzle-kit. It parses three statement kinds: a query (`SelectStmt`: `SELECT`, `VALUES`, `TABLE`, set operations and `WITH`, also with `INSERT`, `UPDATE`, `DELETE` and `MERGE` inside `WITH`), `CREATE VIEW` and `CREATE MATERIALIZED VIEW`.

```ts
import { createQueryDocument } from 'pg-parser/postgres/query';

const document = createQueryDocument('create view v as select id from users');
document.errors; // []
document.ast(0); // { kind: 'createView', name: ['v'], query: { kind: 'select', ... }, ... }
document.update('select id from users where');
document.errors[0].message; // 'syntax error at end of input'
```

- `source`, `update(source)`: the current text, and the call that replaces it. `update` parses the whole text again.
- `statements`, `errors`: the parse result, with absolute offsets.
- `ast(statement)`: the AST of a statement, by object or by index. The result is a `QueryStatement`: `Select`, `Values`, `SetOperation`, `CreateView` or `CreateMaterializedView`. It throws `AstBuildError` for a statement with errors. The result is cached until the next `update`.

The tables of this entry point hold only these statement kinds, and `npm run generate:query` builds them (see `dialects.md`). The parse runs the grammar checks of the rules that these statements reach, so the entry point rejects what Postgres rejects. A statement with an error has the first error as Postgres reports it, and its CST has an `error` root, because this entry point has no error recovery. A statement of another kind is a syntax error, `syntax error at or near "<word>"`. The word is the first token of the statement, but a `CREATE` or `WITH` statement fails at the first token that no view or query allows, for example `table` in `create table t (a int)`.

The entry point has no completion, no knowledge, no highlighting, no schema and no expected set. Its bundle holds no code of these, no recovery and no other statement family. The sizes with esbuild (`--bundle --minify --format=esm --target=es2022`), measured with `node tools/measure-entry.ts`:

| Entry point | Raw | gzip -9 | brotli -q 11 | Of it, the tables (brotli) |
| --- | ---: | ---: | ---: | ---: |
| `pg-parser/postgres` | 1,463,825 | 199,388 | 151,536 | 86,256 |
| `pg-parser/postgres/query` | 557,223 | 84,533 | 63,070 | 34,600 |

The view statements cost 1,148 bytes brotli of the query entry point.
