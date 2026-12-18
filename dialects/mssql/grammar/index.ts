import { defineGrammar } from '../../../generator/rules.ts';
import { mssqlGrammar } from './mssql.ts';

/** The grammar of the SQL Server dialect. */
export const grammar = defineGrammar({ base: mssqlGrammar });
