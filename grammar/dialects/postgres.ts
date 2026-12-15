import { defineGrammar } from '../../generator/rules.ts';
import { changes } from '../changes/index.ts';
import { postgresGrammar } from '../postgres/index.ts';

/** The grammar of the Postgres dialect: the imported rules with our changes. */
export const grammar = defineGrammar({ base: postgresGrammar, changes });
