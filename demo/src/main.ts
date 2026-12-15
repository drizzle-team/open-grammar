import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, startCompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { linter, lintKeymap, type Diagnostic } from '@codemirror/lint';
import { EditorSelection, Prec, StateEffect, StateField, type Range } from '@codemirror/state';
import {
	Decoration,
	drawSelection,
	EditorView,
	highlightActiveLine,
	highlightActiveLineGutter,
	keymap,
	lineNumbers,
	ViewPlugin,
	type DecorationSet,
	type ViewUpdate,
} from '@codemirror/view';
import type { PGlite } from '@electric-sql/pglite';
import { readSchema, startDatabase } from './database.ts';
import {
	astOf,
	countCst,
	createDocument,
	lineColumnAt,
	type CstCounts,
	type DocumentKnowledge,
	type KeywordCase,
	type KnownRelation,
	type ParsedStatement,
	type ParseError,
	type SchemaDescription,
} from './library.ts';
import { deepestRowAt, renderAst, renderCst, showRow, type CollapsedPaths, type TreeRow } from './tree.ts';
import './style.css';

const SAMPLE = `-- Paid orders with the customer and the total.
select u.name, o.status, t.total
from users u
join orders o on o.user_id = u.id
join order_totals t on t.order_id = o.id
where o.status = 'paid' and t.total > 20;

-- "value" and "name" are keywords, used here as column names.
deallocate all;
prepare items_of_order (integer) as
select i.value, i.quantity, p.name as "Product name"
from order_items i join products p on p.id = i.product_id
where i.order_id = $1;

/* A CTE and a few function calls. */
with recent as (
	select * from orders where created_at > now() - interval '7 days'
)
select upper(u.email)::text as email, count(*) as order_count
from recent r join users u on u.id = r.user_id
group by u.email;

-- The table audit_log exists only in this text.
create table audit_log (id bigint, actor text, action text, happened_at timestamptz);
select a.actor, a.action from audit_log a where a.happened_at > now() - interval '1 day';

-- This statement is broken.
select name from products where price > ;

insert into audit.events (table_name, action) values ('products', 'update');
`;

function element<T extends HTMLElement>(id: string): T {
	return document.getElementById(id) as T;
}

// Parse state of the editor

/** The text of the editor and its statements at one moment. */
interface ParsedText {
	readonly source: string;
	readonly statements: readonly ParsedStatement[];
	readonly errors: readonly ParseError[];
}

interface Analysis {
	readonly result: ParsedText;
	readonly parseMilliseconds: number;
	readonly counts: CstCounts;
	readonly decorations: DecorationSet;
	/** True when the decorations were mapped through a change, and a new parse waits for the next frame. */
	readonly isStale: boolean;
}

const SLOW_PARSE_MILLISECONDS = 30;

const markByClass = new Map<string, Decoration>();
function markFor(tokenClass: string): Decoration {
	let mark = markByClass.get(tokenClass);
	if (!mark) {
		mark = Decoration.mark({ class: `token-${tokenClass}` });
		markByClass.set(tokenClass, mark);
	}
	return mark;
}

function analyze(source: string): Analysis {
	updateDocument(source);
	const parseMilliseconds = lastUpdateMilliseconds;
	const result: ParsedText = { source: sqlDocument.source, statements: sqlDocument.statements, errors: sqlDocument.errors };
	const ranges: Range<Decoration>[] = [];
	for (const token of sqlDocument.highlight()) {
		if (token.end > token.start && token.class !== 'whitespace') ranges.push(markFor(token.class).range(token.start, token.end));
	}
	return { result, parseMilliseconds, counts: countCst(result.statements), decorations: Decoration.set(ranges, true), isStale: false };
}

const reparseEffect = StateEffect.define<null>();

