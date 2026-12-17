import type { CheckError, GrammarCheck } from '../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../shared/parser/types.ts';
import { keywordFunctionArguments, nativeFunctionArguments, rejectedFunctions } from './functions.ts';
import { isValidDate, isValidDateTime, isValidTime } from './temporal.ts';
import { hasPart, nodePartsOf, partsOf } from './ast/cst.ts';
import { unquote } from './ast/build/names.ts';
import { tokensOf } from '../../../shared/utils/cst.ts';

/** The SQLSTATE of each MySQL error that a grammar check of a MySQL file reports, as the 9.7.4 server gives it. */
const sqlStates: Readonly<Record<number, string>> = {
	1054: '42S22',
	1059: '42000',
	1063: '42000',
	1066: '42000',
	1067: '42000',
	1074: '42000',
	1101: '42000',
	1105: 'HY000',
	1109: '42S02',
	1115: '42000',
	1221: 'HY000',
	1225: 'HY000',
	1234: '42000',
	1235: '42000',
	1248: '42000',
	1253: '42000',
	1277: 'HY000',
	1291: 'HY000',
	1294: 'HY000',
	1300: 'HY000',
	1302: 'HY000',
	1303: '2F003',
	1308: '42000',
	1309: '42000',
	1310: '42000',
	1313: '42000',
	1314: '0A000',
	1319: '42000',
	1320: '42000',
	1324: '42000',
	1327: '42000',
	1330: '42000',
	1331: '42000',
	1332: '42000',
	1333: '42000',
	1336: '0A000',
	1337: '42000',
	1338: '42000',
	1350: 'HY000',
	1351: 'HY000',
	1357: '2F003',
	1363: 'HY000',
	1391: 'HY000',
	1407: '42000',
	1413: '42000',
	1415: '0A000',
	1422: 'HY000',
	1425: '42000',
	1426: '42000',
	1427: '42000',
	1439: '42000',
	1445: 'HY000',
	1470: 'HY000',
	1480: 'HY000',
	1492: 'HY000',
	1504: 'HY000',
	1525: 'HY000',
	1531: 'HY000',
	1564: 'HY000',
	1576: 'HY000',
	1582: '42000',
	1583: '42000',
	1641: '42000',
	1653: 'HY000',
	1657: 'HY000',
	1690: '22003',
	1791: 'HY000',
	1800: 'HY000',
	1801: 'HY000',
	1818: 'HY000',
	3566: 'HY000',
	3708: 'SR006',
	3709: 'SR006',
	3710: 'SR006',
	3714: 'SR000',
	3770: 'HY000',
	3854: 'HY000',
	3953: 'HY000',
	3954: 'HY000',
	3980: 'HY000',
	6006: '0A000',
	6007: '0A000',
	6448: 'HY000',
	6477: 'HY000',
	6484: 'HY000',
	6513: 'HY000',
};

/** The error of a check with the MySQL error code, which gives its SQLSTATE. */
export function checkError(mysqlCode: number, message: string, element: CstElement): CheckError {
	return { kind: 'check', message, code: sqlStates[mysqlCode], start: element.start, end: element.end };
}

/** A syntax error at the first token of the element, where the servers stop. */
export function syntaxError(element: CstElement, source: string): CheckError {
	const token = firstToken(element) ?? element;
	return { kind: 'syntax', message: `syntax error near "${source.slice(token.start, token.end)}"`, code: '42000', start: token.start, end: token.end };
}

export function isNode(element: CstElement | undefined, kind?: string): element is CstNode {
	return element !== undefined && element.type === 'node' && (kind === undefined || element.kind === kind);
}

export function isToken(element: CstElement | undefined, kind: string): element is CstToken {
	return element !== undefined && element.type === 'token' && element.kind === kind;
}

/** The nodes of a kind below the node, without the parts below the nodes for which `isBoundary` is true. */
export function findNodes(node: CstNode, kind: string, isBoundary: (node: CstNode) => boolean): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstNode[] = [node];
	while (pending.length > 0) {
		const current = pending.pop()!;
		for (let index = current.children.length - 1; index >= 0; index--) {
			const child = current.children[index];
			if (!isNode(child)) continue;
			if (child.kind === kind) found.push(child);
			if (!isBoundary(child)) pending.push(child);
		}
	}
	return found.reverse();
}

export function firstToken(element: CstElement): CstToken | undefined {
	if (element.type === 'token') return element;
	for (const child of element.children) {
		const token = firstToken(child);
		if (token !== undefined) return token;
	}
	return undefined;
}

/** The name that an identifier node or token stands for, without its quotes. */
export function nameOf(element: CstElement, source: string): string {
	const text = source.slice(element.start, element.end);
	const quote = text[0];
	if ((quote === '`' || quote === '"') && text.endsWith(quote) && text.length >= 2) return text.slice(1, -1).replaceAll(quote + quote, quote);
	return text;
}

