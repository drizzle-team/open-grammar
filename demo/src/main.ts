import {
	autocompletion,
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
	startCompletion,
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { lintKeymap } from '@codemirror/lint';
import { Compartment, EditorSelection, type Extension, Prec, StateEffect, StateField } from '@codemirror/state';
import {
	Decoration,
	type DecorationSet,
	drawSelection,
	EditorView,
	highlightActiveLine,
	highlightActiveLineGutter,
	keymap,
	lineNumbers,
} from '@codemirror/view';
import {
	type DemoDatabase,
	type DemoDialect,
	dialectChoices,
	type DialectName,
	isDialectName,
	loadDialect,
} from './dialects/index.ts';
import {
	astOf,
	countCst,
	type DocumentKnowledge,
	type KeywordCase,
	type KnownRelation,
	lineColumnAt,
	type NameDiagnostic,
	nameDiagnosticsOf,
	type NameProblem,
	type ParsedStatement,
	type ParseError,
	parseStatusOf,
	replacementSpec,
	type SchemaDescription,
	type SqlDocument,
	sqlDocumentOf,
	sqlEditor,
	updateEditorOptions,
} from './library.ts';
import type { TextRange, TraceView } from './trace-view.ts';
import { type CollapsedPaths, deepestRowAt, renderAst, renderCst, showRow, type TreeRow } from './tree.ts';
import './style.css';

/** The dialect of the editor. The first one loads before the editor starts. */
let dialect: DemoDialect;

function element<T extends HTMLElement>(id: string): T {
	return document.getElementById(id) as T;
}

// Errors

/** `SQLSTATE 42601, ` for an error with a code. SQLite has no codes. */
function codeText(code: string | undefined): string {
	return code !== undefined ? `SQLSTATE ${code}, ` : '';
}

function describeError(source: string, error: ParseError): string {
	const { line, column } = lineColumnAt(source, error.start);
	return `${codeText(error.code)}${error.kind} error, line ${line}, column ${column}`;
}

// Hover range of a tree row

const setHoverRange = StateEffect.define<{ from: number; to: number } | null>();
const hoverMark = Decoration.mark({ class: 'tree-hover' });

// A tree render inside an editor update can move the focus, so the hover change waits for the update to end.
function setHover(range: TextRange | null): void {
	queueMicrotask(() => view.dispatch({ effects: setHoverRange.of(range) }));
}

const hoverField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(value, transaction) {
		value = value.map(transaction.changes);
		for (const effect of transaction.effects) {
			if (!effect.is(setHoverRange)) continue;
			const range = effect.value;
			value = range && range.to > range.from
				? Decoration.set([hoverMark.range(range.from, range.to)])
				: Decoration.none;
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

// Editor

let view: EditorView;

const editorTheme = EditorView.theme({
	'&': { color: 'var(--text)', backgroundColor: 'var(--surface)' },
	'.cm-content': { caretColor: 'var(--text)' },
	'.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)' },
	'&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
		backgroundColor: 'var(--selection)',
	},
	'.cm-gutters': {
		backgroundColor: 'var(--background)',
		color: 'var(--muted)',
		borderRight: '1px solid var(--border)',
	},
	'.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)' },
	'.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)' },
	'.cm-tooltip': { backgroundColor: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' },
	'.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent)', color: 'var(--surface)' },
	'.cm-completionDetail': { color: 'inherit', opacity: '0.7' },
});

let keywordCase: KeywordCase = 'upper';
const sqlCompartment = new Compartment();

/** The extensions of the parser for the dialect and the options of the page. */
function sqlExtensions(): Extension {
	const sql = sqlEditor(dialect.editor, {
		schema: completionSchema(),
		keywordCase,
		...(dialect.arrangeSuggestions !== undefined ? { arrangeSuggestions: dialect.arrangeSuggestions } : {}),
	});
	return [sql.highlighting, sql.diagnostics, sql.nameDiagnostics, sql.completion, sql.inlineSuggestions, sql.keymap];
}

const editorUpdates = EditorView.updateListener.of((update) => {
	const isStale = parseStatusOf(update.state).isStale;
	// A slow parse waits for the next frame, so the panels keep the last parse until then.
	const isParseChanged = !isStale && (update.docChanged || parseStatusOf(update.startState).isStale);
	if (update.docChanged || isParseChanged) renderStats();
	if (isParseChanged) {
		renderStatementPicker();
		renderTree();
	}
	// The name warnings also change when the cursor leaves a typed word and after the pause.
	if (!isStale) renderErrors();
	if (isParseChanged || (update.selectionSet && !isStale)) {
		syncTreeToCursor();
		renderCompletionAtCursor();
	}
});

