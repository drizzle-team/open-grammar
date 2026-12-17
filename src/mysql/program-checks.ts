import type { CheckContext, CheckError, GrammarCheck } from '../core/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../core/types.ts';
import { findNodes, firstToken, isNode, isToken, mysqlChecks, nameOf, nodesOf, partsOf, syntaxError } from './checks.ts';
import { isComplete } from './definition-checks.ts';
import { nodeOf, syntaxErrorAfter, textOf, tokensOf } from './statement-checks.ts';

/** The SQLSTATE of each error of a program body, as the 9.7.4 server gives it. */
const sqlStates: Readonly<Record<number, string>> = {
	1059: '42000',
	1063: '42000',
	1074: '42000',
	1291: 'HY000',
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
	1357: '2F003',
	1363: 'HY000',
	1407: '42000',
	1413: '42000',
	1415: '0A000',
	1425: '42000',
	1426: '42000',
	1427: '42000',
	1439: '42000',
	1422: 'HY000',
	1445: 'HY000',
	1525: 'HY000',
	1576: 'HY000',
	1641: '42000',
	1818: 'HY000',
};


function programError(mysqlCode: number, message: string, element: CstElement): CheckError {
	return { kind: 'check', message, code: sqlStates[mysqlCode], start: element.start, end: element.end };
}

const programKinds = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT']);

/** The program that the stack of a check belongs to: its kind, and the event of a trigger. */
interface Program {
	readonly kind: string;
	readonly triggerEvent: string | null;
}

/**
 * The program of the statement on the stack, or null outside a program. The kind is among the first parts of CREATE
 * or ALTER, after an optional DEFINER, and the event of a trigger follows its name and BEFORE or AFTER.
 */
function programOf(context: CheckContext): Program | null {
	if (context.length === 0) return null;
	const first = context.at(0);
	if (!isToken(first, 'CREATE') && !isToken(first, 'ALTER')) return null;
	for (let index = 1; index < Math.min(context.length, 4); index++) {
		const element = context.at(index);
		if (element.type !== 'token' || !programKinds.has(element.kind)) continue;
		let triggerEvent: string | null = null;
		if (element.kind === 'TRIGGER') {
			for (let next = index + 1; next < Math.min(context.length, index + 6); next++) {
				const part = context.at(next);
				if (part.type === 'token' && (part.kind === 'INSERT' || part.kind === 'UPDATE' || part.kind === 'DELETE')) triggerEvent = part.kind;
			}
		}
		return { kind: element.kind, triggerEvent };
	}
	return null;
}

/** The declarations of one block: its variables, conditions, cursors and handlers, as the names that they declare. */
interface Block {
	readonly variables: Set<string>;
	readonly conditions: Set<string>;
	readonly cursors: Set<string>;
	/** The order of the kinds of declarations in the block: 0 for a variable or a condition, 1 for a cursor, 2 for a handler. */
	lastOrder: number;
	/** The condition values of the handlers of the block, for the check of a handler declared twice. */
	readonly handlerConditions: Set<string>;
}

interface Label {
	readonly name: string;
	/** BEGIN, LOOP, WHILE or REPEAT. */
	readonly statement: string;
}

/** What the stack of a check declares: the parameters of the routine, the blocks from the outside in, and the labels. */
interface Scope {
	readonly parameters: Set<string>;
	readonly blocks: Block[];
	readonly labels: Label[];
}

function lowerName(element: CstElement, source: string): string {
	return nameOf(element, source).toLowerCase();
}

function emptyBlock(): Block {
	return { variables: new Set(), conditions: new Set(), cursors: new Set(), lastOrder: 0, handlerConditions: new Set() };
}

/** The scope on the stack of a check. It reads the elements of the stack and the lists of declarations on it. */
function scopeOf(context: CheckContext, source: string): Scope {
	const scope: Scope = { parameters: new Set(), blocks: [], labels: [] };
	let previous: CstElement | undefined;
	for (let index = 0; index < context.length; index++) {
		const element = context.at(index);
		if (element.type === 'token') {
			if (element.kind === 'BEGIN' && !isToken(previous, 'XA')) scope.blocks.push(emptyBlock());
			// The statement of a handler has labels of its own: the labels around the handler are not in its scope.
			if (element.kind === 'HANDLER' && isToken(previous, 'CONTINUE') || element.kind === 'HANDLER' && isToken(previous, 'EXIT')) scope.labels.length = 0;
		} else if (element.kind === 'declaration_list') {
			const block = scope.blocks[scope.blocks.length - 1];
			if (block !== undefined) for (const item of element.children) if (isNode(item)) addDeclaration(block, item.children[0] as CstNode, source);
		} else if (element.kind === 'begin_label') {
			const next = index + 1 < context.length ? context.at(index + 1) : undefined;
			scope.labels.push({ name: lowerName(element.children[0], source), statement: next?.type === 'token' ? next.kind : '' });
		} else if (element.kind.endsWith('parameter_list') || element.kind === 'function_parameters') {
			for (const parameter of [...findNodes(element, 'procedure_parameter', () => false), ...findNodes(element, 'function_parameter', () => false)]) {
				scope.parameters.add(lowerName(nodesOf(parameter, 'identifier')[0], source));
			}
		}
		previous = element;
	}
	return scope;
}