const analysisField = StateField.define<Analysis>({
	create: (state) => analyze(state.doc.toString()),
	update(value, transaction) {
		if (transaction.effects.some((effect) => effect.is(reparseEffect))) return analyze(transaction.state.doc.toString());
		if (!transaction.docChanged) return value;
		if (value.parseMilliseconds > SLOW_PARSE_MILLISECONDS) {
			return { ...value, decorations: value.decorations.map(transaction.changes), isStale: true };
		}
		return analyze(transaction.state.doc.toString());
	},
	provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

let diagnosticWaiters: ((diagnostics: Diagnostic[]) => void)[] = [];

const deferredParse = ViewPlugin.fromClass(
	class {
		frame = 0;
		readonly view: EditorView;
		constructor(view: EditorView) {
			this.view = view;
		}
		update(update: ViewUpdate) {
			if (!update.state.field(analysisField).isStale || this.frame) return;
			this.frame = requestAnimationFrame(() => {
				this.frame = 0;
				this.view.dispatch({ effects: reparseEffect.of(null) });
				const diagnostics = diagnosticsOf(this.view);
				for (const resolve of diagnosticWaiters) resolve(diagnostics);
				diagnosticWaiters = [];
			});
		}
		destroy() {
			cancelAnimationFrame(this.frame);
		}
	},
);

// Errors

function describeError(source: string, error: ParseError): string {
	const { line, column } = lineColumnAt(source, error.start);
	return `SQLSTATE ${error.code ?? 'none'}, ${error.kind} error, line ${line}, column ${column}`;
}

/** The range to underline. An empty range, such as the end of the input, moves back to the last character before it. */
function visibleRange(source: string, error: ParseError): { from: number; to: number } {
	let from = Math.min(error.start, source.length);
	let to = Math.min(error.end, source.length);
	if (from < to) return { from, to };
	while (from > 0 && /\s/.test(source[from - 1])) from--;
	to = from;
	if (from > 0) from--;
	else if (to < source.length) to++;
	return { from, to };
}

function diagnosticsOf(view: EditorView): Diagnostic[] {
	const source = view.state.doc.toString();
	return view.state.field(analysisField).result.errors.map((error) => ({
		...visibleRange(source, error),
		severity: 'error',
		message: `${error.message} (${describeError(source, error)})`,
		renderMessage: () => {
			const box = document.createElement('div');
			const message = document.createElement('strong');
			message.textContent = error.message;
			const facts = document.createElement('div');
			facts.textContent = describeError(source, error);
			box.append(message, facts);
			for (const extra of [error.detail && `Detail: ${error.detail}`, error.hint && `Hint: ${error.hint}`]) {
				if (!extra) continue;
				const line = document.createElement('div');
				line.textContent = extra;
				box.append(line);
			}
			return box;
		},
	}));
}

const parseLinter = linter(
	(view) => {
		if (view.state.field(analysisField).isStale) return new Promise((resolve) => diagnosticWaiters.push(resolve));
		return diagnosticsOf(view);
	},
	{ delay: 0 },
);

// Hover range of a tree row

const setHoverRange = StateEffect.define<{ from: number; to: number } | null>();
const hoverMark = Decoration.mark({ class: 'tree-hover' });

const hoverField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, transaction) {
		value = value.map(transaction.changes);
		for (const effect of transaction.effects) {
			if (!effect.is(setHoverRange)) continue;
			const range = effect.value;
			value = range && range.to > range.from ? Decoration.set([hoverMark.range(range.from, range.to)]) : Decoration.none;
		}
		return value;
	},
	provide: (field) => EditorView.decorations.from(field),
});

// Completion

let usesSchema = true;
// The schema is empty until the database is ready.
let schema: SchemaDescription = { schemas: [] };
let isSchemaLoaded = false;

function completionSchema(): SchemaDescription | undefined {
	return usesSchema ? schema : undefined;
}

/** The one document of the editor. Each change of the text updates it, and the completion and the panels read it. */
const sqlDocument = createDocument('', { schema: completionSchema() });
/** The time of the last update that changed the text. The completion can update first, while a slow parse waits for the next frame. */
let lastUpdateMilliseconds = 0;

function updateDocument(source: string): void {
	if (source === sqlDocument.source) return;
	const startTime = performance.now();
	sqlDocument.update(source);
	lastUpdateMilliseconds = performance.now() - startTime;
}

function completionSource(context: CompletionContext): CompletionResult | null {
	const source = context.state.doc.toString();
	// A slow parse waits for the next frame, so the document can be behind the editor here.
	updateDocument(source);
	const list = sqlDocument.suggest(context.pos);
	const isAfterDot = source[context.pos - 1] === '.';
	if (!context.explicit && list.replace.start === list.replace.end && !isAfterDot) return null;
	if (list.suggestions.length === 0) return null;
	return {
		from: list.replace.start,
		to: Math.max(list.replace.end, context.pos),
		filter: false,
		options: list.suggestions.map((suggestion) => ({
			label: suggestion.label,
			apply: suggestion.insertText ?? suggestion.label,
			detail: suggestion.detail,
			type: suggestion.kind,
		})),
	};
}

