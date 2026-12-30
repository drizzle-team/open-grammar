import {
	type Dialect,
	loadTrace,
	type ParsedStatement,
	rightSideOfRule,
	type TerminalTexts,
	type TraceModule,
	type TraceStep,
} from './library.ts';

/** The most rows in the list. The list shows a window of the steps around the selected step. */
const windowSize = 1000;
/** A statement with more characters is traced after a pause in typing, so that a key press stays fast. */
const deferredLength = 50_000;
const deferDelay = 300;
/** The deepest indentation. A deeper step gets the same indentation and shows its depth. */
const maxIndent = 40;
/** The most stack entries in the details. The top of the stack is shown. */
const shownStackEntries = 200;

export interface TextRange {
	readonly from: number;
	readonly to: number;
}

export interface TraceView {
	/** Shows the trace of the statement. The trace is computed again only when the text of the statement changes. */
	render(source: string, statement: ParsedStatement): void;
	/** Selects the step that reads the token at the offset. */
	selectAt(offset: number): void;
	/** The shown steps as plain data, with the stack as a list of names. `isPartial` is true when the list shows a window. */
	json(): { readonly value: unknown; readonly isPartial: boolean } | null;
}

interface TraceData {
	readonly key: string;
	readonly steps: readonly TraceStep[];
	readonly starts: Int32Array;
	readonly ends: Int32Array;
	/** The indexes of the steps that read a real token, in text order. */
	readonly reads: readonly number[];
}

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

const numberFormat = new Intl.NumberFormat('en-US');

function ruleName(name: string): HTMLElement {
	return create('span', 'trace-rule', name);
}

/** The text range of each step in the source. A step without its own range gets an empty range at its place. */
function rangesOf(steps: readonly TraceStep[], statement: ParsedStatement): { starts: Int32Array; ends: Int32Array } {
	const starts = new Int32Array(steps.length);
	const ends = new Int32Array(steps.length);
	for (let index = 0; index < steps.length; index++) {
		const step = steps[index];
		let start = statement.start;
		let end = statement.end;
		switch (step.kind) {
			case 'shift':
			case 'reduce':
				start = step.kind === 'shift' ? step.token.start : step.start;
				end = step.kind === 'shift' ? step.token.end : step.end;
				break;
			case 'error':
				start = step.token?.start ?? statement.end;
				end = step.token?.end ?? statement.end;
				break;
			case 'repair': {
				const next = steps[index + 1];
				const place = next?.kind === 'shift' ? next.token.start : statement.end;
				start = step.deleted[0]?.start ?? place;
				end = step.deleted.at(-1)?.end ?? place;
				break;
			}
			case 'stop':
				start = step.skipped[0]?.start ?? step.offset;
				end = step.skipped.at(-1)?.end ?? step.offset;
				break;
		}
		starts[index] = start;
		ends[index] = end;
	}
	return { starts, ends };
}

/**
 * `showRange` highlights the range of a step that the buttons select. `requestRender` asks for a new `render` call,
 * after the deferred trace of a long statement is ready.
 */
/**
 * The text before a statement with its comments and with spaces in the place of the other tokens. The offsets stay, and a
 * DELIMITER line of MySQL or an open version comment before the statement still changes how the statement is read.
 */
function commentsBefore(dialect: Dialect, source: string, end: number): string {
	const prefix = source.slice(0, end);
	const parts: string[] = [];
	let offset = 0;
	for (const token of dialect.tokenize(prefix).tokens) {
		parts.push(
			' '.repeat(token.start - offset),
			token.isTrivia ? prefix.slice(token.start, token.end) : ' '.repeat(token.end - token.start),
		);
		offset = token.end;
	}
	return parts.join('') + ' '.repeat(end - offset);
}

