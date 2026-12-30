// DROP of every kind of object, CREATE and ALTER of the objects whose syntax is a list of clauses, CREATE SCHEMA, CREATE
// RULE and CREATE DEFAULT. One rule names the kinds of objects. The objects that have no rules of their own, such as
// logins, keys, endpoints and audits, take a phrase: the words, values and brackets of their clauses, which the
// grammar checks read.
import { bindsLike, choice, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { condition, expression } from './expressions.ts';
import * as k from './keywords.ts';
import { column_list, name, qualified_name } from './names.ts';
import { option_list, phrase } from './options.ts';
import { create_view } from './programs.ts';
import { select_statement } from './queries.ts';
import { deny_statement, grant_statement, revoke_statement } from './security.ts';
import { STATEMENT_END } from './statements.ts';
import { create_table } from './tables.ts';
import * as t from './tokens.ts';

/** The kinds of objects that have no rules of their own for CREATE and ALTER. */
export const object_kind = rule(() => choice(named_object_kind, key_without_name));

/** The keys that have no name, which DROP names by their kind alone. */
export const key_without_name = rule(() =>
	choice(sequence(k.MASTER, k.KEY), sequence(k.DATABASE, k.ENCRYPTION, k.KEY))
);

/** The kinds of objects with a name and without rules of their own for CREATE and ALTER. */
export const named_object_kind = rule(() =>
	choice(
		k.AGGREGATE,
		k.ASSEMBLY,
		k.CERTIFICATE,
		k.CONTRACT,
		k.CREDENTIAL,
		k.ENDPOINT,
		k.FEDERATION,
		k.LOGIN,
		k.QUEUE,
		k.ROLE,
		k.ROUTE,
		k.SEQUENCE,
		k.SERVICE,
		k.SIGNATURE,
		k.SYNONYM,
		k.USER,
		k.DATABASE,
		sequence(k.APPLICATION, k.ROLE),
		sequence(choice(k.ASYMMETRIC, k.SYMMETRIC), k.KEY),
		sequence(k.SERVICE, k.MASTER, k.KEY),
		sequence(k.COLUMN, choice(k.MASTER, k.ENCRYPTION), k.KEY),
		sequence(k.DATABASE, k.SCOPED, choice(k.CREDENTIAL, k.CONFIGURATION)),
		sequence(k.DATABASE, k.AUDIT, k.SPECIFICATION),
		sequence(k.SERVER, k.AUDIT),
		sequence(k.SERVER, k.AUDIT, k.SPECIFICATION),
		sequence(k.SERVER, choice(k.ROLE, k.CONFIGURATION)),
		sequence(k.AVAILABILITY, k.GROUP),
		sequence(k.BROKER, k.PRIORITY),
		sequence(k.CRYPTOGRAPHIC, k.PROVIDER),
		sequence(k.EVENT, choice(k.SESSION, k.NOTIFICATION)),
		sequence(k.EXTERNAL, choice(k.LIBRARY, k.LANGUAGE, k.MODEL, k.STREAM)),
		sequence(k.EXTERNAL, k.DATA, k.SOURCE),
		sequence(k.EXTERNAL, k.FILE, k.FORMAT),
		sequence(k.EXTERNAL, k.RESOURCE, k.POOL),
		sequence(k.EXTERNAL, k.STREAMING, k.JOB),
		sequence(k.FULLTEXT, choice(k.CATALOG, k.STOPLIST)),
		sequence(k.MESSAGE, k.TYPE),
		sequence(k.PARTITION, choice(k.FUNCTION, k.SCHEME)),
		sequence(k.REMOTE, k.SERVICE, k.BINDING),
		sequence(k.RESOURCE, k.POOL),
		sequence(k.SEARCH, k.PROPERTY, k.LIST),
		sequence(k.SECURITY, k.POLICY),
		sequence(k.SENSITIVITY, k.CLASSIFICATION),
		sequence(k.WORKLOAD, choice(k.GROUP, k.CLASSIFIER)),
		sequence(k.XML, k.SCHEMA, k.COLLECTION),
		sequence(k.COUNTER, k.SIGNATURE),
	)
);

/** The kinds of DROP: all kinds of objects. */
export const drop_object_kind = rule(() =>
	choice(
		named_object_kind,
		sequence(k.EXTERNAL, k.TABLE),
		k.TABLE,
		k.VIEW,
		k.PROC,
		k.PROCEDURE,
		k.FUNCTION,
		k.TRIGGER,
		k.INDEX,
		k.TYPE,
		k.STATISTICS,
		k.SCHEMA,
		k.DEFAULT,
		k.RULE,
		sequence(k.FULLTEXT, k.INDEX),
		sequence(k.MATERIALIZED, k.VIEW),
	)
);

/**
 * `DROP kind [IF EXISTS] names [clauses]`. A name of an index can have its table after ON, and the clauses are the ones of
 * some kinds: `ON DATABASE` of a trigger, `WITH (ONLINE = ON)` of an index, `FROM module BY ...` of a signature. A grammar
 * check reads which kind takes what.
 */
/** DROP, also as DROP_CLAUSE, which the filter gives before a word that names no kind of object, so that the error stands at that word. */
export const drop_keyword = rule(() => choice(k.DROP, t.DROP_CLAUSE));
export const drop_statement = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(drop_keyword, key_without_name)),
		bindsLike(STATEMENT_END, sequence(drop_keyword, drop_object_kind, if_exists, drop_target_list)),
		bindsLike(STATEMENT_END, sequence(drop_keyword, drop_object_kind, if_exists, drop_target_list, drop_clauses)),
		bindsLike(STATEMENT_END, sequence(drop_keyword, drop_object_kind, if_exists, drop_target_list, name)),
		bindsLike(STATEMENT_END, sequence(drop_keyword, drop_object_kind, if_exists, drop_target_list, name, phrase)),
		bindsLike(STATEMENT_END, sequence(drop_keyword, drop_object_kind, if_exists, drop_clauses)),
	)
);
/** `IF EXISTS` of DROP, which the filter makes one token, because IF alone starts a statement. */
export const if_exists = rule(() => optional(t.IF_EXISTS));
export const drop_target_list = rule(() => list(qualified_name, { separator: ',' }));
/** The table of an index after ON, `ON DATABASE` of a trigger, `WITH (ONLINE = ON)`, `FROM module BY ...` of a signature. */
export const drop_clauses = rule(() =>
	choice(bindsLike(STATEMENT_END, drop_clause_word), bindsLike(STATEMENT_END, sequence(drop_clause_word, phrase)))
);
export const drop_clause_word = rule(() => choice(k.ON, k.WITH, k.FROM, k.AUTHORIZATION, k.CASCADE, k.RESTRICT));

