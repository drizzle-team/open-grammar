import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { buildStatementNode } from '../builder.ts';
import { createNodeOf, createNodeOfAt, findNode, isNodePart, isTokenPart, nodeOf, nodePartsOf, partsOf, tokenPartsOf, wordsOf, type BuildContext } from '../cst.ts';
import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import type { Expression, LocalVariable } from '../types/expressions.ts';
import type {
	Block,
	ConditionalBranch,
	Declaration,
	EventSchedule,
	EventStatus,
	HandlerCondition,
	ProgramDefinitionStatement,
	ProgramStatement,
	ProgramText,
	RoutineCharacteristic,
	RoutineParameter,
	SignalItem,
} from '../types/programs.ts';
import { buildBinaryValue, buildColumnReference, buildExpression, buildUserVariable, intervalUnitOf } from './expressions.ts';
import { buildStringConstant, nameListOf, nameOf, qualifiedNameOf } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildDefiner, camelCaseOf, hasIfNotExistsOf } from './security.ts';
import { buildParameterType } from './types.ts';

/** The context with more names of parameters and local variables. */
function withNames(ctx: BuildContext, names: readonly string[]): BuildContext {
	if (names.length === 0) return ctx;
	return { ...ctx, localNames: new Set([...ctx.localNames, ...names.map((name) => name.toLowerCase())]) };
}

function buildParameters(ctx: BuildContext, node: CstNode | null): RoutineParameter[] {
	if (node === null) return [];
	return [...nodePartsOf(node, 'procedure_parameter'), ...nodePartsOf(node, 'function_parameter')]
		.sort((left, right) => left.start - right.start)
		.map((parameter) => {
			const words = wordsOf(parameter);
			const { type, collation } = buildParameterType(ctx, nodeOf(parameter, 'parameter_type'));
			const mode = words.includes('INOUT') ? 'inOut' : words.includes('OUT') ? 'out' : words.includes('IN') ? 'in' : null;
			return createNodeOf(parameter, { kind: 'routineParameter', mode, name: nameOf(ctx, nodeOf(parameter, 'identifier')), type, collation });
		});
}

function buildCharacteristic(ctx: BuildContext, node: CstNode): RoutineCharacteristic {
	const words = wordsOf(node);
	switch (words[0]) {
		case 'COMMENT':
			return createNodeOf(node, { kind: 'routineComment', comment: buildStringConstant(ctx, nodeOf(node, 'string_constant')) });
		case 'LANGUAGE': {
			const name = findNode(node, 'identifier');
			return createNodeOf(node, { kind: 'routineLanguage', language: name === null ? tokenPartsOf(node)[1].kind : nameOf(ctx, name) });
		}
		case 'DETERMINISTIC':
			return createNodeOf(node, { kind: 'routineDeterminism', isDeterministic: findNode(node, 'not_keyword') === null });
		case 'CONTAINS':
			return createNodeOf(node, { kind: 'routineDataAccess', access: 'containsSql' });
		case 'NO':
			return createNodeOf(node, { kind: 'routineDataAccess', access: 'noSql' });
		case 'READS':
			return createNodeOf(node, { kind: 'routineDataAccess', access: 'readsSqlData' });
		case 'MODIFIES':
			return createNodeOf(node, { kind: 'routineDataAccess', access: 'modifiesSqlData' });
		case 'SQL':
			return createNodeOf(node, { kind: 'routineSecurity', security: words.includes('DEFINER') ? 'definer' : 'invoker' });
		case 'USING':
			return createNodeOf(node, {
				kind: 'routineLibraries',
				libraries: nodePartsOf(node, 'library_reference').map((library) => {
					const alias = findNode(library, 'identifier');
					return createNodeOf(library, { kind: 'libraryReference', name: qualifiedNameOf(ctx, nodeOf(library, 'qualified_name')), alias: alias === null ? null : nameOf(ctx, alias) });
				}),
			});
	}
	if (findNode(node, 'not_keyword') !== null) return createNodeOf(node, { kind: 'routineDeterminism', isDeterministic: false });
	throw unexpectedNode(node);
}

function buildCharacteristics(ctx: BuildContext, node: CstNode | null): RoutineCharacteristic[] {
	return node === null ? [] : nodePartsOf(node, 'routine_characteristic').map((item) => buildCharacteristic(ctx, item));
}

