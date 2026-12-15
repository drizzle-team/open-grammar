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
- `statements`, `errors`, `trailing`: the parse result, with absolute offsets.
- `highlight()`: the tokens and the trivia with a class for each.
- `statementAt(offset)`: the last statement that starts at or before the offset.
- `ast(statement)`: the AST of a statement, by object or by index. It throws `AstBuildError` for a statement with errors or a repair, and `AstNotImplementedError` for a statement kind without a builder.
- `knowledge`: what all statements show about the database. `knowledgeAt(offset)` is the same without the word at the offset, as the completion sees it.
- `suggest(offset)`: the suggestion list. `syntaxAt(offset)` and `scopeAt(offset)` give the lower-level results, and `expectedAt(offset)` gives the expected set.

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

`suggest` lexes and parses nothing of the whole text. It parses the statement at the cursor up to the cursor, parses that statement once more with a placeholder for the word at the cursor, and reads the facts of that one statement again without the word. The facts of all other statements come from the cache.

Two documents share nothing that changes.

## Entry points

- `pg-parser/postgres`: `createDocument`, `createDocumentWith`, all public types, `AstBuildError` and `AstNotImplementedError`, `createPostgresDialect` and `postgresDialect`, and the stateless token helpers `tokenize` and `tokenValue`. A consumer needs the helpers for the text of a token.
- `pg-parser/core`: the dialect-neutral parts: the types, `lineColumnAt`, `cstText`, the `Dialect` interface, `parseWith` and the parser runtime for a dialect author.

`createDocumentWith(dialect, source, options)` makes a document for a dialect from `createPostgresDialect`. The parse, the highlighting, the expected set and the keywords of the completion use that dialect. The AST builders and the knowledge cover the rules of `gram.y` only.
