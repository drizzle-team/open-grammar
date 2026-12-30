import { buildDelete, buildInsert, buildMerge, buildTruncate, buildUpdate } from '../build/dml.ts';
import { buildSelectStatement, buildShow } from '../build/queries.ts';
import type { BuildersByKind } from '../cst.ts';
import { hasToken } from '../cst.ts';

/** The builders of the queries and the changes of rows. */
export const queryBuilders: BuildersByKind = {
	SelectStmt: buildSelectStatement,
	VariableShowStmt: buildShow,
	InsertStmt: buildInsert,
	UpdateStmt: buildUpdate,
	DeleteStmt: (ctx, node) => (hasToken(node, 'TRUNCATE') ? buildTruncate(ctx, node) : buildDelete(ctx, node)),
	MergeIntoStmt: buildMerge,
};
