import { defineGrammar } from '../../generator/rules.ts';
import * as statement from '../changes/sqlite/statement.ts';
import { sqliteGrammar } from '../sqlite.ts';

/** The grammar of the SQLite dialect: the imported rules, with a start rule that reads one statement without its `;`. */
export const grammar = defineGrammar({ base: sqliteGrammar, changes: [statement] });
