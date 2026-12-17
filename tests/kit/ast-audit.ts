// Checks that the AST of every accepted corpus statement keeps the values of the source, has a valid shape,
// and does not ignore a keyword that changes the meaning.
// The option --mutants runs the builders on the mutants of tests/postgres/conformance/mutate.ts that Postgres accepts.
// The accepted mutants are saved to the file of --mutants-file, and a later run reads them from it.
// Usage: node tests/kit/ast-audit.ts [--mutants 20000] [--seed 1] [--mutants-file path]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../shared/parser/types.ts';
import { buildAst } from '../../dialects/postgres/src/ast/index.ts';
import { valueOf } from '../../dialects/postgres/src/ast/cst.ts';
import { tokensOf } from '../../shared/utils/cst.ts';
import { parse } from '../../dialects/postgres/src/dialect.ts';
import { buildMutants } from '../postgres/conformance/mutate.ts';
import { Oracle } from '../postgres/conformance/oracle.ts';

const valueTokenKinds = new Set(['IDENT', 'UIDENT', 'SCONST', 'USCONST', 'BCONST', 'XCONST', 'ICONST', 'FCONST', 'PARAM', 'Op']);

export interface Mismatch {
	readonly statementKind: string;
	readonly path: string;
	readonly value: string;
}

export interface StatementAudit {
	readonly mismatches: Mismatch[];
	readonly shapeErrors: string[];
}

/** The statement node of a parsed statement: the child of `stmt`, or `TransactionStmtLegacy`. Null for an empty statement. */
function statementNode(statement: ParsedStatement): CstNode | null {
	const statementList = statement.cst.children[0] as CstNode;
	const topLevel = statementList.children[0] as CstNode;
	const first = topLevel.children[0] as CstNode;
	if (first.kind !== 'stmt') return first;
	return first.children.length === 0 ? null : (first.children[0] as CstNode);
}

/** A token with its decoded value and its ancestor nodes, from the statement node down. */
interface SourceToken {
	readonly token: CstToken;
	readonly value: string;
	/** The kind of the token before it in the statement, without the opening parentheses between them, or ''. */
	readonly previousKind: string;
	readonly ancestors: readonly CstNode[];
}

/** Collects the tokens that pass the filter, in source order. */
function collectTokens(source: string, element: CstElement, ancestors: CstNode[], into: SourceToken[], filter: (token: CstToken) => boolean, previous = { kind: '' }): void {
	if (element.type === 'token') {
		if (filter(element)) into.push({ token: element, value: valueOf(source, element), previousKind: previous.kind, ancestors: ancestors.slice() });
		if (element.kind !== '(') previous.kind = element.kind;
		return;
	}
	ancestors.push(element);
	for (const child of element.children) collectTokens(source, child, ancestors, into, filter, previous);
	ancestors.pop();
}

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function hexadecimalToBinary(digits: string): string {
	let bits = '';
	for (const digit of digits) bits += parseInt(digit, 16).toString(2).padStart(4, '0');
	return bits;
}

/** The number of an ICONST as a decimal string: 0x10 and 1_6 are 16. */
function decimalOf(text: string): string {
	return BigInt(text.replaceAll('_', '')).toString();
}

const roleFlagNames: Record<string, string> = { createdb: 'createDatabase', createrole: 'createRole', bypassrls: 'bypassRowLevelSecurity' };

/**
 * A known normalization: under the given conditions, the AST holds the token value in another form.
 * `alternatives` gives the forms to look for in the AST, and an empty list means that the AST holds the word
 * as a field or a boolean, not as a value. Every row must say why the builder changes the value.
 */
interface Normalization {
	readonly name: string;
	readonly reason: string;
	readonly applies: (token: SourceToken) => boolean;
	readonly alternatives: (token: SourceToken) => string[];
}

