// Runs the SQLite AST builders on every statement of the SQLite corpus that the parser accepts and reports:
// the statement kinds with their counts and builder state, the productions of the built kinds that no corpus statement reaches,
// the values of the source that the AST does not hold, the shape errors, and the keywords that the AST ignores.
// Usage: node tools/sqlite-ast.ts [--kinds] [--productions] [--audit]   (all three without an option)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rightSideOfRule } from '../src/core/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../src/core/types.ts';
import { readProductionTexts } from '../src/shared/ast/cst.ts';
import { explainKind } from '../src/sqlite/ast/builder.ts';
import { AstNotImplementedError, sqliteAstBuilder } from '../src/sqlite/ast/index.ts';
import { tables } from '../src/sqlite/generated/tables.ts';
import { dequote } from '../src/sqlite/lexer.ts';
import { parse } from '../src/sqlite/parse.ts';
import { addExample, checkShape, collectAstValues, pathOf, printGroups, take, type AstValue, type AuditExample } from './ast-audit.ts';

const productionTexts = readProductionTexts(tables);

/** The statement kind as the builder keys it: the production of `cmd`, or `explain cmdx`. Null for an empty statement. */
function kindOf(statement: ParsedStatement): string | null {
	const root = statement.cst;
	const command = root.children.find((child): child is CstNode => child.type === 'node' && child.kind === 'cmdx');
	if (command === undefined) return null;
	if (root.children.length === 2) return explainKind;
	return productionTexts[(command.children[0] as CstNode).production];
}

/** The SQL texts of the SQLite corpus. */
export function corpusSources(): string[] {
	const corpus = JSON.parse(readFileSync(new URL('../test/conformance-sqlite/corpus.json', import.meta.url), 'utf8')) as Record<string, [number, string, unknown][]>;
	return Object.values(corpus).flatMap((entries) => entries.map(([, sql]) => sql));
}

export interface SourceStatement {
	readonly sql: string;
	readonly statement: ParsedStatement;
}

/** The statements of the texts that the parser accepts, without the empty ones. */
export function acceptedStatements(sources: readonly string[]): SourceStatement[] {
	const result: SourceStatement[] = [];
	for (const sql of sources) {
		const parsed = parse(sql);
		if (parsed.errors.length > 0) continue;
		for (const statement of parsed.statements) if (kindOf(statement) !== null) result.push({ sql, statement });
	}
	return result;
}

function sortedCounts(counts: Map<string, number>): [string, number][] {
	return [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
}

/** The productions of the rules that the built statement kinds can reach. */
function reachableProductions(): Set<number> {
	const productionsOf = new Map<number, number[]>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const left = tables.r1[rule];
		productionsOf.set(left, [...(productionsOf.get(left) ?? []), rule]);
	}
	const reachable = new Set<number>();
	const pending: number[] = [];
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		if (tables.symbolNames[tables.r1[rule]] === 'cmd' && sqliteAstBuilder.hasBuilder(productionTexts[rule])) pending.push(rule);
	}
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

function collectProductions(element: CstElement, into: Set<number>): void {
	const pending: CstElement[] = [element];
	while (pending.length > 0) {
		const current = pending.pop() as CstElement;
		if (current.type !== 'node') continue;
		into.add(current.production);
		pending.push(...current.children);
	}
}

/** A token of the source that the AST must hold as a value, with the ancestors from the statement node down. */
interface SourceToken {
	readonly token: CstToken;
	readonly text: string;
	readonly ancestors: readonly CstNode[];
}

const literalKinds = new Set(['ID', 'STRING', 'INTEGER', 'FLOAT', 'QNUMBER', 'BLOB', 'VARIABLE']);
/** The operator tokens of an expression, which the AST holds as the operator name. */
const operatorKinds = new Set(['EQ', 'NE', 'LT', 'GT', 'LE', 'GE', 'BITAND', 'BITOR', 'LSHIFT', 'RSHIFT', 'PLUS', 'MINUS', 'STAR', 'SLASH', 'REM', 'CONCAT', 'PTR', 'BITNOT']);
/** The rules whose only token is a name, also a keyword through the fallback to ID. */
const nameRules = new Set(['nm', 'as', 'typename', 'expr']);