/** The text of a program in another language, or the bytes of a library. */
function buildProgramText(ctx: BuildContext, node: CstNode): ProgramText {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'string_constant')) return buildStringConstant(ctx, first);
	if (isTokenPart(first, 'DOLLAR_QUOTED_STRING')) {
		const text = textOf(ctx.source, first);
		const tagEnd = text.indexOf('$', 1) + 1;
		return createNodeOf(node, { kind: 'stringLiteral', value: text.slice(tagEnd, text.length - tagEnd), characterSet: null });
	}
	return buildBinaryValue(ctx, node, parts);
}

/** A `routine_body`: a statement of SQL, or AS and the text of a program. */
function buildRoutineBody(ctx: BuildContext, node: CstNode): ProgramStatement | ProgramText {
	const text = findNode(node, 'program_text');
	if (text !== null) return buildProgramText(ctx, text);
	return buildProgramStatement(ctx, nodeOf(node, 'program_statement'));
}

function buildStatementList(ctx: BuildContext, node: CstNode | null): ProgramStatement[] {
	if (node === null) return [];
	return nodePartsOf(node, 'terminated_statement').map((item) => buildProgramStatement(ctx, nodeOf(item, 'program_statement')));
}

function labelOf(ctx: BuildContext, node: CstNode): string | null {
	const label = findNode(node, 'begin_label');
	return label === null ? null : nameOf(ctx, nodeOf(label, 'identifier'));
}

function buildCondition(ctx: BuildContext, node: CstNode): HandlerCondition {
	const value = findNode(node, 'condition_value');
	if (value !== null || node.kind === 'condition_value') {
		const condition = value ?? node;
		const string = findNode(condition, 'string_constant');
		if (string !== null) return createNodeOf(condition, { kind: 'sqlStateCondition', sqlState: buildStringConstant(ctx, string).value });
		return createNodeOf(condition, { kind: 'errorCondition', code: Number(textOf(ctx.source, tokenPartsOf(condition)[0])) });
	}
	const name = findNode(node, 'identifier');
	if (name !== null) return createNodeOf(node, { kind: 'namedCondition', name: nameOf(ctx, name) });
	const words = wordsOf(node);
	return createNodeOf(node, { kind: 'conditionClass', conditionClass: words.includes('SQLWARNING') ? 'sqlWarning' : words.includes('SQLEXCEPTION') ? 'sqlException' : 'notFound' });
}

/** The declarations of a block, and the names of the variables that they declare, which the statements after them see. */
function buildDeclarations(ctx: BuildContext, node: CstNode | null): { declarations: Declaration[]; context: BuildContext } {
	let context = ctx;
	const declarations: Declaration[] = [];
	if (node === null) return { declarations, context };
	for (const item of nodePartsOf(node, 'terminated_declaration')) {
		const declaration = nodeOf(item, 'declaration');
		const words = wordsOf(declaration);
		if (words.includes('HANDLER')) {
			declarations.push(
				createNodeOf(declaration, {
					kind: 'declareHandler',
					action: words.includes('EXIT') ? 'exit' : 'continue',
					conditions: nodePartsOf(declaration, 'handler_condition').map((condition) => buildCondition(context, condition)),
					statement: buildProgramStatement(context, nodeOf(declaration, 'program_statement')),
				}),
			);
		} else if (words.includes('CONDITION')) {
			const condition = buildCondition(context, nodeOf(declaration, 'condition_value'));
			if (condition.kind !== 'errorCondition' && condition.kind !== 'sqlStateCondition') throw unexpectedNode(declaration);
			declarations.push(createNodeOf(declaration, { kind: 'declareCondition', name: nameOf(ctx, nodeOf(declaration, 'identifier')), condition }));
		} else if (words.includes('CURSOR')) {
			declarations.push(createNodeOf(declaration, { kind: 'declareCursor', name: nameOf(ctx, nodeOf(declaration, 'identifier')), query: buildSelectStatement(context, nodeOf(declaration, 'select_statement')) }));
		} else {
			const names = nameListOf(ctx, nodeOf(declaration, 'name_list'));
			const { type, collation } = buildParameterType(ctx, nodeOf(declaration, 'parameter_type'));
			const value = findNode(declaration, 'expression');
			declarations.push(createNodeOf(declaration, { kind: 'declareVariables', names, type, collation, default: value === null ? null : buildExpression(context, value) }));
			context = withNames(context, names);
		}
	}
	return { declarations, context };
}

