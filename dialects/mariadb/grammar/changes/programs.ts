// Stored programs of MariaDB, from the manual pages "Using Compound Statements Outside of Stored Programs", "BEGIN END"
// and "EXECUTE IMMEDIATE".
import { addAlternatives, choice, list, optional, rule, sequence } from '../../../../generator/rules.ts';
import { expression } from '../../../mysql/grammar/expressions.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import {
	begin_label,
	block,
	block_content,
	case_statement,
	if_statement,
	program_statement_list,
} from '../../../mysql/grammar/programs.ts';
import { execute_statement } from '../../../mysql/grammar/sessions.ts';
import { statement_or_empty } from '../../../mysql/grammar/statements.ts';
import { ATOMIC, IMMEDIATE } from './keywords.ts';

/** BEGIN NOT ATOMIC starts a block, also where BEGIN alone would start a transaction. */
export const atomicBlocks = addAlternatives(
	block,
	sequence(k.BEGIN, k.NOT, ATOMIC, block_content),
	sequence(begin_label, k.BEGIN, k.NOT, ATOMIC, block_content),
);

/**
 * BEGIN NOT ATOMIC, IF, CASE, LOOP, WHILE and REPEAT start a statement outside of a stored program. There a compound
 * statement has no label.
 */
export const compoundStatements = addAlternatives(
	statement_or_empty,
	sequence(k.BEGIN, k.NOT, ATOMIC, block_content),
	if_statement,
	case_statement,
	sequence(k.LOOP, program_statement_list, k.END, k.LOOP),
	sequence(k.WHILE, expression, k.DO, program_statement_list, k.END, k.WHILE),
	sequence(k.REPEAT, program_statement_list, k.UNTIL, expression, k.END, k.REPEAT),
);

/** EXECUTE IMMEDIATE, from the manual page "EXECUTE IMMEDIATE": a text and parameters, which can be DEFAULT and IGNORE. */
export const immediate_parameters = rule(() =>
	sequence(k.USING, list(choice(expression, k.DEFAULT, k.IGNORE), { separator: ',' }))
);
export const executeImmediate = addAlternatives(
	execute_statement,
	sequence(k.EXECUTE, IMMEDIATE, expression, optional(immediate_parameters)),
);
