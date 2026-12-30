// The statements of the cluster, the operations, the resource pools, the security and SHOW, from the pages of the
// groups Cluster Management Commands, Operational Commands, Resource Pool Commands, Security Management Commands,
// Show Commands, Pipelines Commands and Data Manipulation Language in dialects/singlestore/sources.md.
import { addAlternatives, choice, list, optional, rule, sequence } from '../../../../generator/rules.ts';
import { account_name } from '../../../mysql/grammar/accounts.ts';
import {
	explain_keyword,
	explainable_statement,
	maintenance_option,
	show_filter,
	show_listing,
	show_modifier_list,
} from '../../../mysql/grammar/administration.ts';
import { if_exists_clause, if_not_exists_clause } from '../../../mysql/grammar/definitions.ts';
import { expression, string_constant } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { column_ref, identifier, name_list, qualified_name } from '../../../mysql/grammar/names.ts';
import { grant_item, privilege } from '../../../mysql/grammar/security.ts';
import { variable_scope } from '../../../mysql/grammar/sessions.ts';
import { statement } from '../../../mysql/grammar/statements.ts';
import * as t from '../../../mysql/grammar/tokens.ts';
import { JSON_EXTRACT_PATH_OPERATOR } from './expressions.ts';
import * as s from './keywords.ts';
import { object_store, store_setting } from './tables.ts';

/** A node of the cluster: `'host':port`. */
export const node_address = rule(() => sequence(choice(t.STRING_LITERAL, identifier), ':', t.NUM));

/** `user[:'password']@'host':port` of ADD AGGREGATOR, ADD LEAF and REPLICATE DATABASE. */
export const node_account = rule(() =>
	sequence(choice(identifier, t.STRING_LITERAL), optional(sequence(':', t.STRING_LITERAL)), t.USER_VARIABLE, ':', t.NUM)
);

/** The words after a statement of the cluster that change how it runs, such as FORCE and KILL. */
export const cluster_flag_list = rule(() =>
	list(choice(k.FORCE, k.KILL, s.ENSURE_ONLINE_NODES, s.ENSURE_PARTITION_SAFETY, k.FULL, sequence(k.NO, s.REBALANCE)))
);

export const cluster_statement = rule(() =>
	choice(
		sequence(k.ADD, choice(s.AGGREGATOR, s.LEAF), node_account, optional(sequence(k.INTO, k.GROUP, t.NUM))),
		sequence(s.AGGREGATOR, k.SET, k.AS, k.MASTER),
		sequence(s.AGGREGATOR, s.SYNC, k.AUTO_INCREMENT, optional(sequence(k.ON, qualified_name)), optional(k.ALL)),
		sequence(s.ATTACH, s.LEAF, choice(node_address, k.ALL), optional(cluster_flag_list)),
		sequence(s.BOOTSTRAP, s.AGGREGATOR, choice(t.STRING_LITERAL, identifier)),
		sequence(s.DETACH, s.LEAF, node_address, optional(cluster_flag_list)),
		sequence(s.DETACH, k.LEAVES, list(node_address, { separator: ',' }), optional(cluster_flag_list)),
		sequence(
			explain_keyword,
			s.REBALANCE,
			choice(sequence(k.ALL, k.DATABASES), sequence(k.PARTITIONS, k.ON, identifier)),
		),
		sequence(explain_keyword, k.RESTORE, s.REDUNDANCY, k.ON, identifier),
		sequence(choice(s.FILL, k.FLUSH), k.CONNECTION, s.POOLS),
		sequence(s.PROMOTE, s.AGGREGATOR, node_address, k.TO, k.MASTER),
		sequence(s.REBALANCE, k.ALL, k.DATABASES, optional(cluster_flag_list)),
		sequence(s.REBALANCE, k.PARTITIONS, k.ON, identifier, optional(cluster_flag_list)),
		sequence(k.REMOVE, choice(s.AGGREGATOR, s.LEAF), node_address, optional(cluster_flag_list)),
		sequence(k.REMOVE, k.LEAVES, list(node_address, { separator: ',' }), optional(cluster_flag_list)),
		sequence(k.RESTORE, s.REDUNDANCY, k.ON, identifier),
		sequence(k.TRIGGER, s.GC, optional(k.FLUSH)),
		sequence(
			k.ALTER,
			s.NODE,
			node_address,
			k.SET,
			list(sequence(identifier, '=', choice(t.NUM, t.STRING_LITERAL, identifier)), { separator: ',' }),
		),
	)
);

