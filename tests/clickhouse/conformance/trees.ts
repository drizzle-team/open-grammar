// Compares the AST of ClickHouse with the tree that the judge gives (parseQueryToJSON), by a mapping from our nodes to
// the node types of the judge and their main fields. Both trees print into one notation:
//
// - the statement as the type of the judge, such as `SelectWithUnionQuery` or `CreateQuery`;
// - each SELECT as its clauses, with each expression as the function that ClickHouse makes of it: `a + b` is
//   `plus(a, b)`, `a BETWEEN b AND c` is `and(greaterOrEquals(a, b), lessOrEquals(a, c))`, and `x::T` is `CAST(x, 'T')`.
//
// The AST keeps the operator and the construct, and this mapping makes the functions of the judge from them. Both sides
// make one call of a chain of AND, OR and `||`, print a literal argument of CAST as its text, because the judge turns a
// literal before `::` into a string, and print the name of a function that compares without its case in lower case. A
// tuple of literals without arrays and an array of literals without tuples print as literals, as the judge folds them. A
// query parameter in a name is the empty part, as the judge gives it.
//
// Usage: node tests/clickhouse/conformance/trees.ts
// Asks the judge for each statement of corpus.json and extra.json that it accepts, and writes the printed tree of the
// judge into trees.json. tests/clickhouse/conformance/trees.test.ts compares the AST with it.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { intervalUnitOf } from '../../../dialects/clickhouse/src/ast/build/expressions.ts';
import { caseInsensitiveFunctions } from '../../../dialects/clickhouse/src/completion/data.ts';
import type {
	Expression,
	FromItem,
	FunctionArgument,
	Select,
	SortItem,
	Statement,
	TypeArgument,
	TypeName,
} from '../../../dialects/clickhouse/src/index.ts';
import { type Answer, type Entry, readJson } from './compare.ts';
import { type Tree, withJudge } from './oracle.ts';

type JsonNode = Readonly<Record<string, unknown>> & { readonly type?: string };

/** The printed tree of a statement: its type and its SELECT parts in the order of the tree. */
export interface TreeFacts {
	readonly type: string;
	readonly selects: readonly string[];
}

const plainName = /^[A-Za-z_][A-Za-z0-9_]*$/;

function quoteName(part: string): string {
	const name = /^\{.*\}$/.test(part) ? '' : part;
	return plainName.test(name) ? name : `\`${name}\``;
}

const insensitiveNames: ReadonlySet<string> = new Set(caseInsensitiveFunctions.map((name) => name.toLowerCase()));
/** The other names of dateDiff, which the judge gives as dateDiff. */
const dateDiffNames: ReadonlySet<string> = new Set(['datediff', 'date_diff', 'timestampdiff', 'timestamp_diff']);

/** The name of a function in the notation: in lower case when it compares without its case. */
function functionName(name: string): string {
	const lower = name.toLowerCase();
	if (dateDiffNames.has(lower)) return 'datediff';
	return insensitiveNames.has(lower) ? lower : name;
}

const stringEscapes: Readonly<Record<string, string>> = {
	'\\': '\\\\',
	"'": "\\'",
	'\b': '\\b',
	'\f': '\\f',
	'\n': '\\n',
	'\r': '\\r',
	'\t': '\\t',
	'\0': '\\0',
};

/** A string in quotes with the escapes that the judge writes when it formats a type. */
function quoteString(value: string): string {
	return `'${value.replace(/[\\'\b\f\n\r\t\0]/g, (char) => stringEscapes[char])}'`;
}

/** The argument of CAST without white space, because the judge gives a constant before `::` as its text. */
function compactOperand(text: string): string {
	return text.startsWith("'") ? text.replace(/\s+/g, '') : text;
}

function withAlias(text: string, alias: unknown): string {
	return typeof alias === 'string' ? `(${text} AS ${alias})` : text;
}

/** The functions of a chain, which both sides print as one call. */
const chainFunctions: ReadonlySet<string> = new Set(['and', 'or', 'concat']);

function call(name: string, args: readonly string[], parameters?: readonly string[]): string {
	return `${functionName(name)}${parameters === undefined ? '' : `(${parameters.join(', ')})`}(${args.join(', ')})`;
}

/** One call of a chain: the arguments of a nested call of the same function are its arguments. */
function chainCall(name: string, args: readonly string[]): string {
	const flat = args.flatMap((
		arg,
	) => (arg.startsWith(`${name}(`) && arg.endsWith(')') && isOneCall(arg)
		? splitArguments(arg.slice(name.length + 1, -1))
		: [arg])
	);
	return call(name, flat);
}

/** True when the text is one call, such as `f(a, b)`, and not `f(a) + g(b)`. */
function isOneCall(text: string): boolean {
	let depth = 0;
	let quote: string | null = null;
	for (let index = text.indexOf('('); index < text.length; index++) {
		const char = text[index];
		if (quote !== null) {
			if (char === '\\') index++;
			else if (char === quote) quote = null;
			continue;
		}
		if (char === "'" || char === '`') quote = char;
		else if (char === '(') depth++;
		else if (char === ')' && --depth === 0) return index === text.length - 1;
	}
	return false;
}

