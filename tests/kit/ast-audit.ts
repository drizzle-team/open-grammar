// Checks that the AST of every statement that the parser accepts keeps the values of the source, has a valid shape and does
// not ignore a keyword that changes the meaning, and finds the productions of the built statement kinds that no statement reaches.
// Usage: node tests/kit/ast-audit.ts <dialect> [--kinds] [--productions] [--audit]   (all three without an option)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { dialects } from '../../dialects/index.ts';
import { readProductionTexts } from '../../shared/ast/cst.ts';
import { AstBuildError } from '../../shared/ast/errors.ts';
import { rightSideOfRule } from '../../shared/parser/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../shared/parser/types.ts';
import type { AstKit, KitText, SourceToken } from './dialect.ts';
import type { NodeField, NodeTable } from './node-schema.ts';

/** A statement of a text that the parser accepts, with the text and its options. */
export interface AuditStatement<Options> {
	readonly text: KitText<Options>;
	readonly statement: ParsedStatement;
	readonly node: CstNode;
}

/** The statements of the texts without errors and repairs, without the empty ones. */
export function auditStatements<Options extends object>(
	kit: AstKit<Options>,
	texts: readonly KitText<Options>[],
): AuditStatement<Options>[] {
	const result: AuditStatement<Options>[] = [];
	for (const text of texts) {
		for (const statement of kit.parse(text.sql, text.options).statements) {
			if (statement.errors.length > 0 || statement.hasRepair) continue;
			const node = kit.audit.statementNode(statement);
			if (node !== null) result.push({ text, statement, node });
		}
	}
	return result;
}

/** Collects the tokens that pass the filter, in source order. */
function collectTokens<Options extends object>(
	kit: AstKit<Options>,
	source: string,
	root: CstNode,
	filter: (token: CstToken, ancestors: readonly CstNode[]) => boolean,
): SourceToken[] {
	const found: SourceToken[] = [];
	let previousKind = '';
	const pending: { element: CstElement; ancestors: CstNode[] }[] = [{ element: root, ancestors: [] }];
	while (pending.length > 0) {
		const { element, ancestors } = pending.pop() as { element: CstElement; ancestors: CstNode[] };
		if (element.type === 'node') {
			const next = [...ancestors, element];
			for (let index = element.children.length - 1; index >= 0; index--) {
				pending.push({ element: element.children[index], ancestors: next });
			}
			continue;
		}
		if (filter(element, ancestors)) {
			const text = source.slice(element.start, element.end);
			found.push({
				token: element,
				text,
				value: kit.audit.tokenValue?.(source, element) ?? text,
				previousKind,
				ancestors,
			});
		}
		if (element.kind !== '(') previousKind = element.kind;
	}
	return found;
}

/** A string or number of the AST, with the range of the node that holds it. */
interface AstValue {
	readonly start: number;
	readonly end: number;
	isTaken: boolean;
}

function collectAstValues(value: unknown, start: number, end: number, into: Map<string, AstValue[]>): void {
	if (typeof value === 'string' || typeof value === 'number') {
		const key = String(value);
		const list = into.get(key) ?? [];
		list.push({ start, end, isTaken: false });
		into.set(key, list);
	} else if (Array.isArray(value)) {
		for (const item of value) collectAstValues(item, start, end, into);
	} else if (value !== null && typeof value === 'object') {
		const node = value as Record<string, unknown>;
		const nodeStart = typeof node.start === 'number' ? node.start : start;
		const nodeEnd = typeof node.end === 'number' ? node.end : end;
		for (const [key, item] of Object.entries(node)) {
			if (key !== 'kind' && key !== 'start' && key !== 'end') collectAstValues(item, nodeStart, nodeEnd, into);
		}
	}
}

/** Takes the free occurrence of the first key that has one, in the smallest node that covers the token. */
function take(values: Map<string, AstValue[]>, keys: readonly string[], token: CstToken): boolean {
	let best: AstValue | undefined;
	for (const key of keys) {
		for (const value of values.get(key) ?? []) {
			if (value.isTaken || value.start > token.start || value.end < token.end) continue;
			if (best === undefined || value.end - value.start < best.end - best.start) best = value;
		}
		if (best !== undefined) break;
	}
	if (best === undefined) return false;
	best.isTaken = true;
	return true;
}