function createEditor(): EditorView {
	return new EditorView({
		parent: element('editor'),
		doc: dialect.sample,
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
			sqlCompartment.of(sqlExtensions()),
			autocompletion({ icons: true, defaultKeymap: false }),
			hoverField,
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

function currentDocument(): SqlDocument {
	return sqlDocumentOf(view.state);
}

function statementIndexAt(result: SqlDocument, offset: number): number {
	const index = result.statements.findIndex((statement) => offset <= (statement.terminator?.end ?? statement.end));
	return index === -1 ? result.statements.length - 1 : index;
}

// Stats

function renderStats(): void {
	const { parseMilliseconds, isStale } = parseStatusOf(view.state);
	if (isStale) {
		element('stats').textContent = 'Parsing';
		return;
	}
	const result = currentDocument();
	const counts = countCst(result.statements);
	element('stats').textContent = `Parse: ${
		parseMilliseconds.toFixed(2)
	} ms. Statements: ${result.statements.length}. Tokens: ${counts.tokens}. CST nodes: ${counts.nodes}.`;
}

// Errors panel

/** The key of the shown list, so that a cursor move that changes nothing keeps the buttons. */
let shownProblems = '';

function warningItem(source: string, diagnostic: NameDiagnostic): HTMLElement {
	const problem = diagnostic.problem;
	const item = document.createElement('li');
	item.className = 'warning-entry';
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'warning-item';
	const message = document.createElement('span');
	message.className = 'warning-message';
	message.textContent = problem.message;
	const facts = document.createElement('span');
	facts.className = 'error-facts';
	const { line, column } = lineColumnAt(source, problem.start);
	facts.textContent = `Name warning, ${codeText(problem.code)}line ${line}, column ${column}${
		problem.hint ? `. ${problem.hint}` : ''
	}`;
	button.append(message, facts);
	button.addEventListener('click', () => {
		view.dispatch({ selection: EditorSelection.cursor(diagnostic.from), scrollIntoView: true });
		view.focus();
	});
	item.append(button);
	for (const replacement of problem.replacements) {
		const action = document.createElement('button');
		action.type = 'button';
		action.className = 'warning-action';
		action.textContent = `Use ${replacement.label}`;
		action.addEventListener('click', () => {
			view.dispatch(replacementSpec(diagnostic.from, problem, replacement));
			view.focus();
		});
		item.append(action);
	}
	return item;
}

function renderErrors(): void {
	const result = currentDocument();
	const source = result.source;
	const warnings = nameDiagnosticsOf(view.state);
	const key = JSON.stringify([
		source,
		result.errors.length,
		warnings.map(({ from, to, problem }) => [from, to, problem.message, problem.hint]),
	]);
	if (key === shownProblems) return;
	shownProblems = key;
	const list = element('error-list');
	const errorCount = result.errors.length;
	element('error-count').textContent = `${errorCount} ${errorCount === 1 ? 'error' : 'errors'}, ${warnings.length} ${
		warnings.length === 1 ? 'name warning' : 'name warnings'
	}`;
	if (errorCount === 0 && warnings.length === 0) {
		list.replaceChildren(
			Object.assign(document.createElement('li'), { className: 'empty', textContent: 'No errors.' }),
		);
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
		...warnings.map((diagnostic) => warningItem(source, diagnostic)),
	);
}

// Tree viewer

const treeTabs = ['ast', 'cst', 'trace'] as const;
type TreeTab = (typeof treeTabs)[number];
let treeTab: TreeTab = 'ast';
let selectedStatement = 0;
let treeRows: TreeRow[] = [];
let treeJson: () => { readonly value: unknown; readonly isPartial: boolean } | null = () => null;
const collapsedPaths: Record<'cst' | 'ast', CollapsedPaths> = { cst: new Set(), ast: new Set() };
let traceView: TraceView | undefined;
let traceLoad: Promise<void> | undefined;

function statementLabel(source: string, statement: ParsedStatement): string {
	const text = source.slice(statement.start, statement.end).replace(/\s+/g, ' ').trim();
	return `${statement.index + 1}: ${text.length > 48 ? `${text.slice(0, 48)}...` : text || 'empty'}`;
}

function renderStatementPicker(): void {
	const result = currentDocument();
	const picker = element<HTMLSelectElement>('statement-picker');
	selectedStatement = Math.min(selectedStatement, Math.max(0, result.statements.length - 1));
	picker.replaceChildren(
		...result.statements.map((statement) =>
			new Option(statementLabel(result.source, statement), String(statement.index))
		),
	);
	picker.value = String(selectedStatement);
	picker.disabled = result.statements.length < 2;
}

function message(className: string, text: string): HTMLElement {
	return Object.assign(document.createElement('p'), { className, textContent: text });
}

/** The trace code loads on the first use of the tab. */
function renderTrace(container: HTMLElement, source: string, statement: ParsedStatement): void {
	treeRows = [];
	if (traceView !== undefined) {
		traceView.render(source, statement);
		const loaded = traceView;
		treeJson = () => loaded.json();
		return;
	}
	treeJson = () => null;
	container.replaceChildren(message('tree-message', 'The trace code is loading.'));
	const traceDialect = dialect;
	traceLoad ??= import('./trace-view.ts')
		.then(async (module) => {
			const created = await module.createTraceView(
				container,
				traceDialect.parseDialect,
				traceDialect.terminalTexts,
				setHover,
				() => {
					if (treeTab !== 'trace') return;
					renderTree();
					syncTreeToCursor();
				},
			);
			// A switch of the dialect during the load makes this trace view an old one.
			if (traceDialect !== dialect) return;
			traceView = created;
			if (treeTab === 'trace') {
				renderTree();
				syncTreeToCursor();
			}
		})
		.catch((error: unknown) => {
			traceLoad = undefined;
			container.replaceChildren(
				message(
					'tree-message',
					`The trace code did not load: ${error instanceof Error ? error.message : String(error)}`,
				),
			);
		});
}

function renderTree(): void {
	const result = currentDocument();
	const container = element('tree');
	const statement = result.statements[selectedStatement];
	const isCst = treeTab === 'cst';
	element('show-trivia-label').hidden = !isCst;
	element('show-empty-label').hidden = !isCst;
	container.classList.toggle('is-trace', treeTab === 'trace');
	if (!statement) {
		container.replaceChildren(
			Object.assign(document.createElement('p'), { className: 'empty', textContent: 'There is no statement.' }),
		);
		treeRows = [];
		treeJson = () => null;
		return;
	}
	if (treeTab === 'trace') {
		renderTrace(container, result.source, statement);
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
		treeJson = () => ({ value: { cst: statement.cst, terminator: statement.terminator ?? null }, isPartial: false });
		return;
	}
	const outcome = astOf(result, statement);
	if (outcome.kind === 'message') {
		container.replaceChildren(
			Object.assign(document.createElement('p'), { className: 'tree-message', textContent: outcome.message }),
		);
		treeRows = [];
		treeJson = () => null;
		return;
	}
	treeRows = renderAst(container, outcome.tree, collapsedPaths.ast);
	treeJson = () => ({ value: outcome.tree, isPartial: false });
}

function syncTreeToCursor(): void {
	if (!element<HTMLInputElement>('follow-cursor').checked) return;
	const result = currentDocument();
	const offset = view.state.selection.main.head;
	const index = statementIndexAt(result, offset);
	if (index !== selectedStatement && index >= 0) {
		selectedStatement = index;
		element<HTMLSelectElement>('statement-picker').value = String(index);
		renderTree();
	}
	if (treeTab === 'trace') {
		traceView?.selectAt(offset);
		return;
	}
	for (const row of element('tree').querySelectorAll('.is-current')) row.classList.remove('is-current');
	const row = deepestRowAt(treeRows, offset);
	if (!row) return;
	row.element.classList.add('is-current');
	showRow(row.element);
}

function setupTreeViewer(): void {
	const tabs: Record<TreeTab, HTMLElement> = {
		ast: element('tab-ast'),
		cst: element('tab-cst'),
		trace: element('tab-trace'),
	};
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
	for (const tab of treeTabs) tabs[tab].addEventListener('click', () => selectTab(tab));
	element('tree-tabs').addEventListener('keydown', (event) => {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		const step = event.key === 'ArrowRight' ? 1 : treeTabs.length - 1;
		const next = treeTabs[(treeTabs.indexOf(treeTab) + step) % treeTabs.length];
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
			if (!path || treeTab === 'trace') return;
			if (details.open) collapsedPaths[treeTab].delete(path);
			else collapsedPaths[treeTab].add(path);
		},
		true,
	);
	const hoverRowOf = (target: EventTarget | null) =>
		(target as HTMLElement | null)?.closest<HTMLElement>('[data-start]');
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
		const copied = treeJson();
		if (copied === null) {
			status.textContent = treeTab === 'trace' ? 'There is no trace to copy.' : 'There is no tree to copy.';
			return;
		}
		try {
			await navigator.clipboard.writeText(JSON.stringify(copied.value, null, '\t'));
			const name = treeTab === 'trace' ? 'trace' : treeTab.toUpperCase();
			status.textContent = copied.isPartial
				? `The JSON of the shown ${name} steps is copied.`
				: `The ${name} JSON is copied.`;
		} catch {
			status.textContent = 'The browser did not allow access to the clipboard.';
		}
	});
}

// Completion panel

function renderChoiceLabel(): void {
	// The style sheet shows this value as the first line of the completion popup.
	const label = usesSchema
		? (isSchemaLoaded ? 'With schema' : 'With schema (the database is starting)')
		: 'Without schema';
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
	const columns = relation.columns.map((
		column,
	) => (column.origin === relation.origin
		? column.name
		: `${column.name} (${column.origin === 'definition' ? 'defined' : 'used'})`)
	);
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
		summary.textContent = `${lines.length} relations: ${
			relations.slice(0, SHOWN_RELATIONS).map((relation) => relation.name).join(', ')
		}, ...`;
		details.append(
			summary,
			...lines.map((line) => Object.assign(document.createElement('div'), { textContent: line })),
		);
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
	const parts = groups.filter(([, names]) => names.length > 0).map(([label, names]) =>
		`${label}: ${names.map((name) => name.name).join(', ')}`
	);
	if (parts.length > 0) addFact(list, 'Session names', parts.join('; '));
}

function renderCompletionAtCursor(): void {
	const list = element('completion-at-cursor');
	list.replaceChildren();
	const offset = view.state.selection.main.head;
	try {
		const sqlDocument = currentDocument();
		const scope = sqlDocument.scopeAt(offset);
		const suggestions = sqlDocument.suggest(offset).suggestions;
		addFact(list, 'Word', scope.prefix ? `"${scope.prefix}" at ${scope.replace.start}-${scope.replace.end}` : 'none');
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
		view.dispatch({ effects: updateEditorOptions({ schema: completionSchema() }) });
		renderChoiceLabel();
		renderCompletionAtCursor();
		renderErrors();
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
			if (!input.checked) continue;
			keywordCase = input.value as KeywordCase;
			view.dispatch({ effects: updateEditorOptions({ keywordCase }) });
		}
		renderCompletionAtCursor();
	};
	for (const input of inputs) input.addEventListener('change', readCheckedChoice);
	window.addEventListener('pageshow', readCheckedChoice);
	readCheckedChoice();
}

