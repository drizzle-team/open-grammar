import { defineGrammar } from '../../../generator/rules.ts';
import { grammar as mysql } from '../../mysql/grammar/index.ts';
import * as administration from './changes/administration.ts';
import * as definitions from './changes/definitions.ts';
import * as keywords from './changes/keywords.ts';
import * as programs from './changes/programs.ts';
import * as queries from './changes/queries.ts';
import * as security from './changes/security.ts';
import * as tables from './changes/tables.ts';
import * as writes from './changes/writes.ts';

/** The grammar of the MariaDB dialect: the grammar of the MySQL dialect with the change sets of MariaDB. */
export const grammar = defineGrammar({
	base: mysql,
	changes: [administration, definitions, keywords, programs, queries, security, tables, writes],
});