function buildBlock(ctx: BuildContext, node: CstNode): Block {
	const content = nodeOf(node, 'block_content');
	const { declarations, context } = buildDeclarations(ctx, findNode(content, 'declaration_list'));
	return createNodeOf(node, { kind: 'block', label: labelOf(ctx, node), declarations, statements: buildStatementList(context, findNode(content, 'program_statement_list')) });
}

/** The branches of IF or CASE, which nest to the right, without recursion. */
function buildBranches(ctx: BuildContext, node: CstNode, first: { condition: Expression; start: number } | null, branchKind: string): { branches: ConditionalBranch[]; otherwise: ProgramStatement[] } {
	const branches: ConditionalBranch[] = [];
	let otherwise: ProgramStatement[] = [];
	let pending: { condition: Expression; start: number } | null = first;
	let current: CstNode | null = node;
	while (current !== null) {
		const parts = partsOf(current);
		let next: CstNode | null = null;
		for (let index = 0; index < parts.length; index++) {
			const part = parts[index];
			if (isTokenPart(part, 'WHEN', 'ELSEIF')) {
				pending = { condition: buildExpression(ctx, parts[index + 1] as CstNode), start: part.start };
			} else if (isNodePart(part, 'program_statement_list')) {
				const statements = buildStatementList(ctx, part);
				if (isTokenPart(parts[index - 1], 'ELSE')) otherwise = statements;
				else if (pending !== null) {
					branches.push(createNodeOfAt(current, pending.start, part.end, { kind: 'conditionalBranch', condition: pending.condition, statements }));
					pending = null;
				}
			} else if (part.type === 'node' && part.kind === branchKind) {
				next = part;
			}
		}
		current = next;
	}
	return { branches, otherwise };
}

function buildIf(ctx: BuildContext, node: CstNode): ProgramStatement {
	const condition = buildExpression(ctx, nodeOf(node, 'expression'));
	const { branches, otherwise } = buildBranches(ctx, nodeOf(node, 'if_branches'), { condition, start: node.start }, 'if_branches');
	return createNodeOf(node, { kind: 'ifStatement', branches, otherwise });
}

function buildCase(ctx: BuildContext, node: CstNode): ProgramStatement {
	const value = findNode(node, 'expression');
	const { branches, otherwise } = buildBranches(ctx, nodeOf(node, 'case_branches'), null, 'case_branches');
	return createNodeOf(node, { kind: 'caseStatement', value: value === null ? null : buildExpression(ctx, value), branches, otherwise });
}

function buildFetch(ctx: BuildContext, node: CstNode): ProgramStatement {
	const names = nodePartsOf(node, 'identifier');
	const into = nodeOf(node, 'fetch_into');
	return createNodeOf(node, {
		kind: 'fetchCursor',
		cursor: nameOf(ctx, names[0]),
		variables: nodePartsOf(into, 'identifier').map((name): LocalVariable => createNodeOf(name, { kind: 'localVariable', name: nameOf(ctx, name) })),
	});
}

/** A `program_statement`. */
function buildProgramStatement(ctx: BuildContext, node: CstNode): ProgramStatement {
	const part = partsOf(node)[0];
	if (part.type === 'token') {
		const name = nameOf(ctx, nodeOf(node, 'identifier'));
		switch (part.kind) {
			case 'LEAVE':
			case 'ITERATE':
				return createNodeOf(node, { kind: 'labelJump', jump: part.kind === 'LEAVE' ? 'leave' : 'iterate', label: name });
			case 'OPEN':
			case 'CLOSE':
				return createNodeOf(node, { kind: 'cursorStatement', action: part.kind === 'OPEN' ? 'open' : 'close', cursor: name });
		}
		throw unexpectedNode(node);
	}
	switch (part.kind) {
		case 'statement':
			return buildStatementNode(ctx, part);
		case 'block':
			return buildBlock(ctx, part);
		case 'if_statement':
			return buildIf(ctx, part);
		case 'case_statement':
			return buildCase(ctx, part);
		case 'loop_statement':
			return createNodeOf(part, { kind: 'loopStatement', label: labelOf(ctx, part), statements: buildStatementList(ctx, findNode(part, 'program_statement_list')) });
		case 'while_statement':
			return createNodeOf(part, {
				kind: 'whileStatement',
				label: labelOf(ctx, part),
				condition: buildExpression(ctx, nodeOf(part, 'expression')),
				statements: buildStatementList(ctx, findNode(part, 'program_statement_list')),
			});
		case 'repeat_statement':
			return createNodeOf(part, {
				kind: 'repeatStatement',
				label: labelOf(ctx, part),
				statements: buildStatementList(ctx, findNode(part, 'program_statement_list')),
				condition: buildExpression(ctx, nodeOf(part, 'expression')),
			});
		case 'return_statement':
			return createNodeOf(part, { kind: 'return', value: buildExpression(ctx, nodeOf(part, 'expression')) });
		case 'fetch_statement':
			return buildFetch(ctx, part);
	}
	throw unexpectedNode(node);
}

