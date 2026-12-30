import { defineGrammar } from '../../../generator/rules.ts';
import * as startRules from './changes/start-rules.ts';
import { grammar as postgres } from './index.ts';
import { CreateMatViewStmt, MODE_TYPE_NAME, SelectStmt, ViewStmt } from './postgres.ts';

/**
 * The statements of the query entry point as `gram.y` has them: only the statements that hold a query.
 * The type name mode stays, because `Typename` is in every query grammar and the mode costs two states.
 */
export const queryStatements = defineGrammar({
	base: postgres,
	statements: [SelectStmt, ViewStmt, CreateMatViewStmt],
	modes: [MODE_TYPE_NAME],
});

/** The grammar of the query entry point: the query statements and the rules where `parseAst` can start. */
export const grammar = defineGrammar({
	base: postgres,
	changes: [startRules],
	statements: [SelectStmt, ViewStmt, CreateMatViewStmt],
	modes: [MODE_TYPE_NAME],
});
