import { childOf, createNode, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import type { BuildContext } from '../cst.ts';
import type { AlterSequence, CreateSequence } from '../types/tables.ts';
import { buildOptionalSequenceOptions, buildSequenceOptions } from './columns.ts';
import { buildQualifiedName } from './names.ts';
import { buildPersistence } from './relations.ts';

/** Builds a CreateSeqStmt. */
export function buildCreateSequence(ctx: BuildContext, node: CstNodes['CreateSeqStmt']): CreateSequence {
	return createNode<CreateSequence>(node, {
		kind: 'createSequence',
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		persistence: buildPersistence(childOf(node, 'OptTemp')),
		hasIfNotExists: hasToken(node, 'IF_P'),
		options: buildOptionalSequenceOptions(ctx, childOf(node, 'OptSeqOptList')),
	});
}

/** Builds an AlterSeqStmt. */
export function buildAlterSequence(ctx: BuildContext, node: CstNodes['AlterSeqStmt']): AlterSequence {
	return createNode<AlterSequence>(node, {
		kind: 'alterSequence',
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		hasIfExists: hasToken(node, 'IF_P'),
		options: buildSequenceOptions(ctx, childOf(node, 'SeqOptList')),
	});
}
