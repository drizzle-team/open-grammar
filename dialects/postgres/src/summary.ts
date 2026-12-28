import { writesOf } from '../../../shared/ast/walk.ts';
import type { SummaryWords } from '../../../shared/summary.ts';
import { childFields } from './generated/child-fields.ts';

/** The words of the Postgres commands. The kinds of the nodes tell every effect. */
export const summaryWords: SummaryWords = {
	objectWords: new Set([
		'AGGREGATE', 'CAST', 'COLLATION', 'CONVERSION', 'DATABASE', 'DOMAIN', 'EXTENSION', 'FUNCTION', 'GROUP', 'INDEX', 'LANGUAGE', 'METHOD', 'OPERATOR', 'POLICY',
		'PRIVILEGES', 'PROCEDURE', 'PUBLICATION', 'ROLE', 'ROUTINE', 'RULE', 'SCHEMA', 'SEARCH', 'SEQUENCE', 'SERVER', 'STATISTICS', 'SUBSCRIPTION', 'SYSTEM', 'TABLE',
		'TABLESPACE', 'TRANSFORM', 'TRIGGER', 'TYPE', 'USER', 'VIEW', 'WRAPPER',
	]),
	modifiers: new Set(['OR', 'REPLACE', 'TEMP', 'TEMPORARY', 'LOCAL', 'GLOBAL', 'UNLOGGED', 'UNIQUE', 'RECURSIVE', 'CONSTRAINT', 'TRUSTED', 'PROCEDURAL']),
	aliases: { VALUES: 'SELECT', TABLE: 'SELECT', START: 'BEGIN', END: 'COMMIT', ABORT: 'ROLLBACK' },
	effectOf: (statement) => ({ writes: writesOf(childFields, statement).map((node) => ({ node, command: null })), returnsRows: null }),
};