function pathOf(ancestors: readonly CstNode[]): string {
	return ancestors
		.slice(-3)
		.map((node) => node.kind)
		.join(' > ');
}

/** What a value has that the table does not allow for its field, or null. */
function findFieldError(value: unknown, field: NodeField, listDepth: number, canBeNull: boolean): string | null {
	if (value === null) return canBeNull ? null : 'null is not allowed';
	if (listDepth > 0) {
		if (!Array.isArray(value)) return 'the value is no list';
		for (const item of value) {
			const error = findFieldError(item, field, listDepth - 1, field.canItemBeNull === true);
			if (error !== null) return `${error} in the list`;
		}
		return null;
	}
	if (Array.isArray(value)) return 'a list is not allowed';
	if (typeof value === 'object') {
		const { kind } = value as { readonly kind?: unknown };
		return field.kinds?.includes(kind as string) === true ? null : `the kind ${String(kind)} is not allowed`;
	}
	if (field.words?.includes(value as string) === true || field.values?.some((type) => type === typeof value) === true) {
		return null;
	}
	return field.words === undefined ? `a ${typeof value} is not allowed` : `the word ${String(value)} is not allowed`;
}

/**
 * Adds the shape errors of a node and its children: a node needs a kind and a range inside the range of its parent, no field is
 * undefined, and the node has the fields of its kind in the table, each with a value that the table allows.
 */
export function checkShape(
	value: unknown,
	table: NodeTable,
	parent: { start: number; end: number } | null,
	path: string,
	into: string[],
): void {
	if (Array.isArray(value)) {
		value.forEach((item, index) => {
			if (item === undefined) into.push(`${path}[${index}]: the list item is undefined`);
			else checkShape(item, table, parent, `${path}[${index}]`, into);
		});
		return;
	}
	if (value === null || typeof value !== 'object') return;
	const node = value as Record<string, unknown>;
	if (typeof node.kind !== 'string' || typeof node.start !== 'number' || typeof node.end !== 'number') {
		into.push(`${path}: the node has no kind, start or end`);
		return;
	}
	if (Object.keys(node).includes('cst')) into.push(`${path}: cst is enumerable`);
	const range = { start: node.start, end: node.end };
	if (range.start > range.end) into.push(`${path} (${node.kind}): start ${range.start} is after end ${range.end}`);
	if (parent !== null && (range.start < parent.start || range.end > parent.end)) {
		into.push(
			`${path} (${node.kind}): ${range.start}-${range.end} is outside the parent ${parent.start}-${parent.end}`,
		);
	}
	const fields = table[node.kind];
	if (fields === undefined) into.push(`${path} (${node.kind}): the table has no such kind`);
	for (const name of Object.keys(fields ?? {})) {
		if (!Object.hasOwn(node, name)) into.push(`${path}.${name} (${node.kind}): the field is missing`);
	}
	for (const [key, item] of Object.entries(node)) {
		if (item === undefined) into.push(`${path}.${key} (${node.kind}): the field is undefined`);
		else checkShape(item, table, range, `${path}.${key}`, into);
		if (item === undefined || fields === undefined || key === 'kind' || key === 'start' || key === 'end') continue;
		const field = fields[key];
		const error = field === undefined
			? 'the table has no such field'
			: findFieldError(item, field, field.listDepth ?? 0, field.canBeNull === true);
		if (error !== null) into.push(`${path}.${key} (${node.kind}): ${error}`);
	}
}