/** The arguments of a list text at the top level of brackets and quotes. */
function splitArguments(text: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quote: string | null = null;
	let start = 0;
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		if (quote !== null) {
			if (char === '\\') index++;
			else if (char === quote) quote = null;
			continue;
		}
		if (char === "'" || char === '`') quote = char;
		else if (char === '(' || char === '[') depth++;
		else if (char === ')' || char === ']') depth--;
		else if (char === ',' && depth === 0) {
			parts.push(text.slice(start, index).trim());
			start = index + 1;
		}
	}
	parts.push(text.slice(start).trim());
	return parts;
}

// ---- The tree of the judge ----

function judgeValue(value: { field_type: string; value: unknown }): string {
	switch (value.field_type) {
		case 'String':
			return quoteString(String(value.value));
		case 'Null':
			return 'NULL';
		case 'Array':
			return `[${(value.value as { field_type: string; value: unknown }[]).map(judgeValue).join(', ')}]`;
		case 'Tuple':
			return `(${(value.value as { field_type: string; value: unknown }[]).map(judgeValue).join(', ')})`;
		case 'Bool':
			return String(value.value);
		default:
			return String(Number(value.value));
	}
}

/** A number as the judge prints it: the JSON of the judge gives inf and nan as text, which prints as NaN. */
function numberText(value: string): string {
	return String(Number(value));
}

function judgeChildren(list: unknown): JsonNode[] {
	return (((list as JsonNode | undefined)?.children as JsonNode[] | undefined) ?? []).filter((child) => child !== null);
}

function judgeExpression(node: JsonNode): string {
	return withAlias(judgeExpressionText(node), node.alias);
}

function judgeExpressionText(node: JsonNode): string {
	switch (node.type) {
		case 'Identifier':
			return ((node.name_parts as string[] | undefined) ?? [String(node.name)]).map(quoteName).join('.');
		case 'Literal':
			return judgeValue(node.value as { field_type: string; value: unknown });
		case 'Function': {
			const name = functionName(String(node.name));
			let args = judgeChildren(node.arguments).map((
				argument,
			) => (argument.type === 'SelectWithUnionQuery' || argument.type === 'SetQuery'
				? `<${argument.type}>`
				: judgeExpression(argument))
			);
			if (name === 'cast' && args.length === 2) {
				args = [compactOperand(castOperand(judgeChildren(node.arguments)[0], args[0])), args[1]];
			}
			const parameters = node.parameters === undefined
				? undefined
				: judgeChildren(node.parameters).map(judgeExpression);
			let text = chainFunctions.has(name) && parameters === undefined
				? chainCall(name, args)
				: call(name, args, parameters);
			if (typeof node.nulls_action === 'string') text += ` ${node.nulls_action}`;
			if (node.is_window_function === true) {
				text += typeof node.window_name === 'string'
					? ` OVER ${node.window_name}`
					: ' OVER (window)';
			}
			return text;
		}
		case 'Asterisk':
			return `*${judgeTransformers(node.transformers)}`;
		case 'QualifiedAsterisk':
			return `${judgeExpression(node.qualifier as JsonNode)}.*${judgeTransformers(node.transformers)}`;
		case 'Subquery':
			return '(subquery)';
		case 'QueryParameter':
			return `{${String(node.name)}:${String(node.param_type)}}`;
		default:
			return `<${String(node.type)}>`;
	}
}

/** A literal argument of CAST is its text, because the judge turns a literal before `::` into a string. */
function castOperand(node: JsonNode, printed: string): string {
	if (node.type !== 'Literal' || typeof node.alias === 'string') return printed;
	const value = node.value as { field_type: string; value: unknown };
	if (value.field_type === 'String') return printed;
	return quoteString(judgeValue(value));
}

function judgeTransformers(list: unknown): string {
	return judgeChildren(list)
		.map((transformer) => ` <${String(transformer.type)}>`)
		.join('');
}

const directions: Readonly<Record<string, string>> = { '1': '', '-1': ' DESC' };

