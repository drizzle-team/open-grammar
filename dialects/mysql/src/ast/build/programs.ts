import { textOf } from '../../../../../shared/ast/cst-walk.ts';
import { matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { PartOf } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildStatementNode } from '../builder.ts';
import {
	type BuildContext,
	createNodeOf,
	createNodeOfAt,
	findNode,
	isNodePart,
	isTokenPart,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
	wordsOf,
} from '../cst.ts';
import type { Expression, LocalVariable } from '../types/expressions.ts';
import type {
	Block,
	ConditionalBranch,
	CreateProcedure,
	Declaration,
	EventSchedule,
	EventStatus,
	HandlerCondition,
	ProgramDefinitionStatement,
	ProgramStatement,
	ProgramText,
	RoutineParameter,
	SignalItem,
} from '../types/programs.ts';
import {
	buildBinaryValue,
	buildColumnReference,
	buildExpression,
	buildUserVariable,
	intervalUnitOf,
} from './expressions.ts';
import { buildStringConstant, nameListOf, nameOf, qualifiedNameOf } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildDefiner, camelCaseOf, hasIfNotExistsOf } from './security.ts';
import { buildParameterType } from './types.ts';

/** The context with more names of parameters and local variables. */
function withNames(ctx: BuildContext, names: readonly string[]): BuildContext {
	if (names.length === 0) return ctx;
	return { ...ctx, localNames: new Set([...ctx.localNames, ...names.map((name) => name.toLowerCase())]) };
}

function buildParameters(
	ctx: BuildContext,
	node: CstNodes['function_parameter_list' | 'procedure_parameter_list'] | null,
): RoutineParameter[] {
	if (node === null) return [];
	return [...nodePartsOf(node, 'procedure_parameter'), ...nodePartsOf(node, 'function_parameter')]
		.sort((left, right) => left.start - right.start)
		.map((parameter) => {
			const words = wordsOf(parameter);
			const { type, collation } = buildParameterType(ctx, nodeOf(parameter, 'parameter_type'));
			const mode = words.includes('INOUT')
				? 'inOut'
				: words.includes('OUT')
				? 'out'
				: words.includes('IN')
				? 'in'
				: null;
			return createNodeOf(parameter, {
				kind: 'routineParameter',
				mode,
				name: nameOf(ctx, nodeOf(parameter, 'identifier')),
				type,
				collation,
			});
		});
}

type RoutineCharacteristics = Pick<
	CreateProcedure,
	'comment' | 'language' | 'isDeterministic' | 'dataAccess' | 'security' | 'libraries'
>;

/** The last one of a repeated characteristic counts. */
function buildCharacteristics(
	ctx: BuildContext,
	nodes: readonly CstNodes['routine_characteristic' | 'library_option'][],
): RoutineCharacteristics {
	const fields: { -readonly [Name in keyof RoutineCharacteristics]: RoutineCharacteristics[Name] | null } = {
		comment: null,
		language: null,
		isDeterministic: null,
		dataAccess: null,
		security: null,
		libraries: null,
	};
	for (const node of nodes) {
		const words = wordsOf(node);
		switch (words[0]) {
			case 'COMMENT':
				fields.comment = buildStringConstant(ctx, nodeOf(node, 'string_constant'));
				break;
			case 'LANGUAGE': {
				const name = findNode(node, 'identifier');
				fields.language = name === null ? tokenPartsOf(node)[1].kind : nameOf(ctx, name);
				break;
			}
			case 'CONTAINS':
				fields.dataAccess = 'containsSql';
				break;
			case 'NO':
				fields.dataAccess = 'noSql';
				break;
			case 'READS':
				fields.dataAccess = 'readsSqlData';
				break;
			case 'MODIFIES':
				fields.dataAccess = 'modifiesSqlData';
				break;
			case 'SQL':
				fields.security = words.includes('DEFINER') ? 'definer' : 'invoker';
				break;
			case 'USING':
				fields.libraries = nodePartsOf(node, 'library_reference').map((library) => {
					const alias = findNode(library, 'identifier');
					return createNodeOf(library, {
						kind: 'libraryReference',
						name: qualifiedNameOf(ctx, nodeOf(library, 'qualified_name')),
						alias: alias === null ? null : nameOf(ctx, alias),
					});
				});
				break;
			default: {
				const isNegated = findNode(node, 'not_keyword') !== null;
				if (!isNegated && words[0] !== 'DETERMINISTIC') throw unexpectedNode(node);
				fields.isDeterministic = !isNegated;
			}
		}
	}
	return { ...fields, libraries: fields.libraries ?? [] };
}