function keywordOf(element: CstElement): string {
	return (firstToken(element)?.kind ?? '').toUpperCase();
}

// Arguments.

/** The elements of a list, without its separators. */
function listItems(parts: readonly CstElement[], separator = ','): { items: CstElement[][]; separators: CstToken[] } {
	const items: CstElement[][] = [[]];
	const separators: CstToken[] = [];
	for (const part of parts) {
		if (isToken(part, separator)) {
			separators.push(part);
			items.push([]);
		} else items[items.length - 1].push(part);
	}
	return { items: items.filter((item) => item.length > 0), separators };
}

/** A count outside [least, most] is a syntax error at `)`, or at the separator before the first argument too many. */
function checkCount(name: string, items: readonly CstElement[][], separators: readonly CstToken[], close: CstElement, source: string): CheckError | undefined {
	const counts = keywordFunctionArguments.get(name);
	if (counts === undefined) return undefined;
	const [least, most] = counts;
	if (items.length < least) return syntaxError(close, source);
	if (items.length > most) return syntaxError(most === 0 ? items[0][0] : separators[most - 1], source);
	return undefined;
}

const intervalFunctions = new Set(['DATE_ADD', 'DATE_SUB', 'ADDDATE', 'SUBDATE']);
/** The functions of the current time take the precision of the fractional seconds, which is a number. */
const precisionFunctions = new Set(['CURRENT_TIME', 'CURRENT_TIMESTAMP', 'LOCALTIME', 'LOCALTIMESTAMP', 'UTC_TIME', 'UTC_TIMESTAMP', 'CURTIME', 'NOW', 'SYSDATE']);

/** An argument that must be one token of the given kinds. The servers stop at the first token after such a token. */
function singleTokenError(element: CstElement, kinds: readonly string[], source: string): CheckError | undefined {
	const tokens = tokensOf(element);
	if (!kinds.includes(tokens[0].kind)) return syntaxError(tokens[0], source);
	return tokens.length > 1 ? syntaxError(tokens[1], source) : undefined;
}

/** The column of an expression that is only a column, or undefined. */
function bareColumn(element: CstElement): CstNode | undefined {
	let current = element;
	while (isNode(current) && current.kind !== 'column_ref' && current.children.length === 1) current = current.children[0];
	return isNode(current, 'column_ref') ? current : undefined;
}

const compoundUnits = new Set(['SECOND_MICROSECOND', 'MINUTE_MICROSECOND', 'MINUTE_SECOND', 'HOUR_MICROSECOND', 'HOUR_SECOND', 'HOUR_MINUTE', 'DAY_MICROSECOND', 'DAY_SECOND', 'DAY_MINUTE', 'DAY_HOUR', 'YEAR_MONTH']);

/** TIMESTAMPADD and TIMESTAMPDIFF take a unit of one part. */
function checkSpecialFunction(node: CstNode, source: string): CheckError | undefined {
	const [name, , unit] = node.children;
	if ((isToken(name, 'TIMESTAMPADD') || isToken(name, 'TIMESTAMPDIFF')) && isNode(unit) && compoundUnits.has(keywordOf(unit))) return syntaxError(unit, source);
	return undefined;
}
const fromForms: Readonly<Record<string, ReadonlySet<string>>> = {
	SUBSTRING: new Set(['FROM', 'FOR']),
	SUBSTR: new Set(['FROM', 'FOR']),
	MID: new Set(['FROM', 'FOR']),
	TRIM: new Set(['FROM', 'BOTH', 'LEADING', 'TRAILING']),
};

