import { join } from 'node:path';
import { intervalUnitOf } from '../../dialects/clickhouse/src/ast/build/expressions.ts';
import { unquote } from '../../dialects/clickhouse/src/ast/build/names.ts';
import { AstNotImplementedError, buildAst, clickhouseAstBuilder } from '../../dialects/clickhouse/src/ast/index.ts';
import { schema } from '../../dialects/clickhouse/src/ast/schema.ts';
import { type ClickhouseOptions, parse, tokenize } from '../../dialects/clickhouse/src/dialect.ts';
import { createDocument } from '../../dialects/clickhouse/src/document.ts';
import { format, formatText } from '../../dialects/clickhouse/src/format.ts';
import { tables } from '../../dialects/clickhouse/src/generated/tables.ts';
import { highlightRules } from '../../dialects/clickhouse/src/highlight.ts';
import { keywordTokens } from '../../dialects/clickhouse/src/keywords.ts';
import { readProductionTexts } from '../../shared/ast/cst.ts';
import { highlightTokens } from '../../shared/highlight.ts';
import { rightSideOfRule } from '../../shared/parser/tables.ts';
import type { CstElement, CstNode, CstToken, ParsedStatement } from '../../shared/parser/types.ts';
import type { DialectKit, KeywordsWithoutEffect, KitText, Normalization, SourceToken } from '../kit/dialect.ts';
import { isSameAstApartFromCase } from '../kit/format.ts';
import { nodeTableOf } from '../kit/node-schema.ts';
import { type Answer, type Entry, optionsOf, readJson } from './conformance/compare.ts';

const productionTexts = readProductionTexts(tables);

/** The rule of the statement below `query_body` or `non_query_statement`, such as `select_statement`, or null for an empty statement. */
function kindOf(statement: ParsedStatement): string | null {
	const pending: CstNode[] = [statement.cst];
	while (pending.length > 0) {
		const node = pending.shift() as CstNode;
		if (node.kind === 'query_body' || node.kind === 'non_query_statement') {
			const child = node.children[0];
			return child.type === 'node' ? child.kind : productionTexts[node.production];
		}
		for (const child of node.children) if (child.type === 'node') pending.push(child);
	}
	return null;
}

/** True for a rule of one token in each production, which the builders read as one name or word. */
function isWordRule(rule: number): boolean {
	for (let production = 1; production <= tables.ruleCount; production++) {
		if (tables.r1[production] !== rule) continue;
		const symbols = [...rightSideOfRule(tables, production)];
		if (symbols.length !== 1 || symbols[0] >= tables.terminalCount) return false;
	}
	return true;
}

const literalKinds = new Set(['STRING', 'HEREDOC', 'NUMBER', 'QUOTED_IDENT', 'IDENT', 'INSERT_DATA']);
/** The operator tokens of an expression, which the AST holds as the operator name. */
const operatorKinds = new Set([
	'=',
	'<',
	'>',
	'NOT_EQUALS',
	'LESS_OR_EQUALS',
	'GREATER_OR_EQUALS',
	'+',
	'-',
	'*',
	'/',
	'%',
	'MOD',
	'DIV',
	'CONCAT',
	'PIPE',
	'TILDE',
	'TILDE_ASTERISK',
	'NOT_TILDE',
	'NOT_TILDE_ASTERISK',
	'REGEXP',
]);
/** The rules whose only token is a name, also a keyword that is a name. */
const nameRules = new Set(['name', 'bare_alias']);
const operatorRules = new Set(['expression', 'between_bound', 'comparison_operator', 'match_operator']);

function isValueToken(token: CstToken, ancestors: readonly CstNode[]): boolean {
	const parent = ancestors[ancestors.length - 1];
	const isName = parent !== undefined && nameRules.has(parent.kind);
	const isOperator = parent !== undefined && operatorRules.has(parent.kind) && operatorKinds.has(token.kind);
	return literalKinds.has(token.kind) || isName || isOperator;
}

/** The tokens below a node, in order. */
function tokensBelow(node: CstNode): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: (CstNode | CstToken)[] = [node];
	while (pending.length > 0) {
		const current = pending.pop() as CstNode | CstToken;
		if (current.type === 'token') tokens.push(current);
		else for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return tokens;
}

/** True for a token of an argument of DATEADD, DATEDIFF and the other calls of dates. */
function isDateFunctionArgument(token: SourceToken): boolean {
	return token.ancestors.some((node) =>
		node.kind === 'special_function' && node.children[0]?.type === 'token' && node.children[0].kind === 'DATE_FUNCTION'
	);
}