/** CREATE of an object without rules of its own: the kind, then the phrase of its clauses, which holds the name. */
export const create_object = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(k.CREATE, key_without_name)),
		bindsLike(STATEMENT_END, sequence(k.CREATE, key_without_name, phrase)),
		bindsLike(STATEMENT_END, sequence(k.CREATE, named_object_kind, phrase)),
		sequence(k.CREATE, named_object_kind, phrase, k.AS, select_statement),
	)
);

/** CREATE EXTERNAL TABLE with its columns, or with the query whose rows it writes. */
export const create_external_table = rule(() =>
	sequence(
		k.CREATE,
		k.EXTERNAL,
		k.TABLE,
		qualified_name,
		optional(sequence('(', option_list, ')')),
		k.WITH,
		'(',
		option_list,
		')',
		optional(sequence(k.AS, select_statement)),
	)
);

/** CREATE MATERIALIZED VIEW of Azure Synapse, which stands alone in its batch, as a view does. */
export const create_materialized_view = rule(() =>
	sequence(
		k.CREATE,
		k.MATERIALIZED,
		k.VIEW,
		qualified_name,
		optional(sequence(k.WITH, '(', option_list, ')')),
		k.AS,
		select_statement,
	)
);

/** ALTER of an object without rules of its own, and of an index and a schema, whose clauses are a phrase too. */
export const alter_object = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(k.ALTER, alter_object_kind, phrase)),
		bindsLike(STATEMENT_END, sequence(k.ALTER, alter_object_kind, k.SET, phrase)),
		bindsLike(STATEMENT_END, sequence(k.ALTER, alter_object_kind, phrase, k.SET, phrase)),
		sequence(k.ALTER, k.RESOURCE, k.GOVERNOR, k.RECONFIGURE),
		bindsLike(STATEMENT_END, sequence(k.ALTER, k.RESOURCE, k.GOVERNOR, phrase)),
	)
);
export const alter_object_kind = rule(() =>
	choice(
		object_kind,
		k.INDEX,
		k.SCHEMA,
		k.AUTHORIZATION,
		sequence(k.FULLTEXT, k.INDEX),
		sequence(k.MATERIALIZED, k.VIEW),
	)
);

