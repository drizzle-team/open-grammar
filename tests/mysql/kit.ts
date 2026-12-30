import { unquote } from '../../dialects/mysql/src/ast/build/names.ts';
import { AstNotImplementedError, buildAst, mysqlAstBuilder } from '../../dialects/mysql/src/ast/index.ts';
import { schema } from '../../dialects/mysql/src/ast/schema.ts';
import { parse, tokenize } from '../../dialects/mysql/src/dialect.ts';
import { createDocument } from '../../dialects/mysql/src/document.ts';
import { format, formatText } from '../../dialects/mysql/src/format.ts';
import { tables } from '../../dialects/mysql/src/generated/tables.ts';
import { readProductionTexts } from '../../shared/ast/cst.ts';
import { rightSideOfRule } from '../../shared/parser/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../shared/parser/types.ts';
import type { DialectKit, KeywordsWithoutEffect, KitText, Normalization, SourceToken } from '../kit/dialect.ts';
import { nodeTableOf } from '../kit/node-schema.ts';
import { readEntries } from './conformance/conformance.ts';

const productionTexts = readProductionTexts(tables);

/** The options of a reading of a MySQL text. */
export interface MysqlTextOptions {
	readonly sqlMode?: string;
}

/** The statement kind as the builder keys it: the rule name of the child of `statement`. Null for an empty statement. */
function kindOf(statement: ParsedStatement): string | null {
	const node = statement.cst.children[0];
	if (node === undefined || node.type !== 'node') return null;
	const child = node.children[0];
	return child.type === 'node' ? child.kind : productionTexts[node.production];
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

const literalKinds = new Set([
	'IDENT',
	'STRING_LITERAL',
	'NATIONAL_STRING',
	'NUM',
	'DECIMAL_NUMBER',
	'FLOAT_NUMBER',
	'HEX_NUMBER',
	'BIN_NUMBER',
	'USER_VARIABLE',
	'CHARSET_INTRODUCER',
	'PARAM_MARKER',
	'HINT',
]);
/** The operator tokens of an expression, which the AST holds as the operator name. */
const operatorKinds = new Set([
	'=',
	'<',
	'>',
	'LESS_OR_EQUAL',
	'GREATER_OR_EQUAL',
	'NOT_EQUAL',
	'VERTICAL_BAR',
	'AMPERSAND',
	'SHIFT_LEFT',
	'SHIFT_RIGHT',
	'+',
	'-',
	'*',
	'/',
	'%',
	'^',
	'TILDE',
	'CONCAT_OPERATOR',
	'JSON_EXTRACT_OPERATOR',
	'JSON_UNQUOTE_OPERATOR',
	'DIV',
	'MOD',
	'XOR',
]);
/** The rules whose only token is a name, also a keyword that is a name. */
const nameRules = new Set([
	'identifier',
	'function_name',
	'callable_keyword',
	'niladic_keyword',
	'alias_keyword',
	'aggregate_name',
	'window_function_name',
	'encoding_name',
]);
const operatorRules = new Set(['expression', 'bounded_expression', 'operand', 'comparison_operator']);

function isValueToken(token: CstToken, ancestors: readonly CstNode[]): boolean {
	const isName = ancestors.some((node) => nameRules.has(node.kind)) && token.kind !== 'AS';
	const parent = ancestors[ancestors.length - 1];
	const isOperator = parent !== undefined && operatorRules.has(parent.kind) && operatorKinds.has(token.kind);
	return literalKinds.has(token.kind) || isName || isOperator;
}

/** The value tokens below a node, in source order. */
function collectValueTokens(source: string, root: CstNode): SourceToken[] {
	const found: SourceToken[] = [];
	const stack: { element: CstElement; ancestors: CstNode[] }[] = [{ element: root, ancestors: [] }];
	while (stack.length > 0) {
		const { element, ancestors } = stack.pop() as { element: CstElement; ancestors: CstNode[] };
		if (element.type === 'node') {
			const next = [...ancestors, element];
			for (let index = element.children.length - 1; index >= 0; index--) {
				stack.push({ element: element.children[index], ancestors: next });
			}
			continue;
		}
		const text = source.slice(element.start, element.end);
		if (isValueToken(element, ancestors)) {
			found.push({ token: element, text, value: text, previousKind: '', ancestors });
		}
	}
	return found.sort((left, right) => left.token.start - right.token.start);
}

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function parentKind(token: SourceToken): string {
	return token.ancestors[token.ancestors.length - 1]?.kind ?? '';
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

/** The last token of a node, such as CHARSET in the option name `DEFAULT CHARSET`. */
function lastTokenKind(element: CstElement): string {
	return element.type === 'token' ? element.kind : lastTokenKind(element.children[element.children.length - 1]);
}

/** True inside an attribute that its column, its library or its table has twice, such as `COMMENT 'a' COMMENT 'b'` or `VISIBLE INVISIBLE`. SERIAL DEFAULT VALUE holds UNIQUE. */
function isRepeatedAttribute(ancestors: readonly CstNode[]): boolean {
	const index = ancestors.findIndex((node) =>
		node.kind === 'column_attribute' || node.kind === 'library_option'
		|| (node.kind === 'definition_option' && ancestors.some((parent) => parent.kind === 'create_table_statement'))
	);
	if (index < 1) return false;
	const wordOf = (node: CstElement): string =>
		(node.type === 'node'
			? (node.kind === 'definition_option' ? lastTokenKind(node.children[0]) : node.children[0].kind)
			: '').replace('INVISIBLE', 'VISIBLE').replace('SERIAL', 'UNIQUE');
	return ancestors[index - 1].children.filter((node) => wordOf(node) === wordOf(ancestors[index])).length > 1;
}

function isNumber(token: SourceToken): boolean {
	return token.token.kind === 'NUM' || token.token.kind === 'DECIMAL_NUMBER' || token.token.kind === 'FLOAT_NUMBER';
}

const operatorNames: Readonly<Record<string, string>> = {
	NOT_EQUAL: '<>',
	MOD: '%',
	TILDE: '~',
	VERTICAL_BAR: '|',
	AMPERSAND: '&',
	SHIFT_LEFT: '<<',
	SHIFT_RIGHT: '>>',
	DIV: 'DIV',
	XOR: 'XOR',
};

const normalizations: readonly Normalization[] = [
	{
		name: 'adjacent strings',
		reason: 'A string loses its quotes, and adjacent strings are one string.',
		applies: (token) =>
			stringConstantOf(token) !== undefined
			&& (token.token.kind === 'STRING_LITERAL' || token.token.kind === 'NATIONAL_STRING'),
		alternatives: (token, source) => {
			const constant = stringConstantOf(token) as CstNode;
			const parts = collectValueTokens(source, constant).filter((item) =>
				item.token.kind === 'STRING_LITERAL' || item.token.kind === 'NATIONAL_STRING'
			);
			if (parts[0].token !== token.token) return [];
			return [0, 1].map((form) =>
				parts.map((item) => unquotedForms(item.text)[Math.min(form, unquotedForms(item.text).length - 1)]).join('')
			);
		},
	},
	{
		name: 'name or string without quotes',
		reason: 'A name in backticks or double quotes and a string lose their quotes.',
		applies: (token) =>
			token.token.kind === 'IDENT' || token.token.kind === 'STRING_LITERAL' || token.token.kind === 'NATIONAL_STRING',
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
			return next !== undefined && next.type === 'node' && next.children.length === 1
				&& next.children[0].type === 'node' && next.children[0].kind === 'constant';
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
			return token.token.kind === 'HEX_NUMBER'
				? [lower.length % 2 === 1 ? `0${lower}` : lower, String(Number.parseInt(digits, 16))]
				: [digits];
		},
	},
	{
		name: 'introducer',
		reason: 'An introducer is the character set of its string, without the underscore.',
		applies: (token) => token.token.kind === 'CHARSET_INTRODUCER',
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
			return constraint !== undefined && hasAncestor(token, 'index_name_and_type')
				&& constraint.children.some((child) => child.type === 'token' && child.kind === 'PRIMARY');
		},
		alternatives: () => [],
	},
	{
		name: 'scope of a system variable',
		reason: 'GLOBAL, SESSION and LOCAL before the name of a system variable are its scope, and LOCAL is SESSION.',
		applies: (token) =>
			parentKind(token) === 'identifier' && hasAncestor(token, 'variable')
			&& /^(global|session|local)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'scope of SET',
		reason:
			'GLOBAL, SESSION, LOCAL, PERSIST and PERSIST_ONLY after `@@` in SET are the scope of the variable, and LOCAL is SESSION.',
		applies: (token) =>
			parentKind(token) === 'identifier' && token.ancestors.some((node) => node.kind === 'set_assignment')
			&& /^(global|session|local|persist|persist_only)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'end label',
		reason: 'The label after END repeats the label before BEGIN, LOOP, WHILE or REPEAT.',
		applies: (token) => token.ancestors.some((node) => endLabelRules.test(node.kind)),
		alternatives: () => [],
	},
	{
		name: 'repeated attribute',
		reason: 'A column, a library or a table has the last one of a repeated attribute.',
		applies: (token) => isRepeatedAttribute(token.ancestors),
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

/** The keyword tokens that add nothing to the AST, by the rule that holds them, with the reason. */
const keywordsWithoutEffect: KeywordsWithoutEffect = {
	insert_target: { keywords: ['INTO'], reason: 'INTO after INSERT and REPLACE adds nothing.' },
	target_alias: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	table_query: { keywords: ['AS'], reason: 'AS before the query of CREATE TABLE adds nothing.' },
	sortby: { keywords: ['ASC'], reason: 'ASC is the default order.' },
	set_quantifier: {
		keywords: ['DISTINCT', 'DISTINCTROW'],
		reason: 'A set operation without ALL is DISTINCT, and DISTINCTROW is DISTINCT.',
	},
	modifier_list: {
		keywords: ['ALL', 'DISTINCT', 'DISTINCTROW'],
		reason: 'SELECT ALL is SELECT, and a modifier counts once.',
	},
	aggregate_argument: { keywords: ['ALL'], reason: 'ALL before an argument of an aggregate adds nothing.' },
	aggregate_call: { keywords: ['ALL'], reason: 'ALL before `*` adds nothing.' },
	join_expression: {
		keywords: ['OUTER', 'INNER', 'CROSS'],
		reason: 'JOIN, INNER JOIN and CROSS JOIN are one join, and OUTER adds nothing.',
	},
	operand: { keywords: ['ROW'], reason: '`ROW(a, b)` is `(a, b)`.' },
	values_clause: {
		keywords: ['ROW'],
		reason: 'The rows of INSERT ... VALUES ROW(...) are the rows of INSERT ... VALUES (...).',
	},
	expression: { keywords: ['OF'], reason: '`MEMBER OF` is `MEMBER`.' },
	call_arguments: { keywords: ['BOTH'], reason: 'TRIM without a side trims both sides.' },
	cast_target: {
		keywords: ['INT', 'INTEGER', 'PRECISION'],
		reason: 'SIGNED INTEGER is SIGNED, and DOUBLE PRECISION is DOUBLE.',
	},
	data_type: {
		keywords: ['VARCHAR', 'VARCHARACTER', 'PRECISION'],
		reason: 'LONG VARCHAR is LONG, which is MEDIUMTEXT, and DOUBLE PRECISION is DOUBLE.',
	},
	number_attribute_list: {
		keywords: ['SIGNED', 'UNSIGNED', 'ZEROFILL'],
		reason: 'SIGNED adds nothing, ZEROFILL implies UNSIGNED, and an attribute counts once.',
	},
	type_name: {
		keywords: ['VARCHAR', 'VARCHARACTER', 'PRECISION'],
		reason: 'LONG VARCHAR is LONG, which is MEDIUMTEXT, and DOUBLE PRECISION is DOUBLE.',
	},
	type_attribute: {
		keywords: ['SIGNED', 'UNSIGNED', 'ZEROFILL'],
		reason: 'SIGNED adds nothing, ZEROFILL implies UNSIGNED, and an attribute counts once.',
	},
	reserved_option_name: {
		keywords: ['DEFAULT'],
		reason: 'DEFAULT before CHARACTER SET, COLLATE and ENCRYPTION of a table adds nothing.',
	},
	option_name: { keywords: ['STORAGE'], reason: 'STORAGE ENGINE is ENGINE.' },
	column_attribute: {
		keywords: ['PRIMARY', 'KEY', 'VIRTUAL', 'ENFORCED'],
		reason:
			'KEY in a column is PRIMARY KEY, UNIQUE KEY is UNIQUE, a generated column is VIRTUAL and a CHECK is ENFORCED by default.',
	},
	table_constraint: {
		keywords: ['KEY', 'INDEX', 'ENFORCED'],
		reason:
			'UNIQUE KEY, UNIQUE INDEX and UNIQUE are one form, FULLTEXT INDEX is FULLTEXT, and a CHECK is ENFORCED by default.',
	},
	constraint_name: { keywords: ['CONSTRAINT'], reason: 'CONSTRAINT without a name names nothing.' },
	index_option: {
		keywords: ['VISIBLE', 'INVISIBLE'],
		reason: 'An index is visible by default, and of several, the last decides.',
	},
	file_format_option: {
		keywords: ['FIELDS', 'COLUMNS'],
		reason: 'COLUMNS is FIELDS, and a second FIELDS clause continues the options of the first.',
	},
	special_function: {
		keywords: ['INTERVAL'],
		reason: 'The manual gives `AT TIME ZONE INTERVAL zone` and `AT TIME ZONE zone` one meaning.',
	},
	alter_table_command: {
		keywords: ['COLUMN', 'TO', 'AS'],
		reason: 'ADD COLUMN is ADD, and TO, AS and = after RENAME add nothing.',
	},
	order_by_command: { keywords: ['ASC'], reason: 'ASC is the default order.' },
	commit_statement: { keywords: ['WORK'], reason: 'WORK adds nothing.' },
	rollback_statement: { keywords: ['WORK', 'SAVEPOINT'], reason: 'WORK and SAVEPOINT after ROLLBACK TO add nothing.' },
	drop_option_list: {
		keywords: ['RESTRICT', 'CASCADE'],
		reason: 'The manual page "DROP TABLE Statement": RESTRICT and CASCADE do nothing.',
	},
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
	event_status: {
		keywords: ['ENABLE'],
		reason: 'The manual page "CREATE EVENT Statement": ENABLE is the default status of a new event.',
	},
};

/** The rule of the table for a rule or for a helper rule of it, such as `insert_target_optional_INTO`. */
function tableRuleOf(kind: string): string {
	const rule = Object.keys(keywordsWithoutEffect)
		.filter((name) => kind === name || kind.startsWith(`${name}_`))
		.sort((left, right) => right.length - left.length)[0];
	return rule ?? kind;
}

/** The helper rules of the label after END, which repeats the label before BEGIN, LOOP, WHILE or REPEAT. */
const endLabelRules = /^(block|loop_statement|while_statement|repeat_statement)_optional_identifier$/;

/** The texts of the conformance data with their sql_mode and the answers of the servers. */
function corpus(): KitText<MysqlTextOptions>[] {
	return readEntries().map((entry) => ({
		sql: entry.sql,
		options: entry.sqlMode === undefined ? {} : { sqlMode: entry.sqlMode },
		isAccepted: Object.values(entry.answers).some((answer) => answer.accepted),
	}));
}

export const kit: DialectKit<MysqlTextOptions> = {
	name: 'mysql',
	corpus,
	parse,
	tokenize,
	createDocument,
	buildAst,
	isNotImplemented: (error) => error instanceof AstNotImplementedError,
	format,
	formatText,
	tables,
	nodeTable: nodeTableOf(schema),
	audit: {
		statementNode: (statement) => (kindOf(statement) === null ? null : statement.cst),
		statementKind: (statement) => kindOf(statement) ?? '',
		hasBuilder: (kind) => mysqlAstBuilder.hasBuilder(kind),
		isValueToken,
		operatorKinds,
		normalizations,
		keywordsWithoutEffect,
		// A keyword in an end label is a name that adds nothing.
		keywordRule: (
			ancestors,
		) => (isRepeatedAttribute(ancestors) || ancestors.some((node) => endLabelRules.test(node.kind))
			? null
			: tableRuleOf(ancestors[ancestors.length - 1].kind)),
		isStartProduction: (production) => mysqlAstBuilder.hasBuilder(tables.symbolNames[tables.r1[production]]),
		isListedProduction: (production) => !isWordRule(tables.r1[production]),
	},
	sharedNodeDifferences: {
		'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)':
			'Postgres folds a minus before a number into the number, as Postgres does, so `- -1` is the number 1.',
	},
};