/** The values of the source that the AST does not hold and no normalization explains, as `path: value`. */
function unexplainedValues<Options extends object>(
	kit: AstKit<Options>,
	item: AuditStatement<Options>,
	ast: unknown,
): { readonly path: string; readonly value: string }[] {
	const { sql } = item.text;
	const values = new Map<string, AstValue[]>();
	const range = ast as { start: number; end: number };
	collectAstValues(ast, range.start, range.end, values);
	const found: { path: string; value: string }[] = [];
	for (const token of collectTokens(kit, sql, item.node, kit.audit.isValueToken)) {
		const rows = kit.audit.normalizations.filter((row) => row.applies(token, sql));
		// An operator that the AST holds as a field, such as a folded minus, must not take the same operator of a node around it.
		const isField = kit.audit.operatorKinds?.has(token.token.kind) === true
			&& rows.some((row) => row.alternatives(token, sql).length === 0);
		if (isField || take(values, [token.value], token.token)) continue;
		const isExplained = rows.some((row) => {
			const alternatives = row.alternatives(token, sql);
			return alternatives.length === 0 || take(values, alternatives, token.token);
		});
		if (!isExplained) found.push({ path: pathOf(token.ancestors), value: token.value });
	}
	return found;
}

function astData(value: unknown): string {
	return JSON.stringify(value, (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item));
}

/**
 * The keywords whose deletion keeps the statement valid and gives the same AST, and that `keywordsWithoutEffect` does not explain.
 * This finds a keyword that changes the meaning but has no field in the AST. It cannot find a keyword that the grammar
 * requires, because the statement without it is invalid.
 */
function ignoredKeywords<Options extends object>(
	kit: AstKit<Options>,
	item: AuditStatement<Options>,
	expected: string,
): { readonly keyword: string; readonly rule: string }[] {
	const { sql, options } = item.text;
	const found: { keyword: string; rule: string }[] = [];
	let statementCount: number | undefined;
	for (const { token, ancestors } of collectTokens(kit, sql, item.node, (token) => token.tokenClass === 'keyword')) {
		const rule = kit.audit.keywordRule(ancestors);
		if (rule === null) continue;
		const changed = sql.slice(0, token.start) + ' ' + sql.slice(token.end);
		const result = kit.parse(changed, options);
		const other = result.statements[item.statement.index];
		statementCount ??= kit.parse(sql, options).statements.length;
		if (
			result.statements.length !== statementCount || other === undefined || other.errors.length > 0 || other.hasRepair
			|| kit.audit.statementNode(other) === null
		) continue;
		let data: string;
		try {
			data = astData(kit.buildAst(changed, other, options));
		} catch {
			continue;
		}
		if (data !== expected) continue;
		const known = kit.audit.keywordsWithoutEffect[rule];
		if (known === undefined || !known.keywords.includes(token.kind)) found.push({ keyword: token.kind, rule });
	}
	return found;
}

export interface AuditExample {
	readonly sql: string;
	readonly detail: string;
}

export interface AuditReport {
	readonly built: number;
	/** The statements that the parser accepts and the server rejects, such as a column with two defaults, by message. */
	readonly rejected: Map<string, AuditExample[]>;
	/** The exceptions of the builders other than a missing builder and a rejected statement, by message. */
	readonly failures: Map<string, AuditExample[]>;
	readonly mismatchCount: number;
	readonly mismatches: Map<string, AuditExample[]>;
	readonly shapeErrorCount: number;
	readonly shapeErrors: Map<string, AuditExample[]>;
	readonly keywordCount: number;
	readonly ignoredKeywords: Map<string, AuditExample[]>;
}

function addExample(groups: Map<string, AuditExample[]>, key: string, example: AuditExample): void {
	const list = groups.get(key) ?? [];
	list.push(example);
	groups.set(key, list);
}