/** CREATE SCHEMA with the tables, views and permissions that it creates with it. */
export const create_schema = rule(() =>
	sequence(
		k.CREATE,
		k.SCHEMA,
		choice(name, sequence(name, k.AUTHORIZATION, name), sequence(k.AUTHORIZATION, name)),
		optional(list(schema_element)),
	)
);
export const schema_element = rule(() =>
	choice(create_table, create_view, grant_statement, revoke_statement, deny_statement)
);

export const create_rule = rule(() => sequence(k.CREATE, k.RULE, qualified_name, k.AS, condition));
export const create_default = rule(() => sequence(k.CREATE, k.DEFAULT, qualified_name, k.AS, expression));

/** The other statements whose syntax is a phrase: BACKUP, RESTORE, KILL and ADD SIGNATURE. */
export const phrase_statement = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(choice(k.BACKUP, k.RESTORE), phrase)),
		bindsLike(STATEMENT_END, sequence(k.KILL, phrase)),
		bindsLike(STATEMENT_END, sequence(k.ADD, optional(k.COUNTER), k.SIGNATURE, phrase)),
		bindsLike(STATEMENT_END, sequence(k.ADD, k.SENSITIVITY, k.CLASSIFICATION, phrase)),
		bindsLike(STATEMENT_END, sequence(k.COPY, k.INTO, qualified_name, optional(column_list), k.FROM, phrase)),
	)
);

export const dbcc_statement = rule(() =>
	choice(
		bindsLike(STATEMENT_END, sequence(k.DBCC, name)),
		sequence(k.DBCC, name, '(', ')'),
		sequence(k.DBCC, name, '(', option_list, ')'),
		bindsLike(STATEMENT_END, sequence(k.DBCC, name, k.WITH, phrase)),
		bindsLike(STATEMENT_END, sequence(k.DBCC, name, '(', ')', k.WITH, phrase)),
		bindsLike(STATEMENT_END, sequence(k.DBCC, name, '(', option_list, ')', k.WITH, phrase)),
	)
);

export const server_statement = rule(() =>
	choice(
		bindsLike(STATEMENT_END, k.CHECKPOINT),
		sequence(k.CHECKPOINT, t.INTEGER),
		bindsLike(STATEMENT_END, k.RECONFIGURE),
		sequence(k.RECONFIGURE, k.WITH, name),
		bindsLike(STATEMENT_END, k.SHUTDOWN),
		sequence(k.SHUTDOWN, k.WITH, name),
		bindsLike(STATEMENT_END, k.SETUSER),
		sequence(k.SETUSER, choice(t.STRING, t.VARIABLE), optional(sequence(k.WITH, name))),
		sequence(k.LINENO, t.INTEGER),
	)
);
