import { childOf, createNode, findChild, hasToken, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, integerOf, wordOf } from '../cst.ts';
import type { CloseCursor, CursorOption, DeclareCursor, Fetch } from '../types/utility.ts';
import { buildSelectStatement } from './queries.ts';

const cursorOptionOrder: readonly CursorOption[] = ['binary', 'scroll', 'noScroll', 'insensitive', 'asensitive'];

/** Builds a DeclareCursorStmt. A repeated option counts once, as in Postgres. */
export function buildDeclareCursor(ctx: BuildContext, node: CstNodes['DeclareCursorStmt']): DeclareCursor {
	const tokens = childOf(node, 'cursor_options').children;
	const written = new Set<CursorOption>();
	tokens.forEach((child, index) => {
		if (child.type !== 'token') return;
		if (child.kind === 'SCROLL') written.add(tokens[index - 1]?.kind === 'NO' ? 'noScroll' : 'scroll');
		else if (child.kind === 'BINARY') written.add('binary');
		else if (child.kind === 'INSENSITIVE') written.add('insensitive');
		else if (child.kind === 'ASENSITIVE') written.add('asensitive');
		else if (child.kind !== 'NO') throw unexpectedNode(child);
	});
	return createNode<DeclareCursor>(node, {
		kind: 'declareCursor',
		name: wordOf(ctx.source, childOf(node, 'cursor_name')),
		options: cursorOptionOrder.filter((option) => written.has(option)),
		isHold: hasToken(childOf(node, 'opt_hold'), 'HOLD') && !hasToken(childOf(node, 'opt_hold'), 'WITHOUT'),
		query: buildSelectStatement(ctx, childOf(node, 'SelectStmt')),
	});
}

/** Builds a FetchStmt: FETCH or MOVE. */
export function buildFetch(ctx: BuildContext, node: CstNodes['FetchStmt']): Fetch {
	const args = childOf(node, 'fetch_args');
	const first = args.children[0];
	const keyword = first.type === 'token' ? first.kind : null;
	const signed = findChild(args, 'SignedIconst');
	let direction: Fetch['direction'] = 'forward';
	if (keyword === 'PRIOR' || keyword === 'BACKWARD') direction = 'backward';
	else if (keyword === 'FIRST_P' || keyword === 'LAST_P' || keyword === 'ABSOLUTE_P') direction = 'absolute';
	else if (keyword === 'RELATIVE_P') direction = 'relative';
	let count: number | null = 1;
	if (signed !== null) {
		const value = integerOf(ctx.source, childOf(signed, 'Iconst'));
		count = hasToken(signed, '-') ? -value : value;
	} else if (hasToken(args, 'ALL')) {
		count = null;
	} else if (keyword === 'LAST_P') {
		count = -1;
	}
	return createNode<Fetch>(node, {
		kind: 'fetch',
		isMove: hasToken(node, 'MOVE'),
		direction,
		count,
		cursorName: wordOf(ctx.source, childOf(args, 'cursor_name')),
	});
}

/** Builds a ClosePortalStmt. */
export function buildCloseCursor(ctx: BuildContext, node: CstNodes['ClosePortalStmt']): CloseCursor {
	const name = findChild(node, 'cursor_name');
	if (name === null && !hasToken(node, 'ALL')) throw unexpectedNode(node);
	return createNode<CloseCursor>(node, { kind: 'closeCursor', name: name === null ? null : wordOf(ctx.source, name) });
}
