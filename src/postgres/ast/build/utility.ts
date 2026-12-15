import type { CstNode } from '../../../core/types.ts';
import { childrenOfKind, wordOf } from '../../cst-helpers.ts';
import { type BuildContext, childOf, createNode, findChild, hasToken, productionOf, unexpectedNode } from '../cst.ts';
import { AstBuildError } from '../errors.ts';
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
export function buildSet(ctx: BuildContext, node: CstNode): SetStatement {
	return createNode<SetStatement>(node, { kind: 'set', isLocal: hasToken(node, 'LOCAL'), setting: buildSetRest(ctx, childOf(node, 'set_rest')) });
}

/** Builds a VariableResetStmt. */
export function buildReset(ctx: BuildContext, node: CstNode): ResetStatement {
	return createNode<ResetStatement>(node, { kind: 'reset', setting: buildResetRest(ctx, childOf(node, 'reset_rest')) });
}

const shownNames: Record<string, string> = {
	'SHOW TIME ZONE': 'timezone',
	'SHOW TRANSACTION ISOLATION LEVEL': 'transaction_isolation',
	'SHOW SESSION AUTHORIZATION': 'session_authorization',
	'SHOW ALL': 'all',
};

/** Builds a VariableShowStmt. */
export function buildShow(ctx: BuildContext, node: CstNode): Show {
	const variable = findChild(node, 'var_name');
	const special = shownNames[productionOf(node)];
	if (variable === null && special === undefined) throw unexpectedNode(node);
	return createNode<Show>(node, { kind: 'show', name: variable === null ? [special] : buildQualifiedName(ctx, variable) });
}

/** Builds an AlterSystemStmt. */
export function buildAlterSystem(ctx: BuildContext, node: CstNode): AlterSystem {
	const set = findChild(node, 'generic_set');
	const setting = set === null ? buildResetRest(ctx, childOf(node, 'generic_reset')) : (buildSetRest(ctx, set) as SetValue | SetDefault);
	return createNode<AlterSystem>(node, { kind: 'alterSystem', setting });
}

/** Builds a ConstraintsSetStmt. */
export function buildSetConstraints(ctx: BuildContext, node: CstNode): SetConstraints {
	const list = findChild(childOf(node, 'constraints_set_list'), 'qualified_name_list');
	return createNode<SetConstraints>(node, {
		kind: 'setConstraints',
		constraints: list === null ? [] : buildQualifiedNameList(ctx, list),
		isDeferred: hasToken(childOf(node, 'constraints_set_mode'), 'DEFERRED'),
	});
}

/** Builds a DoStmt. Postgres rejects a repeated body or language when it runs the statement, so such a statement has no AST. */
export function buildDo(ctx: BuildContext, node: CstNode): Do {
	let body: string | null = null;
	let language: string | null = null;
	for (const item of childrenOfKind(childOf(node, 'dostmt_opt_list'), 'dostmt_opt_item')) {
		const languageName = findChild(item, 'NonReservedWord_or_Sconst');
		if (languageName === null) {
			if (body !== null) throw new AstBuildError('The DO statement has two bodies, which Postgres rejects, so it has no AST.');
			body = wordOf(ctx.source, childOf(item, 'Sconst'));
		} else {
			if (language !== null) throw new AstBuildError('The DO statement has two languages, which Postgres rejects, so it has no AST.');
			language = wordOf(ctx.source, languageName);
		}
	}
	return createNode<Do>(node, { kind: 'do', body, language });
}

/** Builds a CallStmt. */
export function buildCall(ctx: BuildContext, node: CstNode): Call {
	const call = buildFunctionExpression(ctx, childOf(node, 'func_application'));
	if (call.kind !== 'functionCall') throw unexpectedNode(node);
	return createNode<Call>(node, { kind: 'call', function: call as FunctionCall });
}

export function buildListen(ctx: BuildContext, node: CstNode): Listen {
	return createNode<Listen>(node, { kind: 'listen', channel: wordOf(ctx.source, childOf(node, 'ColId')) });
}

export function buildUnlisten(ctx: BuildContext, node: CstNode): Unlisten {
	const channel = findChild(node, 'ColId');
	return createNode<Unlisten>(node, { kind: 'unlisten', channel: channel === null ? null : wordOf(ctx.source, channel) });
}

export function buildNotify(ctx: BuildContext, node: CstNode): Notify {
	const payload = findChild(childOf(node, 'notify_payload'), 'Sconst');
	return createNode<Notify>(node, {
		kind: 'notify',
		channel: wordOf(ctx.source, childOf(node, 'ColId')),
		payload: payload === null ? null : wordOf(ctx.source, payload),
	});
}

export function buildLoad(ctx: BuildContext, node: CstNode): Load {
	return createNode<Load>(node, { kind: 'load', fileName: wordOf(ctx.source, childOf(node, 'file_name')) });
}

export function buildWaitForLsn(ctx: BuildContext, node: CstNode): WaitForLsn {
	const options = findChild(childOf(node, 'opt_wait_with_clause'), 'utility_option_list');
	return createNode<WaitForLsn>(node, {
		kind: 'waitForLsn',
		lsn: wordOf(ctx.source, childOf(node, 'Sconst')),
		options: options === null ? [] : buildUtilityOptionList(ctx, options),
	});
}