function declarationKind(declaration: CstNode): 'variable' | 'condition' | 'cursor' | 'handler' {
	const second = declaration.children[1];
	if (isToken(second, 'CONTINUE') || isToken(second, 'EXIT')) return 'handler';
	if (isToken(declaration.children[2], 'CONDITION')) return 'condition';
	if (isToken(declaration.children[2], 'CURSOR')) return 'cursor';
	return 'variable';
}

function declaredNames(declaration: CstNode, source: string): CstNode[] {
	const kind = declarationKind(declaration);
	if (kind === 'handler') return [];
	if (kind === 'variable') return nodesOf(declaration.children[1] as CstNode, 'identifier');
	return [declaration.children[1] as CstNode];
}

function addDeclaration(block: Block, declaration: CstNode, source: string): void {
	const kind = declarationKind(declaration);
	const names = declaredNames(declaration, source).map((name) => lowerName(name, source));
	if (kind === 'variable') for (const name of names) block.variables.add(name);
	else if (kind === 'condition') for (const name of names) block.conditions.add(name);
	else if (kind === 'cursor') for (const name of names) block.cursors.add(name);
	else for (const condition of handlerConditions(declaration)) block.handlerConditions.add(conditionKey(condition, source));
	block.lastOrder = Math.max(block.lastOrder, kind === 'cursor' ? 1 : kind === 'handler' ? 2 : 0);
}

function handlerConditions(declaration: CstNode): CstNode[] {
	return findNodes(declaration, 'handler_condition', (node) => node.kind === 'program_statement');
}

/** A text that is the same for two condition values that name the same condition. */
function conditionKey(condition: CstNode, source: string): string {
	const value = nodesOf(condition, 'condition_value')[0];
	if (value !== undefined) {
		const last = lastTokenOf(value);
		return isToken(value.children[0], 'NUM') ? `error ${source.slice(last.start, last.end)}` : `state ${stringText(last, source)}`;
	}
	const name = nodesOf(condition, 'identifier')[0];
	return name !== undefined ? `name ${lowerName(name, source)}` : source.slice(condition.start, condition.end).toUpperCase().replace(/\s+/g, ' ');
}

function lastTokenOf(node: CstNode): CstToken {
	let current: CstElement = node;
	while (current.type === 'node') current = current.children[current.children.length - 1];
	return current;
}

/** The content of a string token without its quotes. */
function stringText(token: CstToken, source: string): string {
	const text = source.slice(token.start, token.end);
	return text.slice(1, -1);
}

function isDeclaredVariable(scope: Scope, name: string): boolean {
	return scope.parameters.has(name) || scope.blocks.some((block) => block.variables.has(name));
}

function isDeclaredCondition(scope: Scope, name: string): boolean {
	return scope.blocks.some((block) => block.conditions.has(name));
}

/** A name in a program body that must be a parameter or a local variable. Outside a program every such name is undeclared. */
function checkVariable(identifier: CstNode | undefined, source: string, context: CheckContext): CheckError | undefined {
	if (identifier === undefined) return undefined;
	if (programOf(context) !== null && isDeclaredVariable(scopeOf(context, source), lowerName(identifier, source))) return undefined;
	return programError(1327, `Undeclared variable: ${nameOf(identifier, source)}`, identifier);
}

/** A value of SQLSTATE has five letters or digits, and its class cannot be 00. */
function checkSqlState(value: CstNode, source: string): CheckError | undefined {
	const text = stringText(lastTokenOf(value), source);
	if (/^[0-9A-Z]{5}$/.test(text) && !text.startsWith('00')) return undefined;
	return programError(1407, `Bad SQLSTATE: '${text}'`, value);
}

// Labels.

function checkBeginLabel(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const name = lowerName(node.children[0], source);
	if (scopeOf(context, source).labels.some((label) => label.name === name)) return programError(1309, `Redefining label ${nameOf(node.children[0], source)}`, node);
	return undefined;
}

/** The end label of a labeled block or loop names the same label as its begin label, in any letter case. */
function checkEndLabel(node: CstNode, source: string): CheckError | undefined {
	const begin = nodeOf(node.children[0], 'begin_label');
	const end = node.children[node.children.length - 1];
	if (begin === undefined) return undefined;
	const endLabel = nodeOf(end, 'identifier') ?? (isNode(end) && end.children.length === 1 ? nodeOf(end.children[0], 'identifier') : undefined);
	if (endLabel === undefined || lowerName(endLabel, source) === lowerName(begin.children[0], source)) return undefined;
	return programError(1310, `End-label ${nameOf(endLabel, source)} without match`, endLabel);
}

