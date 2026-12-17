import { buildCreateTable } from '../build/tables.ts';
import type { BuildersByKind } from '../cst.ts';

export const tableBuilders: BuildersByKind = {
	'create_table create_table_args': buildCreateTable,
};
