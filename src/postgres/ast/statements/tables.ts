import { buildCreateIndex } from '../build/indexes.ts';
import { buildAlterSequence, buildCreateSequence } from '../build/sequences.ts';
import { buildAlterStatistics, buildCreateStatistics } from '../build/statistics.ts';
import { buildAlterTable } from '../build/table-alter.ts';
import { buildCreateTable, buildCreateTableAs } from '../build/tables.ts';
import { buildCreateMaterializedView, buildCreateView } from '../build/views.ts';
import { registerStatementBuilder } from '../registry.ts';

registerStatementBuilder('CreateStmt', buildCreateTable);
registerStatementBuilder('CreateAsStmt', buildCreateTableAs);
registerStatementBuilder('AlterTableStmt', buildAlterTable);
registerStatementBuilder('IndexStmt', buildCreateIndex);
registerStatementBuilder('ViewStmt', buildCreateView);
registerStatementBuilder('CreateMatViewStmt', buildCreateMaterializedView);
registerStatementBuilder('CreateSeqStmt', buildCreateSequence);
registerStatementBuilder('AlterSeqStmt', buildAlterSequence);
registerStatementBuilder('CreateStatsStmt', buildCreateStatistics);
registerStatementBuilder('AlterStatsStmt', buildAlterStatistics);
