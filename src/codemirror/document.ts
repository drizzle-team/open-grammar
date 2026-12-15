import { Facet, StateEffect, StateField, type EditorState, type Range, type Transaction } from '@codemirror/state';
import { Decoration, type DecorationSet } from '@codemirror/view';
import { createDocument, type ArrangeSuggestions, type HighlightClass, type KeywordCase, type SchemaDescription, type SqlDocument, type SuggestionList } from '../postgres/index.ts';

export interface PostgresEditorOptions {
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
};

const marks = Object.fromEntries(Object.entries(tokenClassNames).map(([tokenClass, className]) => [tokenClass, Decoration.mark({ class: className })])) as Record<HighlightClass, Decoration>;

export const optionsFacet = Facet.define<PostgresEditorOptions, PostgresEditorOptions>({
	combine: (values) => values[values.length - 1] ?? {},
});

/** Changes the given options of a live editor. An option that the object does not name keeps its value. */
export const updateOptionsEffect = StateEffect.define<PostgresEditorOptions>();

/** Runs the parse that a slow parse put off. */
export const reparseEffect = StateEffect.define<null>();

/** A parse that takes longer than this waits for the next frame, and the decorations are mapped until then. */
const SLOW_PARSE_MILLISECONDS = 30;

/**
 * The value of the document field for one editor state. All states of one editor share one `SqlDocument`,
 * so every read first brings the document to the text and the options of its own state.
 */
export class EditorParse {
	readonly document: SqlDocument;
	readonly source: string;
	readonly options: PostgresEditorOptions;
	/** The time of the last parse and highlight, in milliseconds. */
	readonly parseMilliseconds: number;
	readonly decorations: DecorationSet;
	/** True when the decorations were mapped through a change, and a new parse waits for the next frame. */
	readonly isStale: boolean;
	#suggestions: { readonly offset: number; readonly list: SuggestionList } | undefined;

	constructor(document: SqlDocument, source: string, options: PostgresEditorOptions, parseMilliseconds: number, decorations: DecorationSet, isStale: boolean) {
		this.document = document;
		this.source = source;
		this.options = options;
		this.parseMilliseconds = parseMilliseconds;
		this.decorations = decorations;
		this.isStale = isStale;
	}

	/** The document with the text and the options of this state. */
	current(): SqlDocument {
		const document = this.document;
		document.update(this.source);
		const options = this.options;
		if (document.schema !== options.schema) document.setSchema(options.schema);
		if (document.keywordCase !== (options.keywordCase ?? 'upper')) document.setKeywordCase(options.keywordCase ?? 'upper');
		if (document.arrangeSuggestions !== options.arrangeSuggestions) document.setArrangeSuggestions(options.arrangeSuggestions);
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

	withOptions(options: PostgresEditorOptions): EditorParse {
		return new EditorParse(this.document, this.source, options, this.parseMilliseconds, this.decorations, this.isStale);
	}
}

function parse(document: SqlDocument, source: string, options: PostgresEditorOptions): EditorParse {
	const startTime = performance.now();
	document.update(source);
	const ranges: Range<Decoration>[] = [];
	for (const token of document.highlight()) {
		if (token.end > token.start && token.class !== 'whitespace') ranges.push(marks[token.class].range(token.start, token.end));
	}
	const value = new EditorParse(document, source, options, performance.now() - startTime, Decoration.set(ranges, true), false);
	value.current();
	return value;
}

function optionsAfter(value: EditorParse, transaction: Transaction): PostgresEditorOptions {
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
		return parse(createDocument('', options), state.doc.toString(), options);
	},
	update(value, transaction) {
		const options = optionsAfter(value, transaction);
		const isReparse = transaction.effects.some((effect) => effect.is(reparseEffect));
		if (isReparse || (transaction.docChanged && value.parseMilliseconds <= SLOW_PARSE_MILLISECONDS)) {
			return parse(value.document, transaction.state.doc.toString(), options);
		}
		if (transaction.docChanged) {
			return new EditorParse(value.document, transaction.state.doc.toString(), options, value.parseMilliseconds, value.decorations.map(transaction.changes), true);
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