function buildCharacteristicList(
	ctx: BuildContext,
	node: CstNodes['routine_characteristic_list'] | null,
): RoutineCharacteristics {
	return buildCharacteristics(ctx, node === null ? [] : nodePartsOf(node, 'routine_characteristic'));
}

/** The text of a program in another language, or the bytes of a library. */
function buildProgramText(ctx: BuildContext, node: CstNodes['program_text']): ProgramText {
	const parts = partsOf(node);
	const first = parts[0];
	if (isNodePart(first, 'string_constant')) return buildStringConstant(ctx, first);
	if (isTokenPart(first, 'DOLLAR_QUOTED_STRING')) {
		const text = textOf(ctx.source, first);
		const tagEnd = text.indexOf('$', 1) + 1;
		return createNodeOf(node, {
			kind: 'stringLiteral',
			value: text.slice(tagEnd, text.length - tagEnd),
			characterSet: null,
		});
	}
	return buildBinaryValue(ctx, node, parts);
}

/** A `routine_body`: a statement of SQL, or AS and the text of a program. */
function buildRoutineBody(ctx: BuildContext, node: CstNodes['routine_body']): ProgramStatement | ProgramText {
	const text = findNode(node, 'program_text');
	if (text !== null) return buildProgramText(ctx, text);
	return buildProgramStatement(ctx, nodeOf(node, 'program_statement'));
}

function buildStatementList(ctx: BuildContext, node: CstNodes['program_statement_list'] | null): ProgramStatement[] {
	if (node === null) return [];
	return nodePartsOf(node, 'terminated_statement').map((item) =>
		buildProgramStatement(ctx, nodeOf(item, 'program_statement'))
	);
}

function labelOf(
	ctx: BuildContext,
	node: CstNodes['block' | 'loop_statement' | 'repeat_statement' | 'while_statement'],
): string | null {
	const label = findNode(node, 'begin_label');
	return label === null ? null : nameOf(ctx, nodeOf(label, 'identifier'));
}

function buildCondition(ctx: BuildContext, node: CstNodes['condition_value' | 'handler_condition']): HandlerCondition {
	const value = findNode(node, 'condition_value');
	if (value !== null || node.kind === 'condition_value') {
		const condition = value ?? node;
		const string = findNode(condition, 'string_constant');
		if (string !== null) {
			return createNodeOf(condition, { kind: 'sqlStateCondition', sqlState: buildStringConstant(ctx, string).value });
		}
		return createNodeOf(condition, {
			kind: 'errorCondition',
			code: Number(textOf(ctx.source, tokenPartsOf(condition)[0])),
		});
	}
	const name = findNode(node, 'identifier');
	if (name !== null) return createNodeOf(node, { kind: 'namedCondition', name: nameOf(ctx, name) });
	const words = wordsOf(node);
	return createNodeOf(node, {
		kind: 'conditionClass',
		conditionClass: words.includes('SQLWARNING')
			? 'sqlWarning'
			: words.includes('SQLEXCEPTION')
			? 'sqlException'
			: 'notFound',
	});
}

