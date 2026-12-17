import { buildCreateTable } from '../build/tables.ts';
import type { BuildersByKind } from '../cst.ts';

export const tableBuilders: BuildersByKind = {
	create_table_statement: buildCreateTable,
};
