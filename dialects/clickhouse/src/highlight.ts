import type { HighlightRules } from '../../../shared/highlight.ts';

/**
 * The rule names of the ClickHouse CST that decide the class of a token. The lexer reserves no word, so a keyword that the
 * parser reads as a name stands in `name` or `bare_alias` and is a name. The words of SHOW, SYSTEM, BACKUP and the
 * statements of access management are names in the CST too, because their grammar reads them as a list of words. The
 * name before `(` of a call, a table function, an engine or a source of a dictionary is a function. The names of
 * types are types. Function names and most type names are case sensitive in ClickHouse, so the keyword case changes
 * neither.
 */
export const highlightRules: HighlightRules = {
	nameRules: new Set(['name', 'bare_alias']),
	typeRules: new Set(['data_type']),
	typeArgumentRules: new Set(['type_argument_list']),
	literalRules: new Set(['constant']),
	literalClasses: { NULL: 'null', TRUE: 'boolean', FALSE: 'boolean' },
	callRules: { rules: new Set(['function_head', 'table_function', 'engine_clause', 'key_value_function', 'insert_target']), opening: '(', names: new Set(['name']) },
};
