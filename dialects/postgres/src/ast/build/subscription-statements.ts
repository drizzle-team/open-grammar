import { childOf, createNode, findChild, hasToken, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { AlterSubscription, CreateSubscription, DropSubscription } from '../types/access.ts';
import { buildNameList } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildDefinition } from './options.ts';
import { buildOptionalDefinition } from './publication-statements.ts';

function buildOptions(
	ctx: BuildContext,
	node: CstNodes['CreateSubscriptionStmt' | 'AlterSubscriptionStmt'],
): CreateSubscription['options'] {
	const definition = findChild(node, 'definition');
	if (definition !== null) return buildDefinition(ctx, definition);
	const optional = findChild(node, 'opt_definition');
	return optional === null ? [] : buildOptionalDefinition(ctx, optional);
}

function buildPublications(
	ctx: BuildContext,
	node: CstNodes['CreateSubscriptionStmt' | 'AlterSubscriptionStmt'],
): string[] {
	const list = findChild(node, 'name_list');
	return list === null ? [] : buildNameList(ctx, list);
}

/** The subscription name and, for the SERVER forms, the server name. */
function buildNames(
	ctx: BuildContext,
	node: CstNodes['CreateSubscriptionStmt' | 'AlterSubscriptionStmt'],
): { name: string; server: string | null } {
	const names = childrenOfKind(node, 'name');
	return { name: wordOf(ctx.source, names[0]), server: hasToken(node, 'SERVER') ? wordOf(ctx.source, names[1]) : null };
}

function buildConnection(
	ctx: BuildContext,
	node: CstNodes['CreateSubscriptionStmt' | 'AlterSubscriptionStmt'],
): string | null {
	const connection = findChild(node, 'Sconst');
	return connection === null ? null : wordOf(ctx.source, connection);
}

export function buildCreateSubscription(
	ctx: BuildContext,
	node: CstNodes['CreateSubscriptionStmt'],
): CreateSubscription {
	return createNode<CreateSubscription>(node, {
		kind: 'createSubscription',
		...buildNames(ctx, node),
		connection: buildConnection(ctx, node),
		publications: buildPublications(ctx, node),
		options: buildOptions(ctx, node),
	});
}

/** The action of an ALTER SUBSCRIPTION form by its keyword after the name, and the keyword after that. */
function alterAction(node: CstNodes['AlterSubscriptionStmt']): AlterSubscription['action'] {
	const keyword = node.children[3];
	const next = node.children[4];
	if (keyword.type !== 'token') throw unexpectedNode(node);
	switch (keyword.kind) {
		case 'SET':
			return next?.type === 'token' && next.kind === 'PUBLICATION' ? 'setPublication' : 'setOptions';
		case 'CONNECTION':
			return 'connection';
		case 'SERVER':
			return 'server';
		case 'REFRESH':
			return next?.type === 'token' && next.kind === 'SEQUENCES' ? 'refreshSequences' : 'refreshPublication';
		case 'ADD_P':
			return 'addPublication';
		case 'DROP':
			return 'dropPublication';
		case 'ENABLE_P':
			return 'enable';
		case 'DISABLE_P':
			return 'disable';
		case 'SKIP':
			return 'skip';
	}
	throw unexpectedNode(node);
}

export function buildAlterSubscription(ctx: BuildContext, node: CstNodes['AlterSubscriptionStmt']): AlterSubscription {
	return createNode<AlterSubscription>(node, {
		kind: 'alterSubscription',
		...buildNames(ctx, node),
		action: alterAction(node),
		connection: buildConnection(ctx, node),
		publications: buildPublications(ctx, node),
		options: buildOptions(ctx, node),
	});
}

export function buildDropSubscription(ctx: BuildContext, node: CstNodes['DropSubscriptionStmt']): DropSubscription {
	return createNode<DropSubscription>(node, {
		kind: 'dropSubscription',
		name: wordOf(ctx.source, childOf(node, 'name')),
		hasIfExists: hasToken(node, 'IF_P'),
		behavior: buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior')),
	});
}
