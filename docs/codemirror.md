# CodeMirror 6

`open-grammar/codemirror` connects the `SqlDocument` of a dialect to a CodeMirror 6 editor: highlighting, parse errors, name warnings, completion and inline suggestions. It needs `@codemirror/state`, `@codemirror/view`, `@codemirror/language`, `@codemirror/autocomplete`, `@codemirror/lint` and `@lezer/highlight`. They are optional peer dependencies, so the other entry points need none of them. Two copies of `@codemirror/state` in one page break the editor, so a bundler must resolve each package once (in Vite: `resolve.dedupe`).

## Minimal setup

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

## The dialect

`open-grammar/codemirror` imports no dialect. `sqlEditor(dialect, options)` takes the dialect as its first argument, and each dialect entry point exports one value for it:

```ts
import { postgresEditorDialect } from 'open-grammar/postgres';
import { sqliteEditorDialect } from 'open-grammar/sqlite';
import { libsqlEditorDialect } from 'open-grammar/libsql';
import { mysqlEditorDialect } from 'open-grammar/mysql';
import { clickhouseEditorDialect } from 'open-grammar/clickhouse';

const sql = sqlEditor(sqliteEditorDialect, { schema });
```

A bundle holds the code of the dialects that it imports and no other, and `tests/package/package.test.ts` checks it for each dialect. An `EditorDialect` is plain data: `createDocument`, the quote characters of a name (`nameQuotes`), the text that starts a line comment (`lineComment`), the search path when the description gives none (`defaultSearchPath`), and the hint of an unknown relation (`relationHint`). A dialect from `createPostgresDialect` changes only the documents:

```ts
const custom = { ...postgresEditorDialect, createDocument: (source, options) => createDocumentWith(dialect, source, options) };
```

`mysqlEditorDialect` reads the text with the default sql_mode of the servers. `createMysqlEditorDialect({ sqlMode, version, lowerCaseTableNames })` gives the dialect of a server with other values. Its documents get these options, and with ANSI_QUOTES `"` quotes a name, also for the completion and the gray text. The same options give the same object:

```ts
const sql = sqlEditor(createMysqlEditorDialect({ sqlMode: 'ANSI_QUOTES', lowerCaseTableNames: 0 }), { schema });
```

A script with DELIMITER lines of the mysql client is split as the client splits it, so each statement between them gets its own errors, warnings and suggestions.

To change the dialect of a live editor, reconfigure it with `sqlEditor` of the other dialect, for example in a `Compartment`. The editor then creates a document of that dialect for the whole text.

`toggleComment` of `@codemirror/commands` (Mod-/ in its default keymap) puts the line comment of the dialect before each line: `--` in Postgres, SQLite and ClickHouse, and `#` in MySQL, where `--` starts a comment only before white space. ClickHouse also reads `# ` and `#!` as line comments. The block comment is `/* */` in each dialect.

The editor follows the quotes of the dialect. In SQLite, a name can stand in `"`, `[ ]` or backticks, and in MySQL in backticks:

- `closeBrackets()` of `@codemirror/autocomplete` closes each of them. The editor gives the brackets as language data, before the data of a language package.
- A quote is part of the word at the cursor, so a word in quotes is replaced as a whole, and the gray text and Tab keep the quotes that the person typed: `[Ord`, Tab, gives `[Order Items]`.
- The popup shows a qualified name without its quotes, and a name in quotes as its plain label.

## The separate extensions

`sqlEditor(dialect, options)` returns `extension`, which holds all of them, and each one alone:

- `highlighting`: a mark with a class of `tokenClassNames` on each token.
- `diagnostics`: the parse errors as lint diagnostics. An empty error range, such as the end of the input, moves back to the last character before it. The tooltip shows the message, the SQLSTATE, the line and column, and the detail and the hint if the error has them.
- `nameDiagnostics`: the name problems of the document (see [api.md](api.md#name-problems)) as lint warnings. See below.
- `completion`: `autocompletion()` with `completionSource` as the source of the language data. The source has its own filter and order, and it replaces the whole word at the cursor.
- `completionSource`: the source alone, for an `autocompletion({ override: [...] })` call of the consumer. Two `autocompletion` calls with different `override` lists throw a config merge error, so an editor with its own `override` adds this source to its list instead of using `completion`.
- `inlineSuggestions`: the gray text after the cursor.
- `keymap`: Tab and Escape at the highest precedence.

An editor for several SQL languages picks the dialect value and keeps its own completion call:

```ts
const editorDialects = { postgres: postgresEditorDialect, sqlite: sqliteEditorDialect, mysql: mysqlEditorDialect };
const sql = sqlEditor(editorDialects[dialect], { schema, keywordCase: 'lower' });
const extensions = [
	[sql.highlighting, sql.diagnostics, sql.nameDiagnostics, sql.inlineSuggestions, sql.keymap],
	autocompletion({ override: [sql.completionSource, snippets] }),
	keymap.of([indentWithTab]),
];
```

## Options and the document

- `schema`, `keywordCase`, `arrangeSuggestions`: as in `createDocument` (see [api.md](api.md) and [completion.md](completion.md)).
- `snippets`: the text that an inline suggestion of a keyword adds after it, by the keyword in lower case. The default is `defaultSnippets`: `select` adds ` * from `, `insert` adds ` into `, `delete` adds ` from `, `update` and `truncate` add a space. The snippet takes the case of the keyword. The label of a suggestion can already hold the start of the snippet, as in `INSERT INTO`. Then only the rest is added, and a snippet that starts with other words is not used. `false` switches the snippets off.
- `opensAfterSpace`: `true` opens the popup also after a space, a comma or `(`. By default, only a letter, a dot and the space after ON open it. The number after LIMIT and OFFSET never does.
- `renderCard`: draws the card next to the selected entry. It gets a `SuggestionCard`: a title, and rows with a `label`, a `value` and `isSql` for a piece of SQL. `cardOf(state, suggestion, offset)` gives the same card. The default is a title with a line per row.
- `texts`: the texts of the editor that do not come from the dialect. See [Texts](#texts).

A live editor changes options with an effect. An option that the object does not name keeps its value:

```ts
view.dispatch({ effects: updateEditorOptions({ schema: undefined, keywordCase: 'typed' }) });
```

A full `StateEffect.reconfigure` with a new `sqlEditor(dialect, options)` also works. It keeps the document and takes the new options.

Each editor state holds its own document in a state field, so two editors on one page share nothing. `sqlDocumentOf(view.state)` gives the document with the text and the options of that state. Read it again after each change. `parseStatusOf(state)` gives the time of the last parse and `isStale`. A parse that took more than 30 ms makes the next change wait for the next frame: the marks are mapped through the change until then, and the diagnostics wait for the parse. The completion and the inline suggestion always read the current text.

## Name warnings

`nameDiagnostics` shows each unknown or ambiguous name as a lint diagnostic with the severity `warning`. A consumer that does not want them leaves this extension out. The tooltip has the layout of the parse errors: the message, the SQLSTATE with the line and the column, and the hint. Each replacement of the problem is an action, for example `Use users.email`, that puts the closest name in place. The texts of the package in them can be replaced (see [Texts](#texts)).

A description that is not complete gives fewer warnings: see [Incomplete descriptions](api.md#incomplete-descriptions). A consumer that loads the catalog in parts marks what it has not loaded with `isPartial`, and keeps the warnings on.

While a person types a name, the name is unknown. So the word that the person types has no mark until the cursor leaves the word, the selection is not empty, or no key is pressed for `typingPauseMilliseconds` (600 ms). Typing and deleting start the wait. A paste, a completion and an action do not. A cursor that moves into a marked word without typing keeps the mark. Other words keep their marks while the person types.

The warnings use the schema of the options, so a schema change through `updateEditorOptions` updates them at once.

The pure parts work without a view: `nameDiagnosticsOf(state)` gives the warnings of a state without the typed word, `replacementSpec(from, problem, replacement)` gives the change of an action, and `settleNameEffect` ends the wait as the pause does.

## Texts

The messages, the details and the hints of parse errors and name problems come from the dialect, in English, and stay as they are. The other texts of the tooltips and actions come from this package. The option `texts` replaces them, for example for a translation. A text that the object does not name keeps its default, and `defaultTexts` holds the defaults.

```ts
const sql = sqlEditor(postgresEditorDialect, {
	schema,
	texts: {
		position: ({ code, kind, line, column }) => `${code ?? ''} ${kind === 'name' ? 'Name' : 'Syntax'}, Zeile ${line}, Spalte ${column}`,
		detail: 'Einzelheit',
		hint: 'Hinweis',
		replacement: (label) => `${label} verwenden`,
		relationHint: (name) => `Meinten Sie die Relation "${name}"?`,
	},
});
view.dispatch({ effects: updateEditorOptions({ texts: { position: false } }) });
```

- `position`: the line under the message, `SQLSTATE 42703, name problem, line 1, column 8` by default. Without an error code, as in SQLite, the line starts at the kind: `syntax error, line 1, column 1`. It gets the SQLSTATE (`undefined` for a parse error without one and for each error of SQLite), the kind (`'lexical'`, `'syntax'` or `'check'` for a parse error, `'name'` for a name problem), and the line and column from 1. `false` leaves the line out, also in the plain `message` of the diagnostic.
- `detail` and `hint`: the words before the detail and the hint, `Detail` and `Hint` by default. The tooltip writes `<word>: <text>`.
- `replacement`: the name of an action, `Use users.email` by default. It gets the name as the hint writes it.
- `relationHint`: the hint of an unknown relation with a close name, in the place of the hint of the dialect. Without it, the hint of the dialect stays: `Perhaps you meant the relation "users".` for Postgres, although the Postgres server gives no hint there. SQLite gives no hint, so the option changes nothing there. `NameProblem.hint` of the document keeps the English text.

The details of the completion entries are texts of the library too. `arrangeSuggestions` can replace them (see [completion.md](completion.md#merge-with-a-schema)).

A change of `texts` through `updateEditorOptions` updates the parse errors and the name warnings at once.

## Inline suggestions

The popup and the inline suggestion use one suggestion list, which `suggest` builds once per state.

1. With a typed word: the rest of the first entry whose insert text continues the word, ignoring case. The rest is in the case of the entry, and a keyword adds its snippet. The snippet is left out when the statement goes on after the cursor, as in `select| from users`: the next token is no `;` or `)`, and no empty line comes before it.
2. At an empty word: a join condition after ON, when it is the first entry. Any other first entry only when all of these hold. The grammar takes a relation or a session name there and no column. The place does not often take a new name: it is not in a CREATE statement, and the grammar does not also take `IF` (as in `alter table |`) or `TEMPORARY` (as in `select 1 into |`). There is no qualifier. The token before the cursor is a keyword. No name follows the cursor. The first entry is a name. So `from |`, `join |`, `into |`, `update |` and `execute |` get a name, and a comma, an operator, `(` or a dot get none.
3. There is none inside a word, with a selection or several cursors, without focus, in a read-only editor, while a slow parse waits for the next frame, or when the word already equals the entry.
4. Accepting replaces the word with the entry and its snippet. A text that ends in a space takes the spaces after the cursor. An empty-word fill takes the spaces before `;`, `,`, `)` or the end of the line. So `sel`, Tab, Tab gives `SELECT * FROM users`. Undo after an accept gives back the text before the accept.
5. While the popup is open, the gray text appears only when its entry is the selected one. So the gray text always shows what Tab inserts.
6. Escape hides the inline suggestion until the next change of the text, and goes on to the next binding, for example the one that closes the popup.

A function gets its parentheses, with the cursor between them, unless `(` follows already.

Tab does this, in order:

1. In a field of a snippet, Tab goes to the next field, and no gray text is shown. In a mode of `@replit/codemirror-vim` in which keys are commands, there is no gray text either.
2. If the popup has a selected entry and it is the entry of the inline suggestion, Tab accepts the inline suggestion with its snippet.
3. If the popup has another selected entry, Tab accepts it. CodeMirror ignores an accept within 75 ms after the popup opens. In that time Tab still accepts an entry of this package, and it swallows the key for an entry of another source, so that Tab never moves the focus or inserts a tab.
4. Without a popup, Tab accepts the inline suggestion.
5. Otherwise Tab goes on to the next key binding, for example `indentWithTab`.

The gray text has `aria-hidden`, so a screen reader does not read it as text.

## CSS classes

The classes are the same for each dialect. Their prefix `cm-pg-` comes from the name of the package, so a rename of the package changes it. `tokenClassNames` maps each highlight class to a CSS class: `cm-pg-keyword`, `cm-pg-identifier`, `cm-pg-quoted-identifier`, `cm-pg-string`, `cm-pg-number`, `cm-pg-operator`, `cm-pg-punctuation`, `cm-pg-parameter`, `cm-pg-comment`, `cm-pg-invalid`, `cm-pg-function`, `cm-pg-type`, `cm-pg-boolean` and `cm-pg-null`. TRUE, FALSE and NULL get the last two only where they stand for a value (see [api.md](api.md#highlighting)). The class `data`, the inline data of an INSERT of ClickHouse, gets no mark, as white space gets none. Each token also gets the class of the highlight style of the editor for its tag, for example `tags.keyword` or `tags.function(tags.variableName)`. So a CodeMirror theme colors the tokens, and the marks win over those of a language package. Without a highlight style, the package ships no colors. A name warning has the classes `cm-lintRange-warning` of the lint package and `nameProblemClassName` (`cm-pg-name-problem`), so a theme can style it apart from the other warnings. The gray text has the class `inlineSuggestionClassName` (`cm-pg-inline-suggestion`), and a base theme gives it `opacity: 0.5`. A theme of the consumer replaces it.