/** The declarations of a block, and the names of the variables that they declare, which the statements after them see. */
function buildDeclarations(
	ctx: BuildContext,
	node: CstNodes['declaration_list'] | null,
): { declarations: Declaration[]; context: BuildContext } {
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
					conditions: nodePartsOf(declaration, 'handler_condition').map((condition) =>
						buildCondition(context, condition)
					),
					statement: buildProgramStatement(context, nodeOf(declaration, 'program_statement')),
				}),
			);
		} else if (words.includes('CONDITION')) {
			const condition = buildCondition(context, nodeOf(declaration, 'condition_value'));
			if (condition.kind !== 'errorCondition' && condition.kind !== 'sqlStateCondition') {
				throw unexpectedNode(declaration);
			}
			declarations.push(
				createNodeOf(declaration, {
					kind: 'declareCondition',
					name: nameOf(ctx, nodeOf(declaration, 'identifier')),
					condition,
				}),
			);
		} else if (words.includes('CURSOR')) {
			declarations.push(
				createNodeOf(declaration, {
					kind: 'declareCursor',
					name: nameOf(ctx, nodeOf(declaration, 'identifier')),
					query: buildSelectStatement(context, nodeOf(declaration, 'select_statement')),
				}),
			);
		} else {
			const names = nameListOf(ctx, nodeOf(declaration, 'name_list'));
			const { type, collation } = buildParameterType(ctx, nodeOf(declaration, 'parameter_type'));
			const value = findNode(declaration, 'expression');
			declarations.push(
				createNodeOf(declaration, {
					kind: 'declareVariables',
					names,
					type,
					collation,
					default: value === null ? null : buildExpression(context, value),
				}),
			);
			context = withNames(context, names);
		}
	}
	return { declarations, context };
}

function buildBlock(ctx: BuildContext, node: CstNodes['block']): Block {
	const content = nodeOf(node, 'block_content');
	const { declarations, context } = buildDeclarations(ctx, findNode(content, 'declaration_list'));
	return createNodeOf(node, {
		kind: 'block',
		label: labelOf(ctx, node),
		declarations,
		statements: buildStatementList(context, findNode(content, 'program_statement_list')),
	});
}

/** The branches of IF or CASE, which nest to the right, without recursion. */
function buildBranches(
	ctx: BuildContext,
	node: CstNodes['if_branches' | 'case_branches'],
	first: { condition: Expression; start: number } | null,
): { branches: ConditionalBranch[]; otherwise: ProgramStatement[] } {
	const branches: ConditionalBranch[] = [];
	let otherwise: ProgramStatement[] = [];
	let pending = first;
	let branchStart = 0;
	let current: CstNodes['if_branches' | 'case_branches'] | null = node;
	while (current !== null) {
		const parts: PartOf<CstNodes['if_branches' | 'case_branches']>[] = partsOf(current);
		let next: CstNodes['if_branches' | 'case_branches'] | null = null;
		for (const [index, part] of parts.entries()) {
			if (isTokenPart(part, 'WHEN', 'ELSEIF')) branchStart = part.start;
			else if (isNodePart(part, 'expression')) pending = { condition: buildExpression(ctx, part), start: branchStart };
			else if (isNodePart(part, 'program_statement_list')) {
				const statements = buildStatementList(ctx, part);
				if (isTokenPart(parts[index - 1], 'ELSE')) otherwise = statements;
				else if (pending !== null) {
					branches.push(
						createNodeOfAt(current, pending.start, part.end, {
							kind: 'conditionalBranch',
							condition: pending.condition,
							statements,
						}),
					);
					pending = null;
				}
			} else if (isNodePart(part, 'if_branches') || isNodePart(part, 'case_branches')) next = part;
		}
		current = next;
	}
	return { branches, otherwise };
}

function buildIf(ctx: BuildContext, node: CstNodes['if_statement']): ProgramStatement {
	const condition = buildExpression(ctx, nodeOf(node, 'expression'));
	const { branches, otherwise } = buildBranches(ctx, nodeOf(node, 'if_branches'), { condition, start: node.start });
	return createNodeOf(node, { kind: 'ifStatement', branches, otherwise });
}

function buildCase(ctx: BuildContext, node: CstNodes['case_statement']): ProgramStatement {
	const value = findNode(node, 'expression');
	const { branches, otherwise } = buildBranches(ctx, nodeOf(node, 'case_branches'), null);
	return createNodeOf(node, {
		kind: 'caseStatement',
		value: value === null ? null : buildExpression(ctx, value),
		branches,
		otherwise,
	});
}

