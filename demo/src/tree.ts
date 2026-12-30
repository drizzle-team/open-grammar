import type { CstElement, CstNode, CstToken } from './library.ts';

/** A tree row that covers a range of the source. The rows are in document order of the tree. */
export interface TreeRow {
	readonly start: number;
	readonly end: number;
	readonly element: HTMLElement;
}

export interface CstOptions {
	readonly shouldShowTrivia: boolean;
	readonly shouldShowEmpty: boolean;
}

/** The paths of the collapsed rows, so that a new render keeps what the reader closed. */
export type CollapsedPaths = Set<string>;

function create<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
	text?: string,
): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	if (className) element.className = className;
	if (text !== undefined) element.textContent = text;
	return element;
}

function rangeLabel(start: number, end: number): HTMLElement {
	return create('span', 'tree-range', `${start}-${end}`);
}

function setRange(element: HTMLElement, start: number, end: number): void {
	element.dataset.start = String(start);
	element.dataset.end = String(end);
}

function branch(
	path: string,
	collapsed: CollapsedPaths,
	summaryContent: Node[],
): { details: HTMLDetailsElement; summary: HTMLElement; body: HTMLElement } {
	const details = create('details', 'tree-branch');
	details.open = !collapsed.has(path);
	details.dataset.path = path;
	const summary = create('summary', 'tree-row');
	summary.append(...summaryContent);
	const body = create('div', 'tree-children');
	details.append(summary, body);
	return { details, summary, body };
}

function leaf(content: Node[]): HTMLElement {
	const row = create('div', 'tree-row tree-leaf');
	row.tabIndex = 0;
	row.append(...content);
	return row;
}

function hasContent(element: CstElement): boolean {
	if (element.type === 'token') return true;
	return element.children.some(hasContent);
}

export function renderCst(
	container: HTMLElement,
	source: string,
	root: CstNode,
	terminator: CstToken | undefined,
	options: CstOptions,
	collapsed: CollapsedPaths,
): TreeRow[] {
	const rows: TreeRow[] = [];
	const addToken = (parent: HTMLElement, token: CstToken) => {
		if (options.shouldShowTrivia) {
			for (const trivia of token.leading) {
				const row = leaf([
					create('span', 'tree-trivia-kind', trivia.kind),
					create('code', 'tree-text', JSON.stringify(source.slice(trivia.start, trivia.end))),
					rangeLabel(trivia.start, trivia.end),
				]);
				row.classList.add('is-trivia');
				setRange(row, trivia.start, trivia.end);
				parent.append(row);
				rows.push({ start: trivia.start, end: trivia.end, element: row });
			}
		}
		const text = token.isMissing ? 'missing' : JSON.stringify(source.slice(token.start, token.end));
		const row = leaf([
			create('span', 'tree-terminal', token.kind),
			create('code', 'tree-text', text),
			rangeLabel(token.start, token.end),
		]);
		if (token.isMissing) row.classList.add('is-problem');
		setRange(row, token.start, token.end);
		parent.append(row);
		rows.push({ start: token.start, end: token.end, element: row });
	};
	const addNode = (parent: HTMLElement, node: CstNode, path: string) => {
		const { details, summary, body } = branch(path, collapsed, [
			create('span', 'tree-rule', node.kind),
			rangeLabel(node.start, node.end),
		]);
		if (node.kind === 'error') summary.classList.add('is-problem');
		setRange(summary, node.start, node.end);
		parent.append(details);
		rows.push({ start: node.start, end: node.end, element: summary });
		node.children.forEach((child, index) => {
			if (child.type === 'token') addToken(body, child);
			else if (options.shouldShowEmpty || hasContent(child)) addNode(body, child, `${path}.${index}`);
		});
	};
	const tree = create('div', 'tree-root');
	tree.setAttribute('role', 'group');
	addNode(tree, root, '0');
	if (terminator) addToken(tree, terminator);
	container.replaceChildren(tree);
	return rows;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function renderAst(container: HTMLElement, value: unknown, collapsed: CollapsedPaths): TreeRow[] {
	const rows: TreeRow[] = [];
	const add = (parent: HTMLElement, key: string | undefined, current: unknown, path: string) => {
		const keyLabel = key === undefined ? [] : [create('span', 'tree-key', `${key}:`)];
		if (Array.isArray(current)) {
			const { details, body } = branch(path, collapsed, [
				...keyLabel,
				create('span', 'tree-count', `[${current.length}]`),
			]);
			parent.append(details);
			current.forEach((item, index) => add(body, String(index), item, `${path}.${index}`));
			return;
		}
		if (isRecord(current)) {
			const start = typeof current.start === 'number' ? current.start : undefined;
			const end = typeof current.end === 'number' ? current.end : undefined;
			const label = [...keyLabel, create('span', 'tree-rule', String(current.kind ?? 'object'))];
			if (start !== undefined && end !== undefined) label.push(rangeLabel(start, end));
			const { details, summary, body } = branch(path, collapsed, label);
			if (start !== undefined && end !== undefined) {
				setRange(summary, start, end);
				rows.push({ start, end, element: summary });
			}
			parent.append(details);
			for (const [field, fieldValue] of Object.entries(current)) {
				if (field === 'kind' || field === 'start' || field === 'end') continue;
				add(body, field, fieldValue, `${path}.${field}`);
			}
			return;
		}
		parent.append(
			leaf([...keyLabel, create('code', 'tree-text', current === undefined ? 'undefined' : JSON.stringify(current))]),
		);
	};
	const tree = create('div', 'tree-root');
	add(tree, undefined, value, '0');
	container.replaceChildren(tree);
	return rows;
}

/** The deepest row that contains the offset. A row that starts later in the tree is deeper or later in the text. */
export function deepestRowAt(rows: readonly TreeRow[], offset: number): TreeRow | undefined {
	let found: TreeRow | undefined;
	for (const row of rows) {
		if (row.start <= offset && offset <= row.end && (row.start < row.end || found === undefined)) found = row;
	}
	return found;
}

export function showRow(row: HTMLElement): void {
	for (let details = row.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
		// The row of a branch is its summary: opening that branch is not needed to show it.
		if (details.firstElementChild !== row) details.open = true;
	}
	row.scrollIntoView({ block: 'nearest' });
}
