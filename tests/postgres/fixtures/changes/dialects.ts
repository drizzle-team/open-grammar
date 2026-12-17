// The dialects that the tests build from the change sets of this directory.
import { defineGrammar } from '../../../../generator/rules.ts';
import { postgresGrammar } from '../../../../dialects/postgres/grammar/postgres.ts';
import * as archive from './archive.ts';
import * as compressed from './compressed.ts';
import * as conflict from './conflict.ts';
import * as purge from './purge.ts';

export const purgeFirst = defineGrammar({ base: postgresGrammar, changes: [purge, compressed] });
export const compressedFirst = defineGrammar({ base: postgresGrammar, changes: [compressed, purge] });
export const conflicting = defineGrammar({ base: postgresGrammar, changes: [conflict] });
export const purgeOnly = defineGrammar({ base: postgresGrammar, changes: [purge] });
export const archiveOnly = defineGrammar({ base: postgresGrammar, changes: [archive] });