// The statements of a body.

/** The statements that no program body can hold, with the word of the message of error 1314. HANDLER can be the whole body. */
function forbiddenWord(statement: CstNode, isInBlock: () => boolean): string | undefined {
	const first = statement.children[0];
	const firstWord = firstToken(statement)?.kind;
	if (nodeOf(first, 'maintenance_statement') !== undefined && firstWord === 'CHECK') return 'CHECK';
	if (nodeOf(first, 'handler_statement') !== undefined && isInBlock()) return 'HANDLER';
	const lock = nodeOf(first, 'lock_statement') ?? nodeOf(first, 'unlock_statement');
	if (lock !== undefined && !partsOf(lock).some((part) => isToken(part, 'INSTANCE'))) return lock.kind === 'lock_statement' ? 'LOCK' : 'UNLOCK';
	const load = nodeOf(first, 'load_statement');
	if (load !== undefined) return isToken(load.children[1], 'XML') ? 'LOAD XML' : 'LOAD DATA';
	if (firstWord === 'USE' || firstWord === 'HELP') return firstWord;
	if (nodeOf(first, 'alter_view_statement') !== undefined) return 'ALTER VIEW';
	return undefined;
}

/** A query or another statement that sends rows to the client. A query with INTO sends none. */
function returnsResultSet(statement: CstNode): boolean {
	const first = statement.children[0];
	const query = nodeOf(first, 'select_statement');
	if (query !== undefined) return findNodes(query, 'select_into', () => false).length === 0;
	if (nodeOf(first, 'show_statement') !== undefined || nodeOf(first, 'explain_statement') !== undefined) return true;
	if (nodeOf(first, 'maintenance_statement') !== undefined) return true;
	const words = statement.children.slice(0, 2).map((part) => (part.type === 'token' ? part.kind : ''));
	return (words[0] === 'CACHE' && words[1] === 'INDEX') || (words[0] === 'LOAD' && words[1] === 'INDEX');
}

const committingStatements = new Set(['create_user', 'alter_user', 'grant_statement', 'revoke_statement', 'alter_event', 'start_transaction', 'change_replication', 'start_replica', 'alter_instance', 'create_resource_group_statement', 'alter_resource_group_statement']);
const committingWords = new Set(['DROP USER', 'RENAME USER', 'CREATE ROLE', 'DROP ROLE', 'INSTALL PLUGIN', 'UNINSTALL PLUGIN', 'STOP REPLICA', 'STOP SLAVE']);

/** The statements of data definition, which commit unless they create or drop a temporary table. */
const definitionStatements = new Set([
	'create_table_statement', 'alter_table_statement', 'drop_object_statement', 'rename_table_statement', 'truncate_statement', 'create_index_statement',
	'drop_index_statement', 'create_view_statement', 'create_database_statement', 'alter_database_statement', 'create_tablespace_statement',
	'alter_tablespace_statement', 'logfile_group_statement', 'create_server_statement', 'alter_server_statement', 'drop_server_statement',
	'create_spatial_reference_system_statement', 'drop_spatial_reference_system_statement',
]);

/** A statement that commits the transaction, which a function or a trigger cannot hold. */
function commits(statement: CstNode): boolean {
	const first = statement.children[0];
	if (isNode(first) && committingStatements.has(first.kind)) return true;
	if (isNode(first) && definitionStatements.has(first.kind)) return !tokensOf(first).slice(0, 3).some((token) => token.kind === 'TEMPORARY');
	if (nodeOf(first, 'commit_statement') !== undefined) return true;
	const rollback = nodeOf(first, 'rollback_statement');
	if (rollback !== undefined) return !partsOf(rollback).some((part) => isToken(part, 'TO'));
	const dropped = nodeOf(first, 'drop_program');
	if (dropped !== undefined) return isToken(dropped.children[1], 'TRIGGER') || isToken(dropped.children[1], 'EVENT');
	const words = statement.children.slice(0, 2).map((part) => (part.type === 'token' ? part.kind : ''));
	return committingWords.has(words.join(' '));
}

/**
 * The statements that a function or a trigger cannot hold, as the error that the servers give for them, with its
 * rank: the servers report these errors after the whole program parses, dynamic SQL first, then a result set, a commit,
 * FLUSH and RESET, and SET autocommit, whatever their order in the body.
 */
function functionError(statement: CstNode, program: Program, source: string): { readonly rank: number; readonly error: CheckError } | undefined {
	const error = functionErrorOf(statement, program, source);
	if (error === undefined) return undefined;
	const rank = error.message.startsWith('Dynamic') ? 0 : error.message.startsWith('Not allowed to return') ? 1 : error.message.startsWith('Explicit') ? 2 : error.message.includes('is not allowed') ? 3 : 4;
	return { rank, error };
}

