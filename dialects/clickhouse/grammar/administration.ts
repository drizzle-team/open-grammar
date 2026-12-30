// EXPLAIN, DESCRIBE, EXISTS, CHECK, OPTIMIZE, KILL, SHOW, SYSTEM, BACKUP and RESTORE, as ParserExplainQuery,
// ParserDescribeTableQuery, ParserTablePropertiesQuery, ParserCheckQuery, ParserOptimizeQuery, ParserKillQueryQuery,
// the SHOW parsers, ParserSystemQuery and ParserBackupQuery in src/Parsers read them.
//
// SYSTEM and SHOW have more than a hundred forms each, which differ in their words and in the name or string after
// them. One rule takes the words and the values of each family, and a grammar check reads the forms from data.
import { choice, continueRule, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { constant, element_list, expression, query_parameter } from './expressions.ts';
import * as k from './keywords.ts';
import { name, qualified_name } from './names.ts';
import { select_no_parens, settings_clause, table_expression } from './queries.ts';
import { setting_list } from './sessions.ts';
import { non_query_statement, query_body } from './statements.ts';
import { on_cluster, partition } from './tables.ts';
import * as t from './tokens.ts';

/** `EXPLAIN [kind] [settings] statement`. A grammar check decides which statements a kind takes. */
export const explain_statement = rule(() =>
	choice(
		sequence(k.EXPLAIN, k.CURRENT, k.TRANSACTION),
		sequence(
			k.EXPLAIN,
			optional(explain_kind),
			optional(setting_list),
			choice(query_body, non_query_statement, sequence('(', non_query_statement, ')')),
		),
	)
);
export const explain_kind = rule(() =>
	choice(k.AST, k.SYNTAX, sequence(k.QUERY, k.TREE), k.PIPELINE, k.PLAN, k.ESTIMATE, k.ANALYZE, k.WHATIF)
);

/** `DESCRIBE [TABLE] table`, where the table can be a table function or a query, and `DESCRIBE FILESYSTEM CACHE`. */
export const describe_statement = rule(() =>
	sequence(
		choice(k.DESCRIBE, k.DESC),
		optional(k.TEMPORARY),
		optional(k.TABLE),
		choice(table_expression, select_no_parens),
		settings_clause,
	)
);

/** `EXISTS [TEMPORARY] [TABLE | DATABASE | DICTIONARY | VIEW] name`. */
export const exists_statement = rule(() =>
	sequence(k.EXISTS, optional(k.TEMPORARY), optional(choice(k.TABLE, k.DATABASE, k.DICTIONARY, k.VIEW)), qualified_name)
);

/** `CHECK TABLE name [PARTITION p | PART 'name']` and `CHECK ALL TABLES`. */
export const check_statement = rule(() =>
	choice(
		sequence(
			k.CHECK,
			k.TABLE,
			qualified_name,
			optional(choice(sequence(k.PARTITION, partition), sequence(k.PART, t.STRING))),
		),
		sequence(k.CHECK, k.ALL, k.TABLES),
	)
);

/** `OPTIMIZE TABLE name [ON CLUSTER c] [PARTITION p] [FINAL | FORCE] [DEDUPLICATE [BY ...]] [CLEANUP]`. */
export const optimize_statement = rule(() =>
	sequence(
		k.OPTIMIZE,
		k.TABLE,
		qualified_name,
		optional(on_cluster),
		optional(sequence(k.PARTITION, partition)),
		optional(list(optimize_option)),
	)
);
/** FINAL, FORCE, DEDUPLICATE [BY ...], CLEANUP and DRY RUN [PARTS ...], in any order. A grammar check decides that each stands once. */
export const optimize_option = rule(() =>
	choice(
		k.FINAL,
		k.FORCE,
		sequence(k.DEDUPLICATE, optional(sequence(k.BY, element_list))),
		k.CLEANUP,
		sequence(k.DRY, k.RUN, k.PARTS, list(t.STRING, { separator: ',' })),
	)
);

/** `KILL QUERY | MUTATION | TRANSACTION [ON CLUSTER c] WHERE expr [SYNC | ASYNC | TEST]`. */
export const kill_statement = rule(() =>
	sequence(
		k.KILL,
		choice(k.QUERY, k.MUTATION, k.TRANSACTION),
		optional(on_cluster),
		k.WHERE,
		expression,
		optional(choice(k.SYNC, k.ASYNC, k.TEST)),
	)
);

/**
 * The words and the values of SHOW, SYSTEM, BACKUP, RESTORE and the statements of access management. The upstream
 * parsers read these words as phrases, and the grammar checks read the phrases of each statement from data.
 */
export const word_list = rule(() => list(word_item));
export const word_item = rule(() =>
	choice(
		name,
		constant,
		query_parameter,
		'-',
		'+',
		'*',
		'.',
		',',
		'=',
		'<',
		'>',
		':',
		'::',
		'/',
		'%',
		t.ARROW,
		t.CONCAT,
		t.NOT_EQUALS,
		t.LESS_OR_EQUALS,
		t.GREATER_OR_EQUALS,
		t.NOT_LA,
		t.GLOBAL_LA,
		t.NOT_BETWEEN,
		t.SETTINGS_PROFILE,
		t.AT_SIGN,
		sequence('(', optional(word_list), ')'),
		sequence('[', optional(word_list), ']'),
	)
);

/** `SHOW` with the words of its form. */
export const show_statement = rule(() => sequence(k.SHOW, word_list));

/** `SYSTEM` with the words of its command. */
export const system_statement = rule(() => sequence(k.SYSTEM, word_list));

/** BACKUP and RESTORE with the words of the elements, the destination and the settings. */
export const backup_statement = rule(() => sequence(choice(k.BACKUP, k.RESTORE), word_list));

export const administrationQueries = continueRule(
	query_body,
	() =>
		choice(
			explain_statement,
			describe_statement,
			exists_statement,
			check_statement,
			optimize_statement,
			kill_statement,
			show_statement,
			backup_statement,
		),
);
export const administrationStatements = continueRule(non_query_statement, () => system_statement);