function judgeSelect(node: JsonNode): string {
	const parts: string[] = [];
	const list = (field: string) => judgeChildren(node[field]).map(judgeExpression).join(', ');
	const one = (field: string) => (node[field] === undefined ? null : judgeExpression(node[field] as JsonNode));
	if (node.with !== undefined) {
		const items = judgeChildren(node.with).map((
			item,
		) => (item.type === 'WithElement' ? `${String(item.name)} AS (subquery)` : judgeExpression(item)));
		parts.push(`WITH ${items.join(', ')}`);
	}
	parts.push(`SELECT ${list('select')}`);
	if (node.tables !== undefined) parts.push(`FROM ${judgeChildren(node.tables).map(judgeTableElement).join(' ')}`);
	for (const [field, word] of [['prewhere', 'PREWHERE'], ['where', 'WHERE']] as const) {
		if (one(field) !== null) parts.push(`${word} ${one(field)}`);
	}
	if (node.group_by_all === true) parts.push('GROUP BY ALL');
	if (node.group_by !== undefined) {
		parts.push(
			`GROUP BY ${
				judgeChildren(node.group_by).map((
					item,
				) => (item.type === 'ExpressionList' ? '<ExpressionList>' : judgeExpression(item))).join(', ')
			}`,
		);
	}
	if (node.group_by_with_totals === true) parts.push('WITH TOTALS');
	if (one('having') !== null) parts.push(`HAVING ${one('having')}`);
	if (one('qualify') !== null) parts.push(`QUALIFY ${one('qualify')}`);
	if (node.order_by !== undefined) {
		const items = judgeChildren(node.order_by).map((item) =>
			`${judgeExpression((item.expression ?? judgeChildren(item)[0]) as JsonNode)}${
				directions[String(item.direction)] ?? ''
			}`
		);
		parts.push(`ORDER BY ${items.join(', ')}`);
	}
	if (node.limit_by !== undefined || node.limit_by_all === true) {
		parts.push(`LIMIT ${one('limit_by_length')} BY ${node.limit_by_all === true ? 'ALL' : list('limit_by')}`);
	}
	if (one('limit_length') !== null) parts.push(`LIMIT ${one('limit_length')}`);
	if (one('limit_offset') !== null) parts.push(`OFFSET ${one('limit_offset')}`);
	return parts.join(' ');
}

function judgeTableElement(element: JsonNode): string {
	const parts: string[] = [];
	const join = element.table_join as JsonNode | undefined;
	if (join !== undefined) {
		const words = [join.locality, join.strictness, join.kind].filter((word): word is string =>
			typeof word === 'string' && word !== 'UNSPECIFIED'
		).map((word) => word.toUpperCase());
		parts.push(`${words.join(' ')} JOIN`.trim());
	}
	const arrayJoin = element.array_join as JsonNode | undefined;
	if (arrayJoin !== undefined) {
		parts.push(
			`${String(arrayJoin.kind).toUpperCase()} ARRAY JOIN ${
				judgeChildren(arrayJoin.expression_list).map(judgeExpression).join(', ')
			}`,
		);
	}
	const table = element.table_expression as JsonNode | undefined;
	if (table !== undefined) {
		const name = table.database_and_table_name as JsonNode | undefined;
		const source = name !== undefined
			? withAlias(
				((name.name_parts as string[] | undefined) ?? [String(name.name)]).map(quoteName).join('.'),
				name.alias,
			)
			: table.table_function !== undefined
			? judgeExpression(table.table_function as JsonNode)
			: withAlias('(subquery)', (table.subquery as JsonNode | undefined)?.alias);
		parts.push(source);
		if (table.final === true) parts.push('FINAL');
	}
	if (join !== undefined) {
		if (join.on_expression !== undefined) parts.push(`ON ${judgeExpression(join.on_expression as JsonNode)}`);
		if (join.using_expression_list !== undefined) {
			parts.push(`USING (${judgeChildren(join.using_expression_list).map(judgeExpression).join(', ')})`);
		}
	}
	return `[${parts.join(' ')}]`;
}

/** The printed tree of the judge. */
export function judgeFacts(tree: Tree): TreeFacts {
	const selects: string[] = [];
	const pending: unknown[] = [tree];
	while (pending.length > 0) {
		const value = pending.shift();
		if (Array.isArray(value)) {
			pending.unshift(...value);
			continue;
		}
		if (value === null || typeof value !== 'object') continue;
		const node = value as JsonNode;
		if (node.type === 'SelectQuery') selects.push(judgeSelect(node));
		pending.unshift(...Object.values(node));
	}
	return { type: String(tree.type), selects };
}

// ---- The AST ----

const binaryFunctions: Readonly<Record<string, string>> = {
	'+': 'plus',
	'-': 'minus',
	'*': 'multiply',
	'/': 'divide',
	'%': 'modulo',
	DIV: 'intDiv',
	'||': 'concat',
	'|': '__compose',
	'=': 'equals',
	'<>': 'notEquals',
	'<': 'less',
	'>': 'greater',
	'<=': 'lessOrEquals',
	'>=': 'greaterOrEquals',
	'~': 'match',
	'~*': 'matchCaseInsensitive',
	'!~': 'notMatch',
	'!~*': 'notMatchCaseInsensitive',
};

const extractFunctions: Readonly<Record<string, string>> = {
	year: 'toYear',
	quarter: 'toQuarter',
	month: 'toMonth',
	week: 'toISOWeek',
	day: 'toDayOfMonth',
	hour: 'toHour',
	minute: 'toMinute',
	second: 'toSecond',
};

/** A literal of the AST, printed as the judge prints its value, or null for no literal. */
function literalOf(expression: Expression): string | null {
	switch (expression.kind) {
		case 'integerLiteral':
			return String(expression.value);
		case 'numericLiteral':
			return numberText(expression.value);
		case 'stringLiteral':
			return quoteString(expression.value);
		case 'nullLiteral':
			return 'NULL';
		case 'booleanLiteral':
			return String(expression.value);
		case 'row': {
			const items = expression.items.map(literalOf);
			return items.length > 1 && items.every((item) => item !== null && !item.startsWith('['))
				? `(${items.join(', ')})`
				: null;
		}
		case 'arrayLiteral': {
			const items = expression.elements.map(literalOf);
			return items.every((item) => item !== null && !item.startsWith('(')) ? `[${items.join(', ')}]` : null;
		}
	}
	return null;
}