function functionErrorOf(statement: CstNode, program: Program, source: string): CheckError | undefined {
	const first = statement.children[0];
	const firstWord = firstToken(statement)?.kind ?? '';
	if (returnsResultSet(statement)) return programError(1415, `Not allowed to return a result set from a ${program.kind === 'TRIGGER' ? 'trigger' : 'function'}`, statement);
	if (commits(statement)) return programError(1422, 'Explicit or implicit commit is not allowed in stored function or trigger.', statement);
	if (nodeOf(first, 'prepare_statement') !== undefined || nodeOf(first, 'execute_statement') !== undefined || ((firstWord === 'DEALLOCATE' || firstWord === 'DROP') && isToken(statement.children[1], 'PREPARE'))) {
		return programError(1336, 'Dynamic SQL is not allowed in stored function or trigger', statement);
	}
	if (nodeOf(first, 'flush_statement') !== undefined) return programError(1336, 'FLUSH is not allowed in stored function or trigger', statement);
	if (nodeOf(first, 'reset_statement') !== undefined) return programError(1336, 'RESET is not allowed in stored function or trigger', statement);
	const set = nodeOf(first, 'set_statement');
	if (set !== undefined) {
		const setsPassword = isToken(set.children[1], 'PASSWORD');
		const setsAutocommit = findNodes(set, 'variable_name', () => false).some((name) => source.slice(name.start, name.end).toLowerCase() === 'autocommit');
		if (setsPassword || setsAutocommit) return programError(1445, 'Not allowed to set autocommit from a stored function or trigger', statement);
	}
	return undefined;
}

/** A statement of a body: the statements that a program kind cannot hold, LEAVE, ITERATE, RETURN, OPEN and CLOSE. */
function checkProgramStatement(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const first = node.children[0];
	const program = programOf(context);
	if (program === null) return undefined;
	const statement = nodeOf(first, 'statement');
	if (statement !== undefined) {
		const inner = statement.children[0];
		const changed = nodeOf(inner, 'alter_routine') ?? nodeOf(inner, 'drop_program');
		const routineWord = changed?.children[1];
		if (routineWord !== undefined && (isToken(routineWord, 'PROCEDURE') || isToken(routineWord, 'FUNCTION'))) {
			return programError(1357, `Can't drop or alter a ${routineWord.kind} from within another stored routine`, statement);
		}
		const word = forbiddenWord(statement, () => scopeOf(context, source).blocks.length > 0);
		if (word !== undefined) return programError(1314, `${word} is not allowed in stored procedures`, statement);
		return undefined;
	}
	if (isToken(first, 'LEAVE') || isToken(first, 'ITERATE')) {
		const name = lowerName(node.children[1], source);
		const isLoop = isToken(first, 'ITERATE');
		const found = scopeOf(context, source).labels.some((label) => label.name === name && (!isLoop || label.statement !== 'BEGIN'));
		return found ? undefined : programError(1308, `${first.kind} with no matching label: ${nameOf(node.children[1], source)}`, node);
	}
	if (isToken(first, 'OPEN') || isToken(first, 'CLOSE')) return checkCursor(node.children[1], source, context);
	return undefined;
}

function checkCursor(name: CstElement, source: string, context: CheckContext): CheckError | undefined {
	const key = lowerName(name, source);
	if (scopeOf(context, source).blocks.some((block) => block.cursors.has(key))) return undefined;
	return programError(1324, `Undefined CURSOR: ${nameOf(name, source)}`, name);
}

function checkReturn(node: CstNode, _source: string, context: CheckContext): CheckError | undefined {
	const program = programOf(context);
	return program !== null && program.kind !== 'FUNCTION' ? programError(1313, 'RETURN is only allowed in a FUNCTION', node) : undefined;
}

function checkFetch(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const cursor = nodesOf(node, 'identifier')[0];
	const error = checkCursor(cursor, source, context);
	if (error !== undefined) return error;
	for (const target of nodesOf(nodesOf(node, 'fetch_into')[0], 'identifier')) {
		const targetError = checkVariable(target, source, context);
		if (targetError !== undefined) return targetError;
	}
	return undefined;
}

// Declarations.

/** The block of a declaration: the declarations before it in the innermost block on the stack. */
function currentBlock(context: CheckContext, source: string): Block {
	const block = emptyBlock();
	for (let index = context.length - 1; index >= 0; index--) {
		const element = context.at(index);
		const declarations = nodeOf(element, 'declaration_list');
		if (declarations !== undefined) {
			for (const item of declarations.children) if (isNode(item)) addDeclaration(block, item.children[0] as CstNode, source);
			return block;
		}
		if (isToken(element, 'BEGIN')) return block;
	}
	return block;
}