/** Builds each statement and checks that its AST keeps the values of the source, has a valid shape and, with `checkKeywords`, ignores no keyword. */
export function runAstAudit<Options extends object>(
	kit: AstKit<Options>,
	texts: readonly KitText<Options>[],
	checkKeywords: boolean,
): AuditReport {
	const report = {
		built: 0,
		rejected: new Map(),
		failures: new Map(),
		mismatchCount: 0,
		mismatches: new Map(),
		shapeErrorCount: 0,
		shapeErrors: new Map(),
		keywordCount: 0,
		ignoredKeywords: new Map(),
	};
	for (const item of auditStatements(kit, texts)) {
		const { sql, options } = item.text;
		const kind = kit.audit.statementKind(item.statement);
		let ast: unknown;
		try {
			ast = kit.buildAst(sql, item.statement, options);
		} catch (error) {
			if (!kit.isNotImplemented(error)) {
				addExample(error instanceof AstBuildError ? report.rejected : report.failures, (error as Error).message, {
					sql,
					detail: kind,
				});
			}
			continue;
		}
		report.built++;
		for (const mismatch of unexplainedValues(kit, item, ast)) {
			report.mismatchCount++;
			addExample(report.mismatches, `${kind} | ${mismatch.path}`, { sql, detail: mismatch.value });
		}
		const errors: string[] = [];
		checkShape(ast, kit.nodeTable, null, kind, errors);
		for (const error of errors) {
			report.shapeErrorCount++;
			addExample(report.shapeErrors, error.replace(/\[\d+\]/g, '[]').replace(/\d+-\d+/g, 'n-n').replace(/\d+/g, 'n'), {
				sql,
				detail: error,
			});
		}
		if (!checkKeywords) continue;
		for (const keyword of ignoredKeywords(kit, item, astData(ast))) {
			report.keywordCount++;
			addExample(report.ignoredKeywords, `${kind} | ${keyword.keyword} | ${keyword.rule}`, {
				sql,
				detail: keyword.keyword,
			});
		}
	}
	return report;
}

function describe(groups: Map<string, AuditExample[]>): string {
	return [...groups].map(([key, examples]) => `${examples.length} x ${key}: ${examples[0].sql}`).join('\n');
}

/** Fails when the audit built fewer statements than `minimumBuilt`, or found an exception, a value that the AST lost, a shape error or an ignored keyword. */
export function assertAuditPasses(report: AuditReport, minimumBuilt: number): void {
	assert.ok(report.built >= minimumBuilt, `${report.built} statements built`);
	assert.equal(report.failures.size, 0, describe(report.failures));
	assert.equal(report.mismatchCount, 0, describe(report.mismatches));
	assert.equal(report.shapeErrorCount, 0, describe(report.shapeErrors));
	assert.equal(report.keywordCount, 0, describe(report.ignoredKeywords));
}

/** A sample of the texts, taken with the seeded generator of `random`, so that a failure can be repeated. With `isUnique`, no text is taken twice. */
export function sampleTexts<Text>(
	texts: readonly Text[],
	count: number,
	random: () => number,
	isUnique: boolean,
): Text[] {
	if (!isUnique) return Array.from({ length: count }, () => texts[Math.floor(random() * texts.length)]);
	const picked = new Set<number>();
	while (picked.size < Math.min(count, texts.length)) picked.add(Math.floor(random() * texts.length));
	return [...picked].map((index) => texts[index]);
}

/** The productions that the built statement kinds can reach. */
function reachableProductions<Options extends object>(kit: AstKit<Options>): Set<number> {
	const { tables } = kit;
	const productionsOf = new Map<number, number[]>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		productionsOf.set(left, [...(productionsOf.get(left) ?? []), rule]);
	}
	const reachable = new Set<number>();
	const pending: number[] = [];
	for (let rule = 1; rule <= tables.ruleCount; rule++) if (kit.audit.isStartProduction(rule)) pending.push(rule);
	const seenSymbols = new Set<number>();
	while (pending.length > 0) {
		const rule = pending.pop() as number;
		if (reachable.has(rule)) continue;
		reachable.add(rule);
		for (const symbol of rightSideOfRule(tables, rule)) {
			if (seenSymbols.has(symbol)) continue;
			seenSymbols.add(symbol);
			pending.push(...(productionsOf.get(symbol) ?? []));
		}
	}
	return reachable;
}