function collectValueTokens(source: string, root: CstNode): SourceToken[] {
	const found: SourceToken[] = [];
	const stack: { element: CstElement; ancestors: CstNode[] }[] = [{ element: root, ancestors: [] }];
	while (stack.length > 0) {
		const { element, ancestors } = stack.pop() as { element: CstElement; ancestors: CstNode[] };
		if (element.type === 'node') {
			const next = [...ancestors, element];
			for (let index = element.children.length - 1; index >= 0; index--) stack.push({ element: element.children[index], ancestors: next });
			continue;
		}
		const parent = ancestors[ancestors.length - 1];
		const isName = parent !== undefined && nameRules.has(parent.kind) && element.kind !== 'AS' && (parent.kind !== 'expr' || parent.children.length === 1);
		const isOperator = parent?.kind === 'expr' && operatorKinds.has(element.kind);
		if (literalKinds.has(element.kind) || isName || isOperator) found.push({ token: element, text: source.slice(element.start, element.end), ancestors });
	}
	return found.sort((left, right) => left.token.start - right.token.start);
}

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function parentKind(token: SourceToken): string {
	return token.ancestors[token.ancestors.length - 1]?.kind ?? '';
}

function isNumber(token: SourceToken): boolean {
	return token.token.kind === 'INTEGER' || token.token.kind === 'FLOAT' || token.token.kind === 'QNUMBER';
}

/** The value of an integer as the AST holds it: a hexadecimal number is a 64-bit integer. */
function integerValue(text: string, isNegative: boolean): string {
	let value = BigInt(text.replaceAll('_', ''));
	if (/^0x/i.test(text) && value >= 2n ** 63n && value < 2n ** 64n) value -= 2n ** 64n;
	return (isNegative ? -value : value).toString();
}

function isAfterMinus(source: string, token: SourceToken): boolean {
	return /-\s*$/.test(source.slice(Math.max(0, token.token.start - 20), token.token.start)) && token.ancestors.some((node) => node.children.some((child) => child.type === 'token' && child.kind === 'MINUS'));
}

/** The clauses of a column or of the constraints of a table in the written order, each with a flag for a comma before it. */
function clausesOf(list: CstNode): { readonly clause: CstNode; readonly isAfterComma: boolean }[] {
	const clauses: { clause: CstNode; isAfterComma: boolean }[] = [];
	const pending: CstNode[] = [list];
	for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
		const separator = current.children.find((child) => child.kind === 'tconscomma');
		for (const child of current.children) {
			if (child.type !== 'node') continue;
			if (child.kind === 'ccons' || child.kind === 'tcons') clauses.push({ clause: child, isAfterComma: separator !== undefined && separator.type === 'node' && separator.children.length > 0 });
			else if (child.kind === 'conslist') pending.push(child);
		}
	}
	return clauses.sort((left, right) => left.clause.start - right.clause.start);
}

/**
 * True for the name of a CONSTRAINT clause that names no constraint: no constraint follows it before the next comma,
 * or another CONSTRAINT clause comes first. A COLLATE clause between them is no constraint.
 */
function namesNothing(token: SourceToken): boolean {
	const clause = token.ancestors[token.ancestors.length - 2];
	if (clause === undefined || clause.children[0].kind !== 'CONSTRAINT') return false;
	const list = token.ancestors.find((node) => node.kind === 'carglist' || node.kind === 'conslist');
	if (list === undefined) return false;
	const clauses = clausesOf(list);
	for (let index = clauses.findIndex((item) => item.clause === clause) + 1; index < clauses.length; index++) {
		const next = clauses[index];
		if (next.isAfterComma) return true;
		const keyword = next.clause.children[0].kind;
		if (keyword !== 'COLLATE') return keyword === 'CONSTRAINT';
	}
	return true;
}

