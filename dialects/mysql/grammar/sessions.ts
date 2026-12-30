// Transactions, locks, XA, prepared statements, SET and the statements of one session, from the manual pages of
// START TRANSACTION, SAVEPOINT, LOCK TABLES, LOCK INSTANCE FOR BACKUP, XA, PREPARE, EXECUTE, DEALLOCATE PREPARE, the
// SET statements, CALL, DO, HANDLER, LOAD DATA, LOAD XML, IMPORT TABLE, USE, HELP, BINLOG and CLONE.
import { choice, continueRule, left, list, optional, rule, sequence } from '../../../generator/rules.ts';
import { account_name } from './accounts.ts';
import { replication_value } from './administration.ts';
import { expression, expression_list, string_constant } from './expressions.ts';
import * as k from './keywords.ts';
import {
	alias_clause,
	column_ref,
	encoding_name,
	identifier,
	name_list_in_parentheses,
	qualified_name,
	target_alias,
} from './names.ts';
import { export_option, select_limit, where_clause } from './queries.ts';
import { statement, statement_or_empty } from './statements.ts';
import * as t from './tokens.ts';
import { set_clause_list } from './writes.ts';

export const session_statements = continueRule(statement, () =>
	choice(
		start_transaction,
		commit_statement,
		rollback_statement,
		sequence(k.SAVEPOINT, identifier),
		sequence(k.RELEASE, k.SAVEPOINT, identifier),
		lock_statement,
		unlock_statement,
		xa_statement,
		prepare_statement,
		execute_statement,
		sequence(choice(k.DEALLOCATE, k.DROP), k.PREPARE, identifier),
		set_statement,
		call_statement,
		sequence(k.DO, list(sequence(expression, optional(target_alias)), { separator: ',' })),
		handler_statement,
		load_statement,
		sequence(k.IMPORT, k.TABLE, k.FROM, list(string_constant, { separator: ',' })),
		sequence(k.USE, identifier),
		sequence(k.HELP, choice(string_constant, identifier)),
		sequence(k.BINLOG, string_constant),
		clone_statement,
	));

/** BEGIN starts a transaction only outside a program body. In a body it starts a block. */
export const top_level_statements = continueRule(statement_or_empty, () => sequence(k.BEGIN, optional(k.WORK)));

/**
 * Gives an assignment to a variable named PASSWORD a weaker binding than `=`, so that `SET PASSWORD = 'text'` sets a
 * password, as the servers read it.
 */
export const sessionPrecedence = [left(k.PASSWORD)];

export const start_transaction = rule(() =>
	sequence(k.START, k.TRANSACTION, optional(list(transaction_characteristic, { separator: ',' })))
);
export const transaction_characteristic = rule(() =>
	choice(sequence(k.WITH, k.CONSISTENT, k.SNAPSHOT), transaction_access_mode)
);
export const transaction_access_mode = rule(() => sequence(k.READ, choice(k.WRITE, k.ONLY)));

/** A grammar check rejects AND CHAIN with RELEASE. */
export const commit_statement = rule(() =>
	sequence(k.COMMIT, optional(k.WORK), optional(transaction_chain), optional(transaction_release))
);
export const rollback_statement = rule(() =>
	choice(
		sequence(k.ROLLBACK, optional(k.WORK), optional(transaction_chain), optional(transaction_release)),
		sequence(k.ROLLBACK, optional(k.WORK), k.TO, identifier),
		sequence(k.ROLLBACK, optional(k.WORK), k.TO, k.SAVEPOINT, identifier),
	)
);
export const transaction_chain = rule(() => sequence(k.AND, optional(k.NO), k.CHAIN));
export const transaction_release = rule(() => sequence(optional(k.NO), k.RELEASE));

export const lock_statement = rule(() =>
	choice(
		sequence(k.LOCK, choice(k.TABLE, k.TABLES), list(table_lock, { separator: ',' })),
		sequence(k.LOCK, k.INSTANCE, k.FOR, k.BACKUP),
	)
);
/** LOW_PRIORITY WRITE is a form of 8.0. */
export const table_lock = rule(() =>
	sequence(
		qualified_name,
		optional(alias_clause),
		choice(sequence(k.READ, optional(k.LOCAL)), k.WRITE, sequence(k.LOW_PRIORITY, k.WRITE)),
	)
);
export const unlock_statement = rule(() => sequence(k.UNLOCK, choice(k.TABLE, k.TABLES, k.INSTANCE)));

