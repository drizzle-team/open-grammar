// SHOW, EXPLAIN and DESCRIBE, replication, and the statements of server administration, from the manual pages of the
// SHOW statements, EXPLAIN, DESCRIBE, the replication statements for sources, replicas and groups, FLUSH, RESET,
// RESET PERSIST, PURGE BINARY LOGS, KILL, CACHE INDEX, LOAD INDEX INTO CACHE, SHUTDOWN, RESTART, the table maintenance
// statements, INSTALL and UNINSTALL of plugins and components, and ALTER INSTANCE.
import { choice, continueRule, left, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { account_name } from './accounts.ts';
import { expression, string_constant } from './expressions.ts';
import * as k from './keywords.ts';
import { identifier, name_list, qualified_name } from './names.ts';
import { if_exists, if_not_exists } from './programs.ts';
import { select_limit, select_statement } from './queries.ts';
import { set_assignment, variable_name } from './sessions.ts';
import { statement } from './statements.ts';
import * as t from './tokens.ts';
import { delete_statement, insert_statement, replace_statement, update_statement } from './writes.ts';

export const administration_statements = continueRule(statement, () =>
	choice(
		show_statement,
		explain_statement,
		change_replication,
		start_replica,
		sequence(k.STOP, choice(k.REPLICA, k.SLAVE), optional(replication_threads), optional(channel_clause)),
		sequence(k.START, k.GROUP_REPLICATION, optional(list(option_setting, { separator: ',' }))),
		sequence(k.STOP, k.GROUP_REPLICATION),
		reset_statement,
		sequence(
			k.PURGE,
			choice(k.BINARY, k.MASTER),
			k.LOGS,
			choice(sequence(k.TO, string_constant), sequence(k.BEFORE, expression)),
		),
		sequence(k.KILL, expression),
		sequence(k.KILL, choice(k.CONNECTION, k.QUERY), expression),
		flush_statement,
		sequence(k.CACHE, k.INDEX, list(key_cache_table, { separator: ',' }), k.IN, choice(identifier, k.DEFAULT)),
		sequence(
			k.LOAD,
			k.INDEX,
			k.INTO,
			k.CACHE,
			list(sequence(key_cache_table, optional(sequence(k.IGNORE, k.LEAVES))), { separator: ',' }),
		),
		k.SHUTDOWN,
		k.RESTART,
		maintenance_statement,
		sequence(k.INSTALL, k.PLUGIN, identifier, k.SONAME, string_constant),
		sequence(k.UNINSTALL, k.PLUGIN, identifier),
		sequence(
			k.INSTALL,
			k.COMPONENT,
			list(string_constant, { separator: ',' }),
			optional(sequence(k.SET, list(set_assignment, { separator: ',' }))),
		),
		sequence(k.UNINSTALL, k.COMPONENT, list(string_constant, { separator: ',' })),
		alter_instance,
	));

/** Gives KILL CONNECTION and KILL QUERY before `-` or `+` the reading with the keyword, and not a column CONNECTION. */
export const administrationPrecedence = [left(k.CONNECTION, k.QUERY)];

export const channel_clause = rule(() => sequence(k.FOR, k.CHANNEL, choice(identifier, t.STRING_LITERAL)));

/**
 * SHOW of a list of objects or values, with the words before it and the database and the filter after it. A grammar
 * check decides which words and parts each kind of SHOW takes. The forms of SHOW with other parts follow.
 */
export const show_statement = rule(() =>
	sequence(
		k.SHOW,
		choice(
			sequence(show_listing, optional(show_source), optional(show_filter)),
			sequence(show_modifier_list, show_listing, optional(show_source), optional(show_filter)),
			sequence(k.CREATE, choice(k.DATABASE, k.SCHEMA), optional(if_not_exists), identifier),
			sequence(
				k.CREATE,
				choice(k.TABLE, k.VIEW, k.EVENT, k.FUNCTION, k.PROCEDURE, k.TRIGGER, k.LIBRARY),
				qualified_name,
			),
			sequence(k.CREATE, k.MASKING, k.POLICY, qualified_name),
			sequence(k.CREATE, k.USER, account_name),
			sequence(choice(k.FUNCTION, k.PROCEDURE), k.CODE, qualified_name),
			sequence(
				choice(k.BINLOG, k.RELAYLOG),
				k.EVENTS,
				optional(sequence(k.IN, string_constant)),
				optional(sequence(k.FROM, t.NUM)),
				optional(select_limit),
				optional(channel_clause),
			),
			sequence(k.ENGINE, choice(identifier, k.ALL), choice(k.STATUS, k.MUTEX, k.LOGS)),
			sequence(choice(k.ERRORS, k.WARNINGS), optional(select_limit)),
			sequence(t.COUNT, '(', '*', ')', choice(k.ERRORS, k.WARNINGS)),
			sequence(
				k.GRANTS,
				optional(sequence(k.FOR, account_name, optional(sequence(k.USING, list(account_name, { separator: ',' }))))),
			),
			sequence(
				k.PROFILE,
				optional(list(profile_type, { separator: ',' })),
				optional(sequence(k.FOR, k.QUERY, t.NUM)),
				optional(select_limit),
			),
		),
	)
);

export const show_modifier_list = rule(() => list(choice(k.GLOBAL, k.SESSION, k.LOCAL, k.EXTENDED, k.FULL, k.STORAGE)));

export const show_listing = rule(() =>
	choice(
		k.STATUS,
		k.VARIABLES,
		k.TABLES,
		sequence(k.TABLE, k.STATUS),
		sequence(k.OPEN, k.TABLES),
		k.DATABASES,
		k.SCHEMAS,
		sequence(k.CHARACTER, k.SET),
		k.CHARSET,
		k.COLLATION,
		k.EVENTS,
		k.TRIGGERS,
		sequence(choice(k.FUNCTION, k.PROCEDURE, k.LIBRARY), k.STATUS),
		k.PLUGINS,
		k.PRIVILEGES,
		k.PROCESSLIST,
		k.ENGINES,
		k.PROFILES,
		sequence(choice(k.COLUMNS, k.FIELDS, k.INDEX, k.INDEXES, k.KEYS), choice(k.FROM, k.IN), qualified_name),
		sequence(choice(k.BINARY, k.MASTER), k.LOGS),
		sequence(k.BINARY, k.LOG, k.STATUS),
		sequence(k.MASTER, k.STATUS),
		sequence(choice(k.REPLICA, k.SLAVE), k.STATUS, optional(channel_clause)),
		k.REPLICAS,
		sequence(k.SLAVE, k.HOSTS),
	)
);
export const show_source = rule(() => sequence(choice(k.FROM, k.IN), identifier));
export const show_filter = rule(() => choice(sequence(k.LIKE, string_constant), sequence(k.WHERE, expression)));
export const profile_type = rule(() =>
	choice(
		k.ALL,
		sequence(k.BLOCK, k.IO),
		sequence(k.CONTEXT, k.SWITCHES),
		k.CPU,
		k.IPC,
		k.MEMORY,
		sequence(k.PAGE, k.FAULTS),
		k.SOURCE,
		k.SWAPS,
	)
);

/**
 * EXPLAIN of a table or of a statement. The options of a statement come in the order ANALYZE, FORMAT, INTO and FOR
 * SCHEMA, and a grammar check decides it.
 */
export const explain_statement = rule(() =>
	choice(
		sequence(explain_keyword, qualified_name, optional(choice(identifier, string_constant))),
		sequence(explain_keyword, explainable_statement),
		sequence(explain_keyword, list(explain_option), explainable_statement),
	)
);
export const explain_keyword = rule(() => choice(k.EXPLAIN, k.DESCRIBE, k.DESC));
export const explain_option = rule(() =>
	choice(
		k.ANALYZE,
		sequence(k.FORMAT, '=', choice(identifier, t.STRING_LITERAL)),
		sequence(k.INTO, t.USER_VARIABLE),
		sequence(k.FOR, choice(k.SCHEMA, k.DATABASE), identifier),
	)
);
export const explainable_statement = rule(() =>
	choice(
		select_statement,
		insert_statement,
		replace_statement,
		update_statement,
		delete_statement,
		sequence(k.FOR, k.CONNECTION, t.NUM),
	)
);

/**
 * `name = value`, the option of CHANGE REPLICATION SOURCE TO, CHANGE REPLICATION FILTER, START REPLICA and START
 * GROUP_REPLICATION. A grammar check decides which names each statement takes and which values each name takes.
 */
export const option_setting = rule(() => sequence(identifier, '=', replication_value));
export const replication_value = rule(() =>
	choice(
		account_name,
		t.NUM,
		t.DECIMAL_NUMBER,
		t.FLOAT_NUMBER,
		k.NULL,
		k.ON,
		sequence('(', optional(list(option_list_item, { separator: ',' })), ')'),
	)
);
/** A server id, a database, a table, a pattern, or a pair of databases. */
export const option_list_item = rule(() =>
	choice(t.NUM, qualified_name, string_constant, sequence('(', identifier, ',', identifier, ')'))
);

export const change_replication = rule(() =>
	sequence(
		k.CHANGE,
		choice(sequence(k.REPLICATION, k.SOURCE, k.TO), sequence(k.MASTER, k.TO), sequence(k.REPLICATION, k.FILTER)),
		list(option_setting, { separator: ',' }),
		optional(channel_clause),
	)
);

/** The parts have no empty alternative before a name, because the words of the threads and UNTIL can name an option. */
export const start_replica = rule(() => sequence(k.START, choice(k.REPLICA, k.SLAVE), optional(replica_start_parts)));
export const replica_start_parts = rule(() =>
	choice(sequence(replication_threads, optional(replica_start_tail)), replica_start_tail)
);
export const replica_start_tail = rule(() =>
	choice(
		sequence(
			k.UNTIL,
			list(choice(option_setting, k.SQL_AFTER_MTS_GAPS), { separator: ',' }),
			optional(replica_connection),
		),
		replica_connection,
	)
);
/** The connection options without commas between them, and the channel. */
export const replica_connection = rule(() =>
	choice(sequence(list(option_setting), optional(channel_clause)), channel_clause)
);
export const replication_threads = rule(() => list(choice(k.IO_THREAD, k.SQL_THREAD), { separator: ',' }));

export const reset_statement = rule(() =>
	choice(
		sequence(k.RESET, list(reset_target, { separator: ',' })),
		sequence(k.RESET, k.PERSIST, optional(sequence(optional(if_exists), variable_name))),
	)
);
export const reset_target = rule(() =>
	choice(
		sequence(choice(k.REPLICA, k.SLAVE), optional(k.ALL), optional(channel_clause)),
		sequence(k.MASTER, optional(reset_index)),
		sequence(k.BINARY, k.LOGS, k.AND, k.GTIDS, optional(reset_index)),
	)
);

/** The number of the first binary log file after the reset. */
export const reset_index = rule(() => sequence(k.TO, choice(t.NUM, t.HEX_NUMBER)));

export const flush_statement = rule(() =>
	sequence(
		k.FLUSH,
		optional(no_binlog),
		choice(
			list(flush_option, { separator: ',' }),
			sequence(
				choice(k.TABLE, k.TABLES),
				optional(list(qualified_name, { separator: ',' })),
				optional(flush_tables_mode),
			),
		),
	)
);
/** NO_WRITE_TO_BINLOG or its synonym LOCAL: the statement is not written to the binary log. */
export const no_binlog = rule(() => choice(k.NO_WRITE_TO_BINLOG, k.LOCAL));
export const flush_tables_mode = rule(() => choice(sequence(k.WITH, k.READ, k.LOCK), sequence(k.FOR, k.EXPORT)));
export const flush_option = rule(() =>
	choice(
		sequence(choice(k.BINARY, k.ENGINE, k.ERROR, k.GENERAL, k.SLOW), k.LOGS),
		sequence(k.RELAY, k.LOGS, optional(channel_clause)),
		k.LOGS,
		k.HOSTS,
		k.PRIVILEGES,
		k.OPTIMIZER_COSTS,
		k.STATUS,
		k.USER_RESOURCES,
	)
);

/** A table of CACHE INDEX and LOAD INDEX INTO CACHE, with its partitions and indexes. */
export const key_cache_table = rule(() =>
	sequence(
		qualified_name,
		optional(sequence(k.PARTITION, '(', choice(k.ALL, name_list), ')')),
		optional(
			sequence(choice(k.INDEX, k.KEY), '(', optional(list(choice(identifier, k.PRIMARY), { separator: ',' })), ')'),
		),
	)
);

/** ANALYZE, CHECK, CHECKSUM, OPTIMIZE and REPAIR of tables. A grammar check decides which statement takes which option. */
export const maintenance_statement = rule(() =>
	sequence(
		choice(k.ANALYZE, k.CHECK, k.CHECKSUM, k.OPTIMIZE, k.REPAIR),
		optional(no_binlog),
		choice(k.TABLE, k.TABLES),
		list(qualified_name, { separator: ',' }),
		optional(choice(list(maintenance_option), histogram_clause)),
	)
);
export const maintenance_option = rule(() =>
	choice(k.QUICK, k.FAST, k.MEDIUM, k.EXTENDED, k.CHANGED, sequence(k.FOR, k.UPGRADE), k.USE_FRM)
);
export const histogram_clause = rule(() =>
	choice(
		sequence(
			k.UPDATE,
			k.HISTOGRAM,
			k.ON,
			name_list,
			optional(sequence(k.WITH, t.NUM, k.BUCKETS)),
			optional(sequence(choice(k.MANUAL, k.AUTO), k.UPDATE)),
		),
		sequence(k.UPDATE, k.HISTOGRAM, k.ON, name_list, k.USING, k.DATA, string_constant),
		sequence(k.DROP, k.HISTOGRAM, k.ON, name_list),
	)
);

/** INNODB, REDO_LOG, mysql_main and mysql_admin are no keywords, so a grammar check reads these names. */
export const alter_instance = rule(() =>
	sequence(
		k.ALTER,
		k.INSTANCE,
		choice(
			sequence(choice(k.ENABLE, k.DISABLE), identifier, identifier),
			sequence(k.ROTATE, identifier, k.MASTER, k.KEY),
			sequence(
				k.RELOAD,
				k.TLS,
				optional(sequence(k.FOR, k.CHANNEL, identifier)),
				optional(sequence(k.NO, k.ROLLBACK, k.ON, k.ERROR)),
			),
			sequence(k.RELOAD, k.KEYRING),
		),
	)
);
