import { buildComment } from '../build/comment.ts';
import { buildCopy } from '../build/copy.ts';
import { buildCloseCursor, buildDeclareCursor, buildFetch } from '../build/cursors.ts';
import { buildDrop } from '../build/drop.ts';
import { buildExplain } from '../build/explain.ts';
import { buildAnalyze, buildCheckpoint, buildDiscard, buildLock, buildRefreshMaterializedView, buildReindex, buildRepack, buildTruncate, buildVacuum } from '../build/maintenance.ts';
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
import { registerStatementBuilder } from '../registry.ts';

registerStatementBuilder('VariableSetStmt', buildSet);
registerStatementBuilder('VariableResetStmt', buildReset);
registerStatementBuilder('VariableShowStmt', buildShow);
registerStatementBuilder('AlterSystemStmt', buildAlterSystem);
registerStatementBuilder('ConstraintsSetStmt', buildSetConstraints);
registerStatementBuilder('TransactionStmt', buildTransaction);
registerStatementBuilder('TransactionStmtLegacy', buildTransaction);
registerStatementBuilder('ExplainStmt', buildExplain);
registerStatementBuilder('CopyStmt', buildCopy);
registerStatementBuilder('VacuumStmt', buildVacuum);
registerStatementBuilder('AnalyzeStmt', buildAnalyze);
registerStatementBuilder('RepackStmt', buildRepack);
registerStatementBuilder('ReindexStmt', buildReindex);
registerStatementBuilder('CheckPointStmt', buildCheckpoint);
registerStatementBuilder('TruncateStmt', buildTruncate);
registerStatementBuilder('LockStmt', buildLock);
registerStatementBuilder('RefreshMatViewStmt', buildRefreshMaterializedView);
registerStatementBuilder('DiscardStmt', buildDiscard);
registerStatementBuilder('DeclareCursorStmt', buildDeclareCursor);
registerStatementBuilder('FetchStmt', buildFetch);
registerStatementBuilder('ClosePortalStmt', buildCloseCursor);
registerStatementBuilder('PrepareStmt', buildPrepare);
registerStatementBuilder('ExecuteStmt', buildExecuteStatement);
registerStatementBuilder('DeallocateStmt', buildDeallocate);
registerStatementBuilder('DoStmt', buildDo);
registerStatementBuilder('CallStmt', buildCall);
registerStatementBuilder('ListenStmt', buildListen);
registerStatementBuilder('UnlistenStmt', buildUnlisten);
registerStatementBuilder('NotifyStmt', buildNotify);
registerStatementBuilder('LoadStmt', buildLoad);
registerStatementBuilder('WaitStmt', buildWaitForLsn);
registerStatementBuilder('DropStmt', buildDrop);
registerStatementBuilder('CommentStmt', buildComment);
registerStatementBuilder('RenameStmt', buildRename);
registerStatementBuilder('AlterObjectSchemaStmt', buildAlterObjectSchema);
registerStatementBuilder('AlterOwnerStmt', buildAlterOwner);
registerStatementBuilder('AlterObjectDependsStmt', buildAlterObjectDepends);