function checkFunctionCall(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const nameNode = parts[0];
	if (!isNode(nameNode, 'function_name')) return undefined;
	const written = source.slice(nameNode.start, nameNode.end);
	const isKeyword = firstToken(nameNode)?.kind !== 'IDENT';
	const name = isKeyword ? keywordOf(nameNode).replace('INTERVAL_FUNCTION', 'INTERVAL') : written.toUpperCase();
	const close = parts[parts.length - 1];
	const argumentsNode = nodePartsOf(node, 'call_arguments')[0];
	const argumentParts = argumentsNode === undefined ? [] : partsOf(argumentsNode);
	const list = argumentParts.find((part): part is CstNode => isNode(part, 'function_argument_list'));
	const listed = listItems(list === undefined ? [] : list.children);
	const items = listed.items.map((item) => (isNode(item[0], 'function_argument') ? partsOf(item[0]) : item));
	const separators = listed.separators;
	if (!isKeyword && rejectedFunctions.has(name)) return checkError(3566, `Access to native function '${written}' is rejected.`, nameNode);
	// The forms with keywords: FROM and FOR, BOTH, LEADING and TRAILING, and USING.
	for (const part of argumentParts) {
		if (part.type !== 'token') continue;
		const allowed = part.kind === 'USING' ? name === 'CHAR' || name === 'CHARACTER' : fromForms[name]?.has(part.kind) === true;
		if (!allowed) return syntaxError(part, source);
	}
	for (const [index, item] of items.entries()) {
		const [first, ...rest] = item;
		if (isNode(first, 'interval_value') && !(intervalFunctions.has(name) && index === 1)) return syntaxError(first, source);
		const isWeightForm = isToken(rest[0], 'AS') && (isToken(rest[1], 'CHAR') || isToken(rest[1], 'BINARY'));
		if (isWeightForm && !(name === 'WEIGHT_STRING' && index === 0)) return syntaxError(rest[0], source);
		if ((name === 'DATE_ADD' || name === 'DATE_SUB') && index === 1 && !isNode(first, 'interval_value')) return syntaxError(first, source);
		if (precisionFunctions.has(name)) {
			const error = singleTokenError(first, ['NUM', 'PARAM_MARKER'], source);
			if (error !== undefined) return error;
		}
		if ((name === 'VALUES' || name === 'DEFAULT') && bareColumn(first) === undefined) return syntaxError(first, source);
	}
	if (argumentsNode !== undefined && (argumentParts.length > 1 || argumentParts[0] !== list)) return undefined;
	if (isKeyword) {
		const aliased = items.find((item) => item.some((part) => isNode(part, 'target_alias')));
		if (aliased !== undefined) return syntaxError(aliased.find((part) => isNode(part, 'target_alias'))!, source);
		return checkCount(name, items, separators, close, source);
	}
	const counts = nativeFunctionArguments.get(name);
	if (counts === undefined) return undefined;
	const [least, most, step = 1] = counts;
	const count = items.length;
	if (count < least || count > most || (count - least) % step !== 0) return checkError(1582, `Incorrect parameter count in the call to native function '${written}'`, node);
	if (items.some((item) => item.length > 1)) return checkError(1583, `Incorrect parameters in the call to native function '${written}'`, node);
	return undefined;
}

const distinctAggregates = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'ST_COLLECT']);

/** COUNT takes `*`, some aggregates take DISTINCT, and JSON_ARRAYAGG takes the null clause. */
function checkAggregateCall(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const name = keywordOf(parts[0]);
	const star = parts.find((part) => isToken(part, '*'));
	if (star !== undefined) return name === 'COUNT' ? undefined : syntaxError(star, source);
	const distinct = parts.find((part) => isNode(part, 'distinct_word'));
	if (distinct !== undefined && !distinctAggregates.has(name)) return syntaxError(distinct, source);
	const arguments_ = parts.filter((part): part is CstNode => isNode(part, 'aggregate_argument'));
	if (distinct !== undefined && name === 'COUNT') {
		const all = arguments_.map((argument) => partsOf(argument)[0]).find((part) => isToken(part, 'ALL'));
		if (all !== undefined) return syntaxError(all, source);
	}
	const nullClause = parts.find((part): part is CstNode => isNode(part, 'null_clause'));
	if (nullClause !== undefined) {
		if (name !== 'JSON_ARRAYAGG') return syntaxError(nullClause, source);
		// A JSON duality view takes ABSENT ON NULL around a duality object.
		const isDuality = arguments_.some((argument) => findNodes(argument, 'duality_object', () => false).length > 0);
		if (hasPart(nullClause, 'ABSENT') && !isDuality) return checkError(1235, "This version of MySQL doesn't yet support 'JSON constructor null clause ABSENT ON NULL in JSON_ARRAYAGG'", nullClause);
	}
	if (distinct !== undefined && name === 'COUNT') return undefined;
	const separators = parts.filter((part): part is CstToken => isToken(part, ','));
	return checkCount(name, arguments_.map((argument) => [argument]), separators, parts.find((part) => isToken(part, ')'))!, source);
}

/** The count of NTILE and the offset of LEAD and LAG: a number, a parameter, a variable or a local variable. */
function checkWindowFunctionCall(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const name = keywordOf(parts[0]);
	const list = parts.find((part): part is CstNode => isNode(part, 'expression_list'));
	const { items, separators } = listItems(list === undefined ? [] : list.children);
	const close = parts.find((part) => isToken(part, ')'))!;
	const countError = checkCount(name, items, separators, close, source);
	if (countError !== undefined) return countError;
	const countIndex = name === 'NTILE' ? 0 : name === 'LEAD' || name === 'LAG' ? 1 : -1;
	const count = items[countIndex]?.[0];
	if (count !== undefined) {
		const identifier = bareColumn(count);
		if (identifier !== undefined && identifier.children.length === 1) return checkError(1327, `Undeclared variable: ${nameOf(identifier, source)}`, identifier);
		const error = singleTokenError(count, ['NUM', 'PARAM_MARKER', 'USER_VARIABLE'], source);
		if (error !== undefined) return error;
	}
	const treatment = parts.find((part): part is CstNode => isNode(part, 'null_treatment'));
	if (treatment !== undefined && ['ROW_NUMBER', 'RANK', 'DENSE_RANK', 'CUME_DIST', 'PERCENT_RANK', 'NTILE'].includes(name)) return syntaxError(treatment, source);
	return undefined;
}