/** The settings of a resource pool, `name = value`. */
export const resource_setting_list = rule(() =>
	list(sequence(identifier, '=', choice(t.NUM, t.DECIMAL_NUMBER, identifier)), { separator: ',' })
);

/** BACKUP and RESTORE of a database, to and from a path, an object store or a connection link. */
export const backup_location = rule(() =>
	choice(
		string_constant,
		sequence(choice(k.S3, s.GCS, s.AZURE), string_constant),
		sequence(s.LINK, qualified_name, string_constant),
	)
);

/** A database after BACKUP, RESTORE and SNAPSHOT, with or without DATABASE, as alternatives, so that no empty part comes before a new keyword such as REDUNDANCY. */
export const database_name = rule(() => choice(identifier, sequence(k.DATABASE, identifier)));
export const backup_statement = rule(() =>
	sequence(
		k.BACKUP,
		database_name,
		optional(
			sequence(
				k.WITH,
				choice(s.INIT, s.DIFFERENTIAL, sequence(s.SPLIT, k.PARTITIONS, optional(sequence(k.BY, t.NUM)))),
			),
		),
		k.TO,
		backup_location,
		optional(sequence(s.TIMEOUT, t.NUM)),
		optional(list(store_setting)),
		optional(resource_pool_option),
		optional(sequence(s.TAGS, '(', list(string_constant, { separator: ',' }), ')')),
	)
);
export const restore_statement = rule(() =>
	sequence(
		k.RESTORE,
		database_name,
		optional(sequence(k.AS, identifier)),
		k.FROM,
		backup_location,
		optional(list(store_setting)),
		optional(sequence(k.WITH, k.FILE, '=', t.NUM)),
		optional(resource_pool_option),
	)
);
export const attach_database_statement = rule(() =>
	sequence(
		s.ATTACH,
		k.DATABASE,
		identifier,
		optional(sequence(k.AS, identifier)),
		optional(sequence(k.ON, object_store)),
		optional(attach_part_list),
	)
);
export const detach_database_statement = rule(() =>
	sequence(
		s.DETACH,
		k.DATABASE,
		identifier,
		optional(choice(sequence(k.AT, s.MILESTONE, string_constant), k.FORCE, k.KILL)),
	)
);
export const milestone_statement = rule(() =>
	sequence(choice(k.CREATE, k.DROP), s.MILESTONE, string_constant, optional(sequence(k.FOR, identifier)))
);
export const replication_statement = rule(() =>
	choice(
		sequence(choice(k.CONTINUE, s.PAUSE, k.STOP), s.REPLICATING, identifier),
		sequence(
			s.REPLICATE,
			k.DATABASE,
			identifier,
			optional(sequence(k.WITH, k.FORCE, s.DIFFERENTIAL)),
			k.FROM,
			node_account,
			optional(sequence('/', identifier)),
		),
	)
);
export const check_storage_statement = rule(() =>
	sequence(
		k.CHECK,
		choice(sequence(k.BLOB, k.CHECKSUM), s.BOTTOMLESS, sequence(s.BOTTOMLESS, k.CHECKSUM)),
		optional(sequence(k.ON, identifier)),
		optional(sequence(k.WITH, k.REPAIR, optional(k.FORCE))),
	)
);
export const kill_statement = rule(() =>
	choice(
		sequence(k.KILL, choice(k.CONNECTION, k.QUERY), expression, t.NUM),
		sequence(k.KILL, k.QUERY, s.COMPILE, t.NUM, optional(t.NUM)),
		sequence(s.KILLALL, optional(choice(s.CONNECTIONS, s.QUERIES)), optional(sequence(k.LIKE, string_constant))),
	)
);
export const plancache_statement = rule(() =>
	choice(
		sequence(k.DROP, t.NUM, k.FROM, s.PLANCACHE, optional(sequence(k.ON, s.NODE, t.NUM))),
		sequence(
			k.DROP,
			s.PLAN,
			k.FROM,
			s.PLANCACHE,
			optional(sequence(k.ON, s.AGGREGATORS)),
			k.FOR,
			k.QUERY,
			string_constant,
		),
		// `DROP ALL FROM PLANCACHE` and `DROP ALL FROM cross_query_stats_cache`.
		sequence(k.DROP, k.ALL, k.FROM, identifier),
	)
);
export const operation_statement = rule(() =>
	choice(
		backup_statement,
		restore_statement,
		attach_database_statement,
		detach_database_statement,
		milestone_statement,
		sequence(k.SNAPSHOT, database_name),
		sequence(s.SYNC, s.BOTTOMLESS, k.DATABASE, identifier),
		replication_statement,
		check_storage_statement,
		sequence(s.CLEAR, k.LOAD, k.ERRORS, optional(sequence(s.HANDLE, string_constant))),
		sequence(s.CLEAR, s.ORPHAN, k.DATABASES),
		sequence(k.EXPORT, s.TELEMETRY, k.TO, string_constant, k.FOR, identifier, optional(k.FORCE)),
		sequence(k.FULLTEXT, s.SERVICE, k.STOP),
		kill_statement,
		sequence(k.UNLOCK, k.TABLES, k.ON, identifier),
		plancache_statement,
		sequence(k.DROP, s.RESULT, k.TABLE, identifier),
		sequence(s.REOPTIMIZE, optional(choice(k.EXPLAIN, k.COMMIT)), optional(t.NUM)),
		sequence(k.PROFILE, statement),
		sequence(k.ANALYZE, k.FULLTEXT, string_constant, optional(sequence(k.OPTIONS, string_constant))),
	)
);