function buildCreateProcedure(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	const parameters = buildParameters(ctx, findNode(node, 'procedure_parameter_list'));
	const tail = nodeOf(node, 'routine_tail');
	return createNodeOf(node, {
		kind: 'createProcedure',
		definer: buildDefiner(ctx, findNode(node, 'definer_clause')),
		hasIfNotExists: hasIfNotExistsOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		parameters,
		characteristics: buildCharacteristics(ctx, findNode(tail, 'routine_characteristic_list')),
		body: buildRoutineBody(withNames(ctx, parameters.map((parameter) => parameter.name)), nodeOf(tail, 'routine_body')),
	});
}

const loadableReturnTypes: Readonly<Record<string, 'string' | 'integer' | 'real' | 'decimal'>> = { STRING: 'string', INTEGER: 'integer', REAL: 'real', DECIMAL: 'decimal' };

function buildCreateFunction(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	const name = qualifiedNameOf(ctx, nodeOf(node, 'qualified_name'));
	const hasIfNotExists = hasIfNotExistsOf(node);
	const functionRest = findNode(node, 'function_rest');
	const loadable = findNode(node, 'loadable_function_rest') ?? (functionRest === null ? null : findNode(functionRest, 'loadable_function_rest'));
	if (loadable !== null) {
		return createNodeOf(node, {
			kind: 'createLoadableFunction',
			isAggregate: wordsOf(node).includes('AGGREGATE'),
			hasIfNotExists,
			name,
			returnType: loadableReturnTypes[(partsOf(loadable)[1] as CstToken).kind],
			library: buildStringConstant(ctx, nodeOf(loadable, 'string_constant')),
		});
	}
	const rest = nodeOf(node, 'function_rest');
	const parameters = buildParameters(ctx, findNode(nodeOf(rest, 'function_parameters'), 'function_parameter_list'));
	const tail = nodeOf(rest, 'routine_tail');
	const { type, collation } = buildParameterType(ctx, nodeOf(rest, 'parameter_type'));
	return createNodeOf(node, {
		kind: 'createStoredFunction',
		definer: buildDefiner(ctx, findNode(node, 'definer_clause')),
		hasIfNotExists,
		name,
		parameters,
		returnType: type,
		returnCollation: collation,
		characteristics: buildCharacteristics(ctx, findNode(tail, 'routine_characteristic_list')),
		body: buildRoutineBody(withNames(ctx, parameters.map((parameter) => parameter.name)), nodeOf(tail, 'routine_body')),
	});
}

function buildCreateTrigger(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	const parts = partsOf(node);
	const names = nodePartsOf(node, 'qualified_name');
	const words = wordsOf(node);
	const orderIndex = parts.findIndex((part) => isTokenPart(part, 'FOLLOWS', 'PRECEDES'));
	return createNodeOf(node, {
		kind: 'createTrigger',
		definer: buildDefiner(ctx, findNode(node, 'definer_clause')),
		hasIfNotExists: hasIfNotExistsOf(node),
		name: qualifiedNameOf(ctx, names[0]),
		timing: words.includes('BEFORE') ? 'before' : 'after',
		event: words.includes('INSERT') ? 'insert' : words.includes('UPDATE') ? 'update' : 'delete',
		table: qualifiedNameOf(ctx, names[1]),
		order:
			orderIndex < 0
				? null
				: createNodeOfAt(node, parts[orderIndex].start, parts[orderIndex + 1].end, {
						kind: 'triggerOrder',
						order: isTokenPart(parts[orderIndex], 'FOLLOWS') ? 'follows' : 'precedes',
						trigger: nameOf(ctx, parts[orderIndex + 1]),
					}),
		body: buildProgramStatement({ ...ctx, isTriggerBody: true }, nodeOf(node, 'program_statement')),
	});
}

