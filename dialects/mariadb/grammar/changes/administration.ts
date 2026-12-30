// Administration and sessions of MariaDB, from the manual pages "EXPLAIN", "ANALYZE Statement" and "SET STATEMENT".
import { addAlternatives, choice, list, sequence } from '../../../../generator/rules.ts';
import {
	explain_keyword,
	explain_option,
	explain_statement,
	explainable_statement,
} from '../../../mysql/grammar/administration.ts';
import * as k from '../../../mysql/grammar/keywords.ts';
import { set_assignment } from '../../../mysql/grammar/sessions.ts';
import { statement } from '../../../mysql/grammar/statements.ts';
import { STATEMENT } from './keywords.ts';

/** EXPLAIN EXTENDED and EXPLAIN PARTITIONS directly before the statement, where they cannot be the name of a table. */
export const explainWords = addAlternatives(
	explain_statement,
	sequence(explain_keyword, choice(k.EXTENDED, k.PARTITIONS), explainable_statement),
);

export const administrationStatements = addAlternatives(
	statement,
	sequence(k.ANALYZE, explainable_statement),
	sequence(k.ANALYZE, list(explain_option), explainable_statement),
	sequence(k.SET, STATEMENT, list(set_assignment, { separator: ',' }), k.FOR, statement),
);