/** True for a token inside the arguments of a type, which are not words of its name. */
function insideArguments(type: CstNode, token: CstToken): boolean {
	const lists = tokensBelow(type).length === 0 ? [] : findAll(type, 'type_argument_list');
	return lists.some((list) => list.start <= token.start && token.end <= list.end);
}

/** The descendants of the kind. */
function findAll(node: CstNode, kind: string): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstNode[] = [node];
	while (pending.length > 0) {
		const current = pending.pop() as CstNode;
		if (current.kind === kind) found.push(current);
		for (const child of current.children) if (child.type === 'node') pending.push(child);
	}
	return found;
}

/** True for a token of a query parameter in the place of a name, as `{db:Identifier}.t`. */
function isInNamePlace(token: SourceToken): boolean {
	return hasAncestor(token, 'name_or_parameter')
		|| token.ancestors.some((node) =>
			node.kind === 'operand' && node.children[1]?.type === 'token' && node.children[1].kind === '.'
		);
}

/** True for a name of a lambda parameter with dots, as `(x.y) -> 1`. */
function isLambdaParameterPart(token: SourceToken): boolean {
	const arrow = token.ancestors.findIndex((node) =>
		node.kind === 'expression' && node.children[1]?.type === 'token' && node.children[1].kind === 'ARROW'
	);
	if (arrow < 0) return false;
	const left = token.ancestors[arrow].children[0];
	return left.start <= token.token.start && token.token.end <= left.end
		&& token.ancestors.slice(arrow).some((node) =>
			node.kind === 'operand' && node.children[1]?.type === 'token' && node.children[1].kind === '.'
		);
}

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function parentKind(token: SourceToken): string {
	return token.ancestors[token.ancestors.length - 1]?.kind ?? '';
}

/** The forms of a number in the AST: its value, with a minus, and its digits without the separators. */
function numberForms(text: string): string[] {
	const digits = text.replaceAll('_', '');
	const forms = [digits, `-${digits}`];
	if (/^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)$/.test(digits)) {
		forms.push(BigInt(digits).toString(), (-BigInt(digits)).toString());
	}
	const value = Number(digits);
	if (!Number.isNaN(value)) forms.push(String(value), String(-value));
	return forms;
}

const operatorNames: Readonly<Record<string, string>> = {
	NOT_EQUALS: '<>',
	LESS_OR_EQUALS: '<=',
	GREATER_OR_EQUALS: '>=',
	MOD: '%',
	CONCAT: '||',
	PIPE: '|',
	TILDE: '~',
	REGEXP: '~',
	TILDE_ASTERISK: '~*',
	NOT_TILDE: '!~',
	NOT_TILDE_ASTERISK: '!~*',
};

