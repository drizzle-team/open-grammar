import { buildAlterTable, buildCreateIndex, buildCreateTable } from '../build/tables.ts';
import type { BuildersByKind } from '../cst.ts';

export const tableBuilders: BuildersByKind = {
	create_table_statement: buildCreateTable,
	alter_table_statement: buildAlterTable,
	create_index_statement: buildCreateIndex,
};