/** A frame with one bound starts there, so it cannot be UNBOUNDED FOLLOWING or n FOLLOWING. */
function checkFrameClause(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	if (parts.some((part) => isToken(part, 'BETWEEN'))) return undefined;
	const bound = parts.find((part): part is CstNode => isNode(part, 'frame_bound'));
	const following = bound === undefined ? undefined : partsOf(bound).find((part) => isToken(part, 'FOLLOWING'));
	return following === undefined ? undefined : syntaxError(following, source);
}

// Statement modifiers.

/** The words that each statement takes after its keyword, as places in their order. A place can hold several words. */
export const modifierPlaces: Readonly<Record<string, readonly (readonly string[])[]>> = {
	SELECT: [['ALL', 'DISTINCT', 'DISTINCTROW', 'HIGH_PRIORITY', 'STRAIGHT_JOIN', 'SQL_SMALL_RESULT', 'SQL_BIG_RESULT', 'SQL_BUFFER_RESULT', 'SQL_NO_CACHE', 'SQL_CALC_FOUND_ROWS']],
	INSERT: [['LOW_PRIORITY', 'DELAYED', 'HIGH_PRIORITY'], ['IGNORE']],
	REPLACE: [['LOW_PRIORITY', 'DELAYED']],
	UPDATE: [['LOW_PRIORITY'], ['IGNORE']],
	DELETE: [['LOW_PRIORITY'], ['QUICK'], ['IGNORE']],
};

/** The modifiers of SELECT repeat in any order. The other statements take each place once, in its order. */
function checkModifiers(statement: string, words: readonly CstToken[], source: string): CheckError | undefined {
	const places = modifierPlaces[statement];
	if (statement === 'SELECT') {
		const wrong = words.find((word) => !places[0].includes(word.kind));
		return wrong === undefined ? undefined : syntaxError(wrong, source);
	}
	let place = 0;
	for (const word of words) {
		while (place < places.length && !places[place].includes(word.kind)) place++;
		if (place === places.length) return syntaxError(word, source);
		place++;
	}
	return undefined;
}

const statementParts = new Set(['insert_rest', 'select_with_parens', 'from_list', 'delete_rest', 'set_clause_list', 'where_clause', 'with_clause']);

/** The words after the keyword of a write statement, QUICK of DELETE included, in their order. */
function modifierWords(node: CstNode): CstToken[] {
	const lists = findNodes(node, 'modifier_list', (child) => statementParts.has(child.kind));
	const quick = findNodes(node, 'delete_quick', (child) => statementParts.has(child.kind)).flatMap((part) => part.children.filter((child): child is CstToken => isToken(child, 'QUICK')));
	return [...lists.flatMap((list) => list.children.filter((child): child is CstToken => child.type === 'token')), ...quick].sort((left, right) => left.start - right.start);
}

function checkSimpleSelect(node: CstNode, source: string): CheckError | undefined {
	if (!isToken(node.children[0], 'SELECT')) return checkSetOperation(node, source);
	const list = nodePartsOf(node, 'modifier_list')[0];
	if (list === undefined) return undefined;
	const words = list.children.filter((child): child is CstToken => child.type === 'token');
	const error = checkModifiers('SELECT', words, source);
	if (error !== undefined) return error;
	const hasAll = words.some((word) => word.kind === 'ALL');
	const hasDistinct = words.some((word) => word.kind === 'DISTINCT' || word.kind === 'DISTINCTROW');
	return hasAll && hasDistinct ? checkError(1221, 'Incorrect usage of ALL and DISTINCT', list) : undefined;
}

function checkWriteStatement(statement: string, node: CstNode, source: string): CheckError | undefined {
	return checkModifiers(statement, modifierWords(node), source);
}

/** UPDATE and DELETE take only a count after LIMIT, as their syntax in the manual and the servers show. */
function checkWriteLimit(node: CstNode, source: string): CheckError | undefined {
	const limit = nodePartsOf(node, 'select_limit')[0];
	const offset = limit === undefined ? undefined : partsOf(limit).find((part) => isToken(part, ',') || isToken(part, 'OFFSET'));
	return offset === undefined ? undefined : syntaxError(offset, source);
}