const normalizations: readonly Normalization[] = [
	{
		name: 'name or string without quotes',
		reason: 'A name in backquotes or double quotes and a string lose their quotes, and their escapes apply.',
		applies: (token) => token.token.kind === 'QUOTED_IDENT' || token.token.kind === 'STRING',
		alternatives: (token) => (/^[xXbB]'/.test(token.text) ? [] : [unquote(token.text)]),
	},
	{
		name: 'heredoc',
		reason: 'A heredoc is its text without the tags.',
		applies: (token) => token.token.kind === 'HEREDOC',
		alternatives: (token) => {
			const tagEnd = token.text.indexOf('$', 1);
			return [token.text.slice(tagEnd + 1, token.text.length - tagEnd - 1)];
		},
	},
	{
		name: 'number',
		reason: 'A number is its value, a minus before it folds into it, and `_` between the digits adds nothing.',
		applies: (token) => token.token.kind === 'NUMBER',
		alternatives: (token) => {
			// After a minus the negative forms come first, so that a folded number does not take the value of another node.
			const forms = numberForms(token.text);
			const negative = forms.filter((form) => form.startsWith('-'));
			const positive = forms.filter((form) => !form.startsWith('-'));
			return token.previousKind === '-' ? [...negative, ...positive] : [...positive, ...negative];
		},
	},
	{
		name: 'folded minus',
		reason: 'A minus before a number folds into the number.',
		applies: (token, source) => {
			if (token.token.kind !== '-') return false;
			const parent = token.ancestors[token.ancestors.length - 1];
			const next = parent.children[parent.children.indexOf(token.token) + 1];
			if (next === undefined) return false;
			let current = next;
			while (current.type === 'node' && current.children.length === 1) current = current.children[0];
			if (current.type === 'token') {
				return current.kind === 'NUMBER' || /^(inf|infinity|nan)$/i.test(source.slice(current.start, current.end));
			}
			return current.kind === 'operand' && current.children[1]?.type === 'token'
				&& current.children[1].kind === 'DOUBLE_COLON' && source.length > 0;
		},
		alternatives: () => [],
	},
	{
		name: 'interval unit',
		reason:
			'The unit of an interval is its kind, as parseIntervalKind reads the words: `days`, `dd` and `sql_tsi_day` are `day`.',
		applies: (token) =>
			(hasAncestor(token, 'interval_expression') || isDateFunctionArgument(token)) && parentKind(token) === 'name'
			&& intervalUnitOf(token.text) !== null,
		alternatives: (token) => [intervalUnitOf(token.text) as string],
	},
	{
		name: 'query parameter as a name',
		reason:
			'A query parameter in the place of a name is its text without spaces, because the server puts the name there.',
		applies: (token) => hasAncestor(token, 'query_parameter') && isInNamePlace(token),
		alternatives: (token, source) => {
			const parameter = token.ancestors.find((node) => node.kind === 'query_parameter') as CstNode;
			if (token.token.start !== parameter.children[1].start) return [];
			return [source.slice(parameter.start, parameter.end).replace(/\s+/g, '')];
		},
	},
	{
		name: 'quantifier of an array',
		reason: 'SOME and ALL of an array after a comparison or a match are the quantifier of the node arrayComparison.',
		applies: (token) =>
			parentKind(token) === 'name' && token.ancestors[token.ancestors.length - 2]?.kind === 'function_head'
			&& /^(some|all)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'infinity',
		reason: 'The words inf, infinity and nan are numbers, and a minus before them folds into them.',
		applies: (token) => parentKind(token) === 'name' && /^(inf|infinity|nan)$/i.test(token.text),
		alternatives: (token) => [token.text.toLowerCase(), `-${token.text.toLowerCase()}`],
	},
	{
		name: 'LIMIT BY ALL',
		reason: 'ALL after LIMIT n BY is the field isByAll.',
		applies: (token) =>
			hasAncestor(token, 'limit_section') && /^all$/i.test(token.text) && parentKind(token) === 'name',
		alternatives: () => [],
	},
	{
		name: 'equals',
		reason: '`==` is `=`.',
		applies: (token) => token.token.kind === '=' && token.text === '==',
		alternatives: () => ['='],
	},
	{
		name: 'type of several words',
		reason: 'A type name of several words is one name with one space between the words.',
		applies: (token) =>
			(parentKind(token) === 'name' && token.ancestors[token.ancestors.length - 2]?.kind === 'data_type')
			|| hasAncestor(token, 'type_name_suffix')
			|| (['CHAR', 'CHARACTER'].includes(token.token.kind) && parentKind(token) === 'data_type'),
		alternatives: (token, source) => {
			const type = [...token.ancestors].reverse().find((node) => node.kind === 'data_type') as CstNode;
			const words = tokensBelow(type).filter((item) =>
				!insideArguments(type, item) && item.kind !== '(' && item.kind !== ')'
			);
			if (words.length <= 1) return [token.text];
			return token.token.start === words[0].start
				? [words.map((item) => source.slice(item.start, item.end)).join(' ')]
				: [];
		},
	},
	{
		name: 'name with dots',
		reason:
			'The name of a column of a Nested column, a path of JSON and a lambda parameter keep their parts with dots, as one name.',
		applies: (token) =>
			(parentKind(token) === 'name'
				&& (token.ancestors[token.ancestors.length - 2]?.kind === 'column_name'
					|| token.ancestors[token.ancestors.length - 2]?.kind === 'dotted_path')) || isLambdaParameterPart(token),
		alternatives: (token, source) => {
			const path = [...token.ancestors].reverse().find((node) =>
				node.kind === 'column_name' || node.kind === 'dotted_path'
				|| (node.kind === 'operand' && node.children[1]?.type === 'token' && node.children[1].kind === '.')
			);
			if (path === undefined) return [token.text];
			let outer = path;
			for (const node of [...token.ancestors].reverse()) {
				if (node.kind === path.kind && node.start === path.start) outer = node;
			}
			const names = tokensBelow(outer).filter((item) => item.kind !== '.');
			return token.token.start === names[0].start
				? [names.map((item) => source.slice(item.start, item.end).replace(/^[`"]|[`"]$/g, '')).join('.')]
				: [];
		},
	},
	{
		name: 'words of a dictionary clause',
		reason: 'MIN and MAX of LIFETIME and RANGE are the fields of the node.',
		applies: (token) => hasAncestor(token, 'dictionary_clause') && /^(min|max)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'settings of EXPLAIN in brackets',
		reason:
			'The parser of ClickHouse reads `(EXPLAIN settings query)` as viewExplain, with the settings as the text of its second argument.',
		applies: (token) =>
			hasAncestor(token, 'setting_list')
			&& token.ancestors.some((node, index) =>
				node.kind === 'explain_statement' && token.ancestors[index - 1]?.kind === 'select_with_parens'
			),
		alternatives: () => [],
	},
	{
		name: 'words of a statement of words',
		reason:
			'A bare word of SHOW, SYSTEM, BACKUP, access management and the named objects is a word of a form, a command or a clause, which the node holds in upper case with its other words.',
		applies: (token) =>
			hasAncestor(token, 'word_item') && token.token.kind !== 'QUOTED_IDENT'
			&& /^[A-Za-z_][A-Za-z0-9_]*$/.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'prefix plus',
		reason: '`+x` is `x`.',
		applies: (token) =>
			token.token.kind === '+' && token.ancestors[token.ancestors.length - 1].children[0] === token.token
			&& token.ancestors[token.ancestors.length - 1].children.length === 2,
		alternatives: () => [],
	},
	{
		name: 'one name per operator',
		reason: '`!=` is `<>`, MOD is `%`, REGEXP is `~`, and the other operators keep their symbol.',
		applies: (token) => operatorNames[token.token.kind] !== undefined,
		alternatives: (token) => [operatorNames[token.token.kind]],
	},
];

/** The keyword tokens that add nothing to the AST, by the rule that holds them, with the reason. */
const keywordsWithoutEffect: KeywordsWithoutEffect = {
	alias: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	sort_direction: { keywords: ['ASC', 'ASCENDING'], reason: 'ASC and ASCENDING are the default order.' },
	function_arguments: { keywords: ['ALL'], reason: 'ALL before the arguments of a call adds nothing.' },
	join_word: {
		keywords: ['OUTER', 'INNER', 'LEFT'],
		reason: 'JOIN is INNER JOIN, SEMI and ANTI without a kind are LEFT, and OUTER adds nothing.',
	},
	select_modifier: { keywords: ['ALL'], reason: 'SELECT ALL is SELECT.' },
	insert_statement: { keywords: ['TABLE'], reason: 'INSERT INTO TABLE is INSERT INTO.' },
	array_join_clause: { keywords: ['INNER'], reason: 'ARRAY JOIN is INNER ARRAY JOIN.' },
	access_object: { keywords: ['ROW'], reason: 'POLICY is ROW POLICY.' },
	rename_statement: { keywords: ['TABLE'], reason: 'RENAME without a kind renames tables.' },
	describe_statement: { keywords: ['TABLE'], reason: 'DESCRIBE TABLE is DESCRIBE.' },
	exists_statement: { keywords: ['TABLE'], reason: 'EXISTS without a kind asks for a table.' },
	special_function: {
		keywords: ['BOTH', 'AS'],
		reason: 'TRIM without a side trims both sides, and an alias of CAST without AS is the alias with AS.',
	},
	drop_statement: {
		keywords: ['TABLE', 'ALL'],
		reason: 'TRUNCATE TABLE is TRUNCATE, and TRUNCATE ALL TABLES is TRUNCATE TABLES.',
	},
	explain_kind: { keywords: ['PLAN'], reason: 'EXPLAIN without a kind is EXPLAIN PLAN.' },
	limit_clause: { keywords: ['ROW', 'ROWS'], reason: 'ROW and ROWS after OFFSET add nothing.' },
	transaction_statement: { keywords: ['TRANSACTION'], reason: 'BEGIN TRANSACTION is BEGIN.' },
	create_source: {
		keywords: ['EMPTY'],
		reason: 'AS of a table copies the structure without the rows, so EMPTY adds nothing there.',
	},
	format_clause: { keywords: ['FORMAT'], reason: 'VALUES is the format Values.' },
	operand: { keywords: ['ARRAY'], reason: 'ARRAY[1, 2] is the array [1, 2].' },
	select_core: {
		keywords: ['SELECT'],
		reason: 'With the setting implicit_select, a query without SELECT is a SELECT.',
	},
	element: {
		keywords: ['AS'],
		reason:
			'In the arguments of SUBSTRING and the other calls with keywords, an alias without AS is the alias with AS.',
	},
};

/** The rule of the table for a rule or for a helper rule of it, such as `function_arguments_optional_choice`. */
function tableRuleOf(kind: string): string {
	const rule = Object.keys(keywordsWithoutEffect)
		.filter((name) => kind === name || kind.startsWith(`${name}_`))
		.sort((left, right) => right.length - left.length)[0];
	return rule ?? kind;
}

/** The texts of a corpus file and its answers, each with the parse settings of its file. */
export function corpusTexts(corpusPath: string, answersPath: string): KitText<ClickhouseOptions>[] {
	const answers = readJson<Answer[]>(answersPath);
	return readJson<Entry[]>(corpusPath).map((entry, index) => ({
		sql: entry.sql,
		options: optionsOf(entry.settings),
		isAccepted: answers[index].accepted,
	}));
}

/**
 * The CST of each statement with the kind and the text of each token, and the keywords in lower case. Two texts with
 * the same tree are the same statements for the parser. The format checks compare it before and after the format.
 */
export function treeOf(sql: string, options: ClickhouseOptions): string {
	const result = parse(sql, options);
	const keywords = new Set(
		highlightTokens(highlightRules, result).flatMap((
			token,
		) => (token.class === 'keyword' || token.class === 'boolean' || token.class === 'null' ? [token.start] : [])),
	);
	const parts: string[] = [];
	const pending: (CstElement | ')')[] = result.statements.map((statement) => statement.cst).reverse();
	while (pending.length > 0) {
		const element = pending.pop() as CstElement | ')';
		if (element === ')') {
			parts.push(')');
		} else if (element.type === 'token') {
			const text = sql.slice(element.start, element.end);
			parts.push(`${element.kind}:${keywords.has(element.start) ? text.toLowerCase() : text}`);
		} else {
			parts.push(`${element.kind}(`);
			pending.push(')', ...[...element.children].reverse());
		}
	}
	return parts.join(' ');
}

const directory = join(import.meta.dirname, 'conformance');

/**
 * The judge of the format check: the words of access management and SHOW that the AST keeps as written, such as `ANY` of
 * `HOST ANY`, `NONE` of `GRANT NONE` and the ABI of a WASM function, are keywords that the server reads without case.
 */
export const isSameClickhouseAst = isSameAstApartFromCase((kind, key, value) =>
	['columnReference.name', 'accessName.name', 'createWasmFunction.abi', 'show.target'].includes(`${kind}.${key}`)
	&& keywordTokens.has(value.toUpperCase())
);

let texts: KitText<ClickhouseOptions>[] | undefined;

/** The statements of the stored corpus and of extra.json, with their parse settings and the answers of the judge. */
function corpus(): KitText<ClickhouseOptions>[] {
	texts ??= [
		...corpusTexts(join(directory, 'corpus.json'), join(directory, 'corpus-oracle.json')),
		...corpusTexts(join(directory, 'extra.json'), join(directory, 'extra-oracle.json')),
	];
	return texts;
}

export const kit: DialectKit<ClickhouseOptions> = {
	name: 'clickhouse',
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
		hasBuilder: (kind) => clickhouseAstBuilder.hasBuilder(kind),
		isValueToken,
		tokenValue: (source, token) => {
			const text = source.slice(token.start, token.end);
			// A number has no value of its own: the row of numbers gives its forms, the negative ones after a folded minus.
			if (token.kind === 'NUMBER') return `number ${text}`;
			return token.kind === 'QUOTED_IDENT' ? unquote(text) : text;
		},
		operatorKinds,
		normalizations,
		keywordsWithoutEffect,
		// The statements of words read their words again, and the audit of their kinds checks the statements that they hold.
		keywordRule: (
			ancestors,
		) => (ancestors.some((node) => node.kind === 'word_item')
			? null
			: tableRuleOf(ancestors[ancestors.length - 1].kind)),
		isStartProduction: (production) => clickhouseAstBuilder.hasBuilder(tables.symbolNames[tables.r1[production]]),
		isListedProduction: (production) => !isWordRule(tables.r1[production]),
	},
	sharedNodeDifferences: {
		'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)':
			'A comma in FROM is a join of the chain in ClickHouse, a join of the kind comma, so FROM has one item.',
		'insert into t(a,b) values(1,2) on conflict(a) do update set b=excluded.b returning *':
			'The text after VALUES is the inline data of the INSERT, which the input format reads, and these rows are no list of rows.',
		'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)':
			'ClickHouse folds a minus only into the number right after it, so `- -1` is the negation of -1, and `+b` is `b`.',
		'select a from t union all select b from u except select c from v order by 1':
			'ORDER BY after the last query of a set operation belongs to that query, as ClickHouse reads it.',
	},
	formatDifferences: {
		'insert into t(a,b) values(1,2) on conflict(a) do update set b=excluded.b returning *':
			'The rows after VALUES are inline data, so the format keeps their text.',
		'insert into t(a,b) values(1,2),(3,4)': 'The rows after VALUES are inline data, so the format keeps their text.',
	},
};
