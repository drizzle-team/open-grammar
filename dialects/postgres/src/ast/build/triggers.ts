import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	sourceText,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, integerOf, valueOf, wordOf } from '../cst.ts';
import type {
	AlterEventTrigger,
	CreateEventTrigger,
	CreateTrigger,
	EventTriggerCondition,
	TriggerEvent,
	TriggerTransition,
} from '../types/routines.ts';
import { buildConstraintAttributes } from './columns.ts';
import { buildExpression, buildStringLiteral } from './expressions.ts';
import { buildNameList, buildQualifiedName } from './names.ts';

const eventOrder: readonly TriggerEvent[] = ['insert', 'update', 'delete', 'truncate'];

/** Builds a CreateTrigStmt: a plain trigger or a constraint trigger. */
export function buildCreateTrigger(ctx: BuildContext, node: CstNodes['CreateTrigStmt']): CreateTrigger {
	const isConstraint = hasToken(node, 'CONSTRAINT');
	const events = new Set<TriggerEvent>();
	const updateColumns: string[] = [];
	for (const event of childrenOfKind(childOf(node, 'TriggerEvents'), 'TriggerOneEvent')) {
		const { text, matched } = matchProduction(ctx, event);
		switch (text) {
			case 'INSERT':
				events.add('insert');
				break;
			case 'DELETE_P':
				events.add('delete');
				break;
			case 'UPDATE':
				events.add('update');
				break;
			case 'UPDATE OF columnList':
				events.add('update');
				updateColumns.push(...buildNameList(ctx, childOf(matched, 'columnList')));
				break;
			case 'TRUNCATE':
				events.add('truncate');
				break;
			default:
				throw unexpectedNode(event);
		}
	}
	const when = childOf(node, 'TriggerWhen');
	const condition = findChild(when, 'a_expr');
	const referencedTable = findFilledChild(node, 'OptConstrFromTable');
	const forSpec = findFilledChild(node, 'TriggerForSpec');
	return createNode<CreateTrigger>(node, {
		kind: 'createTrigger',
		hasOrReplace: findFilledChild(node, 'opt_or_replace') !== null,
		isConstraint,
		name: wordOf(ctx.source, childOf(node, 'name')),
		timing: isConstraint ? 'after' : buildTriggerTiming(childOf(node, 'TriggerActionTime')),
		events: eventOrder.filter((event) => events.has(event)),
		updateColumns,
		table: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		transitions: buildTransitions(ctx, findFilledChild(node, 'TriggerReferencing')),
		isForEachRow: isConstraint || (forSpec !== null && hasToken(childOf(forSpec, 'TriggerForType'), 'ROW')),
		when: condition === null ? null : buildExpression(ctx, condition),
		function: buildQualifiedName(ctx, childOf(node, 'func_name')),
		arguments: buildTriggerArguments(ctx, childOf(node, 'TriggerFuncArgs')),
		referencedTable: referencedTable === null
			? null
			: buildQualifiedName(ctx, childOf(referencedTable, 'qualified_name')),
		deferral: isConstraint
			? buildConstraintAttributes(childOf(node, 'ConstraintAttributeSpec')).deferral
			: 'notDeferrable',
	});
}

function buildTriggerTiming(node: CstNodes['TriggerActionTime']): CreateTrigger['timing'] {
	if (hasToken(node, 'BEFORE')) return 'before';
	if (hasToken(node, 'AFTER')) return 'after';
	if (hasToken(node, 'INSTEAD')) return 'insteadOf';
	throw unexpectedNode(node);
}

function buildTransitions(ctx: BuildContext, node: CstNodes['TriggerReferencing'] | null): TriggerTransition[] {
	if (node === null) return [];
	return childrenOfKind(childOf(node, 'TriggerTransitions'), 'TriggerTransition').map((item) =>
		createNode<TriggerTransition>(item, {
			kind: 'triggerTransition',
			row: hasToken(childOf(item, 'TransitionOldOrNew'), 'NEW') ? 'new' : 'old',
			isTable: hasToken(childOf(item, 'TransitionRowOrTable'), 'TABLE'),
			name: wordOf(ctx.source, childOf(item, 'TransitionRelName')),
		})
	);
}

/** The trigger arguments as the strings that Postgres stores: an integer in decimal, a numeric constant as written. */
function buildTriggerArguments(ctx: BuildContext, node: CstNodes['TriggerFuncArgs']): string[] {
	return childrenOfKind(node, 'TriggerFuncArg').map((item) => {
		const { text, matched } = matchProduction(ctx, item);
		switch (text) {
			case 'Iconst':
				return String(integerOf(ctx.source, item));
			case 'FCONST':
				return sourceText(ctx, item);
			case 'Sconst':
				return buildStringLiteral(ctx, childOf(matched, 'Sconst')).value;
			case 'ColLabel':
				return wordOf(ctx.source, item);
		}
		throw unexpectedNode(item);
	});
}

/** Builds a CreateEventTrigStmt. */
export function buildCreateEventTrigger(ctx: BuildContext, node: CstNodes['CreateEventTrigStmt']): CreateEventTrigger {
	const conditions = findChild(node, 'event_trigger_when_list');
	return createNode<CreateEventTrigger>(node, {
		kind: 'createEventTrigger',
		name: wordOf(ctx.source, childOf(node, 'name')),
		event: wordOf(ctx.source, childOf(node, 'ColLabel')),
		conditions: conditions === null
			? []
			: childrenOfKind(conditions, 'event_trigger_when_item').map((item) =>
				createNode<EventTriggerCondition>(item, {
					kind: 'eventTriggerCondition',
					variable: wordOf(ctx.source, childOf(item, 'ColId')),
					values: childOf(item, 'event_trigger_value_list').children.flatMap((
						value,
					) => (value.type === 'token' && value.kind === 'SCONST' ? [valueOf(ctx.source, value)] : [])),
				})
			),
		function: buildQualifiedName(ctx, childOf(node, 'func_name')),
	});
}

/** Builds an AlterEventTrigStmt. */
export function buildAlterEventTrigger(ctx: BuildContext, node: CstNodes['AlterEventTrigStmt']): AlterEventTrigger {
	const firing = childOf(node, 'enable_trigger');
	return createNode<AlterEventTrigger>(node, {
		kind: 'alterEventTrigger',
		name: wordOf(ctx.source, childOf(node, 'name')),
		firing: hasToken(firing, 'DISABLE_P')
			? 'disabled'
			: hasToken(firing, 'REPLICA')
			? 'replica'
			: hasToken(firing, 'ALWAYS')
			? 'always'
			: 'origin',
	});
}