interface Normalization {
	readonly name: string;
	readonly reason: string;
	readonly applies: (token: SourceToken, source: string) => boolean;
	/** The forms of the value in the AST. An empty list means that the AST holds the word as a field or a boolean. */
	readonly alternatives: (token: SourceToken, source: string) => string[];
}

const normalizations: readonly Normalization[] = [
	{
		name: 'integer in decimal',
		reason: 'An integer literal is a number, so 0x10 and 1_6 are 16, and a minus before it folds into it.',
		applies: (token) => isNumber(token) && /^(0x[0-9a-f_]+|[0-9_]+)$/i.test(token.text),
		alternatives: (token, source) => [integerValue(token.text, false), integerValue(token.text, true), ...(isAfterMinus(source, token) ? [`-${token.text.replaceAll('_', '')}`] : [])],
	},
	{
		name: 'number without underscores',
		reason: 'A numeric literal keeps its digits without the underscores, and a minus before it folds into it.',
		applies: (token) => isNumber(token),
		alternatives: (token) => [token.text.replaceAll('_', ''), `-${token.text.replaceAll('_', '')}`],
	},
	{
		name: 'one name per operator',
		reason: '`==` is `=`, and `!=` is `<>`.',
		applies: (token) => token.token.kind === 'EQ' || token.token.kind === 'NE',
		alternatives: (token) => [token.token.kind === 'EQ' ? '=' : '<>'],
	},
	{
		name: 'star of a call',
		reason: '`count(*)` has hasStar and no arguments.',
		applies: (token) => token.token.kind === 'STAR' && token.ancestors[token.ancestors.length - 1].children.some((child) => child.kind === 'LP'),
		alternatives: () => [],
	},
	{
		name: 'minus folded into a number',
		reason: 'A minus before a number folds into the number.',
		applies: (token) => {
			if (token.token.kind !== 'MINUS') return false;
			const operand = token.ancestors[token.ancestors.length - 1].children[1];
			const term = operand?.type === 'node' && operand.children.length === 1 ? operand.children[0] : undefined;
			return term?.type === 'node' && term.kind === 'term' && ['INTEGER', 'FLOAT', 'QNUMBER'].includes(term.children[0].kind);
		},
		alternatives: () => [],
	},
	{
		name: 'name without quotes',
		reason: 'A name or a string keeps its spelling without its quotes.',
		applies: (token) => token.token.kind !== 'BLOB' && token.token.kind !== 'VARIABLE' && !isNumber(token) && !operatorKinds.has(token.token.kind),
		alternatives: (token) => [dequote(token.text)],
	},
	{
		name: 'blob in lower case',
		reason: "X'1F' holds the digits 1f.",
		applies: (token) => token.token.kind === 'BLOB',
		alternatives: (token) => [token.text.slice(2, -1).toLowerCase()],
	},
	{
		name: 'parameter number',
		reason: 'A parameter `?` and `?5` has its number and no name.',
		applies: (token) => token.token.kind === 'VARIABLE' && token.text.startsWith('?'),
		alternatives: () => [],
	},
	{
		name: 'type words',
		reason: 'The words of a type are one text with one space between them.',
		applies: (token) => parentKind(token) === 'typename',
		alternatives: (token, source) => {
			const typename = token.ancestors[token.ancestors.length - 1];
			return typename.children[0] === token.token ? [typename.children.map((child) => dequote(source.slice(child.start, child.end))).join(' ')] : [];
		},
	},
	{
		name: 'table option',
		reason: 'STRICT and WITHOUT ROWID are the booleans isStrict and hasRowid.',
		applies: (token) => hasAncestor(token, 'table_option'),
		alternatives: () => [],
	},
	{
		name: 'join word',
		reason: 'The words of a join type are joinType and isNatural.',
		applies: (token) => hasAncestor(token, 'joinop'),
		alternatives: () => [],
	},
	{
		name: 'generated column kind',
		reason: 'STORED and VIRTUAL are the storage of the generated column.',
		applies: (token) => parentKind(token) === 'generated',
		alternatives: (token) => [token.text.toLowerCase()],
	},
	{
		name: 'boolean default',
		reason: '`DEFAULT true` and `DEFAULT false` are booleans.',
		applies: (token) => parentKind(token) === 'ccons' && /^(true|false)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'constraint name without a constraint',
		reason: 'A CONSTRAINT clause names the constraint after it. Without one, or with a second CONSTRAINT clause first, it names nothing.',
		applies: (token) => parentKind(token) === 'nm' && namesNothing(token),
		alternatives: () => [],
	},
	{
		name: 'second collation',
		reason: 'Of two COLLATE clauses of a column, the last is the collation, as in SQLite.',
		applies: (token) => {
			const [list, clause] = token.ancestors.slice(-2);
			if (list?.kind !== 'carglist' || clause.children[0].kind !== 'COLLATE') return false;
			const clauses = clausesOf(list);
			return clauses.slice(clauses.findIndex((item) => item.clause === clause) + 1).some((item) => item.clause.children[0].kind === 'COLLATE');
		},
		alternatives: () => [],
	},
	{
		name: 'alias inside parentheses',
		reason: 'SQLite moves the only item of a FROM list in parentheses out of them, with the alias after the parentheses, and drops its own alias.',
		applies: (token) => {
			const [outer, inner, as] = token.ancestors.slice(-3);
			return as?.kind === 'as' && inner?.kind === 'seltablist' && outer?.kind === 'seltablist' && (inner.children[0] as CstNode).children.length === 0;
		},
		alternatives: () => [],
	},
	{
		name: 'virtual table argument',
		reason: 'An argument of CREATE VIRTUAL TABLE is its text, as SQLite passes it to the module.',
		applies: (token) => hasAncestor(token, 'vtabarglist'),
		alternatives: () => [],
	},
	{
		name: 'transaction name',
		reason: 'SQLite parses the name in `BEGIN TRANSACTION name` and ignores it.',
		applies: (token) => hasAncestor(token, 'trans_opt'),
		alternatives: () => [],
	},
	{
		name: 'MATCH in REFERENCES',
		reason: 'SQLite parses `MATCH name` of a foreign key and ignores it.',
		applies: (token) => hasAncestor(token, 'refarg'),
		alternatives: () => [],
	},
];

