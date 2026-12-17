import { childOf } from '../../../../../shared/ast/cst.ts';
import { buildDelete, buildInsert, buildUpdate } from '../build/dml.ts';
import { buildSelectStatement } from '../build/queries.ts';
import type { BuildersByKind } from '../cst.ts';

export const queryBuilders: BuildersByKind = {
	select: (ctx, node) => buildSelectStatement(ctx, childOf(node, 'select')),
	'with insert_cmd INTO xfullname idlist_opt select upsert': buildInsert,
	'with insert_cmd INTO xfullname idlist_opt DEFAULT VALUES returning': buildInsert,
	'with UPDATE orconf xfullname indexed_opt SET setlist from where_opt_ret': buildUpdate,
	'with DELETE FROM xfullname indexed_opt where_opt_ret': buildDelete,
};
