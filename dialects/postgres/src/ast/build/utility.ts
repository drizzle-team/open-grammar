import {
	childOf,
	createNode,
	findChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { FunctionCall } from '../types/expressions.ts';
import type {
	AlterSystem,
	Call,
	Do,
	Listen,
	Load,
	Notify,
	ResetStatement,
	SetConstraints,
	SetDefault,
	SetStatement,
	SetValue,
	Show,
	Unlisten,
	WaitForLsn,
} from '../types/utility.ts';
import { buildFunctionExpression } from './functions.ts';
import { buildQualifiedName, buildQualifiedNameList } from './names.ts';
import { buildResetRest, buildSetRest } from './settings.ts';
import { buildUtilityOptionList } from './utility-options.ts';

/** Builds a VariableSetStmt. `SET SESSION` is `SET`. */
export function buildSet(ctx: BuildContext, node: CstNodes['VariableSetStmt']): SetStatement {
	return createNode<SetStatement>(node, {
		kind: 'set',
		isLocal: hasToken(node, 'LOCAL'),
		setting: buildSetRest(ctx, childOf(node, 'set_rest')),
	});
}

/** Builds a VariableResetStmt. */
export function buildReset(ctx: BuildContext, node: CstNodes['VariableResetStmt']): ResetStatement {
	return createNode<ResetStatement>(node, { kind: 'reset', setting: buildResetRest(ctx, childOf(node, 'reset_rest')) });
}

const shownNames: Partial<Record<ProductionText<CstNodes['VariableShowStmt']>, string>> = {
	'SHOW TIME ZONE': 'timezone',
	'SHOW TRANSACTION ISOLATION LEVEL': 'transaction_isolation',
	'SHOW SESSION AUTHORIZATION': 'session_authorization',
	'SHOW ALL': 'all',
};

/** Builds a VariableShowStmt. */
export function buildShow(ctx: BuildContext, node: CstNodes['VariableShowStmt']): Show {
	const variable = findChild(node, 'var_name');
	const special = shownNames[productionOf(ctx, node)];
	if (variable === null && special === undefined) throw unexpectedNode(node);
	return createNode<Show>(node, {
		kind: 'show',
		name: variable === null ? [special!] : buildQualifiedName(ctx, variable),
	});
}

/** Builds an AlterSystemStmt. */
export function buildAlterSystem(ctx: BuildContext, node: CstNodes['AlterSystemStmt']): AlterSystem {
	const set = findChild(node, 'generic_set');
	const setting = set === null
		? buildResetRest(ctx, childOf(node, 'generic_reset'))
		: (buildSetRest(ctx, set) as SetValue | SetDefault);
	return createNode<AlterSystem>(node, { kind: 'alterSystem', setting });
}

/** Builds a ConstraintsSetStmt. */
export function buildSetConstraints(ctx: BuildContext, node: CstNodes['ConstraintsSetStmt']): SetConstraints {
	const list = findChild(childOf(node, 'constraints_set_list'), 'qualified_name_list');
	return createNode<SetConstraints>(node, {
		kind: 'setConstraints',
		constraints: list === null ? [] : buildQualifiedNameList(ctx, list),
		isDeferred: hasToken(childOf(node, 'constraints_set_mode'), 'DEFERRED'),
	});
}

/** Builds a DoStmt. */
export function buildDo(ctx: BuildContext, node: CstNodes['DoStmt']): Do {
	const bodies: string[] = [];
	const languages: string[] = [];
	for (const item of childrenOfKind(childOf(node, 'dostmt_opt_list'), 'dostmt_opt_item')) {
		const languageName = findChild(item, 'NonReservedWord_or_Sconst');
		if (languageName === null) bodies.push(wordOf(ctx.source, childOf(item, 'Sconst')));
		else languages.push(wordOf(ctx.source, languageName));
	}
	return createNode<Do>(node, { kind: 'do', bodies, languages });
}

/** Builds a CallStmt. */
export function buildCall(ctx: BuildContext, node: CstNodes['CallStmt']): Call {
	const call = buildFunctionExpression(ctx, childOf(node, 'func_application'));
	if (call.kind !== 'functionCall') throw unexpectedNode(node);
	return createNode<Call>(node, { kind: 'call', function: call as FunctionCall });
}

export function buildListen(ctx: BuildContext, node: CstNodes['ListenStmt']): Listen {
	return createNode<Listen>(node, { kind: 'listen', channel: wordOf(ctx.source, childOf(node, 'ColId')) });
}

export function buildUnlisten(ctx: BuildContext, node: CstNodes['UnlistenStmt']): Unlisten {
	const channel = findChild(node, 'ColId');
	return createNode<Unlisten>(node, {
		kind: 'unlisten',
		channel: channel === null ? null : wordOf(ctx.source, channel),
	});
}

export function buildNotify(ctx: BuildContext, node: CstNodes['NotifyStmt']): Notify {
	const payload = findChild(childOf(node, 'notify_payload'), 'Sconst');
	return createNode<Notify>(node, {
		kind: 'notify',
		channel: wordOf(ctx.source, childOf(node, 'ColId')),
		payload: payload === null ? null : wordOf(ctx.source, payload),
	});
}

export function buildLoad(ctx: BuildContext, node: CstNodes['LoadStmt']): Load {
	return createNode<Load>(node, { kind: 'load', fileName: wordOf(ctx.source, childOf(node, 'file_name')) });
}

export function buildWaitForLsn(ctx: BuildContext, node: CstNodes['WaitStmt']): WaitForLsn {
	const options = findChild(childOf(node, 'opt_wait_with_clause'), 'utility_option_list');
	return createNode<WaitForLsn>(node, {
		kind: 'waitForLsn',
		lsn: wordOf(ctx.source, childOf(node, 'Sconst')),
		options: options === null ? [] : buildUtilityOptionList(ctx, options),
	});
}