export const xa_statement = rule(() =>
	sequence(
		k.XA,
		choice(
			sequence(choice(k.START, k.BEGIN), xid, optional(choice(k.JOIN, k.RESUME))),
			sequence(k.END, xid, optional(sequence(k.SUSPEND, optional(sequence(k.FOR, k.MIGRATE))))),
			sequence(k.PREPARE, xid),
			sequence(k.COMMIT, xid, optional(sequence(k.ONE, k.PHASE))),
			sequence(k.ROLLBACK, xid),
			sequence(k.RECOVER, optional(sequence(k.CONVERT, k.XID))),
		),
	)
);
/** The global transaction id, the branch qualifier and the format id. */
export const xid = rule(() =>
	sequence(xid_part, optional(sequence(',', xid_part, optional(sequence(',', choice(t.NUM, t.HEX_NUMBER))))))
);
export const xid_part = rule(() => choice(string_constant, t.HEX_NUMBER, t.BIN_NUMBER));

/** The text can be `?` in a statement that is itself prepared. */
export const prepare_statement = rule(() =>
	sequence(k.PREPARE, identifier, k.FROM, choice(string_constant, t.USER_VARIABLE, t.PARAM_MARKER))
);
export const execute_statement = rule(() =>
	sequence(k.EXECUTE, identifier, optional(sequence(k.USING, list(t.USER_VARIABLE, { separator: ',' }))))
);

export const set_statement = rule(() =>
	sequence(
		k.SET,
		choice(
			list(set_assignment, { separator: ',' }),
			sequence(k.TRANSACTION, list(transaction_property, { separator: ',' })),
			sequence(variable_scope, k.TRANSACTION, list(transaction_property, { separator: ',' })),
			sequence(k.PASSWORD, new_password),
			sequence(k.PASSWORD, k.FOR, account_name, new_password),
		),
	)
);

export const variable_scope = rule(() => choice(k.GLOBAL, k.SESSION, k.LOCAL, k.PERSIST, k.PERSIST_ONLY));

/**
 * The assignment of a variable, and SET NAMES and SET CHARACTER SET, which can stand in the same list. The words of a
 * scope can name a variable, so the forms with and without a scope are alternatives.
 */
export const set_assignment = rule(() =>
	choice(
		sequence(variable_name, choice('=', t.ASSIGN), set_value),
		sequence(variable_scope, variable_name, choice('=', t.ASSIGN), set_value),
		sequence(t.USER_VARIABLE, choice('=', t.ASSIGN), expression),
		sequence(t.AT_SIGN, choice('=', t.ASSIGN), expression),
		sequence(t.AT_AT, column_ref, choice('=', t.ASSIGN), set_value),
		sequence(k.NAMES, choice(k.DEFAULT, sequence(encoding_name, optional(sequence(k.COLLATE, encoding_name))))),
		sequence(
			choice(sequence(k.CHARACTER, k.SET), sequence(k.CHAR, k.SET), k.CHARSET),
			choice(k.DEFAULT, encoding_name),
		),
	)
);

/** A system variable or a local variable, also of a component: `name` or `component.name`. SQL_BUFFER_RESULT is no name elsewhere, and here it names a variable. */
export const variable_name = rule(() => choice(identifier, k.SQL_BUFFER_RESULT, sequence(identifier, '.', identifier)));

/** A value, or one of the reserved words that the servers take as the value of a system variable. */
export const set_value = rule(() => choice(expression, k.DEFAULT, k.ON, k.ALL, k.BINARY, k.ROW, k.SYSTEM));

export const transaction_property = rule(() =>
	choice(
		sequence(
			k.ISOLATION,
			k.LEVEL,
			choice(sequence(k.REPEATABLE, k.READ), sequence(k.READ, choice(k.COMMITTED, k.UNCOMMITTED)), k.SERIALIZABLE),
		),
		transaction_access_mode,
	)
);