// Editor

let view: EditorView;

const editorTheme = EditorView.theme({
	'&': { color: 'var(--text)', backgroundColor: 'var(--surface)' },
	'.cm-content': { caretColor: 'var(--text)' },
	'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)' },
	'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
		backgroundColor: 'var(--selection)',
	},
	'.cm-gutters': { backgroundColor: 'var(--background)', color: 'var(--muted)', borderRight: '1px solid var(--border)' },
	'.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)' },
	'.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)' },
	'.cm-tooltip': { backgroundColor: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' },
	'.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--surface)' },
	'.cm-completionDetail': { color: 'inherit', opacity: '0.7' },
});

const editorUpdates = EditorView.updateListener.of((update) => {
	const isParseChanged = update.startState.field(analysisField) !== update.state.field(analysisField);
	if (isParseChanged) {
		renderStats();
		renderErrors();
		renderStatementPicker();
		renderTree();
	}
	if (isParseChanged || update.selectionSet) {
		syncTreeToCursor();
		renderCompletionAtCursor();
	}
});

function createEditor(): EditorView {
	return new EditorView({
		parent: element('editor'),
		doc: SAMPLE,
		extensions: [
			lineNumbers(),
			highlightActiveLineGutter(),
			history(),
			drawSelection(),
			highlightActiveLine(),
			closeBrackets(),
			EditorView.lineWrapping,
			editorTheme,
			EditorView.contentAttributes.of({ 'aria-label': 'SQL editor' }),
			analysisField,
			deferredParse,
			hoverField,
			parseLinter,
			autocompletion({ override: [completionSource], activateOnTyping: true, icons: true, defaultKeymap: false }),
			Prec.highest(
				keymap.of([
					{ key: 'Ctrl-Enter', run: () => (runStatements('cursor'), true) },
					{ key: 'Mod-Enter', run: () => (runStatements('cursor'), true) },
					{ key: 'Shift-Ctrl-Enter', run: () => (runStatements('all'), true) },
					{ key: 'Shift-Mod-Enter', run: () => (runStatements('all'), true) },
				]),
			),
			keymap.of([
				{ key: 'Alt-Escape', run: startCompletion },
				{ key: 'Tab', run: acceptCompletion },
				...closeBracketsKeymap,
				...completionKeymap.filter((binding) => binding.run !== startCompletion),
				...lintKeymap,
				...historyKeymap,
				...defaultKeymap,
			]),
			editorUpdates,
		],
	});
}

function currentAnalysis(): Analysis {
	return view.state.field(analysisField);
}

function statementIndexAt(result: ParsedText, offset: number): number {
	const index = result.statements.findIndex((statement) => offset <= (statement.terminator?.end ?? statement.end));
	return index === -1 ? result.statements.length - 1 : index;
}

// Stats

function renderStats(): void {
	const { result, parseMilliseconds, counts, isStale } = currentAnalysis();
	element('stats').textContent = isStale
		? 'Parsing'
		: `Parse: ${parseMilliseconds.toFixed(2)} ms. Statements: ${result.statements.length}. Tokens: ${counts.tokens}. CST nodes: ${counts.nodes}.`;
}

// Errors panel

function renderErrors(): void {
	const { result } = currentAnalysis();
	const source = result.source;
	const list = element('error-list');
	element('error-count').textContent = String(result.errors.length);
	if (result.errors.length === 0) {
		list.replaceChildren(Object.assign(document.createElement('li'), { className: 'empty', textContent: 'No errors.' }));
		return;
	}
	list.replaceChildren(
		...result.errors.map((error) => {
			const item = document.createElement('li');
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'error-item';
			const message = document.createElement('span');
			message.className = 'error-message';
			message.textContent = error.message;
			const facts = document.createElement('span');
			facts.className = 'error-facts';
			facts.textContent = describeError(source, error);
			button.append(message, facts);
			button.addEventListener('click', () => {
				view.dispatch({ selection: EditorSelection.cursor(error.start), scrollIntoView: true });
				view.focus();
			});
			item.append(button);
			return item;
		}),
	);
}

// Tree viewer