function buildFetch(ctx: BuildContext, node: CstNodes['fetch_statement']): ProgramStatement {
	const names = nodePartsOf(node, 'identifier');
	const into = nodeOf(node, 'fetch_into');
	return createNodeOf(node, {
		kind: 'fetchCursor',
		cursor: nameOf(ctx, names[0]),
		variables: nodePartsOf(into, 'identifier').map((name): LocalVariable =>
			createNodeOf(name, { kind: 'localVariable', name: nameOf(ctx, name) })
		),
	});
}

/** A `program_statement`. */
function buildProgramStatement(ctx: BuildContext, node: CstNodes['program_statement']): ProgramStatement {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'LEAVE identifier':
			return createNodeOf(node, { kind: 'labelJump', jump: 'leave', label: nameOf(ctx, matched.children[1]) });
		case 'ITERATE identifier':
			return createNodeOf(node, { kind: 'labelJump', jump: 'iterate', label: nameOf(ctx, matched.children[1]) });
		case 'OPEN identifier':
			return createNodeOf(node, { kind: 'cursorStatement', action: 'open', cursor: nameOf(ctx, matched.children[1]) });
		case 'CLOSE identifier':
			return createNodeOf(node, { kind: 'cursorStatement', action: 'close', cursor: nameOf(ctx, matched.children[1]) });
		case 'statement':
			return buildStatementNode(ctx, matched.children[0]);
		case 'block':
			return buildBlock(ctx, matched.children[0]);
		case 'if_statement':
			return buildIf(ctx, matched.children[0]);
		case 'case_statement':
			return buildCase(ctx, matched.children[0]);
		case 'loop_statement': {
			const loop = matched.children[0];
			return createNodeOf(loop, {
				kind: 'loopStatement',
				label: labelOf(ctx, loop),
				statements: buildStatementList(ctx, findNode(loop, 'program_statement_list')),
			});
		}
		case 'while_statement': {
			const loop = matched.children[0];
			return createNodeOf(loop, {
				kind: 'whileStatement',
				label: labelOf(ctx, loop),
				condition: buildExpression(ctx, nodeOf(loop, 'expression')),
				statements: buildStatementList(ctx, findNode(loop, 'program_statement_list')),
			});
		}
		case 'repeat_statement': {
			const loop = matched.children[0];
			return createNodeOf(loop, {
				kind: 'repeatStatement',
				label: labelOf(ctx, loop),
				statements: buildStatementList(ctx, findNode(loop, 'program_statement_list')),
				condition: buildExpression(ctx, nodeOf(loop, 'expression')),
			});
		}
		case 'return_statement': {
			const statement = matched.children[0];
			return createNodeOf(statement, { kind: 'return', value: buildExpression(ctx, nodeOf(statement, 'expression')) });
		}
		case 'fetch_statement':
			return buildFetch(ctx, matched.children[0]);
	}
}

function buildCreateProcedure(ctx: BuildContext, node: CstNodes['create_procedure']): ProgramDefinitionStatement {
	const parameters = buildParameters(ctx, findNode(node, 'procedure_parameter_list'));
	const tail = nodeOf(node, 'routine_tail');
	return createNodeOf(node, {
		kind: 'createProcedure',
		definer: buildDefiner(ctx, findNode(node, 'definer_clause')),
		hasIfNotExists: hasIfNotExistsOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		parameters,
		...buildCharacteristicList(ctx, findNode(tail, 'routine_characteristic_list')),
		body: buildRoutineBody(withNames(ctx, parameters.map((parameter) => parameter.name)), nodeOf(tail, 'routine_body')),
	});
}

const loadableReturnTypes = { STRING: 'string', INTEGER: 'integer', REAL: 'real', DECIMAL: 'decimal' } as const;

