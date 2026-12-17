import { defineGrammar } from '../../../../generator/rules.ts';
import { mysqlGrammar } from '../mysql.ts';

/** The grammar of the MySQL dialect. */
export const grammar = defineGrammar({ base: mysqlGrammar });
