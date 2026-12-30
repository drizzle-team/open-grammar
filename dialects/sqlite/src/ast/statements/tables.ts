import {
	buildAlterTable,
	buildCreateIndex,
	buildCreateTable,
	buildCreateTrigger,
	buildCreateView,
	buildCreateVirtualTable,
} from '../build/tables.ts';
import type { BuildersByKind } from '../cst.ts';

export const tableBuilders: BuildersByKind = {
	'create_table create_table_args': buildCreateTable,
	'createkw temp VIEW ifnotexists nm dbnm eidlist_opt AS select': buildCreateView,
	'createkw uniqueflag INDEX ifnotexists nm dbnm ON nm LP sortlist RP where_opt': buildCreateIndex,
	create_vtab: buildCreateVirtualTable,
	'createkw trigger_decl BEGIN trigger_cmd_list END': buildCreateTrigger,
	'create_vtab LP vtabarglist RP': buildCreateVirtualTable,
	'ALTER TABLE fullname RENAME TO nm': buildAlterTable,
	'alter_add carglist': buildAlterTable,
	'ALTER TABLE fullname DROP kwcolumn_opt nm': buildAlterTable,
	'ALTER TABLE fullname RENAME kwcolumn_opt nm TO nm': buildAlterTable,
	'ALTER TABLE fullname DROP CONSTRAINT nm': buildAlterTable,
	'ALTER TABLE fullname ALTER kwcolumn_opt nm DROP NOT NULL': buildAlterTable,
	'ALTER TABLE fullname ALTER kwcolumn_opt nm SET NOT NULL onconf': buildAlterTable,
	'ALTER TABLE fullname ADD CONSTRAINT nm CHECK LP expr RP onconf': buildAlterTable,
	'ALTER TABLE fullname ADD CHECK LP expr RP onconf': buildAlterTable,
};