function buildSchedule(ctx: BuildContext, node: CstNode): EventSchedule {
	const parts = partsOf(node);
	const expressionAfter = (word: string): Expression | null => {
		const index = parts.findIndex((part) => isTokenPart(part, word));
		return index < 0 ? null : buildExpression(ctx, parts[index + 1] as CstNode);
	};
	if (isTokenPart(parts[0], 'AT')) return createNodeOf(node, { kind: 'eventAt', time: buildExpression(ctx, nodeOf(node, 'expression')) });
	return createNodeOf(node, {
		kind: 'eventEvery',
		interval: buildExpression(ctx, parts[1] as CstNode),
		unit: intervalUnitOf(nodeOf(node, 'interval_unit')),
		starts: expressionAfter('STARTS'),
		ends: expressionAfter('ENDS'),
	});
}

function eventPartsOf(ctx: BuildContext, node: CstNode) {
	const completion = findNode(node, 'event_completion');
	const status = findNode(node, 'event_status');
	const statusWords = status === null ? [] : wordsOf(status);
	const parts = partsOf(node);
	const commentIndex = parts.findIndex((part) => isTokenPart(part, 'COMMENT'));
	const schedule = findNode(node, 'event_schedule');
	let eventStatus: EventStatus | null = null;
	if (status !== null) eventStatus = statusWords.includes('ON') ? 'disableOnReplica' : statusWords.includes('ENABLE') ? 'enable' : 'disable';
	return {
		schedule: schedule === null ? null : buildSchedule(ctx, schedule),
		isPreserved: completion === null ? null : findNode(completion, 'not_keyword') === null,
		status: eventStatus,
		comment: commentIndex < 0 ? null : buildStringConstant(ctx, parts[commentIndex + 1] as CstNode),
	};
}

function buildCreateEvent(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	const { schedule, isPreserved, status, comment } = eventPartsOf(ctx, node);
	if (schedule === null) throw unexpectedNode(node);
	return createNodeOf(node, {
		kind: 'createEvent',
		definer: buildDefiner(ctx, findNode(node, 'definer_clause')),
		hasIfNotExists: hasIfNotExistsOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		schedule,
		isPreserved: isPreserved ?? false,
		status: status ?? 'enable',
		comment,
		body: buildProgramStatement(ctx, nodeOf(node, 'program_statement')),
	});
}

function buildAlterEvent(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	const names = nodePartsOf(node, 'qualified_name');
	const body = findNode(node, 'program_statement');
	return createNodeOf(node, {
		kind: 'alterEvent',
		definer: buildDefiner(ctx, findNode(node, 'definer_clause')),
		name: qualifiedNameOf(ctx, names[0]),
		...eventPartsOf(ctx, node),
		newName: names[1] === undefined ? null : qualifiedNameOf(ctx, names[1]),
		body: body === null ? null : buildProgramStatement(ctx, body),
	});
}

function buildCreateLibrary(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	return createNodeOf(node, {
		kind: 'createLibrary',
		hasIfNotExists: hasIfNotExistsOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		options: nodePartsOf(node, 'library_option').map((option) => {
			const characteristic = buildCharacteristic(ctx, option);
			if (characteristic.kind !== 'routineLanguage' && characteristic.kind !== 'routineComment') throw unexpectedNode(option);
			return characteristic;
		}),
		body: buildProgramText(ctx, nodeOf(node, 'program_text')),
	});
}

/** A `simple_value` of SIGNAL and GET DIAGNOSTICS, which builds as the expression that it spells. */
function buildSimpleValue(ctx: BuildContext, node: CstNode): Expression {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'string_constant')) return buildStringConstant(ctx, first);
	if (isNodePart(first, 'identifier')) {
		if (parts.length === 1) return buildColumnReference(ctx, node);
		return createNodeOf(node, { kind: 'columnReference', name: nodePartsOf(node, 'identifier').map((part) => nameOf(ctx, part)) });
	}
	if (isTokenPart(first, 'USER_VARIABLE')) return buildUserVariable(ctx, first);
	if (isTokenPart(first, 'AT_AT')) return createNodeOf(node, { kind: 'systemVariable', scope: null, name: [nameOf(ctx, nodeOf(node, 'identifier'))] });
	if (isTokenPart(first, 'NULL')) return createNodeOf(node, { kind: 'nullLiteral' });
	if (isTokenPart(first, 'HEX_NUMBER', 'BIN_NUMBER')) return buildBinaryValue(ctx, node, [first]);
	if (isTokenPart(first, 'NUM', 'DECIMAL_NUMBER', 'FLOAT_NUMBER')) {
		const text = textOf(ctx.source, first);
		if (first.kind === 'NUM') {
			const value = BigInt(text);
			return Number.isSafeInteger(Number(value)) ? createNodeOf(node, { kind: 'integerLiteral', value: Number(value) }) : createNodeOf(node, { kind: 'numericLiteral', value: value.toString() });
		}
		return createNodeOf(node, { kind: 'numericLiteral', value: text });
	}
	throw unexpectedNode(node);
}