/** The values of the AST: the strings and numbers, and the booleans that a source word gives. */
function auditValues(source: string, root: CstNode, ast: unknown, into: Map<string, AuditExample[]>, kind: string): number {
	const values = new Map<string, AstValue[]>();
	const node = ast as { start: number; end: number };
	collectAstValues(ast, node.start, node.end, values);
	let count = 0;
	for (const token of collectValueTokens(source, root)) {
		const rows = normalizations.filter((row) => row.applies(token, source));
		// An operator that the AST holds as a field, such as a folded minus, must not take the same operator of a node around it.
		const isField = operatorKinds.has(token.token.kind) && rows.some((row) => row.alternatives(token, source).length === 0);
		if (isField || take(values, [token.text], token.token)) continue;
		let isExplained = false;
		for (const row of rows) {
			const alternatives = row.alternatives(token, source);
			if (alternatives.length === 0 || take(values, alternatives, token.token)) {
				isExplained = true;
				break;
			}
		}
		if (isExplained) continue;
		count++;
		addExample(into, `${kind.split(' ').slice(0, 3).join(' ')} | ${pathOf(token.ancestors)}`, { sql: source, detail: token.text });
	}
	return count;
}

/** The keyword tokens that add nothing to the AST of SQLite, by the rule that holds them, with the reason. */
const keywordsWithoutEffect: Readonly<Record<string, { readonly keywords: readonly string[]; readonly reason: string }>> = {
	as: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	distinct: { keywords: ['ALL'], reason: '`SELECT ALL` adds nothing.' },
	sortorder: { keywords: ['ASC'], reason: 'ASC is the default order of ORDER BY.' },
	joinop: { keywords: ['JOIN_KW'], reason: 'INNER and OUTER add nothing: `LEFT OUTER JOIN` is `LEFT JOIN`.' },
	defer_subclause: { keywords: ['NOT', 'DEFERRABLE'], reason: 'Only `DEFERRABLE INITIALLY DEFERRED` defers the check, so `NOT DEFERRABLE` and `DEFERRABLE` add nothing.' },
	expr: { keywords: ['IS'], reason: '`x IS NOT NULL` is `x NOT NULL`.' },
	generated: { keywords: ['VIRTUAL'], reason: 'A generated column without STORED is virtual.' },
	init_deferred_pred_opt: { keywords: ['IMMEDIATE'], reason: '`INITIALLY IMMEDIATE` is the default.' },
	refarg: { keywords: ['MATCH', 'ON', 'INSERT'], reason: 'SQLite parses `MATCH name` and `ON INSERT action` of a foreign key and ignores them.' },
	trigger_time: { keywords: ['BEFORE'], reason: 'A trigger without a timing is BEFORE.' },
	kwcolumn_opt: { keywords: ['COLUMNKW'], reason: 'COLUMN in ALTER TABLE adds nothing.' },
	database_kw_opt: { keywords: ['DATABASE'], reason: 'DATABASE in ATTACH and DETACH adds nothing.' },
	trans_opt: { keywords: ['TRANSACTION'], reason: 'TRANSACTION after BEGIN, COMMIT and ROLLBACK adds nothing.' },
	savepoint_opt: { keywords: ['SAVEPOINT'], reason: 'SAVEPOINT after RELEASE and ROLLBACK TO adds nothing.' },
	transtype: { keywords: ['DEFERRED'], reason: 'A transaction without a mode is DEFERRED.' },
};

