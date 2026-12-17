import { defineGrammar, type GrammarModule } from '../../../generator/rules.ts';
import { duckdbGrammar } from './duckdb.ts';

/**
 * Our change sets to the imported grammar of DuckDB. Each change set is a module in `changes/`, added here with `import * as`.
 * `docs/dialects.md` describes how to write one.
 */
const changes: readonly GrammarModule[] = [];

/** The grammar of the DuckDB dialect: the imported rules with our changes. */
export const grammar = defineGrammar({ base: duckdbGrammar, changes });