/** REPLACE has no row alias. */
function checkReplace(node: CstNode, source: string): CheckError | undefined {
	const error = checkWriteStatement('REPLACE', node, source);
	if (error !== undefined) return error;
	const alias = findNodes(node, 'row_alias', () => false)[0];
	return alias === undefined ? undefined : syntaxError(alias, source);
}

// Queries.

const isQueryBoundary = (node: CstNode): boolean => node.kind === 'select_with_parens';

/** The query blocks of a query, without the blocks of the queries in parentheses inside it. */
function queryBlocks(query: CstNode): CstNode[] {
	const blocks = findNodes(query, 'simple_select', isQueryBoundary).filter((block) => isToken(block.children[0], 'SELECT'));
	if (query.kind === 'simple_select' && isToken(query.children[0], 'SELECT')) blocks.unshift(query);
	return blocks;
}

function blockInto(block: CstNode): CstNode | undefined {
	const into = nodePartsOf(block, 'block_into')[0];
	return into === undefined ? undefined : nodePartsOf(into, 'select_into')[0];
}

function hasModifier(block: CstNode, kind: string): boolean {
	const list = nodePartsOf(block, 'modifier_list')[0];
	return list !== undefined && list.children.some((child) => isToken(child, kind));
}

/** The query inside parentheses. */
function innerQuery(node: CstNode): CstNode | undefined {
	let current: CstElement | undefined = node;
	while (isNode(current, 'select_with_parens')) current = current.children[1];
	return isNode(current, 'select_no_parens') ? current : undefined;
}

function tailParts(query: CstNode): CstNode[] {
	return nodePartsOf(query, 'select_tail_part');
}

const misplacedInto = 'Misplaced INTO clause, INTO is not allowed inside subqueries, and must be placed at end of UNION clauses.';

/** A query in parentheses inside a statement: an INTO after it is a syntax error, and INTO or SQL_CALC_FOUND_ROWS in it is an error. */
function checkSubquery(node: CstNode, source: string): CheckError | undefined {
	const query = innerQuery(node);
	if (query === undefined) return undefined;
	const into = tailParts(query).find((part) => isNode(part.children[0], 'select_into'));
	if (into !== undefined) return syntaxError(into, source);
	for (const block of queryBlocks(query)) {
		const blockIntoClause = blockInto(block);
		if (blockIntoClause !== undefined) return checkError(3954, misplacedInto, blockIntoClause);
		if (hasModifier(block, 'SQL_CALC_FOUND_ROWS')) return checkError(1234, "Incorrect usage/placement of 'SQL_CALC_FOUND_ROWS'", block);
	}
	return undefined;
}

function checkSubqueryChildren(node: CstNode, source: string): CheckError | undefined {
	for (const part of node.children) {
		if (!isNode(part, 'select_with_parens')) continue;
		const error = checkSubquery(part, source);
		if (error !== undefined) return error;
	}
	return undefined;
}

/** A set operation: INTO only in the last operand and at its end, SQL_CALC_FOUND_ROWS only in the first operand. */
function checkSetOperation(node: CstNode, source: string): CheckError | undefined {
	const [leftOperand, , , rightOperand] = node.children;
	for (const operand of [leftOperand, rightOperand]) {
		const query = isNode(operand, 'select_clause') && isNode(operand.children[0], 'select_with_parens') ? innerQuery(operand.children[0]) : undefined;
		const into = query === undefined ? undefined : tailParts(query).find((part) => isNode(part.children[0], 'select_into'));
		if (into !== undefined) return syntaxError(into, source);
	}
	if (isNode(leftOperand)) {
		// The check of a set operation on the left already ran for all its operands but the last one.
		const inner = leftOperand.children[0];
		const isChain = isNode(inner, 'simple_select') && isNode(inner.children[0], 'select_clause');
		const operand = isChain ? inner.children[inner.children.length - 1] : leftOperand;
		for (const block of isNode(operand) ? queryBlocks(operand) : []) {
			const into = blockInto(block);
			if (into !== undefined) return checkError(3954, misplacedInto, into);
		}
	}
	if (isNode(rightOperand)) {
		for (const block of queryBlocks(rightOperand)) {
			if (hasModifier(block, 'SQL_CALC_FOUND_ROWS')) return checkError(1234, "Incorrect usage/placement of 'SQL_CALC_FOUND_ROWS'", block);
		}
	}
	return undefined;
}