export const new_password = rule(() =>
	sequence(choice(sequence('=', string_constant), sequence(k.TO, k.RANDOM)), optional(password_change))
);
export const password_change = rule(() =>
	choice(sequence(k.REPLACE, string_constant, optional(retain_password)), retain_password)
);
export const retain_password = rule(() => sequence(k.RETAIN, k.CURRENT, k.PASSWORD));

export const call_statement = rule(() =>
	sequence(k.CALL, qualified_name, optional(sequence('(', optional(expression_list), ')')))
);

export const handler_statement = rule(() =>
	sequence(
		k.HANDLER,
		qualified_name,
		choice(
			sequence(k.OPEN, optional(alias_clause)),
			sequence(k.READ, handler_position, where_clause, optional(select_limit)),
			k.CLOSE,
		),
	)
);
/** A position on an index, or FIRST or NEXT in the order of the table. */
export const handler_position = rule(() =>
	choice(
		sequence(identifier, choice('=', t.LESS_OR_EQUAL, t.GREATER_OR_EQUAL, '<', '>'), '(', expression_list, ')'),
		sequence(identifier, choice(k.FIRST, k.NEXT, k.PREV, k.LAST)),
		k.FIRST,
		k.NEXT,
	)
);

export const load_statement = rule(() =>
	sequence(
		k.LOAD,
		choice(k.DATA, k.XML),
		optional(load_priority),
		optional(k.LOCAL),
		load_source,
		optional(load_duplicates),
		k.INTO,
		k.TABLE,
		qualified_name,
		optional(sequence(k.PARTITION, name_list_in_parentheses)),
		optional(sequence(choice(sequence(k.CHARACTER, k.SET), k.CHARSET), encoding_name)),
		optional(sequence(k.ROWS, k.IDENTIFIED, k.BY, string_constant)),
		optional(sequence(choice(k.FIELDS, k.COLUMNS), list(export_option))),
		optional(sequence(k.LINES, list(export_option))),
		optional(sequence(k.IGNORE, t.NUM, choice(k.LINES, k.ROWS))),
		optional(sequence('(', optional(list(choice(column_ref, t.USER_VARIABLE), { separator: ',' })), ')')),
		optional(sequence(k.SET, set_clause_list)),
		optional(list(bulk_load_setting)),
	)
);

/** A file, or the source of a bulk load of HeatWave: a location or a call of JSON_OBJECT, its count of files and its order. */
export const load_source = rule(() =>
	choice(sequence(load_source_kind, load_location), sequence(k.FROM, load_source_kind, load_location))
);
export const load_source_kind = rule(() => choice(k.INFILE, k.URL, k.URI, k.S3));
export const load_location = rule(() =>
	sequence(
		choice(string_constant, sequence(t.IDENT, '(', optional(expression_list), ')')),
		optional(sequence(t.COUNT, t.NUM)),
		optional(sequence(k.IN, k.PRIMARY, k.KEY, k.ORDER)),
	)
);
/** The settings of a bulk load. */
export const bulk_load_setting = rule(() =>
	sequence(choice(k.PARALLEL, k.MEMORY, k.ALGORITHM, k.COMPRESSION), '=', replication_value)
);

export const load_priority = rule(() => choice(k.LOW_PRIORITY, k.CONCURRENT));
export const load_duplicates = rule(() => choice(k.REPLACE, k.IGNORE));

export const clone_statement = rule(() =>
	sequence(
		k.CLONE,
		choice(
			sequence(k.LOCAL, k.DATA, k.DIRECTORY, optional('='), string_constant),
			sequence(
				k.INSTANCE,
				k.FROM,
				account_name,
				':',
				t.NUM,
				k.IDENTIFIED,
				k.BY,
				string_constant,
				optional(sequence(k.DATA, k.DIRECTORY, optional('='), string_constant)),
				optional(sequence(k.REQUIRE, optional(k.NO), k.SSL)),
			),
		),
	)
);
