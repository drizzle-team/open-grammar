import { buildDelete, buildInsert, buildMerge, buildUpdate } from '../build/dml.ts';
import { buildSelectStatement } from '../build/queries.ts';
import type { BuildersByKind } from '../builder.ts';

export const queryBuilders: BuildersByKind = {
	SelectStmt: buildSelectStatement,
	InsertStmt: buildInsert,
	UpdateStmt: buildUpdate,
	DeleteStmt: buildDelete,
	MergeStmt: buildMerge,
};