/** The order of the parts after a query: ORDER BY, LIMIT, INTO, the locking clauses, and INTO once, before or after them. */
function checkSelectNoParens(node: CstNode, source: string): CheckError | undefined {
	const parts = tailParts(node);
	if (parts.length === 0) return undefined;
	const rank = (part: CstNode): number => ['sort_clause', 'select_limit', 'select_into', 'for_locking_item'].indexOf((part.children[0] as CstNode).kind);
	let previous = -1;
	let intoCount = 0;
	for (const part of parts) {
		const current = rank(part);
		if (current === 2) {
			intoCount++;
			if (intoCount > 1 || previous > 3) return syntaxError(part, source);
		} else if (current < previous || (current === previous && current !== 3) || (current < 2 && intoCount > 0)) {
			return syntaxError(part, source);
		}
		previous = current === 2 && previous === 3 ? 4 : current;
	}
	const into = parts.find((part) => rank(part) === 2);
	if (into === undefined) return undefined;
	let body: CstElement | undefined = nodePartsOf(node, 'select_clause')[0];
	while (isNode(body) && !(body.kind === 'simple_select' && isToken(body.children[0], 'SELECT'))) {
		if (body.kind === 'select_with_parens') return undefined;
		body = body.children[body.children.length - 1];
	}
	return isNode(body) && blockInto(body) !== undefined ? checkError(3953, 'Multiple INTO clauses in one query block.', into) : undefined;
}

/** The subquery of IN, ALL, ANY or SOME cannot use LIMIT. */
function checkExpression(node: CstNode, source: string): CheckError | undefined {
	if (node.children.length === 1) return undefined;
	const subqueryError = checkSubqueryChildren(node, source);
	if (subqueryError !== undefined) return subqueryError;
	const parts = node.children;
	const keyword = parts.findIndex((part) => part.type === 'token' && ['IN', 'ALL', 'ANY', 'SOME'].includes(part.kind));
	if (keyword < 0) return undefined;
	for (const part of parts.slice(keyword + 1)) {
		const query = bareQuery(part);
		if (query !== undefined && tailParts(query).some((tail) => isNode(tail.children[0], 'select_limit'))) {
			return checkError(1235, "This version of MySQL doesn't yet support 'LIMIT & IN/ALL/ANY/SOME subquery'", query);
		}
	}
	return undefined;
}

/** The query of an expression that is a query in parentheses, or undefined. */
function bareQuery(element: CstElement): CstNode | undefined {
	let current = element;
	for (;;) {
		if (!isNode(current)) return undefined;
		if (current.kind === 'select_with_parens') return innerQuery(current);
		const nodes = current.children.filter((child) => child.type === 'node');
		const isParenthesized = current.kind === 'operand' && isToken(current.children[0], '(') && current.children.length === 3;
		if (nodes.length !== 1 || (current.children.length !== 1 && !isParenthesized)) return undefined;
		current = nodes[0];
	}
}

/** A derived table needs an alias. */
function checkTableRef(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const query = parts.find((part) => isNode(part, 'select_with_parens'));
	if (query === undefined) return undefined;
	if (!parts.some((part) => isNode(part, 'alias_clause'))) return checkError(1248, 'Every derived table must have its own alias', node);
	return checkSubquery(query as CstNode, source);
}

/** The name of a table in FROM for the checks of unique names: its alias, or its written name. */
interface TableName {
	readonly schema: string | null;
	readonly name: string;
	readonly isAlias: boolean;
	readonly element: CstElement;
}

/** The names of the tables of a FROM list in the written order. A chain of joins nests once per join, so the walk uses its own stack. */
function tableNamesOf(list: CstNode, source: string): TableName[] {
	const names: TableName[] = [];
	const isBoundary = (node: CstNode): boolean => node.kind === 'table_ref' || node.kind === 'join_qual' || node.kind === 'select_with_parens';
	const pending = findNodes(list, 'table_ref', isBoundary).reverse();
	while (pending.length > 0) {
		const table = pending.pop() as CstNode;
		const parts = partsOf(table);
		const alias = parts.find((part): part is CstNode => isNode(part, 'alias_clause'));
		const qualified = parts.find((part): part is CstNode => isNode(part, 'qualified_name'));
		if (alias !== undefined) {
			const aliasName = alias.children[alias.children.length - 1];
			names.push({ schema: null, name: nameOf(aliasName, source), isAlias: true, element: aliasName });
		} else if (qualified !== undefined) {
			const nameParts = qualified.children.filter((child) => child.type === 'node');
			names.push({ schema: nameParts.length > 1 ? nameOf(nameParts[0], source) : null, name: nameOf(nameParts[nameParts.length - 1], source), isAlias: false, element: qualified });
		}
		const nested = parts.filter((part): part is CstNode => isNode(part, 'from_list') || isNode(part, 'join_expression')).flatMap((part) => findNodes(part, 'table_ref', isBoundary));
		for (let index = nested.length - 1; index >= 0; index--) pending.push(nested[index]);
	}
	return names;
}

/** The servers compare the names with their case. */
function checkUniqueTableNames(list: CstNode, source: string): CheckError | undefined {
	const seen = new Set<string>();
	for (const table of tableNamesOf(list, source)) {
		const key = `${table.schema ?? ''}.${table.name}`;
		if (seen.has(key)) return checkError(1066, `Not unique table/alias: '${table.name}'`, table.element);
		seen.add(key);
	}
	return undefined;
}