export const resource_pool_option = rule(() => sequence('(', k.OPTION, identifier, '=', identifier, ')'));
export const attach_part_list = rule(() => list(attach_part));
export const attach_part = rule(() =>
	choice(
		sequence(k.AT, s.MILESTONE, string_constant),
		sequence(k.AT, k.TIME, string_constant),
		sequence(s.STORAGEID, string_constant),
		sequence(s.COMPUTEID, string_constant),
		sequence(k.READ, k.ONLY),
	)
);

/** ANALYZE TABLE with COLUMNS, DROP and CORRELATE COLUMN, as the options of the maintenance statements of MySQL. */
export const analyzeOptions = addAlternatives(
	maintenance_option,
	sequence(k.COLUMNS, choice(k.ALL, name_list), choice(k.ENABLE, k.DISABLE)),
	k.DROP,
	sequence(
		s.CORRELATE,
		k.COLUMN,
		identifier,
		k.WITH,
		k.COLUMN,
		identifier,
		optional(sequence(k.USING, s.COEFFICIENT, expression)),
	),
);

/** Resource pools, links, groups and roles. A group and a role are names in quotes. */
export const security_statement = rule(() =>
	choice(
		sequence(
			k.CREATE,
			k.RESOURCE,
			s.POOL,
			optional(if_not_exists_clause),
			identifier,
			optional(sequence(k.WITH, resource_setting_list)),
		),
		sequence(
			k.ALTER,
			k.RESOURCE,
			s.POOL,
			identifier,
			k.SET,
			choice(resource_setting_list, sequence('(', resource_setting_list, ')')),
		),
		sequence(
			k.CREATE,
			optional(sequence(k.OR, k.REPLACE)),
			s.LINK,
			optional(if_not_exists_clause),
			qualified_name,
			k.AS,
			identifier,
			list(link_part),
		),
		sequence(
			k.ALTER,
			s.LINK,
			qualified_name,
			list(
				sequence(
					k.SET,
					choice(s.CONFIG, s.CREDENTIALS),
					choice(string_constant, sequence(JSON_EXTRACT_PATH_OPERATOR, column_ref, '=', string_constant)),
				),
			),
		),
		sequence(k.CREATE, k.GROUP, t.STRING_LITERAL),
		sequence(k.DROP, k.GROUP, optional(if_exists_clause), t.STRING_LITERAL),
	)
);
export const link_part = rule(() =>
	choice(
		sequence(s.CREDENTIALS, string_constant),
		sequence(s.CONFIG, string_constant),
		sequence(k.DESCRIPTION, string_constant),
	)
);

/** `FOR ROLE 'r'`, `FOR GROUP 'g'` and `FOR USER 'u'@'host'` after SHOW GROUPS, SHOW ROLES and SHOW USERS. */
export const principal_filter = rule(() =>
	choice(sequence(k.FOR, choice(k.ROLE, k.GROUP), t.STRING_LITERAL), sequence(k.FOR, k.USER, account_name))
);