type TreeTab = 'cst' | 'ast';
let treeTab: TreeTab = 'ast';
let selectedStatement = 0;
let treeRows: TreeRow[] = [];
let treeJson: () => unknown = () => null;
const collapsedPaths: Record<TreeTab, CollapsedPaths> = { cst: new Set(), ast: new Set() };

function statementLabel(source: string, statement: ParsedStatement): string {
	const text = source.slice(statement.start, statement.end).replace(/\s+/g, ' ').trim();
	return `${statement.index + 1}: ${text.length > 48 ? `${text.slice(0, 48)}…` : text || 'empty'}`;
}

function renderStatementPicker(): void {
	const { result } = currentAnalysis();
	const picker = element<HTMLSelectElement>('statement-picker');
	selectedStatement = Math.min(selectedStatement, Math.max(0, result.statements.length - 1));
	picker.replaceChildren(
		...result.statements.map((statement) => new Option(statementLabel(result.source, statement), String(statement.index))),
	);
	picker.value = String(selectedStatement);
	picker.disabled = result.statements.length < 2;
}

function renderTree(): void {
	const { result } = currentAnalysis();
	const container = element('tree');
	const statement = result.statements[selectedStatement];
	const isCst = treeTab === 'cst';
	element('show-trivia-label').hidden = !isCst;
	element('show-empty-label').hidden = !isCst;
	if (!statement) {
		container.replaceChildren(Object.assign(document.createElement('p'), { className: 'empty', textContent: 'There is no statement.' }));
		treeRows = [];
		treeJson = () => null;
		return;
	}
	if (isCst) {
		treeRows = renderCst(
			container,
			result.source,
			statement.cst,
			statement.terminator,
			{
				shouldShowTrivia: element<HTMLInputElement>('show-trivia').checked,
				shouldShowEmpty: element<HTMLInputElement>('show-empty').checked,
			},
			collapsedPaths.cst,
		);
		treeJson = () => ({ cst: statement.cst, terminator: statement.terminator ?? null });
		return;
	}
	const outcome = result.source === sqlDocument.source ? astOf(sqlDocument, statement) : { kind: 'message' as const, message: 'Parsing' };
	if (outcome.kind === 'message') {
		container.replaceChildren(Object.assign(document.createElement('p'), { className: 'tree-message', textContent: outcome.message }));
		treeRows = [];
		treeJson = () => null;
		return;
	}
	treeRows = renderAst(container, outcome.tree, collapsedPaths.ast);
	treeJson = () => outcome.tree;
}

function syncTreeToCursor(): void {
	if (!element<HTMLInputElement>('follow-cursor').checked) return;
	const { result } = currentAnalysis();
	const offset = view.state.selection.main.head;
	const index = statementIndexAt(result, offset);
	if (index !== selectedStatement && index >= 0) {
		selectedStatement = index;
		element<HTMLSelectElement>('statement-picker').value = String(index);
		renderTree();
	}
	for (const row of element('tree').querySelectorAll('.is-current')) row.classList.remove('is-current');
	const row = deepestRowAt(treeRows, offset);
	if (!row) return;
	row.element.classList.add('is-current');
	showRow(row.element);
}

