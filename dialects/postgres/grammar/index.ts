import { defineGrammar, type GrammarModule } from '../../../generator/rules.ts';
import { postgresGrammar } from './postgres.ts';

/**
 * Our change sets to the imported Postgres grammar. Each change set is a module in `changes/`, added here with `import * as`.
 * `docs/dialects.md` describes how to write one.
 */
const changes: readonly GrammarModule[] = [];

/** The grammar of the Postgres dialect: the imported rules with our changes. */
export const grammar = defineGrammar({ base: postgresGrammar, changes });