function checkDeclaration(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const kind = declarationKind(node);
	const block = currentBlock(context, source);
	const order = kind === 'cursor' ? 1 : kind === 'handler' ? 2 : 0;
	if (order === 0 && block.lastOrder > 0) return programError(1337, 'Variable or condition declaration after cursor or handler declaration', node);
	if (order === 1 && block.lastOrder > 1) return programError(1338, 'Cursor declaration after handler declaration', node);
	if (kind === 'handler') return checkHandler(node, block, source, context);
	const seen = kind === 'variable' ? block.variables : kind === 'condition' ? block.conditions : block.cursors;
	const message = kind === 'variable' ? 'Duplicate variable' : kind === 'condition' ? 'Duplicate condition' : 'Duplicate cursor';
	const code = kind === 'variable' ? 1331 : kind === 'condition' ? 1332 : 1333;
	for (const name of declaredNames(node, source)) {
		const key = lowerName(name, source);
		if (seen.has(key)) return programError(code, `${message}: ${nameOf(name, source)}`, name);
		seen.add(key);
	}
	if (kind === 'condition') return checkConditionValue(nodesOf(node, 'condition_value')[0], source);
	return undefined;
}

function checkConditionValue(value: CstNode, source: string): CheckError | undefined {
	if (isToken(value.children[0], 'NUM')) {
		const text = source.slice(value.start, value.end);
		return Number(text) === 0 ? programError(1525, `Incorrect CONDITION value: '${text}'`, value) : undefined;
	}
	return checkSqlState(value, source);
}

function checkHandler(node: CstNode, block: Block, source: string, context: CheckContext): CheckError | undefined {
	const seen = new Set(block.handlerConditions);
	for (const condition of handlerConditions(node)) {
		const value = nodesOf(condition, 'condition_value')[0];
		const error = value !== undefined ? checkConditionValue(value, source) : undefined;
		if (error !== undefined) return error;
		const name = nodesOf(condition, 'identifier')[0];
		if (name !== undefined && !isDeclaredCondition(scopeOf(context, source), lowerName(name, source)) && !block.conditions.has(lowerName(name, source))) {
			return programError(1319, `Undefined CONDITION: ${nameOf(name, source)}`, name);
		}
		const key = conditionKey(condition, source);
		if (seen.has(key)) return programError(1413, 'Duplicate handler declared in the same block', condition);
		seen.add(key);
	}
	return undefined;
}

// The parameters and the routines.

function checkParameters(node: CstNode, source: string): CheckError | undefined {
	const seen = new Set<string>();
	for (const parameter of node.children) {
		if (!isNode(parameter)) continue;
		const name = nodesOf(parameter, 'identifier')[0];
		const key = lowerName(name, source);
		if (seen.has(key)) return programError(1330, `Duplicate parameter: ${nameOf(name, source)}`, name);
		seen.add(key);
	}
	return undefined;
}

/**
 * The errors of a function or a trigger that the servers raise after the whole statement parses: the statements that
 * it cannot hold, by their rank, and then a function in SQL without RETURN.
 */
function checkProgramBody(kind: string, body: CstNode, source: string): CheckError | undefined {
	let first: { readonly rank: number; readonly error: CheckError } | undefined;
	const pending: CstElement[] = [body];
	while (pending.length > 0) {
		const element = pending.pop()!;
		if (element.type !== 'node') continue;
		if (element.kind === 'statement') {
			const found = functionError(element, { kind, triggerEvent: null }, source);
			if (found !== undefined && (first === undefined || found.rank < first.rank || (found.rank === first.rank && found.error.start < first.error.start))) first = found;
		}
		for (const child of element.children) pending.push(child);
	}
	return first?.error;
}

function checkTrigger(node: CstNode, source: string): CheckError | undefined {
	return isComplete(node, source) ? checkProgramBody('TRIGGER', node, source) : undefined;
}

/** A stored function in SQL needs a RETURN statement. A walk without recursion finds it, also in deep bodies. */
function checkFunction(node: CstNode, source: string): CheckError | undefined {
	const rest = nodesOf(node, 'function_rest')[0];
	if (rest === undefined || !isNode(rest.children[0], 'function_parameters') || !isComplete(node, source)) return undefined;
	const bodyError = checkProgramBody('FUNCTION', rest, source);
	if (bodyError !== undefined) return bodyError;
	const tail = nodesOf(rest, 'routine_tail')[0];
	const body = tail === undefined ? undefined : findNodes(tail, 'routine_body', (child) => child.kind === 'routine_body')[0];
	if (body === undefined || isToken(body.children[0], 'AS')) return undefined;
	const pending: CstElement[] = [body];
	while (pending.length > 0) {
		const element = pending.pop()!;
		if (element.type !== 'node') continue;
		if (element.kind === 'return_statement') return undefined;
		for (const child of element.children) pending.push(child);
	}
	const name = nodesOf(node, 'qualified_name')[0];
	return programError(1320, `No RETURN found in FUNCTION ${source.slice(name.start, name.end)}`, node);
}