function setupTreeViewer(): void {
	const tabs = { cst: element('tab-cst'), ast: element('tab-ast') };
	const selectTab = (tab: TreeTab) => {
		treeTab = tab;
		for (const [name, button] of Object.entries(tabs)) {
			const isSelected = name === tab;
			button.setAttribute('aria-selected', String(isSelected));
			button.tabIndex = isSelected ? 0 : -1;
		}
		element('tree').setAttribute('aria-labelledby', `tab-${tab}`);
		renderTree();
		syncTreeToCursor();
	};
	tabs.cst.addEventListener('click', () => selectTab('cst'));
	tabs.ast.addEventListener('click', () => selectTab('ast'));
	element('tree-tabs').addEventListener('keydown', (event) => {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		const next: TreeTab = treeTab === 'cst' ? 'ast' : 'cst';
		selectTab(next);
		tabs[next].focus();
		event.preventDefault();
	});
	element('statement-picker').addEventListener('change', (event) => {
		selectedStatement = Number((event.target as HTMLSelectElement).value);
		renderTree();
	});
	for (const id of ['show-trivia', 'show-empty']) element(id).addEventListener('change', () => renderTree());
	element('follow-cursor').addEventListener('change', () => syncTreeToCursor());

	const tree = element('tree');
	tree.addEventListener(
		'toggle',
		(event) => {
			const details = event.target as HTMLDetailsElement;
			const path = details.dataset.path;
			if (!path) return;
			if (details.open) collapsedPaths[treeTab].delete(path);
			else collapsedPaths[treeTab].add(path);
		},
		true,
	);
	const hoverRowOf = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('[data-start]');
	// A tree render inside an editor update can move the focus, so the hover change waits for the update to end.
	const setHover = (range: { from: number; to: number } | null) =>
		queueMicrotask(() => view.dispatch({ effects: setHoverRange.of(range) }));
	const showHover = (event: Event) => {
		const row = hoverRowOf(event.target);
		setHover(row ? { from: Number(row.dataset.start), to: Number(row.dataset.end) } : null);
	};
	const clearHover = () => setHover(null);
	tree.addEventListener('mouseover', showHover);
	tree.addEventListener('focusin', showHover);
	tree.addEventListener('mouseleave', clearHover);
	tree.addEventListener('focusout', clearHover);

	element('copy-json').addEventListener('click', async () => {
		const status = element('copy-status');
		const value = treeJson();
		if (value === null) {
			status.textContent = 'There is no tree to copy.';
			return;
		}
		try {
			await navigator.clipboard.writeText(JSON.stringify(value, null, '\t'));
			status.textContent = `The ${treeTab.toUpperCase()} JSON is copied.`;
		} catch {
			status.textContent = 'The browser did not allow access to the clipboard.';
		}
	});
}

// Completion panel

function renderChoiceLabel(): void {
	// The style sheet shows this value as the first line of the completion popup.
	const label = usesSchema ? (isSchemaLoaded ? 'With schema' : 'With schema (the database is starting)') : 'Without schema';
	document.documentElement.style.setProperty('--completion-choice-label', JSON.stringify(label));
}

function addFact(list: HTMLElement, term: string, value: string): void {
	const termElement = document.createElement('dt');
	termElement.textContent = term;
	const valueElement = document.createElement('dd');
	valueElement.textContent = value;
	list.append(termElement, valueElement);
}

/** One line per relation: the name, where the text knows it from, and its columns. */
function relationLine(relation: KnownRelation): string {
	const name = relation.schema ? `${relation.schema}.${relation.name}` : relation.name;
	const origin = relation.origin === 'definition' ? 'defined' : 'used';
	const columns = relation.columns.map((column) => (column.origin === relation.origin ? column.name : `${column.name} (${column.origin === 'definition' ? 'defined' : 'used'})`));
	return `${name} (${origin})${columns.length > 0 ? `: ${columns.join(', ')}` : ''}`;
}

const SHOWN_RELATIONS = 3;

function addKnownRelations(list: HTMLElement, relations: readonly KnownRelation[]): void {
	const term = document.createElement('dt');
	term.textContent = 'Known from this text';
	const value = document.createElement('dd');
	const lines = relations.map(relationLine);
	if (lines.length === 0) {
		value.textContent = 'none';
	} else if (lines.length <= SHOWN_RELATIONS) {
		value.append(...lines.map((line) => Object.assign(document.createElement('div'), { textContent: line })));
	} else {
		const details = document.createElement('details');
		details.className = 'known-relations';
		const summary = document.createElement('summary');
		summary.textContent = `${lines.length} relations: ${relations.slice(0, SHOWN_RELATIONS).map((relation) => relation.name).join(', ')}, …`;
		details.append(summary, ...lines.map((line) => Object.assign(document.createElement('div'), { textContent: line })));
		details.open = isKnownListOpen;
		details.addEventListener('toggle', () => (isKnownListOpen = details.open));
		value.append(details);
	}
	list.append(term, value);
}

let isKnownListOpen = false;

/** One short line for the session names of the text, or nothing when the text has none. */
function addSessionNames(list: HTMLElement, knowledge: DocumentKnowledge): void {
	const groups: [string, readonly { name: string }[]][] = [
		['prepared', knowledge.preparedStatements],
		['cursors', knowledge.cursors],
		['savepoints', knowledge.savepoints],
		['channels', knowledge.channels],
	];
	const parts = groups.filter(([, names]) => names.length > 0).map(([label, names]) => `${label}: ${names.map((name) => name.name).join(', ')}`);
	if (parts.length > 0) addFact(list, 'Session names', parts.join('; '));
}

