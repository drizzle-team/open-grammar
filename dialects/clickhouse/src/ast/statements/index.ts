import {
	buildBackup,
	buildCheck,
	buildDescribe,
	buildExists,
	buildExplainStatement,
	buildKill,
	buildOptimize,
	buildShow,
	buildSystem,
} from '../build/administration.ts';
import {
	buildCreateDatabase,
	buildCreateDictionary,
	buildCreateTable,
	buildCreateView,
	buildDropStatement,
	buildFunctionStatement,
	buildIndexStatement,
	buildNamedObjectStatement,
	buildRename,
	buildUndrop,
} from '../build/definitions.ts';
import { buildDelete, buildInsert, buildUpdate } from '../build/dml.ts';
import { buildSelectStatement } from '../build/queries.ts';
import { buildAccessStatement } from '../build/security.ts';
import { buildSet, buildTransaction, buildUse } from '../build/sessions.ts';
import { buildAlter } from '../build/tables.ts';
import type { BuildersByKind } from '../cst.ts';

/** The builders of the statement kinds, keyed by the rule of the statement below `query_body` or `non_query_statement`. */
export const clickhouseBuilders: BuildersByKind = {
	select_statement: buildSelectStatement,
	insert_statement: buildInsert,
	delete_statement: buildDelete,
	update_statement: buildUpdate,
	alter_table_statement: buildAlter,
	create_table_statement: buildCreateTable,
	create_view_statement: buildCreateView,
	create_database_statement: buildCreateDatabase,
	create_dictionary_statement: buildCreateDictionary,
	create_function_statement: buildFunctionStatement,
	drop_statement: buildDropStatement,
	undrop_statement: buildUndrop,
	rename_statement: buildRename,
	index_statement: buildIndexStatement,
	named_object_statement: buildNamedObjectStatement,
	explain_statement: buildExplainStatement,
	describe_statement: buildDescribe,
	exists_statement: buildExists,
	check_statement: buildCheck,
	optimize_statement: buildOptimize,
	kill_statement: buildKill,
	show_statement: buildShow,
	system_statement: buildSystem,
	backup_statement: buildBackup,
	access_statement: buildAccessStatement,
	set_statement: buildSet,
	use_statement: buildUse,
	transaction_statement: buildTransaction,
};