function buildCreateFunction(ctx: BuildContext, node: CstNodes['create_function']): ProgramDefinitionStatement {
	const name = qualifiedNameOf(ctx, nodeOf(node, 'qualified_name'));
	const hasIfNotExists = hasIfNotExistsOf(node);
	const functionRest = findNode(node, 'function_rest');
	const loadable = findNode(node, 'loadable_function_rest')
		?? (functionRest === null ? null : findNode(functionRest, 'loadable_function_rest'));
	if (loadable !== null) {
		return createNodeOf(node, {
			kind: 'createLoadableFunction',
			isAggregate: wordsOf(node).includes('AGGREGATE'),
			hasIfNotExists,
			name,
			returnType: loadableReturnTypes[loadable.children[1].kind],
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
		...buildCharacteristicList(ctx, findNode(tail, 'routine_characteristic_list')),
		body: buildRoutineBody(withNames(ctx, parameters.map((parameter) => parameter.name)), nodeOf(tail, 'routine_body')),
	});
}

function buildCreateTrigger(ctx: BuildContext, node: CstNodes['create_trigger']): ProgramDefinitionStatement {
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
		order: orderIndex < 0
			? null
			: createNodeOfAt(node, parts[orderIndex].start, parts[orderIndex + 1].end, {
				kind: 'triggerOrder',
				order: isTokenPart(parts[orderIndex], 'FOLLOWS') ? 'follows' : 'precedes',
				trigger: nameOf(ctx, parts[orderIndex + 1]),
			}),
		body: buildProgramStatement({ ...ctx, isTriggerBody: true }, nodeOf(node, 'program_statement')),
	});
}

function buildSchedule(ctx: BuildContext, node: CstNodes['event_schedule']): EventSchedule {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'AT expression':
			return createNodeOf(node, { kind: 'eventAt', time: buildExpression(ctx, matched.children[1]) });
		case 'EVERY expression interval_unit event_schedule_optional_STARTS_expression event_schedule_optional_ENDS_expression': {
			const starts = matched.children[3].children[1];
			const ends = matched.children[4].children[1];
			return createNodeOf(node, {
				kind: 'eventEvery',
				interval: buildExpression(ctx, matched.children[1]),
				unit: intervalUnitOf(matched.children[2]),
				starts: starts === undefined ? null : buildExpression(ctx, starts),
				ends: ends === undefined ? null : buildExpression(ctx, ends),
			});
		}
	}
}

function eventPartsOf(ctx: BuildContext, node: CstNodes['create_event' | 'alter_event']) {
	const completion = findNode(node, 'event_completion');
	const status = findNode(node, 'event_status');
	const statusWords = status === null ? [] : wordsOf(status);
	const comment = findNode(node, 'string_constant');
	const schedule = findNode(node, 'event_schedule');
	let eventStatus: EventStatus | null = null;
	if (status !== null) {
		eventStatus = statusWords.includes('ON')
			? 'disableOnReplica'
			: statusWords.includes('ENABLE')
			? 'enable'
			: 'disable';
	}
	return {
		schedule: schedule === null ? null : buildSchedule(ctx, schedule),
		isPreserved: completion === null ? null : findNode(completion, 'not_keyword') === null,
		status: eventStatus,
		comment: comment === null ? null : buildStringConstant(ctx, comment),
	};
}

