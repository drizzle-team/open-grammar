import { buildStatementWith } from '../../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildDelete, buildInsert, buildUpdate } from '../build/dml.ts';
import { buildQualifiedName } from '../build/names.ts';
import { buildSelectStatement, buildShow } from '../build/queries.ts';
import { buildCreateTableAsExecute, extensionRepositoryName } from '../build/tables.ts';
import {
	buildAnalyze,
	buildAttach,
	buildAttachExternalResource,
	buildCall,
	buildCheckpoint,
	buildConnect,
	buildCopy,
	buildCopyDatabase,
	buildCreateExtensionRepository,
	buildCreateExternalResource,
	buildDeallocate,
	buildDestroyExternalResource,
	buildDetach,
	buildDisconnect,
	buildExecute,
	buildExplain,
	buildExport,
	buildImport,
	buildLoad,
	buildPragma,
	buildPrepareTypes,
	buildRegisterExternalResource,
	buildReset,
	buildSet,
	buildTransaction,
	buildUpdateExtensions,
	buildVacuum,
} from '../build/utility.ts';
import { type BuildContext, type BuildersByKind, childOf, createNode, hasToken, nodeAt, wordOf } from '../cst.ts';
import type { Statement } from '../types/statement.ts';
import type { ExplainableStatement, PreparedStatement } from '../types/utility.ts';

function isExplainable(statement: Statement): statement is ExplainableStatement {
	return statement.kind !== 'explain' && statement.kind !== 'attach' && statement.kind !== 'detach'
		&& statement.kind !== 'use' && statement.kind !== 'exportDatabase' && statement.kind !== 'importDatabase'
		&& statement.kind !== 'comment' && statement.kind !== 'createExtensionRepository'
		&& statement.kind !== 'createExternalResource' && statement.kind !== 'registerExternalResource'
		&& statement.kind !== 'destroyExternalResource' && statement.kind !== 'attachExternalResource'
		&& statement.kind !== 'connect' && statement.kind !== 'disconnect';
}

/** `PreparableStmt` of PREPARE. */
function buildPrepared(ctx: BuildContext, node: CstNodes['PreparableStmt']): PreparedStatement {
	const statement = nodeAt(node, 0);
	switch (statement.kind) {
		case 'SelectStmt':
			return buildSelectStatement(ctx, statement);
		case 'VariableShowStmt':
			return buildShow(ctx, statement);
		case 'InsertStmt':
			return buildInsert(ctx, statement);
		case 'UpdateStmt':
			return buildUpdate(ctx, statement);
		case 'DeleteStmt':
			return buildDelete(ctx, statement);
		case 'CopyStmt':
			return buildCopy(ctx, statement);
	}
}

/** The builders of the utility statements. */
export const utilityBuilders: BuildersByKind = {
	CopyStmt: (ctx, node) => (hasToken(node, 'DATABASE') ? buildCopyDatabase(ctx, node) : buildCopy(ctx, node)),
	ExportStmt: buildExport,
	ImportStmt: buildImport,
	AttachStmt: buildAttach,
	DetachStmt: buildDetach,
	UseStmt: (ctx, node) => createNode(node, 'use', { name: buildQualifiedName(ctx, childOf(node, 'qualified_name')) }),
	LoadStmt: buildLoad,
	UpdateExtensionsStmt: buildUpdateExtensions,
	CreateExtensionRepositoryStmt: (ctx, node) =>
		buildCreateExtensionRepository(
			ctx,
			node,
			extensionRepositoryName(ctx, childOf(childOf(node, 'ExtensionRepositoryDefinition'), 'ExtensionRepositoryName')),
		),
	PragmaStmt: buildPragma,
	CallStmt: buildCall,
	VariableSetStmt: buildSet,
	VariableResetStmt: buildReset,
	CheckPointStmt: buildCheckpoint,
	VacuumStmt: buildVacuum,
	AnalyzeStmt: buildAnalyze,
	TransactionStmt: buildTransaction,
	PrepareStmt: (ctx, node) =>
		createNode(node, 'prepare', {
			name: wordOf(ctx, childOf(node, 'name')),
			parameterTypes: buildPrepareTypes(ctx, childOf(node, 'prep_type_clause')),
			statement: buildPrepared(ctx, childOf(node, 'PreparableStmt')),
		}),
	ExecuteStmt: (
		ctx,
		node,
	) => (hasToken(node, 'CREATE_P') ? buildCreateTableAsExecute(ctx, node, node) : buildExecute(ctx, node)),
	DeallocateStmt: buildDeallocate,
	ExplainStmt: (ctx, node) => {
		const inner = nodeAt(childOf(node, 'ExplainableStmt'), 0);
		const statement = buildStatementWith<BuildContext, Statement>(ctx, inner.kind, inner);
		if (!isExplainable(statement)) throw new AstBuildError(`EXPLAIN cannot hold ${inner.kind}.`);
		return buildExplain(ctx, node, statement);
	},
	CreateExternalResourceStmt: buildCreateExternalResource,
	RegisterExternalResourceStmt: buildRegisterExternalResource,
	DestroyExternalResourceStmt: buildDestroyExternalResource,
	AttachToExternalResourceStmt: buildAttachExternalResource,
	ConnectStmt: buildConnect,
	DisconnectStmt: buildDisconnect,
};
