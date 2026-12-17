import { defineGrammar } from '../../generator/rules.ts';
import * as libsql from '../changes/sqlite/libsql.ts';
import { grammar as sqlite } from './sqlite.ts';

/** The grammar of the libSQL dialect: the grammar of the SQLite dialect with the syntax that libSQL adds. */
export const grammar = defineGrammar({ base: sqlite, changes: [libsql] });