/** A body after AS is the text of a program in a language other than SQL, which a LANGUAGE characteristic names. */
function checkRoutineLanguage(node: CstNode, source: string): CheckError | undefined {
	const body = nodesOf(node, 'routine_body')[0];
	if (body === undefined || !isToken(body.children[0], 'AS')) return undefined;
	const languages = findNodes(node, 'routine_characteristic', (child) => child.kind === 'routine_body').filter((characteristic) => isToken(characteristic.children[0], 'LANGUAGE'));
	const language = languages[languages.length - 1];
	if (language !== undefined && firstToken(language.children[1])?.kind !== 'SQL') return undefined;
	return syntaxError(body.children[1], source);
}

// SIGNAL, RESIGNAL and GET DIAGNOSTICS.

function checkSignalCondition(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	if (isToken(node.children[0], 'SQLSTATE')) return checkSqlState(node, source);
	const name = node.children[0] as CstNode;
	const isDeclared = programOf(context) !== null && isDeclaredCondition(scopeOf(context, source), lowerName(name, source));
	return isDeclared ? undefined : programError(1319, `Undefined CONDITION: ${nameOf(name, source)}`, name);
}

function checkSignalInformation(node: CstNode, source: string): CheckError | undefined {
	const seen = new Set<string>();
	for (const name of findNodes(node, 'condition_item_name', () => false)) {
		const key = source.slice(name.start, name.end).toUpperCase();
		if (seen.has(key)) return programError(1641, `Duplicate condition information item '${key}'`, name);
		seen.add(key);
	}
	return undefined;
}

function checkDiagnosticsTarget(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	return checkVariable(nodeOf(node.children[0], 'identifier'), source, context);
}

// Triggers.

/** NEW is not in a DELETE trigger, and OLD is not in an INSERT trigger. */
function checkTriggerRow(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const parts = node.children.filter((child) => child.type === 'node');
	if (parts.length !== 2) return undefined;
	const row = source.slice(parts[0].start, parts[0].end).toUpperCase();
	if (row !== 'NEW' && row !== 'OLD') return undefined;
	const program = programOf(context);
	if (program === null || program.triggerEvent === null) return undefined;
	if (row === 'NEW' && program.triggerEvent === 'DELETE') return programError(1363, 'There is no NEW row in on DELETE trigger', node);
	if (row === 'OLD' && program.triggerEvent === 'INSERT') return programError(1363, 'There is no OLD row in on INSERT trigger', node);
	return undefined;
}

// The checks of the queries that name local variables.

/** In a program body, a name in LIMIT, INTO or a count of a window function is a declared parameter or local variable. */
function scoped(check: GrammarCheck, namesOf: (node: CstNode) => CstNode[]): GrammarCheck {
	return (node, source, context) => {
		if (programOf(context) === null) return check(node, source, context);
		for (const name of namesOf(node).sort((left, right) => left.start - right.start)) {
			const error = checkVariable(name, source, context);
			if (error !== undefined) return error;
		}
		return undefined;
	};
}

/** The count of NTILE or the offset of LEAD and LAG when it is a name. The other errors of these calls come from `checks.ts`. */
function windowCountCheck(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const error = mysqlChecks.window_function_call(node, source, context);
	if (error === undefined || programOf(context) === null || !error.message.startsWith('Undeclared variable: ')) return error;
	const name = findNodes(node, 'identifier', () => false).find((identifier) => identifier.start === error.start);
	return name !== undefined && isDeclaredVariable(scopeOf(context, source), lowerName(name, source)) ? undefined : error;
}

// The data types of parameters, return values and local variables.

/** The groups of the type names, by the words of the name. */
const integerTypes = new Set(['TINYINT', 'SMALLINT', 'MEDIUMINT', 'INT', 'INTEGER', 'BIGINT', 'INT1', 'INT2', 'INT3', 'INT4', 'INT8', 'MIDDLEINT']);
const decimalTypes = new Set(['DECIMAL', 'DEC', 'NUMERIC', 'FIXED']);
const doubleTypes = new Set(['DOUBLE', 'DOUBLE PRECISION', 'REAL', 'FLOAT8']);
const temporalTypes = new Set(['DATETIME', 'TIME', 'TIMESTAMP']);
const charTypes = new Set(['CHAR', 'CHARACTER', 'NCHAR', 'NATIONAL CHAR', 'NATIONAL CHARACTER']);
const varcharTypes = new Set(['VARCHAR', 'NVARCHAR', 'NATIONAL VARCHAR', 'NCHAR VARCHAR', 'CHAR VARYING', 'CHARACTER VARYING', 'NCHAR VARYING', 'NATIONAL CHAR VARYING', 'NATIONAL CHARACTER VARYING']);
const textTypes = new Set(['TINYTEXT', 'TEXT', 'MEDIUMTEXT', 'LONGTEXT', 'LONG', 'LONG VARCHAR']);
const numericAttributes = new Set(['SIGNED', 'UNSIGNED', 'ZEROFILL']);
const stringAttributes = new Set(['CHARACTER', 'CHAR', 'CHARSET', 'COLLATE', 'BINARY', 'ASCII', 'UNICODE', 'BYTE']);