export const normalizations: readonly Normalization[] = [
	{
		name: 'integer in decimal',
		reason: 'An integer literal is a number, so 0x10, 0o20, 0b10000 and 1_6 are all 16.',
		applies: (token) => token.token.kind === 'ICONST',
		alternatives: (token) => [decimalOf(token.value)],
	},
	{
		name: 'number without underscores',
		reason: 'A numeric literal keeps its digits, but Postgres drops the underscores between them.',
		applies: (token) => token.token.kind === 'FCONST' && token.value.includes('_'),
		alternatives: (token) => [token.value.replaceAll('_', '')],
	},
	{
		name: 'minus folded into a number',
		reason: 'A minus before a numeric literal folds into the literal, as in Postgres, also with parentheses between them: - (1).',
		applies: (token) => (token.token.kind === 'ICONST' || token.token.kind === 'FCONST') && token.previousKind === '-',
		alternatives: (token) => {
			const digits = token.value.replaceAll('_', '');
			return token.token.kind === 'ICONST' ? [`-${decimalOf(token.value)}`, `-${digits}`] : [`-${digits}`];
		},
	},
	{
		name: 'hexadecimal string as bits',
		reason: "X'1F' is the bit string B'00011111', as in Postgres.",
		applies: (token) => token.token.kind === 'XCONST',
		alternatives: (token) => [hexadecimalToBinary(token.value)],
	},
	{
		name: 'role option word as a flag',
		reason: 'The grammar reads role options such as CREATEDB and NOLOGIN from an identifier. The AST has the flag name and isEnabled.',
		applies: (token) => token.token.kind === 'IDENT' && hasAncestor(token, 'AlterOptRoleElem'),
		alternatives: (token) => {
			const word = token.value.startsWith('no') ? token.value.slice(2) : token.value;
			return [roleFlagNames[word] ?? word];
		},
	},
	{
		name: 'hash partition bound field',
		reason: 'MODULUS and REMAINDER are identifiers that the grammar checks. They are the field names of hashPartitionBound.',
		applies: (token) => hasAncestor(token, 'hash_partbound_elem') && (token.value === 'modulus' || token.value === 'remainder'),
		alternatives: () => [],
	},
	{
		name: 'policy type as a boolean',
		reason: 'PERMISSIVE and RESTRICTIVE are identifiers that the grammar checks. They are the boolean isPermissive.',
		applies: (token) => hasAncestor(token, 'RowSecurityDefaultPermissive') && (token.value === 'permissive' || token.value === 'restrictive'),
		alternatives: () => [],
	},
];

/** A string or number of the AST, with the range of the node that holds it. */
export interface AstValue {
	readonly key: string;
	readonly start: number;
	readonly end: number;
	isTaken: boolean;
}

