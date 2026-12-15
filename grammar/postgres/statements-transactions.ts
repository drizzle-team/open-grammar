// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, optional, rule, sequence } from '../../generator/rules.ts';
import { ColId, Sconst } from './names.ts';
import { iso_level } from './statements-settings.ts';
import {
	ABORT, AND, BEGIN, CHAIN, COMMIT, DEFERRABLE, END, ISOLATION, LEVEL, NO, NOT, ONLY, PREPARE, PREPARED, READ, RELEASE,
	ROLLBACK, SAVEPOINT, START, TO, TRANSACTION, WORK, WRITE,
} from './tokens.ts';

// gram.y line 11336
export const TransactionStmt = rule(() => choice(
	sequence(ABORT, opt_transaction, opt_transaction_chain),
	sequence(START, TRANSACTION, transaction_mode_list_or_empty),
	sequence(COMMIT, opt_transaction, opt_transaction_chain),
	sequence(ROLLBACK, opt_transaction, opt_transaction_chain),
	sequence(SAVEPOINT, ColId),
	sequence(RELEASE, SAVEPOINT, ColId),
	sequence(RELEASE, ColId),
	sequence(ROLLBACK, opt_transaction, TO, SAVEPOINT, ColId),
	sequence(ROLLBACK, opt_transaction, TO, ColId),
	sequence(PREPARE, TRANSACTION, Sconst),
	sequence(COMMIT, PREPARED, Sconst),
	sequence(ROLLBACK, PREPARED, Sconst),
));

// gram.y line 11450
export const TransactionStmtLegacy = rule(() => choice(
	sequence(BEGIN, opt_transaction, transaction_mode_list_or_empty),
	sequence(END, opt_transaction, opt_transaction_chain),
));

// gram.y line 11472
export const opt_transaction = rule(() => optional(choice(WORK, TRANSACTION)));

// gram.y line 11477
export const transaction_mode_item = rule(() => choice(
	sequence(ISOLATION, LEVEL, iso_level),
	sequence(READ, ONLY),
	sequence(READ, WRITE),
	DEFERRABLE,
	sequence(NOT, DEFERRABLE),
));

/* Syntax with commas is SQL-spec, without commas is Postgres historical */
// gram.y line 11496
export const transaction_mode_list = rule(() => choice(
	transaction_mode_item,
	sequence(transaction_mode_list, ',', transaction_mode_item),
	sequence(transaction_mode_list, transaction_mode_item),
));

// gram.y line 11505
export const transaction_mode_list_or_empty = rule(() => optional(transaction_mode_list));

// gram.y line 11511
export const opt_transaction_chain = rule(() => optional(choice(sequence(AND, CHAIN), sequence(AND, NO, CHAIN))));
