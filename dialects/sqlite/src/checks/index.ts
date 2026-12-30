import { textOf } from '../../../../shared/ast/cst-walk.ts';
import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode } from '../../../../shared/parser/types.ts';
import { dequote, nameKey } from '../lexer.ts';

/**
 * SHA-256 hash of parse.y, after `normalizeSource` in generator/upstream-hash.ts. The checks follow the C code of its actions
 * and of the functions that the actions call to reject a form of the syntax: `parserDoubleLinkSelect`, `parserAddExprIdListTerm`,
 * `sqlite3JoinType` in select.c, `sqlite3DequoteNumber` in util.c, `triggerStepAllocate` in trigger.c, and the checks of
 * `sqlite3SrcListAppendFromTerm`, `sqlite3AddColumn` and `sqlite3AddPrimaryKey` in build.c that read only the statement.
 */
export const upstreamFiles = {
	'parse.y': '4cc2dfd36a2b127759eff2e2b599378ab4bc1bf55d5645479ae682a55811cfd0',
} as const;

function isNode(element: CstElement | undefined, kind: string): element is CstNode {
	return element !== undefined && element.type === 'node' && element.kind === kind;
}

function childNode(node: CstNode, kind: string): CstNode | undefined {
	return node.children.find((child): child is CstNode => isNode(child, kind));
}

function isEmpty(element: CstElement | undefined): boolean {
	return element === undefined || (element.type === 'node' && element.children.length === 0);
}

export function checkError(element: CstElement, message: string): CheckError {
	return { kind: 'check', message, start: element.start, end: element.end };
}

/** `table_option` accepts only WITHOUT ROWID and STRICT. The words are compared with their quotes, as the action compares them. */
function checkTableOption(node: CstNode, source: string): CheckError | undefined {
	const name = node.children[node.children.length - 1];
	const expected = node.children.length === 2 ? 'rowid' : 'strict';
	const text = textOf(source, name);
	return text.toLowerCase() === expected ? undefined : checkError(name, `unknown table option: ${text}`);
}

const joinWords: Readonly<Record<string, readonly string[]>> = {
	natural: ['natural'],
	left: ['left', 'outer'],
	outer: ['outer'],
	right: ['right', 'outer'],
	full: ['left', 'right', 'outer'],
	inner: ['inner'],
	cross: ['inner', 'cross'],
};

/** `sqlite3JoinType`: the words before JOIN must form a known join type. */
function checkJoinType(node: CstNode, source: string): CheckError | undefined {
	if (node.children.length < 2) return undefined;
	const words = node.children.slice(0, -1).map((child) => textOf(source, child));
	const parts = new Set<string>();
	for (const word of words) {
		const meaning = joinWords[word.toLowerCase()];
		if (meaning === undefined) return checkError(node, `unknown join type: ${words.join(' ')}`);
		for (const part of meaning) parts.add(part);
	}
	if ((parts.has('inner') && parts.has('outer')) || (parts.has('outer') && !parts.has('left') && !parts.has('right'))) {
		return checkError(node, `unknown join type: ${words.join(' ')}`);
	}
	return undefined;
}

/** `#1` names a register of the virtual machine. Only a nested parse inside SQLite allows it. */
function checkVariable(node: CstNode, source: string): CheckError | undefined {
	const [token] = node.children;
	if (node.children.length !== 1 || token.type !== 'token' || token.kind !== 'VARIABLE') return undefined;
	const text = textOf(source, token);
	return text[0] === '#' && text.charCodeAt(1) >= 48 && text.charCodeAt(1) <= 57
		? checkError(token, `near "${text}": syntax error`)
		: undefined;
}

function isDigit(character: string | undefined): boolean {
	return character !== undefined && character >= '0' && character <= '9';
}

function isHexDigit(character: string | undefined): boolean {
	return character !== undefined && /^[0-9A-Fa-f]$/.test(character);
}

/**
 * `sqlite3DequoteNumber`: each `_` of a number must stand between two digits. The function removes the `_` in place while it
 * checks, and the message of the last bad `_` shows the text as the removal has left it.
 */
