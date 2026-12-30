import { highlightingFor } from '@codemirror/language';
import { type EditorState, Facet, type Range, StateEffect, StateField, type Transaction } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView } from '@codemirror/view';
import { type Tag, tags } from '@lezer/highlight';
import type { ArrangeSuggestions, KeywordCase, SuggestionList } from '../shared/completion/index.ts';
import type { EditorDialect, SqlDocument } from '../shared/document/sql-document.ts';
import type { HighlightClass } from '../shared/highlight.ts';
import type { SchemaDescription } from '../shared/names/index.ts';
import { lineColumnAt } from '../shared/parser/index.ts';
import type { ParseErrorKind } from '../shared/parser/types.ts';
import type { SuggestionCard } from './cards.ts';

/** The place of a parse error or a name problem, for the line under its message. */
export interface DiagnosticPlace {
	/** The SQLSTATE. A parse error can have none. */
	readonly code: string | undefined;
	/** `name` for a name problem, or the kind of the parse error. */
	readonly kind: ParseErrorKind | 'name';
	/** The line and the column of the start, from 1. */
	readonly line: number;
	readonly column: number;
}

/** The texts of the editor that do not come from the dialect, for example for a translation. The messages, details and hints of the dialect stay as they are. */
export interface SqlEditorTexts {
	/** The line under the message, with the error code and the position. `false` leaves the line out. */
	readonly position?: ((place: DiagnosticPlace) => string) | false;
	/** The word before the detail of a parse error. */
	readonly detail?: string;
	/** The word before a hint. */
	readonly hint?: string;
	/** The name of the action that puts the closest name in place. `label` is the name as the hint writes it, for example `users.email`. */
	readonly replacement?: (label: string) => string;
	/** The hint of an unknown relation with a close name, in the place of the hint of the dialect. A dialect without such a hint gets none. */
	readonly relationHint?: (name: string) => string;
}

export interface SqlEditorOptions {
	/** The description of the database for the completion. */
	readonly schema?: SchemaDescription;
	/** The case of the keyword suggestions. The default is `upper`. */
	readonly keywordCase?: KeywordCase;
	/** A function that removes, reorders, changes or adds suggestions. */
	readonly arrangeSuggestions?: ArrangeSuggestions;
	/**
	 * The text that an inline suggestion of a keyword adds after the keyword, by the keyword in lower case.
	 * `false` switches the snippets off. The default is `defaultSnippets`.
	 */
	readonly snippets?: Readonly<Record<string, string>> | false;
	/** True opens the popup also after a space, a comma or an opening parenthesis. By default, only a letter, a dot and ON open it. */
	readonly opensAfterSpace?: boolean;
	/** Draws the card next to the selected entry of the popup. The default is a title with a line per row. */
	readonly renderCard?: (card: SuggestionCard, view: EditorView) => Node;
	/** The texts that replace the English texts of the editor. A text that the object does not name keeps its default, see `defaultTexts`. */
	readonly texts?: SqlEditorTexts;
}

/** The texts of the editor. Without `relationHint`, a name problem keeps the hint of the dialect. */
export type EditorTexts = Required<Omit<SqlEditorTexts, 'relationHint'>> & Pick<SqlEditorTexts, 'relationHint'>;

export const defaultTexts: EditorTexts = {
	position: ({ code, kind, line, column }) =>
		`${code !== undefined ? `SQLSTATE ${code}, ` : ''}${
			kind === 'name' ? 'name problem' : `${kind} error`
		}, line ${line}, column ${column}`,
	detail: 'Detail',
	hint: 'Hint',
	replacement: (label) => `Use ${label}`,
};

/** The line under the message of a diagnostic, or null when the texts leave it out. */
export function positionText(
	texts: EditorTexts,
	source: string,
	start: number,
	code: string | undefined,
	kind: ParseErrorKind | 'name',
): string | null {
	if (texts.position === false) return null;
	const { line, column } = lineColumnAt(source, start);
	return texts.position({ code, kind, line, column });
}

/** The tooltip of a diagnostic: the message in bold, the position line, and the lines that follow. */
export function diagnosticBox(
	view: EditorView,
	message: string,
	position: string | null,
	lines: readonly string[],
): HTMLElement {
	const create = (tag: string, text: string): HTMLElement =>
		Object.assign(view.dom.ownerDocument.createElement(tag), { textContent: text });
	const box = create('div', '');
	box.append(create('strong', message));
	for (const line of position === null ? lines : [position, ...lines]) box.append(create('div', line));
	return box;
}

/** The texts of the options, with the defaults for the texts that they do not name. */
export function textsOf(options: SqlEditorOptions): EditorTexts {
	return options.texts === undefined ? defaultTexts : { ...defaultTexts, ...options.texts };
}