/** The productions of the built statement kinds that no statement of the texts reaches, as `rule ::= production`. */
export function unreachedProductions<Options extends object>(
	kit: AstKit<Options>,
	texts: readonly KitText<Options>[],
): string[] {
	const reached = new Set<number>();
	for (const { text, statement } of auditStatements(kit, texts)) {
		try {
			kit.buildAst(text.sql, statement, text.options);
		} catch {
			continue;
		}
		const pending: CstElement[] = [statement.cst];
		while (pending.length > 0) {
			const current = pending.pop() as CstElement;
			if (current.type !== 'node') continue;
			reached.add(current.production);
			pending.push(...current.children);
		}
	}
	const productionTexts = readProductionTexts(kit.tables);
	return [...reachableProductions(kit)]
		.filter((rule) => !reached.has(rule) && kit.audit.isListedProduction?.(rule) !== false)
		.sort((left, right) => left - right)
		.map((rule) => `${kit.tables.symbolNames[kit.tables.r1[rule]]} ::= ${productionTexts[rule] || '<empty>'}`);
}

function shorten(text: string, length = 160): string {
	const flat = text.replace(/\s+/g, ' ');
	return flat.length > length ? `${flat.slice(0, length)}...` : flat;
}

function printGroups(groups: Map<string, AuditExample[]>): void {
	for (const [key, examples] of [...groups].sort((left, right) => right[1].length - left[1].length)) {
		console.log(`  ${examples.length}  ${key}`);
		for (const example of examples.slice(0, 3)) {
			console.log(`      [${shorten(example.detail, 40)}] ${shorten(example.sql)}`);
		}
	}
}

export function printAuditReport(report: AuditReport): void {
	console.log(`built: ${report.built}`);
	console.log(`rejected: ${[...report.rejected.values()].reduce((sum, list) => sum + list.length, 0)}`);
	printGroups(report.rejected);
	console.log(`exceptions: ${[...report.failures.values()].reduce((sum, list) => sum + list.length, 0)}`);
	printGroups(report.failures);
	console.log(`unexplained mismatches: ${report.mismatchCount}`);
	printGroups(report.mismatches);
	console.log(`shape errors: ${report.shapeErrorCount}`);
	printGroups(report.shapeErrors);
	console.log(`unexplained ignored keywords: ${report.keywordCount}`);
	printGroups(report.ignoredKeywords);
}

/** The statement kinds of the texts with their counts and whether they have a builder, and the kinds of the grammar that no text has. */
export function printKinds<Options extends object>(kit: AstKit<Options>, texts: readonly KitText<Options>[]): void {
	const counts = new Map<string, number>((kit.audit.grammarStatementKinds?.() ?? []).map((kind) => [kind, 0]));
	for (const { statement } of auditStatements(kit, texts)) {
		const kind = kit.audit.statementKind(statement);
		counts.set(kind, (counts.get(kind) ?? 0) + 1);
	}
	console.log('statement kinds (count, builder):');
	for (
		const [kind, count] of [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
	) {
		console.log(`  ${count}\t${kit.audit.hasBuilder(kind) ? 'built' : 'missing'}\t${kind}`);
	}
}

async function main(): Promise<void> {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: { kinds: { type: 'boolean' }, productions: { type: 'boolean' }, audit: { type: 'boolean' } },
	});
	const name = positionals[0];
	if (name === undefined) {
		throw new Error('Give the name of a dialect, for example: node tests/kit/ast-audit.ts sqlite');
	}
	const dialect = dialects.find((item) => item.name === name);
	if (dialect === undefined) throw new Error(`The list of dialects in dialects/index.ts has no dialect ${name}.`);
	if (dialect.kit === null) throw new Error(`The dialect ${name} has the parse only, and no AST to audit.`);
	const { kit } = (await import(new URL(`../../${dialect.kit}`, import.meta.url).href)) as { kit: AstKit<object> };
	const isAll = !values.kinds && !values.productions && !values.audit;
	const texts = kit.corpus();
	if (isAll || values.kinds) printKinds(kit, texts);
	if (isAll || values.productions) {
		const unreached = unreachedProductions(kit, texts);
		console.log(`productions of the built kinds that no corpus statement reaches: ${unreached.length}`);
		for (const production of unreached) console.log(`  ${production}`);
	}
	if (isAll || values.audit) printAuditReport(runAstAudit(kit, texts, true));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