function buildCreateEvent(ctx: BuildContext, node: CstNodes['create_event']): ProgramDefinitionStatement {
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

function buildAlterEvent(ctx: BuildContext, node: CstNodes['alter_event']): ProgramDefinitionStatement {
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

function buildCreateLibrary(ctx: BuildContext, node: CstNodes['create_library']): ProgramDefinitionStatement {
	const { language, comment } = buildCharacteristics(ctx, nodePartsOf(node, 'library_option'));
	return createNodeOf(node, {
		kind: 'createLibrary',
		hasIfNotExists: hasIfNotExistsOf(node),
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		language,
		comment,
		body: buildProgramText(ctx, nodeOf(node, 'program_text')),
	});
}

/** A `simple_value` of SIGNAL and GET DIAGNOSTICS, which builds as the expression that it spells. */
function buildSimpleValue(ctx: BuildContext, node: CstNodes['simple_value']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'string_constant':
			return buildStringConstant(ctx, matched.children[0]);
		case 'identifier':
			return buildColumnReference(ctx, node);
		case 'identifier . identifier':
			return createNodeOf(node, {
				kind: 'columnReference',
				name: [nameOf(ctx, matched.children[0]), nameOf(ctx, matched.children[2])],
			});
		case 'USER_VARIABLE':
			return buildUserVariable(ctx, matched.children[0]);
		case 'AT_AT identifier':
			return createNodeOf(node, { kind: 'systemVariable', scope: null, name: [nameOf(ctx, matched.children[1])] });
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'HEX_NUMBER':
		case 'BIN_NUMBER':
			return buildBinaryValue(ctx, node, [matched.children[0]]);
		case 'NUM': {
			const value = BigInt(textOf(ctx.source, matched.children[0]));
			return Number.isSafeInteger(Number(value))
				? createNodeOf(node, { kind: 'integerLiteral', value: Number(value) })
				: createNodeOf(node, { kind: 'numericLiteral', value: value.toString() });
		}
		case 'DECIMAL_NUMBER':
		case 'FLOAT_NUMBER':
			return createNodeOf(node, { kind: 'numericLiteral', value: textOf(ctx.source, matched.children[0]) });
	}
}

function buildSignalParts(ctx: BuildContext, node: CstNodes['signal_statement' | 'resignal_statement']) {
	const condition = findNode(node, 'signal_condition');
	const information = findNode(node, 'signal_information');
	let conditionNode: Extract<ProgramDefinitionStatement, { kind: 'resignal' }>['condition'] = null;
	if (condition !== null) {
		const string = findNode(condition, 'string_constant');
		conditionNode = string !== null
			? createNodeOf(condition, { kind: 'sqlStateCondition', sqlState: buildStringConstant(ctx, string).value })
			: createNodeOf(condition, { kind: 'namedCondition', name: nameOf(ctx, nodeOf(condition, 'identifier')) });
	}
	const items: SignalItem[] = [];
	if (information !== null) {
		const values = nodePartsOf(information, 'simple_value');
		for (const [index, name] of nodePartsOf(information, 'condition_item_name').entries()) {
			const value = values[index];
			items.push(
				createNodeOfAt(information, name.start, value.end, {
					kind: 'signalItem',
					name: camelCaseOf(wordsOf(name)),
					value: buildSimpleValue(ctx, value),
				}),
			);
		}
	}
	return { condition: conditionNode, items };
}

function buildGetDiagnostics(
	ctx: BuildContext,
	node: CstNodes['get_diagnostics_statement'],
): ProgramDefinitionStatement {
	const words = wordsOf(node);
	const conditionIndex = partsOf(node).findIndex((part) => isTokenPart(part, 'CONDITION'));
	const condition = conditionIndex < 0 ? null : findNode(node, 'simple_value');
	const items = [...nodePartsOf(node, 'statement_diagnostics_item'), ...nodePartsOf(node, 'condition_diagnostics_item')]
		.sort((left, right) => left.start - right.start)
		.map((item) => {
			const target = partsOf(nodeOf(item, 'diagnostics_target'))[0];
			const value = item.children[2];
			const itemName = isNodePart(value, 'condition_item_name')
				? camelCaseOf(wordsOf(value))
				: camelCaseOf([value.kind]);
			return createNodeOf(item, {
				kind: 'diagnosticsItem',
				target: isTokenPart(target, 'USER_VARIABLE')
					? buildUserVariable(ctx, target)
					: createNodeOf(target, { kind: 'localVariable', name: nameOf(ctx, target) }),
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
	alter_library: (ctx: BuildContext, node: CstNodes['alter_library']) =>
		createNodeOf(node, {
			kind: 'alterLibrary',
			name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			comment: buildStringConstant(ctx, nodeOf(node, 'string_constant')),
		}),
	alter_routine: (ctx: BuildContext, node: CstNodes['alter_routine']) =>
		createNodeOf(node, {
			kind: 'alterRoutine',
			routineType: wordsOf(node).includes('PROCEDURE') ? 'procedure' : 'function',
			name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			...buildCharacteristicList(ctx, findNode(node, 'routine_characteristic_list')),
		}),
	signal_statement: (ctx: BuildContext, node: CstNodes['signal_statement']) => {
		const { condition, items } = buildSignalParts(ctx, node);
		if (condition === null) throw unexpectedNode(node);
		return createNodeOf(node, { kind: 'signal', condition, items });
	},
	resignal_statement: (ctx: BuildContext, node: CstNodes['resignal_statement']) =>
		createNodeOf(node, { kind: 'resignal', ...buildSignalParts(ctx, node) }),
	get_diagnostics_statement: buildGetDiagnostics,
};
