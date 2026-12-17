import { defineGrammar } from '../../../../generator/rules.ts';
import { CreateMatViewStmt, MODE_TYPE_NAME, SelectStmt, ViewStmt } from '../postgres.ts';
import { grammar as postgres } from './postgres.ts';

/**
 * The grammar of the query entry point: only the statements that hold a query.
 * The type name mode stays, because `Typename` is in every query grammar and the mode costs two states.
 */
export const grammar = defineGrammar({ base: postgres, statements: [SelectStmt, ViewStmt, CreateMatViewStmt], modes: [MODE_TYPE_NAME] });
