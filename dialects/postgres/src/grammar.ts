import { grammarOf, type Grammar } from '../../../shared/parser/parser.ts';
import { tables } from './generated/tables.ts';

/** The grammar of the Postgres tables. It is built one time and never changes. */
export const postgresGrammar: Grammar = grammarOf(tables);