function checkFromList(node: CstNode, source: string): CheckError | undefined {
	const list = nodePartsOf(node, 'from_list')[0];
	return list === undefined ? undefined : checkUniqueTableNames(list, source);
}

/**
 * A DELETE of several tables names only tables of its FROM or USING list. A name without a schema is an alias or a table
 * without a schema there. The servers compare the names with their case.
 */
function checkDeleteRest(node: CstNode, source: string): CheckError | undefined {
	const list = nodePartsOf(node, 'from_list')[0];
	if (list === undefined) return undefined;
	const listError = checkUniqueTableNames(list, source);
	if (listError !== undefined) return listError;
	const tables = tableNamesOf(list, source);
	for (const target of nodePartsOf(node, 'delete_target')) {
		const parts = target.children.filter((child) => child.type === 'node');
		const nameParts = parts.length === 1 && isNode(parts[0], 'qualified_name') ? parts[0].children.filter((child) => child.type === 'node') : parts;
		const schema = nameParts.length > 1 ? nameOf(nameParts[0], source) : null;
		const name = nameOf(nameParts[nameParts.length - 1], source);
		if (!tables.some((table) => table.name === name && table.schema === schema)) return checkError(1109, `Unknown table '${name}' in MULTI DELETE`, target);
	}
	return undefined;
}

function undeclaredVariable(identifier: CstNode | undefined, source: string): CheckError | undefined {
	return identifier === undefined ? undefined : checkError(1327, `Undeclared variable: ${nameOf(identifier, source)}`, identifier);
}

// Values.

function numbersIn(node: CstNode, source: string): number[] {
	return node.children.flatMap((child) => (child.type === 'token' ? (child.kind === 'NUM' ? [Number(source.slice(child.start, child.end))] : []) : numbersIn(child, source)));
}

function checkCastTarget(node: CstNode, source: string): CheckError | undefined {
	const type = keywordOf(node);
	const numbers = numbersIn(node, source);
	if ((type === 'DATETIME' || type === 'TIME') && numbers.length === 1 && numbers[0] > 6) return checkError(1426, `Too-big precision ${numbers[0]} specified for 'CAST'. Maximum is 6.`, node);
	if (type === 'FLOAT' && numbers.length === 1 && numbers[0] > 53) return checkError(1426, `Too-big precision ${numbers[0]} specified for 'CAST'. Maximum is 53.`, node);
	if ((type === 'DECIMAL' || type === 'DEC') && numbers.length > 0) {
		const [precision, scale] = numbers;
		if (precision > 65) return checkError(1426, `Too-big precision ${precision} specified for 'CAST'. Maximum is 65.`, node);
		if (scale !== undefined && scale > 30) return checkError(1425, `Too big scale ${scale} specified for 'CAST'. Maximum is 30.`, node);
		if (scale !== undefined && precision < scale) return checkError(1427, "For float(M,D), double(M,D) or decimal(M,D), M must be >= D (column '').", node);
	}
	return undefined;
}

/** The value of a string token. A check does not know the sql_mode, so a backslash escapes as in the default mode. */
export function stringValue(token: CstElement, source: string): string {
	return unquote(source.slice(token.start, token.end), true);
}

const temporalChecks: Readonly<Record<string, { readonly name: string; readonly isValid: (value: string) => boolean }>> = {
	DATE: { name: 'DATE', isValid: isValidDate },
	TIME: { name: 'TIME', isValid: isValidTime },
	TIMESTAMP: { name: 'DATETIME', isValid: isValidDateTime },
};

/** The byte length of each UTF-8 sequence of a character set, for the character sets that this check knows. */
const utf8Lengths: Readonly<Record<string, number>> = { _utf8: 3, _utf8mb3: 3, _utf8mb4: 4 };

function checkConstant(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const [first, value] = parts;
	if (first?.type === 'token' && value?.type === 'token' && value.kind === 'TEXT_STRING' && temporalChecks[first.kind] !== undefined) {
		const temporal = temporalChecks[first.kind];
		const text = stringValue(value, source);
		return temporal.isValid(text) ? undefined : checkError(1525, `Incorrect ${temporal.name} value: '${text}'`, node);
	}
	if (isToken(first, 'UNDERSCORE_CHARSET') && isToken(value, 'HEX_NUMBER')) return checkUtf8(first, value, node, source);
	return undefined;
}