export function collectAstValues(value: unknown, start: number, end: number, into: Map<string, AstValue[]>): void {
	if (typeof value === 'string' || typeof value === 'number') {
		const key = String(value);
		const list = into.get(key) ?? [];
		list.push({ key, start, end, isTaken: false });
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

/** Takes the free occurrence of one of the keys in the smallest node that covers the token. */
export function take(values: Map<string, AstValue[]>, keys: readonly string[], token: CstToken): boolean {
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

export function pathOf(ancestors: readonly CstNode[]): string {
	return ancestors
		.slice(-3)
		.map((node) => node.kind)
		.join(' > ');
}

export function checkShape(value: unknown, parent: { start: number; end: number } | null, path: string, into: string[]): void {
	if (Array.isArray(value)) {
		value.forEach((item, index) => {
			if (item === undefined) into.push(`${path}[${index}]: the list item is undefined`);
			else checkShape(item, parent, `${path}[${index}]`, into);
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
		into.push(`${path} (${node.kind}): ${range.start}-${range.end} is outside the parent ${parent.start}-${parent.end}`);
	}
	for (const [key, item] of Object.entries(node)) {
		if (item === undefined) into.push(`${path}.${key} (${node.kind}): the field is undefined`);
		else checkShape(item, range, `${path}.${key}`, into);
	}
}

export function auditStatement(source: string, statement: ParsedStatement): StatementAudit | null {
	const node = statementNode(statement);
	if (node === null || statement.errors.length > 0 || statement.hasRepair) return null;
	const ast = buildAst(source, statement);
	const values = new Map<string, AstValue[]>();
	collectAstValues(ast, ast.start, ast.end, values);
	const tokens: SourceToken[] = [];
	collectTokens(source, node, [], tokens, (token) => valueTokenKinds.has(token.kind));
	const mismatches: Mismatch[] = [];
	for (const token of tokens) {
		if (take(values, [token.value], token.token)) continue;
		const rows = normalizations.filter((row) => row.applies(token));
		const alternatives = rows.flatMap((row) => row.alternatives(token));
		const isExplained = rows.length > 0 && (alternatives.length === 0 || take(values, alternatives, token.token));
		if (!isExplained) mismatches.push({ statementKind: node.kind, path: pathOf(token.ancestors), value: token.value });
	}
	const shapeErrors: string[] = [];
	checkShape(ast, null, node.kind, shapeErrors);
	return { mismatches, shapeErrors };
}

/** The AST of a statement as JSON without offsets, for a comparison of two ASTs. */
function astData(source: string, statement: ParsedStatement): string {
	return JSON.stringify(buildAst(source, statement), (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item));
}

/**
 * The keywords that add nothing to the AST, by the rule that holds them. The design document lists most of them.
 * Each row gives the reason why the statement without the keyword has the same AST.
 */
export const keywordsWithoutEffect: Readonly<Record<string, { readonly keywords: readonly string[]; readonly reason: string }>> = {
	AlterDatabaseStmt: { keywords: ['SET', 'WITH'], reason: '`ALTER DATABASE d SET TABLESPACE t` is the option tablespace, and WITH adds nothing.' },
	AlterOptRoleElem: { keywords: ['ENCRYPTED'], reason: '`ENCRYPTED PASSWORD` is `PASSWORD`.' },
	ConstraintAttributeElem: { keywords: ['DEFERRABLE', 'ENFORCED'], reason: '`INITIALLY DEFERRED` implies DEFERRABLE, and ENFORCED is the default.' },
	DeallocateStmt: { keywords: ['PREPARE'], reason: '`DEALLOCATE PREPARE` is `DEALLOCATE`.' },
	OptTempTableName: { keywords: ['TABLE'], reason: '`SELECT ... INTO TABLE t` is `INTO t`.' },
	PublicationObjSpec: { keywords: ['TABLE'], reason: 'A publication object without TABLE takes the kind of the object before it.' },
	TransactionStmt: { keywords: ['SAVEPOINT'], reason: 'SAVEPOINT after RELEASE and ROLLBACK TO adds nothing.' },
	TriggerForOptEach: { keywords: ['EACH'], reason: '`FOR ROW` is `FOR EACH ROW`.' },
	Typename: { keywords: ['ARRAY'], reason: '`int ARRAY[4]` is `int[4]`.' },
	VariableSetStmt: { keywords: ['SESSION'], reason: '`SET SESSION` is `SET`.' },
	alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	alter_generic_option_elem: { keywords: ['ADD_P'], reason: 'An option without ADD, SET or DROP is add.' },
	alter_table_cmd: { keywords: ['COLUMN'], reason: '`ADD COLUMN` is `ADD`, and COLUMN after ALTER and DROP adds nothing.' },
	c_expr: { keywords: ['ARRAY'], reason: 'An inner `ARRAY[...]` of an array constructor is `[...]`.' },
	explicit_row: { keywords: ['ROW'], reason: '`ROW(a, b)` is `(a, b)`.' },
	fetch_args: { keywords: ['FORWARD', 'NEXT'], reason: 'NEXT, FORWARD and no direction are forward 1.' },
	from_in: { keywords: ['FROM', 'IN_P'], reason: 'FROM or IN before the cursor name adds nothing.' },
	func_alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	func_expr_common_subexpr: { keywords: ['BOTH'], reason: '`TRIM(x)` has the side both.' },
	generic_set: { keywords: ['TO'], reason: '`SET ROLE TO r` is `SET ROLE r`.' },
	grantee: { keywords: ['GROUP_P'], reason: 'GROUP before a grantee adds nothing.' },
	join_type: { keywords: ['INNER_P'], reason: '`INNER JOIN` is `JOIN`.' },
	json_behavior_type: { keywords: ['ARRAY'], reason: '`EMPTY` is `EMPTY ARRAY`.' },
	json_key_uniqueness_constraint_opt: { keywords: ['KEYS'], reason: '`WITH UNIQUE KEYS` is `WITH UNIQUE`.' },
	json_predicate_type_constraint: { keywords: ['VALUE_P'], reason: '`IS JSON` is `IS JSON VALUE`.' },
	json_wrapper_behavior: { keywords: ['ARRAY', 'UNCONDITIONAL'], reason: '`WITH WRAPPER` is `WITH UNCONDITIONAL ARRAY WRAPPER`.' },
	opt_as: { keywords: ['AS'], reason: 'The optional AS adds nothing.' },
	opt_all_clause: { keywords: ['ALL'], reason: '`SELECT ALL` adds nothing.' },
	opt_asc_desc: { keywords: ['ASC'], reason: 'ASC is the default order.' },
	opt_by: { keywords: ['BY'], reason: '`INCREMENT BY` is `INCREMENT`.' },
	opt_check_option: { keywords: ['CASCADED'], reason: '`WITH CHECK OPTION` is cascaded.' },
	opt_column: { keywords: ['COLUMN'], reason: 'opt_column in RENAME adds nothing.' },
	opt_drop_behavior: { keywords: ['RESTRICT'], reason: 'RESTRICT is a missing drop behavior.' },
	opt_instead: { keywords: ['ALSO'], reason: '`DO ALSO` is `DO`.' },
	opt_outer: { keywords: ['OUTER_P'], reason: 'OUTER adds nothing.' },
	opt_procedural: { keywords: ['PROCEDURAL'], reason: 'PROCEDURAL adds nothing.' },
	opt_table: { keywords: ['TABLE'], reason: 'The optional TABLE of LOCK, TRUNCATE, INTO and EXCEPT adds nothing.' },
	opt_transaction: { keywords: ['TRANSACTION', 'WORK'], reason: 'WORK and TRANSACTION add nothing.' },
	opt_virtual_or_stored: { keywords: ['VIRTUAL'], reason: '`GENERATED ALWAYS AS (e)` is virtual.' },
	opt_with: { keywords: ['WITH'], reason: 'The optional WITH adds nothing.' },
	path_opt: { keywords: ['PATH'], reason: '`NESTED PATH` is `NESTED`.' },
	privilege_target: { keywords: ['TABLE'], reason: '`GRANT ... ON t` is `ON TABLE t`.' },
	privileges: { keywords: ['PRIVILEGES'], reason: '`ALL PRIVILEGES` is `ALL`.' },
	relation_expr_opt_alias: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	set_quantifier: { keywords: ['ALL', 'DISTINCT'], reason: '`SELECT ALL`, `GROUP BY ALL` with a list and `UNION DISTINCT` add nothing.' },
	target_el: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	trim_list: { keywords: ['FROM'], reason: '`TRIM(FROM x)` is `TRIM(x)`.' },
	unicode_normal_form: { keywords: ['NFC'], reason: '`IS NORMALIZED` and `NORMALIZE(x)` use the form nfc.' },
};

export interface IgnoredKeyword {
	readonly statementKind: string;
	readonly keyword: string;
	readonly path: string;
}

/**
 * The keyword tokens of a statement that the AST ignores and that `keywordsWithoutEffect` does not explain:
 * the statement without the keyword is still valid and gives the same AST.
 * This finds a keyword that changes the meaning but has no field in the AST.
 * It cannot find a keyword that the grammar requires, because the statement without it is invalid.
 */
export function findIgnoredKeywords(source: string, statement: ParsedStatement): IgnoredKeyword[] {
	const node = statementNode(statement);
	if (node === null) return [];
	const expected = astData(source, statement);
	const found: IgnoredKeyword[] = [];
	const keywords: SourceToken[] = [];
	collectTokens(source, node, [], keywords, (token) => token.tokenClass === 'keyword');
	const allTokens = tokensOf(node);
	const statementCount = parse(source).statements.length;
	for (const { token, ancestors } of keywords) {
		// With the same keyword next to it, either deletion gives the same tokens, so the check cannot tell which one the AST ignores.
		const index = allTokens.indexOf(token);
		if (allTokens[index - 1]?.kind === token.kind || allTokens[index + 1]?.kind === token.kind) continue;
		const changed = source.slice(0, token.start) + ' ' + source.slice(token.end);
		const result = parse(changed);
		const other = result.statements[statement.index];
		if (result.statements.length !== statementCount || other === undefined || other.errors.length > 0 || other.hasRepair) continue;
		if (statementNode(other) === null) continue;
		let data: string;
		try {
			data = astData(changed, other);
		} catch {
			continue;
		}
		if (data !== expected) continue;
		const known = keywordsWithoutEffect[ancestors[ancestors.length - 1].kind];
		if (known === undefined || !known.keywords.includes(token.kind)) found.push({ statementKind: node.kind, keyword: token.kind, path: pathOf(ancestors) });
	}
	return found;
}

export function acceptedCorpusStatements(): string[] {
	const directory = new URL('../postgres/conformance/', import.meta.url);
	const readJson = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, directory), 'utf8')) as T;
	const statements: string[] = [];
	for (const [corpusName, oracleName] of [
		['corpus.json', 'oracle.json'],
		['extra.sql.json', 'extra-oracle.json'],
	]) {
		const corpus = readJson<{ sql: string }[]>(corpusName);
		const oracle = readJson<{ accepted: boolean }[]>(oracleName);
		corpus.forEach((entry, index) => {
			if (oracle[index].accepted) statements.push(entry.sql);
		});
	}
	return statements;
}

export interface AuditExample {
	readonly sql: string;
	readonly detail: string;
}

export interface AuditReport {
	readonly statementCount: number;
	readonly mismatchCount: number;
	readonly mismatchGroups: Map<string, AuditExample[]>;
	readonly shapeErrorCount: number;
	readonly shapeErrorGroups: Map<string, AuditExample[]>;
	readonly keywordCount: number;
	readonly keywordGroups: Map<string, AuditExample[]>;
}

export function addExample(groups: Map<string, AuditExample[]>, key: string, example: AuditExample): void {
	const list = groups.get(key) ?? [];
	list.push(example);
	groups.set(key, list);
}

/** Runs the value audit and the shape check, and the keyword check if `checkKeywords` is true. */
export function runAudit(sources: readonly string[], checkKeywords: boolean): AuditReport {
	let statementCount = 0;
	let mismatchCount = 0;
	let shapeErrorCount = 0;
	let keywordCount = 0;
	const mismatchGroups = new Map<string, AuditExample[]>();
	const shapeErrorGroups = new Map<string, AuditExample[]>();
	const keywordGroups = new Map<string, AuditExample[]>();
	for (const sql of sources) {
		for (const statement of parse(sql).statements) {
			const audit = auditStatement(sql, statement);
			if (audit === null) continue;
			statementCount++;
			for (const mismatch of audit.mismatches) {
				mismatchCount++;
				addExample(mismatchGroups, `${mismatch.statementKind} | ${mismatch.path}`, { sql, detail: mismatch.value });
			}
			for (const error of audit.shapeErrors) {
				shapeErrorCount++;
				addExample(shapeErrorGroups, error.replace(/\[\d+\]/g, '[]').replace(/\d+-\d+/g, 'n-n').replace(/\d+/g, 'n'), { sql, detail: error });
			}
			if (!checkKeywords) continue;
			for (const keyword of findIgnoredKeywords(sql, statement)) {
				keywordCount++;
				addExample(keywordGroups, `${keyword.statementKind} | ${keyword.keyword} | ${keyword.path}`, { sql, detail: keyword.keyword });
			}
		}
	}
	return { statementCount, mismatchCount, mismatchGroups, shapeErrorCount, shapeErrorGroups, keywordCount, keywordGroups };
}

function shorten(text: string, length = 160): string {
	const flat = text.replace(/\s+/g, ' ');
	return flat.length > length ? `${flat.slice(0, length)}...` : flat;
}

export function printGroups(groups: Map<string, AuditExample[]>): void {
	for (const [key, examples] of [...groups].sort((left, right) => right[1].length - left[1].length)) {
		console.log(`  ${examples.length}  ${key}`);
		for (const example of examples.slice(0, 3)) console.log(`      [${shorten(example.detail, 40)}] ${shorten(example.sql)}`);
	}
}

/** The mutants that the Postgres oracle accepts. */
async function acceptedMutants(count: number, seed: number): Promise<string[]> {
	const oracle = new Oracle();
	await oracle.start();
	const accepted: string[] = [];
	try {
		for (const mutant of buildMutants(count, seed)) {
			if ((await oracle.check(mutant.sql)).accepted) accepted.push(mutant.sql);
		}
	} finally {
		await oracle.db?.close();
	}
	return accepted;
}

async function runMutantBuilds(count: number, seed: number, file: string | undefined): Promise<void> {
	let sources: string[];
	if (file !== undefined && existsSync(file)) {
		sources = JSON.parse(readFileSync(file, 'utf8')) as string[];
	} else {
		sources = await acceptedMutants(count, seed);
		if (file !== undefined) writeFileSync(file, JSON.stringify(sources));
	}
	let rejected = 0;
	let built = 0;
	const failures = new Map<string, AuditExample[]>();
	const buildable: string[] = [];
	for (const sql of sources) {
		const result = parse(sql);
		if (result.errors.length > 0) {
			rejected++;
			continue;
		}
		let isBuilt = true;
		for (const statement of result.statements) {
			if (statementNode(statement) === null) continue;
			try {
				buildAst(sql, statement);
				built++;
			} catch (error) {
				isBuilt = false;
				const message = error instanceof Error ? error.message : String(error);
				addExample(failures, message, { sql, detail: message });
			}
		}
		if (isBuilt) buildable.push(sql);
	}
	const failureCount = [...failures.values()].reduce((sum, list) => sum + list.length, 0);
	console.log(`mutants accepted by Postgres: ${sources.length}`);
	console.log(`rejected by our parser: ${rejected}`);
	console.log(`statements built: ${built}`);
	console.log(`exceptions: ${failureCount}`);
	printGroups(failures);
	printReport(runAudit(buildable, true));
}

function printReport(report: AuditReport): void {
	console.log(`statements: ${report.statementCount}`);
	console.log(`unexplained mismatches: ${report.mismatchCount}`);
	printGroups(report.mismatchGroups);
	console.log(`shape errors: ${report.shapeErrorCount}`);
	printGroups(report.shapeErrorGroups);
	console.log(`unexplained ignored keywords: ${report.keywordCount}`);
	printGroups(report.keywordGroups);
}

async function main(): Promise<void> {
	const { values } = parseArgs({ options: { mutants: { type: 'string' }, seed: { type: 'string', default: '1' }, 'mutants-file': { type: 'string' } } });
	if (values.mutants !== undefined) {
		await runMutantBuilds(Number(values.mutants), Number(values.seed), values['mutants-file']);
		return;
	}
	printReport(runAudit(acceptedCorpusStatements(), true));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