function buildSignalParts(ctx: BuildContext, node: CstNode) {
	const condition = findNode(node, 'signal_condition');
	const information = findNode(node, 'signal_information');
	let conditionNode: Extract<ProgramDefinitionStatement, { kind: 'resignal' }>['condition'] = null;
	if (condition !== null) {
		const string = findNode(condition, 'string_constant');
		conditionNode =
			string !== null
				? createNodeOf(condition, { kind: 'sqlStateCondition', sqlState: buildStringConstant(ctx, string).value })
				: createNodeOf(condition, { kind: 'namedCondition', name: nameOf(ctx, nodeOf(condition, 'identifier')) });
	}
	const items: SignalItem[] = [];
	if (information !== null) {
		const parts = partsOf(information);
		for (let index = 0; index < parts.length; index++) {
			const part = parts[index];
			if (!isNodePart(part, 'condition_item_name')) continue;
			const value = parts[index + 2] as CstNode;
			items.push(createNodeOfAt(information, part.start, value.end, { kind: 'signalItem', name: camelCaseOf(wordsOf(part)), value: buildSimpleValue(ctx, value) }));
		}
	}
	return { condition: conditionNode, items };
}

function buildGetDiagnostics(ctx: BuildContext, node: CstNode): ProgramDefinitionStatement {
	const words = wordsOf(node);
	const conditionIndex = partsOf(node).findIndex((part) => isTokenPart(part, 'CONDITION'));
	const condition = conditionIndex < 0 ? null : findNode(node, 'simple_value');
	const items = [...nodePartsOf(node, 'statement_diagnostics_item'), ...nodePartsOf(node, 'condition_diagnostics_item')]
		.sort((left, right) => left.start - right.start)
		.map((item) => {
			const target = partsOf(nodeOf(item, 'diagnostics_target'))[0];
			const value = partsOf(item)[2] as CstElement;
			const itemName = isNodePart(value, 'condition_item_name') ? camelCaseOf(wordsOf(value)) : camelCaseOf([(value as CstToken).kind]);
			return createNodeOf(item, {
				kind: 'diagnosticsItem',
				target: isTokenPart(target, 'USER_VARIABLE') ? buildUserVariable(ctx, target) : createNodeOf(target, { kind: 'localVariable', name: nameOf(ctx, target) }),
				item: itemName,
			});
		});
	return createNodeOf(node, {
		kind: 'getDiagnostics',
		area: words.includes('STACKED') ? 'stacked' : 'current',
		condition: condition === null ? null : buildSimpleValue(ctx, condition),
		items,
	});
}

export const programBuilders = {
	create_procedure: buildCreateProcedure,
	create_function: buildCreateFunction,
	create_trigger: buildCreateTrigger,
	create_event: buildCreateEvent,
	alter_event: buildAlterEvent,
	create_library: buildCreateLibrary,
	alter_library: (ctx: BuildContext, node: CstNode) =>
		createNodeOf(node, { kind: 'alterLibrary', name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')), comment: buildStringConstant(ctx, nodeOf(node, 'string_constant')) }),
	alter_routine: (ctx: BuildContext, node: CstNode) =>
		createNodeOf(node, {
			kind: 'alterRoutine',
			routineType: wordsOf(node).includes('PROCEDURE') ? 'procedure' : 'function',
			name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			characteristics: buildCharacteristics(ctx, findNode(node, 'routine_characteristic_list')),
		}),
	signal_statement: (ctx: BuildContext, node: CstNode) => {
		const { condition, items } = buildSignalParts(ctx, node);
		if (condition === null) throw unexpectedNode(node);
		return createNodeOf(node, { kind: 'signal', condition, items });
	},
	resignal_statement: (ctx: BuildContext, node: CstNode) => createNodeOf(node, { kind: 'resignal', ...buildSignalParts(ctx, node) }),
	get_diagnostics_statement: buildGetDiagnostics,
};