export const defaultSnippets: Readonly<Record<string, string>> = {
	select: ' * from ',
	insert: ' into ',
	delete: ' from ',
	update: ' ',
	truncate: ' ',
};

export const tokenClassNames: Readonly<Record<HighlightClass, string>> = {
	keyword: 'cm-pg-keyword',
	identifier: 'cm-pg-identifier',
	quoted_identifier: 'cm-pg-quoted-identifier',
	string: 'cm-pg-string',
	number: 'cm-pg-number',
	operator: 'cm-pg-operator',
	punctuation: 'cm-pg-punctuation',
	parameter: 'cm-pg-parameter',
	comment: 'cm-pg-comment',
	whitespace: 'cm-pg-whitespace',
	invalid: 'cm-pg-invalid',
	function: 'cm-pg-function',
	type: 'cm-pg-type',
	boolean: 'cm-pg-boolean',
	null: 'cm-pg-null',
	data: 'cm-pg-data',
};

/** The tag of each class for the highlight style of the editor, so a theme for CodeMirror colors the tokens too. */
const tokenTags: Readonly<Partial<Record<HighlightClass, Tag>>> = {
	keyword: tags.keyword,
	identifier: tags.name,
	quoted_identifier: tags.special(tags.string),
	string: tags.string,
	number: tags.number,
	operator: tags.operator,
	punctuation: tags.punctuation,
	parameter: tags.special(tags.name),
	comment: tags.lineComment,
	function: tags.function(tags.variableName),
	type: tags.typeName,
	boolean: tags.bool,
	null: tags.null,
};

/** The class of each token class in an editor state: the fixed class, and the one of the highlight style. */
export function classesOf(state: EditorState): Record<HighlightClass, string> {
	return Object.fromEntries(
		Object.entries(tokenClassNames).map(([tokenClass, className]) => {
			const tag = tokenTags[tokenClass as HighlightClass];
			const style = tag === undefined ? null : highlightingFor(state, [tag]);
			return [tokenClass, style === null ? className : `${className} ${style}`];
		}),
	) as Record<HighlightClass, string>;
}

export const optionsFacet = Facet.define<SqlEditorOptions, SqlEditorOptions>({
	combine: (values) => values[values.length - 1] ?? {},
});

export const dialectFacet = Facet.define<EditorDialect, EditorDialect | undefined>({
	combine: (values) => values[values.length - 1],
});

function dialectOf(state: EditorState): EditorDialect {
	const dialect = state.facet(dialectFacet);
	if (dialect === undefined) {
		throw new TypeError('The editor has no dialect. Add an extension of sqlEditor(dialect) to the editor.');
	}
	return dialect;
}

/** Changes the given options of a live editor. An option that the object does not name keeps its value. */
export const updateOptionsEffect = StateEffect.define<SqlEditorOptions>();

/** Runs the parse that a slow parse put off. */
export const reparseEffect = StateEffect.define<null>();

/** A parse that takes longer than this waits for the next frame, and the decorations are mapped until then. */
const SLOW_PARSE_MILLISECONDS = 30;

/**
 * The value of the document field for one editor state. All states of one editor share one `SqlDocument`,
 * so every read first brings the document to the text and the options of its own state.
 */
export class EditorParse {
	readonly dialect: EditorDialect;
	readonly document: SqlDocument;
	readonly source: string;
	readonly options: SqlEditorOptions;
	/** The time of the last parse and highlight, in milliseconds. */
	readonly parseMilliseconds: number;
	readonly decorations: DecorationSet;
	/** The classes of the decorations. */
	readonly classes: Record<HighlightClass, string>;
	/** True when the decorations were mapped through a change, and a new parse waits for the next frame. */
	readonly isStale: boolean;
	#suggestions: { readonly offset: number; readonly list: SuggestionList } | undefined;

	constructor(
		dialect: EditorDialect,
		document: SqlDocument,
		source: string,
		options: SqlEditorOptions,
		parseMilliseconds: number,
		decorations: DecorationSet,
		classes: Record<HighlightClass, string>,
		isStale: boolean,
	) {
		this.dialect = dialect;
		this.document = document;
		this.source = source;
		this.options = options;
		this.parseMilliseconds = parseMilliseconds;
		this.decorations = decorations;
		this.classes = classes;
		this.isStale = isStale;
	}

	/** The document with the text and the options of this state. */
	current(): SqlDocument {
		const document = this.document;
		document.update(this.source);
		const options = this.options;
		if (document.schema !== options.schema) document.setSchema(options.schema);
		if (document.keywordCase !== (options.keywordCase ?? 'upper')) {
			document.setKeywordCase(options.keywordCase ?? 'upper');
		}
		if (document.arrangeSuggestions !== options.arrangeSuggestions) {
			document.setArrangeSuggestions(options.arrangeSuggestions);
		}
		return document;
	}