/** The numbers that a type takes in parentheses: the least and the most count, and whether it needs them. */
interface TypeShape {
	readonly least: number;
	readonly most: number;
	readonly attributes: ReadonlySet<string>;
}

function shapeOf(name: string): TypeShape {
	if (integerTypes.has(name)) return { least: 0, most: 1, attributes: numericAttributes };
	if (decimalTypes.has(name) || name === 'FLOAT' || name === 'FLOAT4') return { least: 0, most: 2, attributes: numericAttributes };
	if (doubleTypes.has(name)) return { least: 0, most: 2, attributes: numericAttributes };
	if (name === 'BIT' || temporalTypes.has(name) || name === 'YEAR' || name === 'BINARY' || name === 'BLOB' || name === 'VECTOR') return { least: 0, most: 1, attributes: new Set() };
	if (charTypes.has(name) || name === 'TEXT') return { least: 0, most: 1, attributes: stringAttributes };
	if (varcharTypes.has(name)) return { least: 1, most: 1, attributes: stringAttributes };
	if (name === 'VARBINARY') return { least: 1, most: 1, attributes: new Set() };
	if (name === 'ENUM' || name === 'SET') return { least: 1, most: Infinity, attributes: stringAttributes };
	if (textTypes.has(name)) return { least: 0, most: 0, attributes: stringAttributes };
	return { least: 0, most: 0, attributes: new Set() };
}

/**
 * The numbers and the attributes of a data type, with the errors of the servers: a missing or extra number is a syntax
 * error, and a number out of its range is the error of the type.
 */
function checkParameterType(node: CstNode, source: string): CheckError | undefined {
	const typeName = nodesOf(node, 'type_name')[0];
	const name = typeName.children.map((word) => (word.type === 'token' ? word.kind : textOf(word, source).toUpperCase())).join(' ');
	const shape = shapeOf(name);
	const typeArguments = nodesOf(node, 'type_arguments')[0];
	const values = typeArguments === undefined ? [] : partsOf(typeArguments).filter((part) => !isToken(part, ',') && !isToken(part, '(') && !isToken(part, ')'));
	if (typeArguments === undefined && shape.least > 0) return syntaxErrorAfter(typeName, source);
	if (typeArguments !== undefined) {
		if (shape.most === 0) return syntaxError(typeArguments, source);
		const separators = tokensOf(typeArguments).filter((token) => token.kind === ',');
		if (values.length > shape.most) return syntaxError(separators[shape.most - 1], source);
		if (doubleTypes.has(name) && values.length === 1) return syntaxError(lastTokenOf(typeArguments), source);
		const isList = name === 'ENUM' || name === 'SET';
		const wrong = values.find((value) => (isList ? !isNode(value, 'string_constant') : !isToken(value, 'NUM')));
		if (wrong !== undefined) return syntaxError(wrong, source);
		const error = isList ? checkTypeValues(name, values, source) : checkTypeNumbers(name, values.map((value) => Number(textOf(value, source))), node, hasCharset(node));
		if (error !== undefined) return error;
	}
	for (const attribute of nodesOf(nodesOf(node, 'type_attribute_list')[0] ?? node, 'type_attribute')) {
		if (!shape.attributes.has(firstToken(attribute)!.kind)) return syntaxError(attribute, source);
	}
	return undefined;
}

function hasCharset(node: CstNode): boolean {
	return findNodes(node, 'type_attribute', () => false).some((attribute) => firstToken(attribute)!.kind !== 'COLLATE' && attribute.children.length > 1);
}

function checkTypeValues(name: string, values: readonly CstElement[], source: string): CheckError | undefined {
	const seen = new Set<string>();
	for (const value of values) {
		const text = stringText(lastTokenOf(value as CstNode), source);
		if (seen.has(text.toLowerCase())) return programError(1291, `Column '' has duplicated value '${text}' in ${name}`, value);
		seen.add(text.toLowerCase());
	}
	return undefined;
}

