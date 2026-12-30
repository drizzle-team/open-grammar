import { buildComment } from '../build/comment.ts';
import { buildCopy } from '../build/copy.ts';
import { buildCloseCursor, buildDeclareCursor, buildFetch } from '../build/cursors.ts';
import { buildDrop } from '../build/drop.ts';
import { buildExplain } from '../build/explain.ts';
import {
	buildAnalyze,
	buildCheckpoint,
	buildDiscard,
	buildLock,
	buildRefreshMaterializedView,
	buildReindex,
	buildRepack,
	buildTruncate,
	buildVacuum,
} from '../build/maintenance.ts';
import { buildDeallocate, buildExecuteStatement, buildPrepare } from '../build/prepared.ts';
import { buildAlterObjectDepends, buildAlterObjectSchema, buildAlterOwner, buildRename } from '../build/rename.ts';
import { buildTransaction } from '../build/transactions.ts';
import {
	buildAlterSystem,
	buildCall,
	buildDo,
	buildListen,
	buildLoad,
	buildNotify,
	buildReset,
	buildSet,
	buildSetConstraints,
	buildShow,
	buildUnlisten,
	buildWaitForLsn,
} from '../build/utility.ts';
import type { BuildersByKind } from '../builder.ts';

export const utilityBuilders: BuildersByKind = {
	VariableSetStmt: buildSet,
	VariableResetStmt: buildReset,
	VariableShowStmt: buildShow,
	AlterSystemStmt: buildAlterSystem,
	ConstraintsSetStmt: buildSetConstraints,
	TransactionStmt: buildTransaction,
	TransactionStmtLegacy: buildTransaction,
	ExplainStmt: buildExplain,
	CopyStmt: buildCopy,
	VacuumStmt: buildVacuum,
	AnalyzeStmt: buildAnalyze,
	RepackStmt: buildRepack,
	ReindexStmt: buildReindex,
	CheckPointStmt: buildCheckpoint,
	TruncateStmt: buildTruncate,
	LockStmt: buildLock,
	RefreshMatViewStmt: buildRefreshMaterializedView,
	DiscardStmt: buildDiscard,
	DeclareCursorStmt: buildDeclareCursor,
	FetchStmt: buildFetch,
	ClosePortalStmt: buildCloseCursor,
	PrepareStmt: buildPrepare,
	ExecuteStmt: buildExecuteStatement,
	DeallocateStmt: buildDeallocate,
	DoStmt: buildDo,
	CallStmt: buildCall,
	ListenStmt: buildListen,
	UnlistenStmt: buildUnlisten,
	NotifyStmt: buildNotify,
	LoadStmt: buildLoad,
	WaitStmt: buildWaitForLsn,
	DropStmt: buildDrop,
	CommentStmt: buildComment,
	RenameStmt: buildRename,
	AlterObjectSchemaStmt: buildAlterObjectSchema,
	AlterOwnerStmt: buildAlterOwner,
	AlterObjectDependsStmt: buildAlterObjectDepends,
};
