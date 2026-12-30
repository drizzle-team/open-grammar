// The start rule and the statement kinds. The splitter cuts the batches into statements with these tables: a statement
// ends where the next token cannot continue it (dialects/mssql/src/split.ts), so the start rule is one statement.
import { choice, left, list, optional, precedenceName, rule, sequence } from '../../../generator/rules.ts';
import * as d from './definitions.ts';
import * as k from './keywords.ts';
import { qualified_name } from './names.ts';
import { create_function, create_procedure, create_trigger, create_view } from './programs.ts';
import * as p from './programs.ts';
import { select_statement, with_clause } from './queries.ts';
import * as s from './security.ts';
import * as tables from './tables.ts';
import * as t from './tokens.ts';
import * as w from './writes.ts';

/**
 * Gives a statement that could continue the weakest binding, so the statement continues where it can, as the rules of
 * ScriptDOM read greedily: `RETURN (SELECT 1)` returns the value of the query, and `;` after the branch of an IF belongs
 * to the branch, so that ELSE can follow it.
 */
export const STATEMENT_END = precedenceName('STATEMENT_END');
/** The tokens that continue a statement that could end before them. */
export const statementPrecedence = [
	left(STATEMENT_END),
	left(
		';',
		t.QUERY_PARENTHESIS,
		k.FETCH,
		k.COLLATE,
		k.ADD,
		k.SET,
		k.ROLLBACK,
		t.WITH_CTE,
		k.ENABLE,
		k.DISABLE,
		k.SELECT,
		k.AS,
		t.DROP_CLAUSE,
	),
];

/** One statement of a batch, GO, or nothing between two semicolons. */
export const statement_or_empty = rule(() => optional(batch_statement));

/**
 * A statement at the level of the batch. The modules with a body must be the first statement of their batch, and a
 * procedure call without EXECUTE can only be the first statement too. The batch checks of dialects/mssql/src/checks
 * report these rules, because one statement does not show its place in the batch.
 */
export const batch_statement = rule(() => choice(statement, module_statement, go_command, procedure_call));

export const module_statement = rule(() =>
	choice(
		create_procedure,
		create_function,
		create_trigger,
		create_view,
		d.create_schema,
		d.create_rule,
		d.create_default,
		d.create_materialized_view,
	)
);

/** GO of the client, with the count of runs of the batch. */
export const go_command = rule(() => sequence(t.GO, optional(t.INTEGER)));

/** `p 1, 'a'`: a procedure call without EXECUTE, which only the first statement of a batch can be. */
export const procedure_call = rule(() => sequence(qualified_name, optional(p.execute_arguments)));

/** The statements of a block, with optional semicolons between them and around them. */
export const statement_list = rule(() => list(choice(statement, ';')));

export const statement = rule(() =>
	choice(
		select_statement,
		w.insert_statement,
		w.update_statement,
		w.delete_statement,
		w.merge_statement,
		cte_statement,
		w.bulk_insert_statement,
		w.insert_bulk_statement,
		w.truncate_statement,
		w.text_statement,
		p.block_statement,
		p.try_statement,
		p.atomic_block_statement,
		p.if_statement,
		p.while_statement,
		p.declare_statement,
		p.set_statement,
		p.execute_statement,
		p.execute_as_statement,
		p.revert_statement,
		p.print_statement,
		p.raiserror_statement,
		p.throw_statement,
		p.return_statement,
		p.break_statement,
		p.continue_statement,
		p.goto_statement,
		p.label_statement,
		p.waitfor_statement,
		p.use_statement,
		p.rename_statement,
		p.cursor_statement,
		p.transaction_statement,
		tables.create_table,
		tables.alter_table,
		tables.create_index,
		tables.create_statistics,
		tables.update_statistics,
		tables.create_type,
		d.drop_statement,
		d.create_object,
		d.create_external_table,
		d.alter_object,
		d.phrase_statement,
		d.dbcc_statement,
		d.server_statement,
		s.grant_statement,
		s.deny_statement,
		s.revoke_statement,
		s.key_statement,
		s.trigger_state_statement,
		s.broker_statement,
	)
);

/** INSERT, UPDATE, DELETE and MERGE after CTEs. A SELECT takes its CTEs in select_statement. */
export const cte_statement = rule(() =>
	sequence(with_clause, choice(w.insert_statement, w.update_statement, w.delete_statement, w.merge_statement))
);