function checkTypeNumbers(name: string, numbers: readonly number[], node: CstNode, isCharsetGiven: boolean): CheckError | undefined {
	const [first, second] = numbers;
	const tooBig = (max: number) => programError(1439, `Display width out of range for column '' (max = ${max})`, node);
	const tooLong = (max: number) => programError(1074, `Column length too big for column '' (max = ${max}); use BLOB or TEXT instead`, node);
	if (integerTypes.has(name)) return first > 255 ? tooBig(255) : undefined;
	if (name === 'BIT') return first > 64 ? tooBig(64) : undefined;
	if (temporalTypes.has(name)) return first > 6 ? programError(1426, `Too-big precision ${first} specified for ''. Maximum is 6.`, node) : undefined;
	if (name === 'YEAR') return first !== 4 ? programError(1818, 'Invalid display width. Use YEAR instead.', node) : undefined;
	if (charTypes.has(name) || name === 'BINARY') return first > 255 ? tooLong(255) : undefined;
	if (varcharTypes.has(name)) return first > 16383 && !isCharsetGiven ? tooLong(16383) : undefined;
	if (name === 'VARBINARY') return first > 65535 ? tooLong(65535) : undefined;
	if (name === 'BLOB' || name === 'TEXT') return first > 4294967295 ? tooBig(4294967295) : undefined;
	if ((name === 'FLOAT' || name === 'FLOAT4') && second === undefined) return first > 53 ? programError(1063, "Incorrect column specifier for column ''", node) : undefined;
	if (decimalTypes.has(name) && first > 65) return programError(1426, `Too-big precision ${first} specified for ''. Maximum is 65.`, node);
	if (!decimalTypes.has(name) && first > 255) return tooBig(255);
	if (second !== undefined && second > 30) return programError(1425, `Too big scale ${second} specified for column ''. Maximum is 30.`, node);
	if (second !== undefined && first < second) return programError(1427, "For float(M,D), double(M,D) or decimal(M,D), M must be >= D (column '').", node);
	return undefined;
}




/**
 * CREATE of a program inside a program body. The servers stop at its name, before its body, and at the parameters of a
 * function, because a function of a library can stand in a body.
 */
function nestedProgramError(kind: string, index: number, node: CstNode, context: CheckContext): CheckError | undefined {
	if (index < 4 || programOf(context) === null) return undefined;
	const before = context.at(index - 1);
	const createIndex = isToken(before, 'CREATE') ? index - 1 : isNode(before) && before.kind.endsWith('definer_clause') ? index - 2 : -1;
	const isCreate = createIndex > 0 && isToken(context.at(createIndex), 'CREATE') && !isToken(context.at(createIndex - 1), 'SHOW');
	if (!isCreate) return undefined;
	if (kind === 'EVENT') return programError(1576, 'Recursion of EVENT DDL statements is forbidden when body is present', node);
	return programError(1303, `Can't create a ${kind} from within another stored routine`, node);
}

function checkNestedFunction(node: CstNode, _source: string, context: CheckContext): CheckError | undefined {
	for (let index = context.length - 1; index >= 0; index--) {
		const element = context.at(index);
		if (isToken(element, 'FUNCTION')) return nestedProgramError('FUNCTION', index, node, context);
	}
	return undefined;
}

/** The name of a routine, a trigger or an event has at most 64 characters. */
function checkProgramName(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	let index = context.length - 1;
	let previous = index >= 0 ? context.at(index) : undefined;
	if (isNode(previous) && previous.kind.endsWith('exists')) previous = --index >= 0 ? context.at(index) : undefined;
	if (previous === undefined || previous.type !== 'token' || !programKinds.has(previous.kind)) return undefined;
	if (previous.kind !== 'FUNCTION') {
		const nested = nestedProgramError(previous.kind, index, node, context);
		if (nested !== undefined) return nested;
	}
	for (const part of nodesOf(node, 'identifier')) {
		const name = nameOf(part, source);
		if ([...name].length > 64) return programError(1059, `Identifier name '${name}' is too long`, part);
	}
	return undefined;
}

/** The checks of program bodies, keyed by rule name. Some of them extend a check of `checks.ts` with the declared names. */
export const programChecks: Readonly<Record<string, GrammarCheck>> = {
	begin_label: checkBeginLabel,
	parameter_type: checkParameterType,
	qualified_name: checkProgramName,
	block: checkEndLabel,
	loop_statement: checkEndLabel,
	while_statement: checkEndLabel,
	repeat_statement: checkEndLabel,
	program_statement: checkProgramStatement,
	return_statement: checkReturn,
	fetch_statement: checkFetch,
	declaration: checkDeclaration,
	procedure_parameter_list: checkParameters,
	function_parameter_list: checkParameters,
	create_function: checkFunction,
	create_trigger: checkTrigger,
	function_parameters: checkNestedFunction,
	routine_tail: checkRoutineLanguage,
	signal_condition: checkSignalCondition,
	signal_statement: checkSignalInformation,
	resignal_statement: checkSignalInformation,
	diagnostics_target: checkDiagnosticsTarget,
	column_ref: checkTriggerRow,
	variable_name: checkTriggerRow,
	select_limit: scoped(mysqlChecks.select_limit, (node) => findNodes(node, 'identifier', () => false)),
	select_into: scoped(mysqlChecks.select_into, (node) => nodesOf(node, 'identifier')),
	window_function_call: windowCountCheck,
};
