// This file is written by `node dialects/sqlite/tools/sqlite-functions.ts` from @sqlite.org/sqlite-wasm with SQLite 3.55.0. Do not edit it.

/** The functions of `pragma function_list`: the scalar, aggregate and window functions. */
export const builtInFunctions: readonly string[] = [
	'abs', 'acos', 'acosh', 'asin', 'asinh', 'atan', 'atan2', 'atanh', 'avg', 'bm25', 'ceil', 'ceiling', 'changes', 'char', 'coalesce',
	'concat', 'concat_ws', 'cos', 'cosh', 'count', 'cume_dist', 'current_date', 'current_time', 'current_timestamp', 'date', 'datetime',
	'degrees', 'dense_rank', 'exp', 'first_value', 'floor', 'format', 'fts3_tokenizer', 'fts5', 'fts5_get_locale', 'fts5_insttoken',
	'fts5_locale', 'fts5_source_id', 'geopoly_area', 'geopoly_bbox', 'geopoly_blob', 'geopoly_ccw', 'geopoly_contains_point', 'geopoly_debug',
	'geopoly_group_bbox', 'geopoly_json', 'geopoly_overlap', 'geopoly_regular', 'geopoly_svg', 'geopoly_within', 'geopoly_xform', 'glob',
	'group_concat', 'hex', 'highlight', 'if', 'ifnull', 'iif', 'instr', 'json', 'json_array', 'json_array_insert', 'json_array_length',
	'json_error_position', 'json_extract', 'json_group_array', 'json_group_object', 'json_insert', 'json_object', 'json_patch', 'json_pretty',
	'json_quote', 'json_remove', 'json_replace', 'json_set', 'json_type', 'json_valid', 'jsonb', 'jsonb_array', 'jsonb_array_insert',
	'jsonb_extract', 'jsonb_group_array', 'jsonb_group_object', 'jsonb_insert', 'jsonb_object', 'jsonb_patch', 'jsonb_remove', 'jsonb_replace',
	'jsonb_set', 'julianday', 'lag', 'last_insert_rowid', 'last_value', 'lead', 'length', 'like', 'likelihood', 'likely', 'ln',
	'load_extension', 'log', 'log10', 'log2', 'lower', 'ltrim', 'match', 'matchinfo', 'max', 'median', 'min', 'mod', 'nth_value', 'ntile',
	'nullif', 'octet_length', 'offsets', 'optimize', 'percent_rank', 'percentile', 'percentile_cont', 'percentile_disc', 'pi', 'pow', 'power',
	'printf', 'quote', 'radians', 'random', 'randomblob', 'rank', 'replace', 'round', 'row_number', 'rtreecheck', 'rtreedepth', 'rtreenode',
	'rtrim', 'sign', 'sin', 'sinh', 'snippet', 'sqlite_compileoption_get', 'sqlite_compileoption_used', 'sqlite_log', 'sqlite_offset',
	'sqlite_source_id', 'sqlite_version', 'sqrt', 'strftime', 'string_agg', 'substr', 'substring', 'subtype', 'sum', 'tan', 'tanh', 'time',
	'timediff', 'total', 'total_changes', 'trim', 'trunc', 'typeof', 'unhex', 'unicode', 'unistr', 'unistr_quote', 'unixepoch', 'unlikely',
	'upper', 'zeroblob',
];

/** The table functions that a query can call in FROM without CREATE VIRTUAL TABLE. */
export const tableFunctions: readonly string[] = [
	'dbstat', 'fts3tokenize', 'json_each', 'json_tree', 'jsonb_each', 'jsonb_tree', 'pragma_analysis_limit', 'pragma_application_id',
	'pragma_auto_vacuum', 'pragma_automatic_index', 'pragma_busy_timeout', 'pragma_cache_size', 'pragma_cache_spill', 'pragma_cell_size_check',
	'pragma_checkpoint_fullfsync', 'pragma_collation_list', 'pragma_compile_options', 'pragma_count_changes', 'pragma_data_version',
	'pragma_database_list', 'pragma_default_cache_size', 'pragma_defer_foreign_keys', 'pragma_empty_result_callbacks', 'pragma_encoding',
	'pragma_foreign_key_check', 'pragma_foreign_key_list', 'pragma_foreign_keys', 'pragma_freelist_count', 'pragma_full_column_names',
	'pragma_fullfsync', 'pragma_function_list', 'pragma_hard_heap_limit', 'pragma_ignore_check_constraints', 'pragma_index_info',
	'pragma_index_list', 'pragma_index_xinfo', 'pragma_integrity_check', 'pragma_journal_mode', 'pragma_journal_size_limit',
	'pragma_legacy_alter_table', 'pragma_locking_mode', 'pragma_max_page_count', 'pragma_module_list', 'pragma_optimize', 'pragma_page_count',
	'pragma_page_size', 'pragma_pragma_list', 'pragma_query_only', 'pragma_quick_check', 'pragma_read_uncommitted',
	'pragma_recursive_triggers', 'pragma_reverse_unordered_selects', 'pragma_schema_version', 'pragma_secure_delete',
	'pragma_short_column_names', 'pragma_soft_heap_limit', 'pragma_synchronous', 'pragma_table_info', 'pragma_table_list',
	'pragma_table_xinfo', 'pragma_temp_store', 'pragma_threads', 'pragma_trusted_schema', 'pragma_user_version', 'pragma_writable_schema',
	'sqlite_dbpage', 'sqlite_stmt',
];