function renderCompletionAtCursor(): void {
	const list = element('completion-at-cursor');
	list.replaceChildren();
	const source = view.state.doc.toString();
	const offset = view.state.selection.main.head;
	try {
		updateDocument(source);
		const scope = sqlDocument.scopeAt(offset);
		const suggestions = sqlDocument.suggest(offset).suggestions;
		addFact(list, 'Word', scope.prefix ? `"${scope.prefix}" at ${scope.replace.start}–${scope.replace.end}` : 'none');
		if (scope.qualifier.length > 0) addFact(list, 'Qualifier', scope.qualifier.join('.'));
		addFact(list, 'Name positions', scope.positions.join(', ') || 'none');
		const relations = scope.relations.map((relation) => {
			const name = [relation.schema, relation.name].filter(Boolean).join('.') || `(${relation.kind})`;
			const alias = relation.alias ? ` ${relation.alias}` : '';
			const kind = relation.kind === 'table' ? '' : ` [${relation.kind}]`;
			return `${name}${alias}${kind}`;
		});
		addFact(list, 'Relations in scope', relations.join(', ') || 'none');
		const knowledge = sqlDocument.knowledgeAt(offset);
		addKnownRelations(list, knowledge.relations);
		addSessionNames(list, knowledge);
		const byKind = new Map<string, number>();
		for (const suggestion of suggestions) byKind.set(suggestion.kind, (byKind.get(suggestion.kind) ?? 0) + 1);
		const kinds = [...byKind].map(([kind, count]) => `${count} ${kind}`).join(', ');
		addFact(list, 'Suggestions', `${suggestions.length}${kinds ? `: ${kinds}` : ''}`);
	} catch (error) {
		addFact(list, 'Error', error instanceof Error ? error.message : String(error));
	}
}

function setupCompletionSwitch(): void {
	const inputs = document.querySelectorAll<HTMLInputElement>('input[name="completion-schema"]');
	// After a reload, the browser restores the last checked input without a change event.
	const readCheckedChoice = (): void => {
		for (const input of inputs) {
			if (input.checked) usesSchema = input.value === 'with';
		}
		sqlDocument.setSchema(completionSchema());
		renderChoiceLabel();
		renderCompletionAtCursor();
	};
	for (const input of inputs) input.addEventListener('change', readCheckedChoice);
	window.addEventListener('pageshow', readCheckedChoice);
	readCheckedChoice();
}

function setupKeywordCaseSwitch(): void {
	const inputs = document.querySelectorAll<HTMLInputElement>('input[name="keyword-case"]');
	// After a reload, the browser restores the last checked input without a change event.
	const readCheckedChoice = (): void => {
		for (const input of inputs) {
			if (input.checked) sqlDocument.setKeywordCase(input.value as KeywordCase);
		}
		renderCompletionAtCursor();
	};
	for (const input of inputs) input.addEventListener('change', readCheckedChoice);
	window.addEventListener('pageshow', readCheckedChoice);
	readCheckedChoice();
}

// Database

let db: PGlite | undefined;

async function refreshSchema(): Promise<void> {
	if (!db) return;
	schema = await readSchema(db);
	isSchemaLoaded = true;
	sqlDocument.setSchema(completionSchema());
	renderChoiceLabel();
	renderCompletionAtCursor();
}

interface DatabaseErrorLike {
	message: string;
	code?: string;
	position?: string;
}

function renderTable(rows: Record<string, unknown>[], fields: { name: string }[]): HTMLElement {
	const MAX_ROWS = 200;
	const wrapper = document.createElement('div');
	wrapper.className = 'result-table';
	const table = document.createElement('table');
	const head = table.createTHead().insertRow();
	for (const field of fields) {
		const cell = document.createElement('th');
		cell.scope = 'col';
		cell.textContent = field.name;
		head.append(cell);
	}
	const body = table.createTBody();
	for (const row of rows.slice(0, MAX_ROWS)) {
		const tableRow = body.insertRow();
		for (const field of fields) {
			const value = row[field.name];
			const cell = tableRow.insertCell();
			if (value === null || value === undefined) {
				cell.className = 'null';
				cell.textContent = 'null';
			} else {
				cell.textContent = value instanceof Date ? value.toISOString() : typeof value === 'object' ? JSON.stringify(value) : String(value);
			}
		}
	}
	wrapper.append(table);
	if (rows.length > MAX_ROWS) {
		wrapper.append(Object.assign(document.createElement('p'), { textContent: `The table shows the first ${MAX_ROWS} of ${rows.length} rows.` }));
	}
	return wrapper;
}

