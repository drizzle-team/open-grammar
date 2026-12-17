import { buildDelete, buildInsert, buildUpdate } from '../build/dml.ts';
import { buildSelectStatement } from '../build/queries.ts';
import type { BuildersByKind } from '../cst.ts';

export const queryBuilders: BuildersByKind = {
	select_statement: buildSelectStatement,
	insert_statement: buildInsert,
	replace_statement: buildInsert,
	update_statement: buildUpdate,
	delete_statement: buildDelete,
};