/** A type as the judge formats it: a name of several words in upper case, and one space after each comma. */
function typeText(type: TypeName): string {
	const name = type.name.includes(' ') ? type.name.toUpperCase() : type.name;
	if (type.arguments.length === 0) return name;
	return `${name}(${type.arguments.map(typeArgumentText).join(', ')})`;
}

function typeArgumentText(argument: TypeArgument): string {
	switch (argument.kind) {
		case 'typeName':
			return typeText(argument);
		case 'enumElement':
			return `${quoteString(argument.name)} = ${argument.value}`;
		case 'namedTypeElement':
			return `${argument.isShared ? 'SHARED ' : ''}${argument.name} ${typeText(argument.type)}`;
		case 'typeParameter':
			return `${argument.name} = ${expressionText(argument.value)}`;
		case 'typePathSkip':
			return argument.pattern === null ? `SKIP ${argument.path}` : `SKIP REGEXP ${quoteString(argument.pattern)}`;
	}
	return expressionText(argument);
}

/** The source text of the statement, for the text of a literal before `::`, which the judge keeps. */
let source = '';

function sourceOf(node: { readonly start: number; readonly end: number }): string {
	return source.slice(node.start, node.end);
}

function argumentText(argument: FunctionArgument): string {
	if (argument.kind === 'settingsArgument') return '<SetQuery>';
	// A query that a table function takes without brackets, such as `view(SELECT 1)`.
	if (argument.kind === 'scalarSubquery' && argument.start === argument.query.start) return '<SelectWithUnionQuery>';
	return expressionText(argument);
}

/** True for a subcolumn of JSON, also with names after it, which the judge reads as one name. */
function isPath(expression: Expression): boolean {
	if (expression.kind === 'subcolumn') return true;
	return expression.kind === 'tupleElement' && expression.name !== null && isPath(expression.expression);
}

/** True for a literal, or a tuple or an array of them, which the judge reads as one value before `::`. */
function isConstant(expression: Expression): boolean {
	if (expression.kind === 'row') return expression.items.every(isConstant);
	if (expression.kind === 'arrayLiteral') return expression.elements.every(isConstant);
	return ['integerLiteral', 'numericLiteral', 'stringLiteral', 'nullLiteral', 'booleanLiteral'].includes(
		expression.kind,
	);
}

/**
 * A constant argument of CAST as its text, which the judge gives for a constant before `::`, without the spaces, because
 * `CAST(x AS T)` keeps the value, which prints with other spaces.
 */
function castOperandText(expression: Expression, isOperator: boolean): string {
	if (expression.kind === 'stringLiteral') return expressionText(expression);
	if (!isOperator) {
		// CAST(x AS T) and CAST(x, 'T') keep a literal, which the mapping prints as its text, as the judge side does.
		const literal = literalOf(expression);
		return literal === null ? expressionText(expression) : quoteString(literal);
	}
	if (!isConstant(expression)) return expressionText(expression);
	if (expression.kind === 'row' || expression.kind === 'arrayLiteral') return quoteString(sourceOf(expression));
	if (
		expression.kind === 'nullLiteral' || expression.kind === 'booleanLiteral'
		|| Number.isNaN(Number(sourceOf(expression)))
	) return quoteString(expressionText(expression));
	return quoteString(sourceOf(expression));
}