async function runOne(source: string, statement: ParsedStatement): Promise<HTMLElement> {
	const block = document.createElement('section');
	block.className = 'result-block';
	const title = document.createElement('h3');
	title.textContent = `Statement ${statementLabel(source, statement)}`;
	block.append(title);
	const text = source.slice(statement.start, statement.terminator?.end ?? statement.end);
	try {
		const results = await db!.exec(text);
		const last = results.at(-1);
		if (last && last.fields.length > 0) {
			block.append(Object.assign(document.createElement('p'), { textContent: `${last.rows.length} rows.` }));
			block.append(renderTable(last.rows as Record<string, unknown>[], last.fields));
		} else {
			block.append(Object.assign(document.createElement('p'), { textContent: `Done. Rows changed: ${last?.affectedRows ?? 0}.` }));
		}
	} catch (caught) {
		const error = caught as DatabaseErrorLike;
		block.classList.add('is-failed');
		const databaseLine = document.createElement('p');
		databaseLine.innerHTML = '<strong>Database:</strong> ';
		databaseLine.append(`${error.message}${error.code ? ` (SQLSTATE ${error.code})` : ''}`);
		block.append(databaseLine);
		const parserError = statement.errors[0];
		if (error.code === '42601' || parserError) {
			const parserLine = document.createElement('p');
			parserLine.innerHTML = '<strong>Parser:</strong> ';
			parserLine.append(parserError ? `${parserError.message} (SQLSTATE ${parserError.code ?? 'none'})` : 'The parser found no error in this statement.');
			block.append(parserLine);
			const isEqual = parserError?.message === error.message;
			block.append(
				Object.assign(document.createElement('p'), {
					className: isEqual ? 'compare-equal' : 'compare-different',
					textContent: isEqual ? 'The two messages are equal.' : 'The two messages are different.',
				}),
			);
		}
	}
	return block;
}

async function runStatements(target: 'cursor' | 'all'): Promise<void> {
	const output = element('results');
	if (!db) {
		output.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'The database is still starting. Try again in a moment.' }));
		return;
	}
	const { result } = currentAnalysis();
	const statements =
		target === 'all'
			? result.statements.filter((statement) => statement.end > statement.start)
			: [result.statements[statementIndexAt(result, view.state.selection.main.head)]].filter(Boolean);
	if (statements.length === 0) {
		output.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'There is no statement to run.' }));
		return;
	}
	output.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Running.' }));
	const blocks: HTMLElement[] = [];
	for (const statement of statements) blocks.push(await runOne(result.source, statement));
	output.replaceChildren(...blocks);
	// Any statement can change the catalog, for example through DO or a function, and the catalog read is fast.
	await refreshSchema();
}

async function setupDatabase(): Promise<void> {
	const status = element('database-status');
	try {
		const started = await startDatabase();
		db = started.db;
		// The full version string also names the compiler. The header shows the part before " on ".
		status.textContent = started.version.split(' on ')[0];
		status.title = started.version;
		status.classList.remove('is-loading');
		element<HTMLButtonElement>('run-statement').disabled = false;
		element<HTMLButtonElement>('run-all').disabled = false;
		element('results').replaceChildren(
			Object.assign(document.createElement('p'), { textContent: 'The database is ready. Run a statement to see its rows.' }),
		);
		await refreshSchema();
	} catch (error) {
		status.textContent = `The database did not start: ${error instanceof Error ? error.message : String(error)}`;
		status.classList.remove('is-loading');
		status.classList.add('is-failed');
	}
}

// Start

setupTreeViewer();
view = createEditor();
setupCompletionSwitch();
setupKeywordCaseSwitch();
element('run-statement').addEventListener('click', () => runStatements('cursor'));
element('run-all').addEventListener('click', () => runStatements('all'));
renderStats();
renderErrors();
renderStatementPicker();
renderTree();
syncTreeToCursor();
renderCompletionAtCursor();
void setupDatabase();
