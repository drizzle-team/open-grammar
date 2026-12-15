import { buildCreateIndex } from '../build/indexes.ts';
import { buildAlterSequence, buildCreateSequence } from '../build/sequences.ts';
import { buildAlterStatistics, buildCreateStatistics } from '../build/statistics.ts';
import { buildAlterTable } from '../build/table-alter.ts';
import { buildCreateTable, buildCreateTableAs } from '../build/tables.ts';
import { buildCreateMaterializedView, buildCreateView } from '../build/views.ts';
import type { BuildersByKind } from '../builder.ts';

export const tableBuilders: BuildersByKind = {
	CreateStmt: buildCreateTable,
	CreateAsStmt: buildCreateTableAs,
	AlterTableStmt: buildAlterTable,
	IndexStmt: buildCreateIndex,
	ViewStmt: buildCreateView,
	CreateMatViewStmt: buildCreateMaterializedView,
	CreateSeqStmt: buildCreateSequence,
	AlterSeqStmt: buildAlterSequence,
	CreateStatsStmt: buildCreateStatistics,
	AlterStatsStmt: buildAlterStatistics,
};