	/** The suggestion list at the offset. The popup and the inline suggestion of one state share it. */
	suggestionsAt(offset: number): SuggestionList {
		const cached = this.#suggestions;
		if (cached !== undefined && cached.offset === offset) return cached.list;
		const list = this.current().suggest(offset);
		this.#suggestions = { offset, list };
		return list;
	}

	withOptions(options: SqlEditorOptions): EditorParse {
		return new EditorParse(
			this.dialect,
			this.document,
			this.source,
			options,
			this.parseMilliseconds,
			this.decorations,
			this.classes,
			this.isStale,
		);
	}
}

function parse(
	dialect: EditorDialect,
	document: SqlDocument,
	source: string,
	options: SqlEditorOptions,
	classes: Record<HighlightClass, string>,
): EditorParse {
	const startTime = performance.now();
	document.update(source);
	const marks = Object.fromEntries(
		Object.entries(classes).map(([tokenClass, name]) => [tokenClass, Decoration.mark({ class: name })]),
	) as Record<HighlightClass, Decoration>;
	const ranges: Range<Decoration>[] = [];
	for (const token of document.highlight()) {
		if (token.end > token.start && token.class !== 'whitespace' && token.class !== 'data') {
			ranges.push(marks[token.class].range(token.start, token.end));
		}
	}
	const value = new EditorParse(
		dialect,
		document,
		source,
		options,
		performance.now() - startTime,
		Decoration.set(ranges, true),
		classes,
		false,
	);
	value.current();
	return value;
}

function optionsAfter(value: EditorParse, transaction: Transaction): SqlEditorOptions {
	let options = value.options;
	const facet = transaction.state.facet(optionsFacet);
	if (facet !== transaction.startState.facet(optionsFacet)) options = facet;
	for (const effect of transaction.effects) {
		if (effect.is(updateOptionsEffect)) options = { ...options, ...effect.value };
	}
	return options;
}

export const documentField = StateField.define<EditorParse>({
	create(state) {
		const options = state.facet(optionsFacet);
		const dialect = dialectOf(state);
		return parse(dialect, dialect.createDocument('', options), state.doc.toString(), options, classesOf(state));
	},
	update(value, transaction) {
		const options = optionsAfter(value, transaction);
		const dialect = dialectOf(transaction.state);
		// A reconfigure can bring another dialect, whose document must read the whole text again.
		if (dialect !== value.dialect) {
			return parse(
				dialect,
				dialect.createDocument('', options),
				transaction.state.doc.toString(),
				options,
				classesOf(transaction.state),
			);
		}
		const isReparse = transaction.effects.some((effect) => effect.is(reparseEffect));
		const classes = transaction.reconfigured ? classesOf(transaction.state) : value.classes;
		const isRestyled = transaction.reconfigured && JSON.stringify(classes) !== JSON.stringify(value.classes);
		if (isReparse || isRestyled || (transaction.docChanged && value.parseMilliseconds <= SLOW_PARSE_MILLISECONDS)) {
			return parse(dialect, value.document, transaction.state.doc.toString(), options, classes);
		}
		if (transaction.docChanged) {
			return new EditorParse(
				dialect,
				value.document,
				transaction.state.doc.toString(),
				options,
				value.parseMilliseconds,
				value.decorations.map(transaction.changes),
				value.classes,
				true,
			);
		}
		return options === value.options ? value : value.withOptions(options);
	},
});

/** The `SqlDocument` of an editor state, with the text and the options of that state. Read it again after the next change. */
export function sqlDocumentOf(state: EditorState): SqlDocument {
	return state.field(documentField).current();
}

/** The suggestion list at the cursor of an editor state. */
export function suggestionsOf(state: EditorState): SuggestionList {
	return state.field(documentField).suggestionsAt(state.selection.main.head);
}

/** The characters that open or close a quoted name of the dialect of an editor state. */
export function quoteCharactersOf(state: EditorState): ReadonlySet<string> {
	const dialect = state.field(documentField).dialect;
	let characters = quoteCharacters.get(dialect);
	if (characters === undefined) {
		characters = new Set([...Object.keys(dialect.nameQuotes), ...Object.values(dialect.nameQuotes)]);
		quoteCharacters.set(dialect, characters);
	}
	return characters;
}

const quoteCharacters = new WeakMap<EditorDialect, ReadonlySet<string>>();

/** True for a letter, a digit, `_`, `$` or a quote of a name of the dialect. */
export function isWordCharacter(state: EditorState, character: string | undefined): boolean {
	return character !== undefined && (/[\p{L}\p{N}_$]/u.test(character) || quoteCharactersOf(state).has(character));
}
