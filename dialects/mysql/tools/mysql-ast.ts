// Runs the MySQL AST builders on every statement of the MySQL conformance data that the parser accepts and reports:
// the statement kinds with their counts and builder state, the productions of the built kinds that no statement reaches,
// the values of the source that the AST does not hold, the shape errors, and the keywords that the AST ignores.
// Usage: node dialects/mysql/tools/mysql-ast.ts [--kinds] [--productions] [--audit]   (all three without an option)
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rightSideOfRule } from '../../../shared/parser/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../../shared/parser/types.ts';
import { readProductionTexts } from '../../../shared/ast/cst.ts';
import { AstNotImplementedError, buildAst, mysqlAstBuilder } from '../src/ast/index.ts';
import { unquote } from '../src/ast/build/names.ts';
import { tables } from '../src/generated/tables.ts';
import { parse } from '../src/parse.ts';
import { addExample, checkShape, collectAstValues, pathOf, printGroups, take, type AstValue, type AuditExample } from '../../../tests/kit/ast-audit.ts';
import { readEntries } from '../../../tests/mysql/conformance/conformance.ts';

const productionTexts = readProductionTexts(tables);

export interface SourceStatement {
	readonly sql: string;
	readonly sqlMode: string | undefined;
	readonly statement: ParsedStatement;
}

/** The statement kind as the builder keys it: the rule name of the child of `statement`. Null for an empty statement. */
function kindOf(statement: ParsedStatement): string | null {
	const node = statement.cst.children[0];
	if (node === undefined || node.type !== 'node') return null;
	const child = node.children[0];
	return child.type === 'node' ? child.kind : productionTexts[node.production];
}

/** The texts of the MySQL conformance data with their sql_mode. */
export function corpusSources(): { readonly sql: string; readonly sqlMode: string | undefined }[] {
	return readEntries().map((entry) => ({ sql: entry.sql, sqlMode: entry.sqlMode }));
}