/** A hexadecimal string after `_utf8`, `_utf8mb3` or `_utf8mb4` must be UTF-8 with sequences of at most 3 or 4 bytes. */
function checkUtf8(introducer: CstToken, value: CstToken, node: CstNode, source: string): CheckError | undefined {
	const charset = source.slice(introducer.start, introducer.end).toLowerCase();
	const longest = utf8Lengths[charset];
	if (longest === undefined) return undefined;
	const text = source.slice(value.start, value.end);
	const hex = text.startsWith('0') ? text.slice(2) : text.slice(2, -1);
	const even = hex.length % 2 === 0 ? hex : `0${hex}`;
	const bytes = Array.from({ length: even.length / 2 }, (_, index) => Number.parseInt(even.slice(index * 2, index * 2 + 2), 16));
	for (let index = 0; index < bytes.length; ) {
		const byte = bytes[index];
		const length = byte < 0x80 ? 1 : byte >= 0xc2 && byte < 0xe0 ? 2 : byte >= 0xe0 && byte < 0xf0 ? 3 : byte >= 0xf0 && byte < 0xf5 ? 4 : 0;
		const isComplete = length > 0 && length <= longest && index + length <= bytes.length && bytes.slice(index + 1, index + length).every((next) => next >= 0x80 && next < 0xc0);
		if (!isComplete) {
			const name = charset === '_utf8' ? 'utf8mb3' : charset.slice(1);
			return checkError(1300, `Invalid ${name} character string: '${hex.slice(index * 2, index * 2 + 6).toUpperCase()}'`, node);
		}
		index += length;
	}
	return undefined;
}

/** The servers keep the name of a result column in utf8mb3, which has no character above U+FFFF. */
function checkTargetElement(node: CstNode, source: string): CheckError | undefined {
	const alias = nodePartsOf(node, 'target_alias')[0];
	if (alias === undefined) return undefined;
	for (const character of source.slice(alias.start, alias.end)) {
		const codePoint = character.codePointAt(0)!;
		if (codePoint > 0xffff) {
			const utf8 = [0xf0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 63), 0x80 | ((codePoint >> 6) & 63), 0x80 | (codePoint & 63)];
			const bytes = utf8.map((byte) => `\\\\x${byte.toString(16).toUpperCase()}`).join('');
			return checkError(3854, `Cannot convert string '${bytes}' from utf8mb4 to utf8mb3`, alias);
		}
	}
	return undefined;
}

/** A column of JSON_TABLE takes only a string as its default. */
function checkJsonTableColumn(node: CstNode): CheckError | undefined {
	const conditions = findNodes(node, 'json_on_conditions', () => false)[0];
	const value = conditions === undefined ? undefined : findNodes(conditions, 'constant', () => false).find((constant) => !isNode(constant.children[0], 'string_constant'));
	return value === undefined ? undefined : checkError(1235, "This version of MySQL doesn't yet support 'non-string DEFAULT value for a column in a JSON_TABLE expression'", value);
}

/** ROLLUP after WITH would be WITH ROLLUP, so it cannot name a common table expression. The servers stop at WITH. */
function checkWithClause(node: CstNode, source: string): CheckError | undefined {
	for (const expression of nodePartsOf(node, 'common_table_expr')) {
		if (firstToken(expression)?.kind === 'ROLLUP') return syntaxError(node.children[0], source);
		const error = checkSubqueryChildren(expression, source);
		if (error !== undefined) return error;
	}
	return undefined;
}

/**
 * The grammar checks, keyed by rule name. Each reports an error that the servers raise while they parse, when the text
 * alone decides it: an error of the server with its SQLSTATE, or a syntax error at the token where the servers stop.
 * The errors of names that the servers resolve, such as an unknown system variable, are no checks.
 */
export const mysqlChecks: Readonly<Record<string, GrammarCheck>> = {
	function_call: checkFunctionCall,
	aggregate_call: checkAggregateCall,
	window_function_call: checkWindowFunctionCall,
	special_function: checkSpecialFunction,
	frame_clause: checkFrameClause,
	simple_select: checkSimpleSelect,
	select_no_parens: checkSelectNoParens,
	insert_statement: (node, source) => checkWriteStatement('INSERT', node, source),
	replace_statement: checkReplace,
	update_statement: (node, source) => checkWriteStatement('UPDATE', node, source) ?? checkFromList(node, source) ?? checkWriteLimit(node, source),
	delete_statement: (node, source) => checkWriteStatement('DELETE', node, source),
	delete_rest: (node, source) => checkDeleteRest(node, source) ?? checkWriteLimit(node, source),
	from_clause: checkFromList,
	table_ref: checkTableRef,
	expression: checkExpression,
	operand: checkSubqueryChildren,
	with_clause: checkWithClause,
	select_limit: (node, source) => undeclaredVariable(findNodes(node, 'identifier', () => false).sort((left, right) => left.start - right.start)[0], source),
	select_into: (node, source) => undeclaredVariable(nodePartsOf(node, 'identifier')[0], source),
	cast_target: checkCastTarget,
	constant: checkConstant,
	target_el: checkTargetElement,
	json_table_column: checkJsonTableColumn,
};