function checkNumber(node: CstNode, source: string): CheckError | undefined {
	const [token] = node.children;
	if (node.children.length !== 1 || token.type !== 'token' || token.kind !== 'QNUMBER') return undefined;
	const buffer = [...textOf(source, token)];
	const isHex = buffer[0] === '0' && (buffer[1] === 'x' || buffer[1] === 'X');
	let message: string | undefined;
	let output = 0;
	for (let input = 0; input < buffer.length; input++) {
		const character = buffer[input];
		if (character !== '_') {
			buffer[output++] = character;
			continue;
		}
		const isValid = isHex
			? isHexDigit(buffer[input - 1]) && isHexDigit(buffer[input + 1])
			: isDigit(buffer[input - 1]) && isDigit(buffer[input + 1]);
		if (!isValid) message = `unrecognized token: "${buffer.join('')}"`;
	}
	return message === undefined ? undefined : checkError(token, message);
}

/** `parserAddExprIdListTerm`: a list of column names cannot have COLLATE, ASC or DESC. */
function checkNameList(node: CstNode, source: string): CheckError | undefined {
	const [name, collate, order] = node.children.slice(-3);
	if (isEmpty(collate) && isEmpty(order)) return undefined;
	return checkError(name, `syntax error after column name "${textOf(source, name)}"`);
}

function checkTriggerIndex(node: CstNode): CheckError | undefined {
	if (node.children.length === 0) return undefined;
	const clause = node.children.length === 3 ? 'INDEXED BY' : 'NOT INDEXED';
	return checkError(node, `the ${clause} clause is not allowed on UPDATE or DELETE statements within triggers`);
}

function compoundOperator(node: CstNode, source: string): string {
	const words = node.children.map((child) => textOf(source, child).toUpperCase());
	return words.length === 2 ? 'UNION ALL' : words[0];
}

/** `parserDoubleLinkSelect`: in a compound SELECT, only the last SELECT can have ORDER BY or LIMIT. */
function checkCompound(node: CstNode, source: string): CheckError | undefined {
	const selects: CstNode[] = [];
	const operators: CstNode[] = [];
	let current = childNode(node, 'selectnowith');
	while (current !== undefined) {
		const [first, operator, last] = current.children;
		if (isNode(first, 'selectnowith') && isNode(operator, 'multiselect_op')) {
			selects.unshift(last as CstNode);
			operators.unshift(operator);
			current = first;
		} else {
			selects.unshift(first as CstNode);
			current = undefined;
		}
	}
	for (let index = selects.length - 1; index > 0; index--) {
		const prior = selects[index - 1];
		const orderBy = childNode(prior, 'orderby_opt');
		const limit = childNode(prior, 'limit_opt');
		const clause = !isEmpty(orderBy) ? orderBy : !isEmpty(limit) ? limit : undefined;
		if (clause !== undefined) {
			return checkError(
				clause,
				`${clause === orderBy ? 'ORDER BY' : 'LIMIT'} clause should come after ${
					compoundOperator(operators[index - 1], source)
				} not before`,
			);
		}
	}
	return undefined;
}

const qualifiedNameMessage =
	'qualified table names are not allowed on INSERT, UPDATE, and DELETE statements within triggers';

/** True when a `nm dbnm` or `fullname` node names a schema other than `temp`, the schema of the temporary objects. */
function hasOtherSchema(node: CstNode, source: string): boolean {
	const parts = node.children.filter((child): child is CstNode => isNode(child, 'nm'));
	const schemaPart = childNode(node, 'dbnm');
	const isQualified = schemaPart === undefined ? parts.length === 2 : !isEmpty(schemaPart);
	return isQualified && nameKey(dequote(textOf(source, parts[0]))) !== 'temp';
}

/**
 * `triggerStepAllocate`: the INSERT, UPDATE and DELETE of a trigger body cannot name a schema, unless the trigger is in the
 * schema `temp`. A TEMP trigger and a trigger named `temp.name` are there. A trigger with a name without a schema goes there when
 * its table is a temporary table, which only the schema of the database can tell. So the check reports the error only when the
 * trigger name or the table names another schema.
 */
function checkTriggerSteps(node: CstNode, source: string): CheckError | undefined {
	const declaration = childNode(node, 'trigger_decl');
	if (declaration === undefined || !isEmpty(childNode(declaration, 'temp'))) return undefined;
	const isNamedQualified = !isEmpty(childNode(declaration, 'dbnm'));
	const table = childNode(declaration, 'fullname');
	const isOtherSchema = isNamedQualified
		? hasOtherSchema(declaration, source)
		: table !== undefined && hasOtherSchema(table, source);
	if (!isOtherSchema) return undefined;
	const pending: CstElement[] = [...node.children];
	for (let element = pending.shift(); element !== undefined; element = pending.shift()) {
		if (element.type !== 'node') continue;
		if (element.kind === 'trigger_cmd') {
			const target = childNode(element, 'xfullname');
			if (target !== undefined && target.children.some((child) => child.type === 'token' && child.kind === 'DOT')) {
				return checkError(target, qualifiedNameMessage);
			}
			continue;
		}
		if (element.kind === 'trigger_cmd_list') pending.unshift(...element.children);
	}
	return undefined;
}