/** The keyword tokens with the rule that holds them. For a keyword that is a name, the rule is the one that holds the name. */
function keywordsOf(root: CstNode): { readonly token: CstToken; readonly parent: CstNode }[] {
	const found: { token: CstToken; parent: CstNode }[] = [];
	const stack: { node: CstNode; parent: CstNode | null }[] = [{ node: root, parent: null }];
	while (stack.length > 0) {
		const { node, parent } = stack.pop() as { node: CstNode; parent: CstNode | null };
		for (const child of node.children) {
			if (child.type === 'node') stack.push({ node: child, parent: node });
			else if (child.tokenClass === 'keyword') found.push({ token: child, parent: node.kind === 'nm' && parent !== null ? parent : node });
		}
	}
	return found;
}

function astData(value: unknown): string {
	return JSON.stringify(value, (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item));
}

/** The keywords whose deletion keeps the statement valid and gives the same AST, and that the table above does not explain. */
function auditKeywords(source: string, statement: ParsedStatement, expected: string, into: Map<string, AuditExample[]>, kind: string): number {
	let count = 0;
	for (const { token, parent } of keywordsOf(statement.cst)) {
		const changed = source.slice(0, token.start) + ' ' + source.slice(token.end);
		const result = parse(changed);
		const other = result.statements[statement.index];
		if (result.statements.length !== parse(source).statements.length || other === undefined || other.errors.length > 0 || other.hasRepair) continue;
		let data: string;
		try {
			data = astData(sqliteAstBuilder.build(changed, other));
		} catch {
			continue;
		}
		if (data !== expected) continue;
		const known = keywordsWithoutEffect[parent.kind];
		if (known !== undefined && known.keywords.includes(token.kind)) continue;
		count++;
		addExample(into, `${kind.split(' ').slice(0, 3).join(' ')} | ${token.kind} | ${parent.kind}`, { sql: source, detail: token.kind });
	}
	return count;
}

export interface SqliteAuditReport {
	readonly built: number;
	readonly failures: Map<string, AuditExample[]>;
	readonly mismatchCount: number;
	readonly mismatches: Map<string, AuditExample[]>;
	readonly shapeErrorCount: number;
	readonly shapeErrors: Map<string, AuditExample[]>;
	readonly keywordCount: number;
	readonly ignoredKeywords: Map<string, AuditExample[]>;
}