/** The listings of SHOW that SingleStore adds. The filters of MySQL, LIKE and WHERE, follow them. */
export const showListings = addAlternatives(
	show_listing,
	s.AGGREGATORS,
	sequence(s.AGGREGATORS, k.EXTENDED),
	k.LEAVES,
	sequence(s.LEAF, k.STATUS),
	sequence(k.REPLICATION, k.STATUS),
	sequence(k.DATABASE, k.STATUS),
	sequence(s.REBALANCE, choice(sequence(k.ALL, k.DATABASES, k.STATUS), sequence(k.STATUS, k.ON, identifier))),
	s.PIPELINES,
	sequence(k.RESOURCE, s.POOLS),
	sequence(s.LINKS, optional(sequence(k.ON, identifier))),
	sequence(choice(k.GROUPS, s.ROLES, s.USERS), optional(principal_filter)),
	s.AGGREGATES,
	sequence(s.AGGREGATES, k.EXTENDED),
	s.FUNCTIONS,
	s.PROCEDURES,
	k.PARTITIONS,
	sequence(k.PARTITIONS, k.EXTENDED),
	sequence(k.PARTITIONS, optional(k.EXTENDED), k.ON, identifier),
	s.PLANCACHE,
	sequence(s.PROJECTIONS, optional(sequence(k.ON, k.TABLE, qualified_name))),
	sequence(
		k.FULLTEXT,
		choice(
			sequence(k.INDEX, k.STATUS, k.FOR, qualified_name),
			sequence(
				s.SERVICE,
				choice(k.STATUS, sequence(s.METRICS, optional(choice(k.LOCAL, sequence(k.FOR, s.NODE, t.NUM))))),
			),
		),
	),
	sequence(s.FEEDBACK, s.REOPTIMIZATION, k.STATUS),
	sequence(s.CDC, s.EXTRACTOR, s.POOL),
	sequence(s.REPRODUCTION, optional(sequence(k.INTO, k.OUTFILE, string_constant))),
	sequence(s.PLAN, optional(k.JSON), t.NUM),
	sequence(k.CREATE, choice(s.PIPELINE, s.LINK, k.AGGREGATE), qualified_name),
	sequence(k.CREATE, s.PROJECTION, identifier, k.FOR, k.TABLE, qualified_name),
);

/** EXTENDED after SHOW DATABASES, SHOW VARIABLES and SHOW STATUS, and `EXTENDED LIKE pattern` after SHOW TABLES. */
export const extended_filter = rule(() => choice(k.EXTENDED, sequence(k.EXTENDED, k.LIKE, string_constant)));
export const showFilters = addAlternatives(show_filter, extended_filter);

/** TEMPORARY and CLUSTER before TABLES and VARIABLES, as the first word or after another word. */
export const showModifiers = addAlternatives(
	show_modifier_list,
	k.TEMPORARY,
	s.CLUSTER,
	sequence(show_modifier_list, k.TEMPORARY),
	sequence(show_modifier_list, s.CLUSTER),
);

/**
 * The one word of SingleStore between EXPLAIN and the statement. EXPLAIN of MySQL also takes a table and a column, so
 * the word stands alone and a statement follows it.
 */
export const explain_singlestore = rule(() =>
	sequence(
		explain_keyword,
		choice(
			k.EXTENDED,
			k.JSON,
			sequence(k.JSON, k.INTO, k.OUTFILE, string_constant),
			k.DUPLICATE,
			s.MBC,
			s.MPL,
			s.REPRO,
			s.UI,
		),
		explainable_statement,
	)
);

/** SET AGGREGATOR, SET CLUSTER and SET LEAF of a variable. */
export const variableScopes = addAlternatives(variable_scope, s.AGGREGATOR, s.CLUSTER, s.LEAF);

/** `GRANT GROUP 'g' TO user`, `GRANT ROLE 'r' TO 'g'` and their REVOKE take the form of GRANT and REVOKE of a role. */
export const group_or_role = rule(() =>
	choice(sequence(k.GROUP, t.STRING_LITERAL), sequence(k.ROLE, t.STRING_LITERAL))
);
export const grantItems = addAlternatives(grant_item, group_or_role);

/** The privileges of SingleStore. */
export const privileges = addAlternatives(
	privilege,
	sequence(k.FILE, choice(k.READ, k.WRITE)),
	sequence(k.SHOW, choice(s.METADATA, s.PIPELINE, k.ROUTINE, s.LINK)),
	sequence(k.CREATE, choice(s.PIPELINE, s.POOL, s.LINK, k.DATABASE)),
);

export const administrationStatements = addAlternatives(
	statement,
	cluster_statement,
	operation_statement,
	security_statement,
	explain_singlestore,
);
