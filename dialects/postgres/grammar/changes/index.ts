import type { GrammarModule } from '../../../../generator/rules.ts';

/**
 * Our change sets to the imported Postgres grammar. Each change set is a module, added here with `import * as`.
 * `docs/dialects.md` describes how to write one.
 */
export const changes: readonly GrammarModule[] = [];