export async function createTraceView(
	container: HTMLElement,
	dialect: Dialect,
	texts: TerminalTexts,
	showRange: (range: TextRange | null) => void,
	requestRender: () => void,
): Promise<TraceView> {
	const trace: TraceModule = await loadTrace();
	const tables = dialect.tables;
	const ruleNames = new Set(tables.symbolNames.slice(tables.terminalCount));
	const terminalText = (name: string) => trace.terminalListText([name], 1, texts);

	const root = create('div', 'trace');
	const introduction = create(
		'p',
		'trace-introduction',
		'The parser reads the tokens of the statement one at a time and puts each one on a stack. When the top of the stack matches an alternative of a rule, the parser replaces those items with one node of that rule.',
	);
	const bar = create('div', 'trace-bar');
	const previous = create('button', undefined, 'Previous step');
	previous.type = 'button';
	const next = create('button', undefined, 'Next step');
	next.type = 'button';
	const position = create('span', 'trace-position');
	position.setAttribute('role', 'status');
	bar.append(previous, next, position);
	const note = create('p', 'trace-note');
	const list = create('ol', 'trace-list');
	list.setAttribute('role', 'listbox');
	list.setAttribute('aria-label', 'Steps of the parse');
	const details = create('div', 'trace-details');
	details.setAttribute('aria-live', 'polite');
	root.append(introduction, bar, note, list, details);

	let data: TraceData | null = null;
	let selected = 0;
	let windowStart = 0;

	const rowOf = (index: number) => list.querySelector<HTMLElement>(`#trace-step-${index}`);

	let deferred: { key: string; timer: number } | undefined;

	function computeData(statement: ParsedStatement, key: string, before: string, text: string): TraceData {
		const steps = trace.trace(dialect, before + text).filter((step) => step.statement === 0);
		const reads: number[] = [];
		for (let index = 0; index < steps.length; index++) {
			const step = steps[index];
			if (step.kind === 'shift' && !step.token.isMissing) reads.push(index);
		}
		selected = 0;
		windowStart = 0;
		return { key, steps, ...rangesOf(steps, statement), reads };
	}

	function renderRows(): void {
		if (data === null) return;
		const { steps, starts, ends } = data;
		const last = Math.min(steps.length, windowStart + windowSize);
		const rows: HTMLElement[] = [];
		for (let index = windowStart; index < last; index++) {
			const step = steps[index];
			const depth = trace.stackDepth(step.stack);
			const row = create('li', `trace-row is-${step.kind}`);
			row.id = `trace-step-${index}`;
			row.setAttribute('role', 'option');
			row.setAttribute('aria-selected', String(index === selected));
			row.tabIndex = index === selected ? 0 : -1;
			row.dataset.index = String(index);
			row.dataset.start = String(starts[index]);
			row.dataset.end = String(ends[index]);
			row.style.paddingLeft = `calc(${Math.min(depth, maxIndent)} * 1ch + 4px)`;
			if (depth > maxIndent) row.append(create('span', 'trace-depth', `depth ${depth} `));
			row.append(trace.stepText(step, tables, texts));
			rows.push(row);
		}
		list.replaceChildren(...rows);
		note.hidden = steps.length <= windowSize;
		note.textContent = `The statement has ${numberFormat.format(steps.length)} steps. The list shows steps ${
			numberFormat.format(windowStart + 1)
		} to ${numberFormat.format(last)}, and it moves with the selected step.`;
	}

	function renderDetails(): void {
		if (data === null) return;
		const step = data.steps[selected];
		const parts: HTMLElement[] = [];
		const rules = create('ul', 'trace-rules');
		for (const item of trace.itemsInProgress(tables, step.stack)) {
			const line = create('li');
			line.append(ruleName(tables.symbolNames[tables.r1[item.production]]), ':');
			const symbols = Array.from(rightSideOfRule(tables, item.production));
			symbols.forEach((symbol, index) => {
				if (index === item.dot) line.append(' ', create('span', 'trace-dot', '.'));
				const name = tables.symbolNames[symbol];
				line.append(
					' ',
					symbol >= tables.terminalCount ? ruleName(name) : create('span', 'trace-terminal', terminalText(name)),
				);
			});
			if (item.dot === symbols.length) line.append(' ', create('span', 'trace-dot', '.'));
			rules.append(line);
		}
		parts.push(
			create('h3', undefined, 'Rules in progress'),
			rules.childElementCount > 0 ? rules : create('p', 'empty', 'none'),
		);

		const stack = trace.stackSymbols(step.stack);
		const shown = stack.slice(-shownStackEntries);
		const stackLine = create('p', 'trace-stack');
		if (shown.length < stack.length) {
			stackLine.append(
				create('span', 'trace-note', `${numberFormat.format(stack.length - shown.length)} entries below `),
			);
		}
		shown.forEach((name, index) => {
			if (index > 0) stackLine.append(' ');
			stackLine.append(ruleNames.has(name) ? ruleName(name) : create('span', 'trace-terminal', terminalText(name)));
		});
		parts.push(
			create(
				'h3',
				undefined,
				`Stack, ${stack.length === 1 ? '1 entry' : `${numberFormat.format(stack.length)} entries`}, the top last`,
			),
			stack.length > 0 ? stackLine : create('p', 'empty', 'empty'),
		);

		if (step.kind === 'error') {
			parts.push(
				create('h3', undefined, `Expected, ${numberFormat.format(step.expected.length)} tokens`),
				create('p', 'trace-expected', trace.terminalListText(step.expected, step.expected.length, texts)),
			);
		}
		details.replaceChildren(...parts);
	}

	function select(index: number, shouldFocus: boolean): void {
		if (data === null) return;
		const target = Math.max(0, Math.min(index, data.steps.length - 1));
		const previousRow = rowOf(selected);
		selected = target;
		if (target < windowStart || target >= windowStart + windowSize) {
			windowStart = Math.max(0, target - windowSize / 2);
			renderRows();
		} else if (previousRow !== null) {
			previousRow.setAttribute('aria-selected', 'false');
			previousRow.tabIndex = -1;
		}
		const row = rowOf(target);
		if (row !== null) {
			row.setAttribute('aria-selected', 'true');
			row.tabIndex = 0;
			list.setAttribute('aria-activedescendant', row.id);
			if (shouldFocus) row.focus({ preventScroll: true });
			row.scrollIntoView({ block: 'nearest' });
		}
		position.textContent = `Step ${numberFormat.format(target + 1)} of ${numberFormat.format(data.steps.length)}`;
		previous.disabled = target === 0;
		next.disabled = target === data.steps.length - 1;
		renderDetails();
	}

	const stepBy = (delta: number) => {
		if (data === null) return;
		select(selected + delta, false);
		showRange({ from: data.starts[selected], to: data.ends[selected] });
	};
	previous.addEventListener('click', () => stepBy(-1));
	next.addEventListener('click', () => stepBy(1));
	list.addEventListener('click', (event) => {
		const row = (event.target as HTMLElement).closest<HTMLElement>('.trace-row');
		if (row !== null) select(Number(row.dataset.index), true);
	});
	list.addEventListener('keydown', (event) => {
		const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 20, PageUp: -20 };
		let target: number | undefined;
		if (event.key in moves) target = selected + moves[event.key];
		else if (event.key === 'Home') target = 0;
		else if (event.key === 'End') target = (data?.steps.length ?? 1) - 1;
		if (target === undefined) return;
		event.preventDefault();
		select(target, true);
	});

	return {
		render(source, statement) {
			const text = source.slice(statement.start, statement.terminator?.end ?? statement.end);
			const before = commentsBefore(dialect, source, statement.start);
			const key = `${before}\u0000${text}`;
			const isNew = data?.key !== key;
			if (isNew && text.length > deferredLength && deferred?.key !== key + '\u0000ready') {
				if (deferred !== undefined) window.clearTimeout(deferred.timer);
				const timer = window.setTimeout(() => {
					deferred = { key: key + '\u0000ready', timer: 0 };
					requestRender();
				}, deferDelay);
				deferred = { key, timer };
				container.replaceChildren(
					create('p', 'tree-message', 'The statement is long, so its trace starts after a short pause in typing.'),
				);
				return;
			}
			deferred = undefined;
			if (isNew) data = computeData(statement, key, before, text);
			if (!container.contains(root)) {
				container.replaceChildren(root);
				renderRows();
			} else if (isNew) {
				renderRows();
			}
			select(selected, false);
		},
		selectAt(offset) {
			if (data === null || data.reads.length === 0) return;
			// The last read step whose token starts at or before the offset.
			let low = 0;
			let high = data.reads.length;
			while (low < high) {
				const middle = (low + high) >> 1;
				if (data.starts[data.reads[middle]] <= offset) low = middle + 1;
				else high = middle;
			}
			select(data.reads[Math.max(0, low - 1)], false);
		},
		json() {
			if (data === null) return null;
			const steps = data.steps.slice(windowStart, windowStart + windowSize).map((step) => ({
				...step,
				stack: trace.stackSymbols(step.stack).slice(-shownStackEntries),
			}));
			return {
				value: { firstStep: windowStart + 1, stepCount: data.steps.length, steps },
				isPartial: data.steps.length > windowSize,
			};
		},
	};
}