/** Builds each statement and checks that its AST keeps the values of the source, has a valid shape and ignores no keyword. */
export function runSqliteAudit(statements: readonly SourceStatement[], checkKeywords: boolean): SqliteAuditReport {
	const failures = new Map<string, AuditExample[]>();
	const mismatches = new Map<string, AuditExample[]>();
	const shapeErrors = new Map<string, AuditExample[]>();
	const ignoredKeywords = new Map<string, AuditExample[]>();
	let built = 0;
	let mismatchCount = 0;
	let shapeErrorCount = 0;
	let keywordCount = 0;
	for (const { sql, statement } of statements) {
		const kind = kindOf(statement) as string;
		let ast: unknown;
		try {
			ast = sqliteAstBuilder.build(sql, statement);
		} catch (error) {
			if (!(error instanceof AstNotImplementedError)) addExample(failures, (error as Error).message, { sql, detail: kind });
			continue;
		}
		built++;
		mismatchCount += auditValues(sql, statement.cst, ast, mismatches, kind);
		const errors: string[] = [];
		checkShape(ast, null, 'statement', errors);
		for (const error of errors) {
			shapeErrorCount++;
			addExample(shapeErrors, error.replace(/\[\d+\]/g, '[]').replace(/\d+-\d+/g, 'n-n').replace(/\d+/g, 'n'), { sql, detail: error });
		}
		if (checkKeywords) keywordCount += auditKeywords(sql, statement, astData(ast), ignoredKeywords, kind);
	}
	return { built, failures, mismatchCount, mismatches, shapeErrorCount, shapeErrors, keywordCount, ignoredKeywords };
}

/** The productions of the built statement kinds that no statement of the list reaches, as `rule ::= production`. */
export function unreachedProductions(statements: readonly SourceStatement[]): string[] {
	const reached = new Set<number>();
	for (const { sql, statement } of statements) {
		try {
			sqliteAstBuilder.build(sql, statement);
		} catch {
			continue;
		}
		collectProductions(statement.cst, reached);
	}
	return [...reachableProductions()]
		.filter((rule) => !reached.has(rule))
		.sort((left, right) => left - right)
		.map((rule) => `${tables.symbolNames[tables.r1[rule]]} ::= ${productionTexts[rule] || '<empty>'}`);
}

function main(): void {
	const { values } = parseArgs({ options: { kinds: { type: 'boolean' }, productions: { type: 'boolean' }, audit: { type: 'boolean' } } });
	const isAll = !values.kinds && !values.productions && !values.audit;
	const statements = acceptedStatements(corpusSources());
	console.log(`statements: ${statements.length}`);
	if (isAll || values.kinds) {
		const kinds = new Map<string, number>();
		for (const { statement } of statements) {
			const kind = kindOf(statement) as string;
			kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		}
		console.log('statement kinds (count, builder):');
		for (const [kind, count] of sortedCounts(kinds)) console.log(`  ${count}\t${sqliteAstBuilder.hasBuilder(kind) ? 'built' : 'missing'}\t${kind}`);
	}
	if (isAll || values.productions) {
		const unreached = unreachedProductions(statements);
		console.log(`productions of the built kinds that no corpus statement reaches: ${unreached.length}`);
		for (const production of unreached) console.log(`  ${production}`);
	}
	if (isAll || values.audit) {
		const report = runSqliteAudit(statements, true);
		console.log(`built: ${report.built}`);
		console.log(`exceptions: ${[...report.failures.values()].reduce((sum, list) => sum + list.length, 0)}`);
		printGroups(report.failures);
		console.log(`unexplained mismatches: ${report.mismatchCount}`);
		printGroups(report.mismatches);
		console.log(`shape errors: ${report.shapeErrorCount}`);
		printGroups(report.shapeErrors);
		console.log(`unexplained ignored keywords: ${report.keywordCount}`);
		printGroups(report.ignoredKeywords);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