/** `sqlite3SrcListAppendFromTerm`: the first item of FROM cannot have ON or USING. */
function checkFromItem(node: CstNode): CheckError | undefined {
	const [prefix] = node.children;
	const condition = node.children[node.children.length - 1];
	if (!isNode(prefix, 'stl_prefix') || !isEmpty(prefix) || !isNode(condition, 'on_using') || isEmpty(condition)) {
		return undefined;
	}
	const [keyword] = condition.children;
	return checkError(
		condition,
		`a JOIN clause is required before ${keyword.type === 'token' && keyword.kind === 'ON' ? 'ON' : 'USING'}`,
	);
}

/** The folded names of the columns of a `columnlist` node, and the node that the set belongs to. */
interface ColumnNames {
	owner: CstNode;
	readonly names: Set<string>;
}

const columnNamesOf = new WeakMap<CstNode, ColumnNames>();

/** The `nm` node of the column of one level of `columnlist`. */
function columnNameOf(level: CstNode): CstNode | undefined {
	return childNode(level, 'columnname')?.children[0] as CstNode | undefined;
}

/**
 * `sqlite3AddColumn`: two columns of CREATE TABLE cannot have the same name. The list nests once per column, and the check runs on
 * each level, so a level takes over the set of names of the level inside it. A set is taken over only from its owner, so a level
 * that the parser checks a second time builds its set again.
 */
function checkColumnNames(node: CstNode, source: string): CheckError | undefined {
	const inner = childNode(node, 'columnlist');
	let entry = inner === undefined ? undefined : columnNamesOf.get(inner);
	if (inner !== undefined && (entry === undefined || entry.owner !== inner)) {
		const names = new Set<string>();
		for (let current: CstNode | undefined = inner; current !== undefined; current = childNode(current, 'columnlist')) {
			const column = columnNameOf(current);
			if (column !== undefined) names.add(nameKey(dequote(textOf(source, column))));
		}
		entry = { owner: inner, names };
	}
	entry ??= { owner: node, names: new Set() };
	entry.owner = node;
	columnNamesOf.set(node, entry);
	const last = columnNameOf(node);
	if (last === undefined) return undefined;
	const name = dequote(textOf(source, last));
	if (entry.names.has(nameKey(name))) return checkError(last, `duplicate column name: ${name}`);
	entry.names.add(nameKey(name));
	return undefined;
}

/** The PRIMARY KEY clauses of the columns and of the constraints of a table, in the order of the text. */
function primaryKeyClauses(root: CstElement, into: CstNode[]): void {
	// The walk uses its own stack, because the column list nests once per column.
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type !== 'node') continue;
		if (
			(element.kind === 'ccons' || element.kind === 'tcons') && element.children[0]?.type === 'token'
			&& element.children[0].kind === 'PRIMARY'
		) {
			into.push(element);
			continue;
		}
		for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
}

/** `sqlite3AddPrimaryKey`: a table has one PRIMARY KEY. The message names the table as the second part of a schema-qualified name. */
function checkPrimaryKeys(node: CstNode, source: string): CheckError | undefined {
	const [table, definition] = node.children;
	if (!isNode(table, 'create_table') || !isNode(definition, 'create_table_args')) return undefined;
	const clauses: CstNode[] = [];
	primaryKeyClauses(definition, clauses);
	if (clauses.length < 2) return undefined;
	const schema = childNode(table, 'dbnm');
	const name = schema !== undefined && !isEmpty(schema) ? childNode(schema, 'nm') : childNode(table, 'nm');
	if (name === undefined) return undefined;
	return checkError(clauses[1], `table "${dequote(textOf(source, name))}" has more than one primary key`);
}

function checkStatement(node: CstNode, source: string): CheckError | undefined {
	return checkPrimaryKeys(node, source) ?? checkTriggerSteps(node, source);
}

/** The checks of the SQLite dialect, keyed by the rule whose node they read. */
export const sqliteChecks: Readonly<Record<string, GrammarCheck>> = {
	table_option: checkTableOption,
	joinop: checkJoinType,
	expr: checkVariable,
	term: checkNumber,
	eidlist: checkNameList,
	tridxby: checkTriggerIndex,
	select: checkCompound,
	seltablist: checkFromItem,
	columnlist: checkColumnNames,
	cmd: checkStatement,
};