/** An expression of the AST as the function that ClickHouse makes of it. */
export function expressionText(expression: Expression): string {
	const literal = literalOf(expression);
	if (literal !== null) return literal;
	const text = (item: Expression) => expressionText(item);
	switch (expression.kind) {
		case 'columnReference':
			return expression.name.map(quoteName).join('.');
		case 'typedLiteral':
			return call(expression.type === 'date' ? 'toDate' : 'toDateTime', [quoteString(expression.value)]);
		case 'binaryExpression': {
			const name = binaryFunctions[expression.operator[0]] ?? expression.operator[0];
			const args = [text(expression.left), text(expression.right)];
			return chainFunctions.has(name) ? chainCall(name, args) : call(name, args);
		}
		case 'unaryExpression':
			return call('negate', [text(expression.operand)]);
		case 'and':
		case 'or':
			return chainCall(expression.kind, expression.operands.map(text));
		case 'not':
			return call('not', [text(expression.operand)]);
		case 'nullTest':
			return call(expression.isNegated ? 'isNotNull' : 'isNull', [text(expression.expression)]);
		case 'booleanTest':
			return call(expression.isNegated ? 'isDistinctFrom' : 'isNotDistinctFrom', [
				text(expression.expression),
				String(expression.value),
			]);
		case 'distinctFrom':
			return call(expression.isNegated ? 'isNotDistinctFrom' : 'isDistinctFrom', [
				text(expression.left),
				text(expression.right),
			]);
		case 'like': {
			const name = `${expression.isNegated ? 'not' : ''}${
				expression.isCaseInsensitive
					? (expression.isNegated ? 'ILike' : 'ilike')
					: expression.isNegated
					? 'Like'
					: 'like'
			}`;
			return call(name, [
				text(expression.expression),
				text(expression.pattern),
				...(expression.escape === null ? [] : [text(expression.escape)]),
			]);
		}
		case 'similarTo':
			return call(expression.isNegated ? 'notSimilarTo' : 'similarTo', [
				text(expression.expression),
				text(expression.pattern),
			]);
		case 'between': {
			const [value, lower, upper] = [text(expression.expression), text(expression.lower), text(expression.upper)];
			return expression.isNegated
				? call('or', [call('less', [value, lower]), call('greater', [value, upper])])
				: call('and', [call('greaterOrEquals', [value, lower]), call('lessOrEquals', [value, upper])]);
		}
		case 'inList':
		case 'inSubquery':
		case 'inExpression': {
			const name = `${expression.isGlobal ? 'global' : ''}${
				expression.isNegated ? (expression.isGlobal ? 'NotIn' : 'notIn') : expression.isGlobal ? 'In' : 'in'
			}`;
			let set: string;
			if (expression.kind === 'inSubquery') set = '(subquery)';
			else if (expression.kind === 'inExpression') set = text(expression.set);
			else if (expression.values.length === 1) set = text(expression.values[0]);
			else {set = literalOf({ ...expression, kind: 'row', items: expression.values } as Expression)
					?? call('tuple', expression.values.map(text));}
			return call(name, [text(expression.expression), set]);
		}
		case 'subqueryComparison': {
			// `= ANY` is IN, `<> ALL` is NOT IN, and the other comparisons compare with the subquery.
			if (expression.operator === '=' && expression.quantifier === 'any') {
				return call('in', [text(expression.left), '(subquery)']);
			}
			if (expression.operator === '<>' && expression.quantifier === 'all') {
				return call('notIn', [text(expression.left), '(subquery)']);
			}
			return call(binaryFunctions[expression.operator] ?? expression.operator, [text(expression.left), '(subquery)']);
		}
		case 'arrayComparison': {
			// `x = SOME(a)` is has(a, x), `x <> ALL(a)` is not(has(a, x)), and the others are arrayExists and arrayAll of a lambda.
			const array = text(expression.array);
			if (expression.operator === '=' && expression.quantifier === 'any') {
				return call('has', [array, text(expression.left)]);
			}
			if (expression.operator === '<>' && expression.quantifier === 'all') {
				return call('not', [call('has', [array, text(expression.left)])]);
			}
			const name = arrayOperatorFunctions[expression.operator] ?? binaryFunctions[expression.operator]
				?? expression.operator;
			const body = call(name, [
				text(expression.left),
				'_a',
				...(expression.escape === null ? [] : [text(expression.escape)]),
			]);
			return call(expression.quantifier === 'any' ? 'arrayExists' : 'arrayAll', [
				call('lambda', [call('tuple', ['_a']), body]),
				array,
			]);
		}
		case 'exists':
			return call('exists', ['(subquery)']);
		case 'scalarSubquery':
			return '(subquery)';
		case 'row':
			return call('tuple', expression.items.map(text));
		case 'arrayLiteral':
			return call('array', expression.elements.map(text));
		case 'arrayElement':
			return call('arrayElement', [
				text(expression.expression),
				...(expression.index === null ? [] : [text(expression.index)]),
			]);
		case 'tupleElement':
			// The name after a subcolumn continues the name, as the judge reads `json.a.:Int64.b`.
			if (expression.name !== null && isPath(expression.expression)) {
				return `${text(expression.expression)}.${quoteName(expression.name)}`;
			}
			return call('tupleElement', [
				text(expression.expression),
				expression.index === null
					? quoteString(expression.name as string)
					: expression.index < 0
					? call('negate', [String(-expression.index)])
					: String(expression.index),
			]);
		case 'subcolumn':
			return `${text(expression.expression)}.${quoteName(`${expression.operator}\`${expression.name}\``)}`;
		case 'aliasedExpression':
			return `(${text(expression.expression)} AS ${expression.alias})`;
		case 'lambda':
			return call('lambda', [
				call('tuple', expression.parameters.map((parameter) => withAlias(quoteName(parameter.name), parameter.alias))),
				text(expression.body),
			]);
		case 'conditional':
			return call('if', [text(expression.condition), text(expression.result), text(expression.alternative)]);
		case 'cast': {
			// `x::T` holds `::` after its operand, and `CAST(x AS T)` starts with the name of the call.
			const isOperator = !/^(try_)?cast\s*\(/i.test(sourceOf(expression));
			if (expression.isTry) {
				return call('accurateCastOrNull', [
					castOperandText(expression.expression, false),
					quoteString(typeText(expression.type)),
				]);
			}
			return call('CAST', [
				compactOperand(castOperandText(expression.expression, isOperator)),
				quoteString(typeText(expression.type)),
			]);
		}
		case 'atTimeZone':
			return call('toTimeZone', [
				text(expression.expression),
				expression.zone === null ? 'timezone()' : text(expression.zone),
			]);
		case 'interval':
			return intervalText(expression);
		case 'extract':
			return call(extractFunctions[intervalUnitOf(expression.unit) ?? ''] ?? `extract${expression.unit}`, [
				text(expression.expression),
			]);
		case 'trim': {
			const name = expression.side === 'both' ? 'trimBoth' : expression.side === 'leading' ? 'trimLeft' : 'trimRight';
			return call(name, [
				text(expression.expression),
				...(expression.characters === null ? [] : [text(expression.characters)]),
			]);
		}
		case 'case': {
			const parts = expression.whenClauses.flatMap((clause) => [text(clause.condition), text(clause.result)]);
			const otherwise = expression.defaultResult === null ? 'NULL' : text(expression.defaultResult);
			return expression.argument === null
				? call('multiIf', [...parts, otherwise])
				: call('caseWithExpression', [text(expression.argument), ...parts, otherwise]);
		}
		case 'functionCall': {
			let name = expression.name.join('.');
			if (expression.isDistinct) name += 'Distinct';
			let args = expression.hasStar ? ['*'] : expression.arguments.map(argumentText);
			if (expression.filter !== null) {
				// `f(*) FILTER (WHERE c)` is `fIf(c)`.
				name += 'If';
				if (expression.hasStar) args = [];
				args.push(text(expression.filter));
			}
			name = functionName(name);
			if (name === 'cast' && args.length === 2 && expression.parameters === null) {
				args = [compactOperand(castOperandText(expression.arguments[0] as Expression, true)), args[1]];
			}
			const parameters = expression.parameters === null ? undefined : expression.parameters.map(argumentText);
			let result = chainFunctions.has(name) && parameters === undefined
				? chainCall(name, args)
				: call(name, args, parameters);
			if (expression.nullTreatment !== null) {
				result += expression.nullTreatment === 'ignore'
					? ' IGNORE_NULLS'
					: ' RESPECT_NULLS';
			}
			if (expression.over !== null) {
				result += expression.over.kind === 'windowReference'
					? ` OVER ${expression.over.name}`
					: ' OVER (window)';
			}
			return result;
		}
		case 'allColumns':
			// `* LIKE 'pattern'` is COLUMNS of the pattern.
			if (
				expression.qualifier.length === 0 && expression.transformers.length === 1
				&& expression.transformers[0].kind === 'columnsLike'
			) return '<ColumnsRegexpMatcher>';
			return `${expression.qualifier.length === 0 ? '' : `${expression.qualifier.map(quoteName).join('.')}.`}*${
				expression.transformers.map((transformer) => ` <${transformerType[transformer.kind]}>`).join('')
			}`;
		case 'columnsMatcher':
			return `<${expression.qualifier.length === 0 ? '' : 'Qualified'}Columns${
				expression.pattern === null ? 'List' : 'Regexp'
			}Matcher>`;
		case 'queryParameter':
			// A parameter of the type Identifier is a name, which the judge gives as the empty name.
			return expression.type.name === 'Identifier' ? '``' : `{${expression.name}:${typeText(expression.type)}}`;
		case 'systemVariable':
			return `(${call('globalVariable', [quoteString(expression.name)])} AS @@${expression.name})`;
	}
	return `<${expression.kind}>`;
}

function intervalName(unit: string): string {
	return `toInterval${unit[0].toUpperCase()}${unit.slice(1)}`;
}

/** An interval: `INTERVAL n unit` is a call, and `INTERVAL 'n unit m unit'` a tuple of the calls of its parts. */
function intervalText(expression: Extract<Expression, { kind: 'interval' }>): string {
	if (expression.unit !== null && expression.endUnit === null) {
		return call(intervalName(expression.unit), [expressionText(expression.value)]);
	}
	if (expression.unit !== null && expression.endUnit !== null && expression.value.kind === 'stringLiteral') {
		// `INTERVAL '1:30' HOUR TO MINUTE` has a number for each kind from the first to the last.
		const order = ['year', 'month', 'day', 'hour', 'minute', 'second'];
		const kinds = order.slice(order.indexOf(expression.unit), order.indexOf(expression.endUnit) + 1);
		const numbers = expression.value.value.match(/\d+/g) ?? [];
		if (kinds.length === numbers.length) {
			return call(
				'tuple',
				kinds.map((kind, index) => call(intervalName(kind), [String(Number(numbers[index]))])),
			);
		}
	}
	if (expression.unit === null && expression.value.kind === 'stringLiteral') {
		const pairs = [...expression.value.value.matchAll(/(-?\d+)\s+([A-Za-z_]+)/g)].map((match) =>
			call(intervalName(intervalUnitOf(match[2]) ?? match[2]), [String(Number(match[1]))])
		);
		return pairs.length === 1 ? pairs[0] : call('tuple', pairs);
	}
	return '<interval>';
}

/** The functions of the matches of `x op ALL(a)`. */
const arrayOperatorFunctions: Readonly<Record<string, string>> = {
	LIKE: 'like',
	'NOT LIKE': 'notLike',
	ILIKE: 'ilike',
	'NOT ILIKE': 'notILike',
	'SIMILAR TO': 'similarTo',
	'NOT SIMILAR TO': 'notSimilarTo',
	'IS DISTINCT FROM': 'isDistinctFrom',
	'IS NOT DISTINCT FROM': 'isNotDistinctFrom',
	'<=>': 'isNotDistinctFrom',
};

const transformerType: Readonly<Record<string, string>> = {
	columnsApply: 'ColumnsApplyTransformer',
	columnsExcept: 'ColumnsExceptTransformer',
	columnsReplace: 'ColumnsReplaceTransformer',
	columnsLike: 'ColumnsLikeTransformer',
};

function sortText(item: SortItem): string {
	return `${expressionText(item.expression)}${item.direction === 'desc' ? ' DESC' : ''}`;
}

/** The tables of FROM in the order of the judge: the first table, then each join and ARRAY JOIN. */
function tableElements(item: FromItem, into: string[]): void {
	const chain: FromItem[] = [];
	let current = item;
	while (current.kind === 'join' || current.kind === 'arrayJoin') {
		chain.unshift(current);
		current = current.left;
	}
	into.push(`[${tableText(current)}]`);
	for (const link of chain) {
		if (link.kind === 'arrayJoin') {
			into.push(
				`[${link.isLeft ? 'LEFT' : 'INNER'} ARRAY JOIN ${
					link.targets.map((target) => withAlias(expressionText(target.expression), target.alias)).join(', ')
				}]`,
			);
			continue;
		}
		if (link.kind !== 'join') continue;
		const words = [link.locality, link.strictness, link.joinType].filter((word) => word !== null).map((word) =>
			word.toUpperCase()
		);
		const parts = [`${words.join(' ')} JOIN`, tableText(link.right)];
		if (link.on !== null) parts.push(`ON ${expressionText(link.on)}`);
		const using = [...link.using.map(quoteName), ...link.usingExpressions.map(expressionText)];
		if (using.length > 0) parts.push(`USING (${using.join(', ')})`);
		into.push(`[${parts.join(' ')}]`);
	}
}

function tableText(item: FromItem): string {
	switch (item.kind) {
		case 'relation':
			return `${withAlias(item.name.map(quoteName).join('.'), item.alias?.name)}${item.isFinal ? ' FINAL' : ''}`;
		case 'functionSource':
			return `${withAlias(expressionText(item.function), item.alias?.name)}${item.isFinal ? ' FINAL' : ''}`;
		case 'subquerySource':
			return `${withAlias('(subquery)', item.alias?.name)}${item.isFinal ? ' FINAL' : ''}`;
	}
	return `<${item.kind}>`;
}

function selectText(select: Select): string {
	const parts: string[] = [];
	const items = [
		...(select.with?.expressions ?? []).map((item) => ({
			start: item.start,
			text: withAlias(expressionText(item.expression), item.alias),
		})),
		...(select.with?.queries ?? []).map((query) => ({ start: query.start, text: `${query.name} AS (subquery)` })),
	].sort((left, right) => left.start - right.start);
	if (select.with !== null) parts.push(`WITH ${items.map((item) => item.text).join(', ')}`);
	parts.push(
		`SELECT ${select.targets.map((target) => withAlias(expressionText(target.expression), target.alias)).join(', ')}`,
	);
	if (select.from.length > 0) {
		const elements: string[] = [];
		for (const item of select.from) tableElements(item, elements);
		parts.push(`FROM ${elements.join(' ')}`);
	}
	if (select.prewhere !== null) parts.push(`PREWHERE ${expressionText(select.prewhere)}`);
	if (select.where !== null) parts.push(`WHERE ${expressionText(select.where)}`);
	if (select.groupBy.length > 0) {
		parts.push(`GROUP BY ${
			select.groupBy.flatMap((item) => (item.kind === 'groupingSets'
				? item.sets.map(() => '<ExpressionList>')
				: item.kind === 'groupingFunction'
				? item.items.map(expressionText)
				: [expressionText(item)])
			).join(', ')
		}`);
	}
	if (select.isGroupByAll) parts.push('GROUP BY ALL');
	if (select.groupByModifiers.includes('totals')) parts.push('WITH TOTALS');
	if (select.having !== null) parts.push(`HAVING ${expressionText(select.having)}`);
	if (select.qualify !== null) parts.push(`QUALIFY ${expressionText(select.qualify)}`);
	if (select.orderBy.length > 0) parts.push(`ORDER BY ${select.orderBy.map(sortText).join(', ')}`);
	if (select.orderByAll !== null) parts.push(`ORDER BY all${select.orderByAll.direction === 'desc' ? ' DESC' : ''}`);
	// TOP n is LIMIT n, and DISTINCT ON (a) is LIMIT 1 BY a, as the judge makes them.
	if (select.distinctOn.length > 0) parts.push(`LIMIT 1 BY ${select.distinctOn.map(expressionText).join(', ')}`);
	if (select.limitBy !== null) {
		parts.push(
			`LIMIT ${expressionText(select.limitBy.limit)} BY ${
				select.limitBy.isByAll ? 'ALL' : select.limitBy.expressions.map(expressionText).join(', ')
			}`,
		);
	}
	if (select.limit !== null) parts.push(`LIMIT ${expressionText(select.limit)}`);
	else if (select.top !== null) parts.push(`LIMIT ${expressionText(select.top.count)}`);
	if (select.offset !== null) parts.push(`OFFSET ${expressionText(select.offset)}`);
	return parts.join(' ');
}

/** The node types of the judge for the statements of the AST. */
const statementTypes: Readonly<Record<string, string>> = {
	select: 'SelectWithUnionQuery',
	setOperation: 'SelectWithUnionQuery',
	insert: 'InsertQuery',
	insertIntoFunction: 'InsertQuery',
	delete: 'DeleteQuery',
	update: 'UpdateQuery',
	alterTable: 'AlterQuery',
	alterDatabase: 'AlterQuery',
	createTable: 'CreateQuery',
	createTableAs: 'CreateQuery',
	createView: 'CreateQuery',
	createDatabase: 'CreateQuery',
	createDictionary: 'CreateQuery',
	createSqlFunction: 'CreateSQLFunctionQuery',
	createWasmFunction: 'CreateWasmFunctionQuery',
	createIndex: 'CreateIndexQuery',
	dropIndex: 'DropIndexQuery',
	drop: 'DropQuery',
	detach: 'DropQuery',
	truncate: 'DropQuery',
	undrop: 'UndropQuery',
	renameObjects: 'RenameQuery',
	exchange: 'RenameQuery',
	explain: 'ExplainQuery',
	explainTransaction: 'ExplainQuery',
	describe: 'DescribeQuery',
	existsObject: 'ExistsQuery',
	checkTable: 'CheckTableQuery',
	optimize: 'OptimizeQuery',
	kill: 'KillQueryQuery',
	show: 'ShowQuery',
	system: 'SystemQuery',
	backup: 'BackupQuery',
	setSettings: 'SetQuery',
	setTimeZone: 'SetQuery',
	use: 'UseQuery',
	beginTransaction: 'TransactionControl',
	commitTransaction: 'TransactionControl',
	rollbackTransaction: 'TransactionControl',
	setTransactionSnapshot: 'TransactionControl',
};

/** The node types of the judge for the forms of SHOW that have a tree. */
const showTypes: Readonly<Record<string, string>> = {
	TABLES: 'ShowTablesQuery',
	DATABASES: 'ShowTablesQuery',
	DICTIONARIES: 'ShowTablesQuery',
	CLUSTERS: 'ShowTablesQuery',
	CLUSTER: 'ShowTablesQuery',
	MERGES: 'ShowTablesQuery',
	'FILESYSTEM CACHES': 'ShowTablesQuery',
	SETTINGS: 'ShowTablesQuery',
	COLUMNS: 'ShowColumnsQuery',
	INDEXES: 'ShowIndexesQuery',
};

/** The printed tree of the AST of a statement of the source. */
export function astFacts(statement: Statement, text: string): TreeFacts {
	source = text;
	const selects: string[] = [];
	const pending: unknown[] = [statement];
	while (pending.length > 0) {
		const value = pending.shift();
		if (Array.isArray(value)) {
			pending.unshift(...value);
			continue;
		}
		if (value === null || typeof value !== 'object') continue;
		const node = value as { readonly kind?: string };
		if (node.kind === 'select') selects.push(selectText(node as Select));
		pending.unshift(...Object.values(node));
	}
	const inner = statement.kind === 'queryOutput' ? statement.statement : statement;
	return {
		type: inner.kind === 'show' ? (showTypes[inner.form] ?? 'ShowQuery') : (statementTypes[inner.kind] ?? inner.kind),
		selects,
	};
}

/** The statements of the stored corpus and of extra.json that the judge accepts. */
export function acceptedEntries(): Entry[] {
	const directory = import.meta.dirname;
	const entries = [
		...readJson<Entry[]>(join(directory, 'corpus.json')),
		...readJson<Entry[]>(join(directory, 'extra.json')),
	];
	const answers = [
		...readJson<Answer[]>(join(directory, 'corpus-oracle.json')),
		...readJson<Answer[]>(join(directory, 'extra-oracle.json')),
	];
	return entries.filter((_, index) => answers[index].accepted);
}

async function main() {
	const entries = acceptedEntries();
	const trees: (TreeFacts | null)[] = new Array(entries.length);
	await withJudge(async ({ judge }) => {
		let next = 0;
		await Promise.all(
			Array.from({ length: 16 }, async () => {
				while (next < entries.length) {
					const index = next++;
					const parse = await judge.parse(entries[index].sql, entries[index].settings);
					trees[index] = parse.accepted && parse.tree !== null ? judgeFacts(parse.tree) : null;
				}
			}),
		);
	});
	writeFileSync(
		join(import.meta.dirname, 'trees.json'),
		`[\n${trees.map((tree) => JSON.stringify(tree)).join(',\n')}\n]\n`,
	);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