/** The statements of the texts that the parser accepts, without the empty ones. */
export function acceptedStatements(sources: readonly { readonly sql: string; readonly sqlMode?: string | undefined }[]): SourceStatement[] {
	const result: SourceStatement[] = [];
	for (const { sql, sqlMode } of sources) {
		const parsed = parse(sql, { sqlMode });
		if (parsed.errors.length > 0) continue;
		for (const statement of parsed.statements) if (kindOf(statement) !== null) result.push({ sql, sqlMode, statement });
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
		if (mysqlAstBuilder.hasBuilder(tables.symbolNames[tables.r1[rule]])) pending.push(rule);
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

const literalKinds = new Set(['IDENT', 'TEXT_STRING', 'NCHAR_STRING', 'NUM', 'DECIMAL_NUM', 'FLOAT_NUM', 'HEX_NUMBER', 'BIN_NUMBER', 'USER_VARIABLE', 'UNDERSCORE_CHARSET', 'PARAM_MARKER', 'HINT']);
/** The operator tokens of an expression, which the AST holds as the operator name. */
const operatorKinds = new Set(['=', '<', '>', 'LESS_OR_EQUAL', 'GREATER_OR_EQUAL', 'NOT_EQUAL', 'VERTICAL_BAR', 'AMPERSAND', 'SHIFT_LEFT', 'SHIFT_RIGHT', '+', '-', '*', '/', '%', '^', 'TILDE', 'CONCAT_OPERATOR', 'JSON_EXTRACT_OPERATOR', 'JSON_UNQUOTE_OPERATOR', 'DIV', 'MOD', 'XOR']);
/** The rules whose only token is a name, also a keyword that is a name. */
const nameRules = new Set(['identifier', 'function_name', 'callable_keyword', 'niladic_keyword', 'alias_keyword', 'aggregate_name', 'window_function_name', 'encoding_name']);
const operatorRules = new Set(['expression', 'bounded_expression', 'operand', 'comparison_operator']);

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
		const isName = ancestors.some((node) => nameRules.has(node.kind)) && element.kind !== 'AS';
		const parent = ancestors[ancestors.length - 1];
		const isOperator = parent !== undefined && operatorRules.has(parent.kind) && operatorKinds.has(element.kind);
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

interface Normalization {
	readonly name: string;
	readonly reason: string;
	readonly applies: (token: SourceToken, source: string) => boolean;
	/** The forms of the value in the AST. An empty list means that the AST holds the word as a field or a boolean. */
	readonly alternatives: (token: SourceToken, source: string) => string[];
}

/** The value of a quoted string or name, with and without the escapes of the backslash, which depend on sql_mode. */
function unquotedForms(text: string): string[] {
	const body = text.startsWith('N') || text.startsWith('n') ? text.slice(1) : text;
	const quote = body[0];
	if (quote !== "'" && quote !== '"' && quote !== '`') return [text];
	return quote === '`' ? [unquote(body, false)] : [unquote(body, true), unquote(body, false)];
}

/** The outermost `string_constant` of a token, which holds the adjacent strings of one string. */
function stringConstantOf(token: SourceToken): CstNode | undefined {
	return token.ancestors.find((node) => node.kind === 'string_constant');
}

function isNumber(token: SourceToken): boolean {
	return token.token.kind === 'NUM' || token.token.kind === 'DECIMAL_NUM' || token.token.kind === 'FLOAT_NUM';
}

const operatorNames: Readonly<Record<string, string>> = { NOT_EQUAL: '<>', MOD: '%', TILDE: '~', VERTICAL_BAR: '|', AMPERSAND: '&', SHIFT_LEFT: '<<', SHIFT_RIGHT: '>>', DIV: 'DIV', XOR: 'XOR' };

const normalizations: readonly Normalization[] = [
	{
		name: 'adjacent strings',
		reason: 'A string loses its quotes, and adjacent strings are one string.',
		applies: (token) => stringConstantOf(token) !== undefined && (token.token.kind === 'TEXT_STRING' || token.token.kind === 'NCHAR_STRING'),
		alternatives: (token, source) => {
			const constant = stringConstantOf(token) as CstNode;
			const parts = collectValueTokens(source, constant).filter((item) => item.token.kind === 'TEXT_STRING' || item.token.kind === 'NCHAR_STRING');
			if (parts[0].token !== token.token) return [];
			return [0, 1].map((form) => parts.map((item) => unquotedForms(item.text)[Math.min(form, unquotedForms(item.text).length - 1)]).join(''));
		},
	},
	{
		name: 'name or string without quotes',
		reason: 'A name in backticks or double quotes and a string lose their quotes.',
		applies: (token) => token.token.kind === 'IDENT' || token.token.kind === 'TEXT_STRING' || token.token.kind === 'NCHAR_STRING',
		alternatives: (token) => unquotedForms(token.text),
	},
	{
		name: 'integer',
		reason: 'An integer is a number, and a minus before it folds into it.',
		applies: (token) => token.token.kind === 'NUM',
		alternatives: (token) => [BigInt(token.text).toString(), (-BigInt(token.text)).toString()],
	},
	{
		name: 'number with a minus',
		reason: 'A minus before a number folds into it.',
		applies: (token) => isNumber(token),
		alternatives: (token) => [`-${token.text}`, String(Number(token.text))],
	},
	{
		name: 'folded minus',
		reason: 'A minus before a number folds into the number.',
		applies: (token) => {
			if (token.token.kind !== '-') return false;
			const parent = token.ancestors[token.ancestors.length - 1];
			const next = parent.children[parent.children.indexOf(token.token) + 1];
			return next !== undefined && next.type === 'node' && next.children.length === 1 && next.children[0].type === 'node' && next.children[0].kind === 'constant';
		},
		alternatives: () => [],
	},
	{
		name: 'hexadecimal and bit value',
		reason: 'A hexadecimal value holds its digits in lower case with an even count, and a bit value its digits.',
		applies: (token) => token.token.kind === 'HEX_NUMBER' || token.token.kind === 'BIN_NUMBER',
		alternatives: (token) => {
			const digits = token.text.startsWith('0') ? token.text.slice(2) : token.text.slice(2, -1);
			const lower = digits.toLowerCase();
			return token.token.kind === 'HEX_NUMBER' ? [lower.length % 2 === 1 ? `0${lower}` : lower, String(Number.parseInt(digits, 16))] : [digits];
		},
	},
	{
		name: 'introducer',
		reason: 'An introducer is the character set of its string, without the underscore.',
		applies: (token) => token.token.kind === 'UNDERSCORE_CHARSET',
		alternatives: (token) => [token.text.slice(1)],
	},
	{
		name: 'user variable',
		reason: 'A user variable is its name without `@` and without quotes.',
		applies: (token) => token.token.kind === 'USER_VARIABLE',
		alternatives: (token) => unquotedForms(token.text.slice(1)),
	},
	{
		name: 'TRIM',
		reason: 'TRIM is the `trim` node.',
		applies: (token) => parentKind(token) === 'callable_keyword' && token.token.kind === 'TRIM',
		alternatives: () => [],
	},
	{
		name: 'name of a primary key index',
		reason: 'The servers ignore the name of the index after PRIMARY KEY.',
		applies: (token) => {
			const constraint = token.ancestors.find((node) => node.kind === 'table_constraint');
			return constraint !== undefined && hasAncestor(token, 'index_name_and_type') && constraint.children.some((child) => child.type === 'token' && child.kind === 'PRIMARY');
		},
		alternatives: () => [],
	},
	{
		name: 'scope of a system variable',
		reason: 'GLOBAL, SESSION and LOCAL before the name of a system variable are its scope, and LOCAL is SESSION.',
		applies: (token) => parentKind(token) === 'identifier' && hasAncestor(token, 'variable') && /^(global|session|local)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'scope of SET',
		reason: 'GLOBAL, SESSION, LOCAL, PERSIST and PERSIST_ONLY after `@@` in SET are the scope of the variable, and LOCAL is SESSION.',
		applies: (token) => parentKind(token) === 'identifier' && token.ancestors.some((node) => node.kind === 'set_assignment') && /^(global|session|local|persist|persist_only)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'end label',
		reason: 'The label after END repeats the label before BEGIN, LOOP, WHILE or REPEAT.',
		applies: (token) => token.ancestors.some((node) => endLabelRules.test(node.kind)),
		alternatives: () => [],
	},
	{
		name: 'upper case',
		reason: 'The name of a replication option and of a privilege is in upper case.',
		applies: (token) => hasAncestor(token, 'option_setting') || hasAncestor(token, 'grant_item'),
		alternatives: (token) => unquotedForms(token.text).map((form) => form.toUpperCase()),
	},
	{
		name: 'parameter',
		reason: 'A parameter `?` has its number.',
		applies: (token) => token.token.kind === 'PARAM_MARKER',
		alternatives: () => [],
	},
	{
		name: 'one name per operator',
		reason: '`!=` is `<>`, `MOD` is `%`, and DIV and XOR are in upper case.',
		applies: (token) => operatorNames[token.token.kind] !== undefined,
		alternatives: (token) => [operatorNames[token.token.kind]],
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
		addExample(into, `${kind} | ${pathOf(token.ancestors.slice(-4))}`, { sql: source, detail: token.text });
	}
	return count;
}

/** The keyword tokens that add nothing to the AST, by the rule that holds them, with the reason. */
const keywordsWithoutEffect: Readonly<Record<string, { readonly keywords: readonly string[]; readonly reason: string }>> = {
	insert_target: { keywords: ['INTO'], reason: 'INTO after INSERT and REPLACE adds nothing.' },
	target_alias: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	table_query: { keywords: ['AS'], reason: 'AS before the query of CREATE TABLE adds nothing.' },
	sortby: { keywords: ['ASC'], reason: 'ASC is the default order.' },
	set_quantifier: { keywords: ['DISTINCT', 'DISTINCTROW'], reason: 'A set operation without ALL is DISTINCT, and DISTINCTROW is DISTINCT.' },
	modifier_list: { keywords: ['ALL', 'DISTINCT', 'DISTINCTROW'], reason: 'SELECT ALL is SELECT, and a modifier counts once.' },
	aggregate_argument: { keywords: ['ALL'], reason: 'ALL before an argument of an aggregate adds nothing.' },
	aggregate_call: { keywords: ['ALL'], reason: 'ALL before `*` adds nothing.' },
	join_expression: { keywords: ['OUTER', 'INNER', 'CROSS'], reason: 'JOIN, INNER JOIN and CROSS JOIN are one join, and OUTER adds nothing.' },
	operand: { keywords: ['ROW'], reason: '`ROW(a, b)` is `(a, b)`.' },
	values_clause: { keywords: ['ROW'], reason: 'The rows of INSERT ... VALUES ROW(...) are the rows of INSERT ... VALUES (...).' },
	expression: { keywords: ['OF'], reason: '`MEMBER OF` is `MEMBER`.' },
	call_arguments: { keywords: ['BOTH'], reason: 'TRIM without a side trims both sides.' },
	cast_target: { keywords: ['INT', 'INTEGER', 'PRECISION'], reason: 'SIGNED INTEGER is SIGNED, and DOUBLE PRECISION is DOUBLE.' },
	data_type: { keywords: ['VARCHAR', 'VARCHARACTER', 'PRECISION'], reason: 'LONG VARCHAR is LONG, which is MEDIUMTEXT, and DOUBLE PRECISION is DOUBLE.' },
	number_attribute_list: { keywords: ['SIGNED', 'UNSIGNED', 'ZEROFILL'], reason: 'SIGNED adds nothing, ZEROFILL implies UNSIGNED, and an attribute counts once.' },
	type_name: { keywords: ['VARCHAR', 'VARCHARACTER', 'PRECISION'], reason: 'LONG VARCHAR is LONG, which is MEDIUMTEXT, and DOUBLE PRECISION is DOUBLE.' },
	type_attribute: { keywords: ['SIGNED', 'UNSIGNED', 'ZEROFILL'], reason: 'SIGNED adds nothing, ZEROFILL implies UNSIGNED, and an attribute counts once.' },
	reserved_option_name: { keywords: ['DEFAULT'], reason: 'DEFAULT before CHARACTER SET, COLLATE and ENCRYPTION of a table adds nothing.' },
	option_name: { keywords: ['STORAGE'], reason: 'STORAGE ENGINE is ENGINE.' },
	column_attribute: { keywords: ['PRIMARY', 'KEY', 'VIRTUAL', 'ENFORCED'], reason: 'KEY in a column is PRIMARY KEY, UNIQUE KEY is UNIQUE, a generated column is VIRTUAL and a CHECK is ENFORCED by default.' },
	table_constraint: { keywords: ['KEY', 'INDEX', 'ENFORCED'], reason: 'UNIQUE KEY, UNIQUE INDEX and UNIQUE are one form, FULLTEXT INDEX is FULLTEXT, and a CHECK is ENFORCED by default.' },
	constraint_name: { keywords: ['CONSTRAINT'], reason: 'CONSTRAINT without a name names nothing.' },
	index_option: { keywords: ['VISIBLE', 'INVISIBLE'], reason: 'An index is visible by default, and of several, the last decides.' },
	file_format_option: { keywords: ['FIELDS', 'COLUMNS'], reason: 'COLUMNS is FIELDS, and a second FIELDS clause continues the options of the first.' },
	special_function: { keywords: ['INTERVAL'], reason: 'The manual gives `AT TIME ZONE INTERVAL zone` and `AT TIME ZONE zone` one meaning.' },
	alter_table_command: { keywords: ['COLUMN', 'TO', 'AS'], reason: 'ADD COLUMN is ADD, and TO, AS and = after RENAME add nothing.' },
	order_by_command: { keywords: ['ASC'], reason: 'ASC is the default order.' },
	commit_statement: { keywords: ['WORK'], reason: 'WORK adds nothing.' },
	rollback_statement: { keywords: ['WORK', 'SAVEPOINT'], reason: 'WORK and SAVEPOINT after ROLLBACK TO add nothing.' },
	drop_option_list: { keywords: ['RESTRICT', 'CASCADE'], reason: 'The manual page "DROP TABLE Statement": RESTRICT and CASCADE do nothing.' },
	view_definition: { keywords: ['CASCADED'], reason: 'WITH CHECK OPTION is CASCADED.' },
	view_kind: { keywords: ['RELATIONAL'], reason: 'JSON RELATIONAL DUALITY VIEW is JSON DUALITY VIEW.' },
	privilege: { keywords: ['PRIVILEGES'], reason: 'ALL PRIVILEGES is ALL.' },
	signal_condition: { keywords: ['VALUE'], reason: 'SQLSTATE VALUE is SQLSTATE.' },
	condition_value: { keywords: ['VALUE'], reason: 'SQLSTATE VALUE is SQLSTATE.' },
	truncate_statement: { keywords: ['TABLE'], reason: 'TRUNCATE TABLE is TRUNCATE.' },
	statement: { keywords: ['CONNECTION'], reason: 'KILL without a word is KILL CONNECTION.' },
	require_clause: { keywords: ['AND'], reason: 'AND between the TLS options adds nothing.' },
	show_modifier_list: { keywords: ['STORAGE'], reason: 'SHOW STORAGE ENGINES is SHOW ENGINES.' },
	load_source: { keywords: ['FROM'], reason: 'FROM before the source of LOAD adds nothing.' },
	fetch_statement: { keywords: ['NEXT', 'FROM'], reason: 'FETCH NEXT FROM is FETCH.' },
	library_reference: { keywords: ['AS'], reason: 'AS before the alias of a library adds nothing.' },
	get_diagnostics_statement: { keywords: ['CURRENT'], reason: 'GET DIAGNOSTICS is GET CURRENT DIAGNOSTICS.' },
	event_status: { keywords: ['ENABLE'], reason: 'The manual page "CREATE EVENT Statement": ENABLE is the default status of a new event.' },
};

/** The entry of the table for a rule or for a helper rule of it, such as `insert_target_optional_INTO`. */
function knownKeywordsOf(kind: string): { readonly keywords: readonly string[]; readonly reason: string } | undefined {
	const rule = Object.keys(keywordsWithoutEffect)
		.filter((name) => kind === name || kind.startsWith(`${name}_`))
		.sort((left, right) => right.length - left.length)[0];
	return rule === undefined ? undefined : keywordsWithoutEffect[rule];
}

/** The helper rules of the label after END, which repeats the label before BEGIN, LOOP, WHILE or REPEAT. */
const endLabelRules = /^(block|loop_statement|while_statement|repeat_statement)_optional_identifier$/;

/** The keyword tokens with the rule that holds them. A keyword in an end label is a name that adds nothing, so it is left out. */
function keywordsOf(root: CstNode): { readonly token: CstToken; readonly parent: CstNode }[] {
	const found: { token: CstToken; parent: CstNode }[] = [];
	const stack: CstNode[] = [root];
	while (stack.length > 0) {
		const node = stack.pop() as CstNode;
		if (endLabelRules.test(node.kind)) continue;
		for (const child of node.children) {
			if (child.type === 'node') stack.push(child);
			else if (child.tokenClass === 'keyword') found.push({ token: child, parent: node });
		}
	}
	return found;
}

function astData(value: unknown): string {
	return JSON.stringify(value, (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item));
}

/** The keywords whose deletion keeps the statement valid and gives the same AST, and that the table above does not explain. */
function auditKeywords(item: SourceStatement, expected: string, into: Map<string, AuditExample[]>, kind: string): number {
	const { sql, sqlMode, statement } = item;
	let count = 0;
	let statementCount: number | undefined;
	for (const { token, parent } of keywordsOf(statement.cst)) {
		const changed = sql.slice(0, token.start) + ' ' + sql.slice(token.end);
		const result = parse(changed, { sqlMode });
		const other = result.statements[statement.index];
		statementCount ??= parse(sql, { sqlMode }).statements.length;
		if (result.statements.length !== statementCount || other === undefined || other.errors.length > 0 || other.hasRepair) continue;
		let data: string;
		try {
			data = astData(buildAst(changed, other, { sqlMode }));
		} catch {
			continue;
		}
		if (data !== expected) continue;
		const known = knownKeywordsOf(parent.kind);
		if (known !== undefined && known.keywords.includes(token.kind)) continue;
		count++;
		addExample(into, `${kind} | ${token.kind} | ${parent.kind}`, { sql, detail: token.kind });
	}
	return count;
}

export interface MysqlAuditReport {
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
export function runMysqlAudit(statements: readonly SourceStatement[], checkKeywords: boolean): MysqlAuditReport {
	const failures = new Map<string, AuditExample[]>();
	const mismatches = new Map<string, AuditExample[]>();
	const shapeErrors = new Map<string, AuditExample[]>();
	const ignoredKeywords = new Map<string, AuditExample[]>();
	let built = 0;
	let mismatchCount = 0;
	let shapeErrorCount = 0;
	let keywordCount = 0;
	for (const item of statements) {
		const { sql, sqlMode, statement } = item;
		const kind = kindOf(statement) as string;
		let ast: unknown;
		try {
			ast = buildAst(sql, statement, { sqlMode });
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
		if (checkKeywords) keywordCount += auditKeywords(item, astData(ast), ignoredKeywords, kind);
	}
	return { built, failures, mismatchCount, mismatches, shapeErrorCount, shapeErrors, keywordCount, ignoredKeywords };
}

/** True for a rule of one token in each production, such as `alias_keyword`, which the builders read as one name or word. */
function isWordRule(rule: number): boolean {
	for (let production = 1; production <= tables.ruleCount; production++) {
		if (tables.r1[production] !== rule) continue;
		const symbols = [...rightSideOfRule(tables, production)];
		if (symbols.length !== 1 || symbols[0] >= tables.terminalCount) return false;
	}
	return true;
}

/**
 * The productions of the built statement kinds that no statement of the list reaches, as `rule ::= production`. The rules of
 * one token in each production are not listed.
 */
export function unreachedProductions(statements: readonly SourceStatement[]): string[] {
	const reached = new Set<number>();
	for (const { sql, sqlMode, statement } of statements) {
		try {
			buildAst(sql, statement, { sqlMode });
		} catch {
			continue;
		}
		collectProductions(statement.cst, reached);
	}
	return [...reachableProductions()]
		.filter((rule) => !reached.has(rule) && !isWordRule(tables.r1[rule]))
		.sort((left, right) => left - right)
		.map((rule) => `${tables.symbolNames[tables.r1[rule]]} ::= ${productionTexts[rule] || '<empty>'}`);
}

function main(): void {
	const { values } = parseArgs({ options: { kinds: { type: 'boolean' }, productions: { type: 'boolean' }, audit: { type: 'boolean' }, keywords: { type: 'boolean' } } });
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
		for (const [kind, count] of sortedCounts(kinds)) console.log(`  ${count}\t${mysqlAstBuilder.hasBuilder(kind) ? 'built' : 'missing'}\t${kind}`);
	}
	if (isAll || values.productions) {
		const unreached = unreachedProductions(statements);
		console.log(`productions of the built kinds that no statement reaches: ${unreached.length}`);
		for (const production of unreached) console.log(`  ${production}`);
	}
	if (isAll || values.audit) {
		const report = runMysqlAudit(statements, isAll || values.keywords === true);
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