// Database

let database: DemoDatabase | undefined;
let databaseStart: Promise<void> | undefined;
let databaseError: string | undefined;

/** The database of the dialect of the editor, or undefined when the dialect has none or it is still starting. */
function currentDatabase(): DemoDatabase | undefined {
	return dialect.startDatabase !== undefined ? database : undefined;
}

async function refreshSchema(): Promise<void> {
	const current = currentDatabase();
	if (current === undefined) return;
	const read = await current.readSchema(current.db);
	if (currentDatabase() !== current) return;
	schema = read;
	isSchemaLoaded = true;
	view.dispatch({ effects: updateEditorOptions({ schema: completionSchema() }) });
	renderChoiceLabel();
	renderCompletionAtCursor();
	renderErrors();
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
				cell.textContent = value instanceof Date
					? value.toISOString()
					: typeof value === 'object'
					? JSON.stringify(value)
					: String(value);
			}
		}
	}
	wrapper.append(table);
	if (rows.length > MAX_ROWS) {
		wrapper.append(
			Object.assign(document.createElement('p'), {
				textContent: `The table shows the first ${MAX_ROWS} of ${rows.length} rows.`,
			}),
		);
	}
	return wrapper;
}

/** The first name problem of a statement. Postgres reports the first one when a statement has more. */
function nameProblemOf(statement: ParsedStatement): NameProblem | undefined {
	return currentDocument()
		.nameProblems()
		.find((problem) => problem.statement === statement.index);
}

async function runOne(source: string, statement: ParsedStatement): Promise<HTMLElement> {
	const block = document.createElement('section');
	block.className = 'result-block';
	const title = document.createElement('h3');
	title.textContent = `Statement ${statementLabel(source, statement)}`;
	block.append(title);
	const text = source.slice(statement.start, statement.terminator?.end ?? statement.end);
	try {
		const results = await currentDatabase()!.db.exec(text);
		const last = results.at(-1);
		if (last && last.fields.length > 0) {
			block.append(Object.assign(document.createElement('p'), { textContent: `${last.rows.length} rows.` }));
			block.append(renderTable(last.rows as Record<string, unknown>[], last.fields));
		} else {
			block.append(
				Object.assign(document.createElement('p'), { textContent: `Done. Rows changed: ${last?.affectedRows ?? 0}.` }),
			);
		}
	} catch (caught) {
		const error = caught as DatabaseErrorLike;
		block.classList.add('is-failed');
		const databaseLine = document.createElement('p');
		databaseLine.innerHTML = '<strong>Database:</strong> ';
		databaseLine.append(`${error.message}${error.code ? ` (SQLSTATE ${error.code})` : ''}`);
		block.append(databaseLine);
		const parserError: ParseError | NameProblem | undefined = statement.errors[0] ?? nameProblemOf(statement);
		if (error.code === '42601' || parserError) {
			const parserLine = document.createElement('p');
			parserLine.innerHTML = '<strong>Parser:</strong> ';
			parserLine.append(
				parserError
					? `${parserError.message} (SQLSTATE ${parserError.code ?? 'none'})`
					: 'The parser found no error in this statement.',
			);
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
	if (dialect.startDatabase === undefined) {
		output.replaceChildren(Object.assign(document.createElement('p'), { textContent: noDatabaseText() }));
		return;
	}
	if (!currentDatabase()) {
		output.replaceChildren(
			Object.assign(document.createElement('p'), {
				textContent: 'The database is still starting. Try again in a moment.',
			}),
		);
		return;
	}
	const result = currentDocument();
	const statements = target === 'all'
		? result.statements.filter((statement) => statement.end > statement.start)
		: [result.statements[statementIndexAt(result, view.state.selection.main.head)]].filter(Boolean);
	if (statements.length === 0) {
		output.replaceChildren(
			Object.assign(document.createElement('p'), { textContent: 'There is no statement to run.' }),
		);
		return;
	}
	output.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Running.' }));
	const blocks: HTMLElement[] = [];
	for (const statement of statements) blocks.push(await runOne(result.source, statement));
	output.replaceChildren(...blocks);
	// Any statement can change the catalog, for example through DO or a function, and the catalog read is fast.
	await refreshSchema();
}

function noDatabaseText(): string {
	return `The demo runs statements only in Postgres, in PGlite. For ${dialect.title}, the editor and the panels work without a database.`;
}

/** The header, the Run buttons and the results panel for the database of the dialect of the editor. */
function renderDatabase(): void {
	const status = element('database-status');
	const isRunnable = currentDatabase() !== undefined;
	element<HTMLButtonElement>('run-statement').disabled = !isRunnable;
	element<HTMLButtonElement>('run-all').disabled = !isRunnable;
	status.classList.remove('is-failed', 'is-loading');
	status.title = '';
	const say = (text: string) =>
		element('results').replaceChildren(Object.assign(document.createElement('p'), { textContent: text }));
	if (dialect.startDatabase === undefined) {
		status.textContent = `${dialect.title}, without a database`;
		say(noDatabaseText());
	} else if (databaseError !== undefined) {
		status.textContent = databaseError;
		status.classList.add('is-failed');
	} else if (database === undefined) {
		status.textContent = 'PGlite is starting';
		status.classList.add('is-loading');
		say('The database is starting.');
	} else {
		// The full version string also names the compiler. The header shows the part before " on ".
		status.textContent = database.version.split(' on ')[0];
		status.title = database.version;
		say('The database is ready. Run a statement to see its rows.');
	}
}

/** Starts the database of a dialect that has one, the first time that the dialect is chosen. */
function setupDatabase(): void {
	renderDatabase();
	if (dialect.startDatabase === undefined) return;
	if (databaseStart !== undefined) {
		void refreshSchema();
		return;
	}
	databaseStart = dialect
		.startDatabase()
		.then(async (started) => {
			database = started;
			renderDatabase();
			await refreshSchema();
		})
		.catch((error: unknown) => {
			databaseError = `The database did not start: ${error instanceof Error ? error.message : String(error)}`;
			renderDatabase();
		});
}

// Dialect

/** The text of each dialect, so that a switch back shows the text as the person left it. */
const textsByDialect = new Map<DialectName, string>();

/** The schema of the dialect: its own one, or the one that its database gives after the start. */
function useDialectSchema(): void {
	schema = dialect.schema ?? { schemas: [] };
	isSchemaLoaded = dialect.schema !== undefined;
}

async function switchDialect(name: DialectName): Promise<void> {
	if (name === dialect.name) return;
	const next = await loadDialect(name);
	// A later choice wins over a dialect that is still loading.
	if (name !== checkedDialect()) return;
	textsByDialect.set(dialect.name, view.state.doc.toString());
	dialect = next;
	useDialectSchema();
	traceView = undefined;
	traceLoad = undefined;
	selectedStatement = 0;
	collapsedPaths.ast.clear();
	collapsedPaths.cst.clear();
	view.dispatch({
		changes: { from: 0, to: view.state.doc.length, insert: textsByDialect.get(name) ?? next.sample },
		selection: EditorSelection.cursor(0),
		effects: sqlCompartment.reconfigure(sqlExtensions()),
	});
	renderChoiceLabel();
	setupDatabase();
	renderStats();
	renderErrors();
	renderStatementPicker();
	renderTree();
	syncTreeToCursor();
	renderCompletionAtCursor();
}

/** The storage key of the chosen dialect. The page writes its choices, so the browser does not restore them after a reload. */
const dialectKey = 'open-grammar-demo-dialect';

/** One choice for each dialect of the list. The dialect of the last visit is checked, or the first one. */
function renderDialectChoices(): void {
	const stored = sessionStorage.getItem(dialectKey);
	const checked = stored !== null && isDialectName(stored) ? stored : dialectChoices[0].name;
	const fieldset = document.querySelector<HTMLFieldSetElement>('fieldset[aria-label="Dialect"]')!;
	for (const choice of dialectChoices) {
		const input = document.createElement('input');
		Object.assign(input, {
			type: 'radio',
			name: 'dialect',
			id: `dialect-${choice.name}`,
			value: choice.name,
			checked: choice.name === checked,
		});
		const label = document.createElement('label');
		label.htmlFor = input.id;
		label.textContent = choice.title;
		fieldset.append(input, label);
	}
}

/** The dialect of the checked input. */
function checkedDialect(): DialectName {
	const checked = document.querySelector<HTMLInputElement>('input[name="dialect"]:checked')?.value
		?? dialectChoices[0].name;
	return isDialectName(checked) ? checked : dialectChoices[0].name;
}

function setupDialectSwitch(): void {
	const readCheckedChoice = (): void => {
		sessionStorage.setItem(dialectKey, checkedDialect());
		void switchDialect(checkedDialect());
	};
	for (const input of document.querySelectorAll<HTMLInputElement>('input[name="dialect"]')) {
		input.addEventListener('change', readCheckedChoice);
	}
	window.addEventListener('pageshow', readCheckedChoice);
}

// Start

renderDialectChoices();
dialect = await loadDialect(checkedDialect());
useDialectSchema();
setupTreeViewer();
view = createEditor();
setupDialectSwitch();
setupCompletionSwitch();
setupKeywordCaseSwitch();
element('run-statement').addEventListener('click', () => runStatements('cursor'));
element('run-all').addEventListener('click', () => runStatements('all'));
element('format').addEventListener('click', () => {
	const source = view.state.doc.toString();
	const formatted = dialect.format(source, { keywordCase: keywordCase === 'typed' ? 'preserve' : keywordCase });
	if (formatted !== source) {
		view.dispatch({ changes: { from: 0, to: source.length, insert: formatted }, userEvent: 'input.format' });
	}
	view.focus();
});
renderStats();
renderErrors();
renderStatementPicker();
renderTree();
syncTreeToCursor();
renderCompletionAtCursor();
setupDatabase();
