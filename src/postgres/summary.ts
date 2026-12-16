import type { ParsedStatement } from '../core/types.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import { writesOf } from './utils/ast.ts';
import { walk } from './utils/cst.ts';

/** What a statement does, for a consumer that runs it. */
export interface StatementSummary {
	/** The command and the kind of its object, such as `SELECT`, `INSERT`, `CREATE VIEW` or `VACUUM`. Every query is `SELECT`, also VALUES and TABLE. */
	readonly command: string;
	/** What makes the statement more than a read, in source order. Undefined for a statement with an error, because its effect is unknown. */
	readonly writes?: readonly StatementWrite[];
	/** True when the statement gives rows: a query, SHOW, EXPLAIN, FETCH, EXECUTE, or a change with RETURNING. */
	readonly returnsRows: boolean;
}

export interface StatementWrite {
	/** The command of the write: `DELETE` in `with d as (delete from t) select 1`, `CREATE TABLE` for SELECT INTO, or the locking clause, such as `FOR UPDATE`. */
	readonly command: string;
	/** True for a locking clause, which changes no row. */
	readonly isLock: boolean;
	readonly start: number;
	readonly end: number;
}

/** The last word of each kind of object in CREATE, ALTER and DROP. */
const objectWords: ReadonlySet<string> = new Set([
	'AGGREGATE', 'CAST', 'COLLATION', 'CONVERSION', 'DATABASE', 'DOMAIN', 'EXTENSION', 'FUNCTION', 'GROUP', 'INDEX', 'LANGUAGE', 'METHOD', 'OPERATOR', 'POLICY',
	'PRIVILEGES', 'PROCEDURE', 'PUBLICATION', 'ROLE', 'ROUTINE', 'RULE', 'SCHEMA', 'SEARCH', 'SEQUENCE', 'SERVER', 'STATISTICS', 'SUBSCRIPTION', 'SYSTEM', 'TABLE',
	'TABLESPACE', 'TRANSFORM', 'TRIGGER', 'TYPE', 'USER', 'VIEW', 'WRAPPER',
]);
/** The words between the command and the object that do not change the kind of the object. */
const modifiers: ReadonlySet<string> = new Set(['OR', 'REPLACE', 'TEMP', 'TEMPORARY', 'LOCAL', 'GLOBAL', 'UNLOGGED', 'UNIQUE', 'RECURSIVE', 'CONSTRAINT', 'TRUSTED', 'PROCEDURAL']);
const aliases: Readonly<Record<string, string>> = { VALUES: 'SELECT', TABLE: 'SELECT', START: 'BEGIN', END: 'COMMIT', ABORT: 'ROLLBACK' };
const queryKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation']);
const rowKinds: ReadonlySet<string> = new Set(['show', 'explain', 'fetch', 'execute']);

/** The command by the first words from an offset, which also a broken statement has. */
function commandByWords(source: string, statement: ParsedStatement, from = statement.start): string {
	const words: string[] = [];
	walk(statement.cst, {
		enter(element) {
			if (element.type === 'node' || element.isMissing || element.start < from || element.kind === '(') return undefined;
			if (element.tokenClass !== 'keyword') return 'stop';
			words.push(source.slice(element.start, element.end).toUpperCase());
			return objectWords.has(words[words.length - 1]) ? 'stop' : undefined;
		},
	});
	const [command = '', ...rest] = words;
	if (command !== 'CREATE' && command !== 'ALTER' && command !== 'DROP') return aliases[command] ?? command;
	return [command, ...rest.filter((word) => !modifiers.has(word))].join(' ');
}

function commandOf(source: string, statement: ParsedStatement, node: AstNode): string {
	if (queryKinds.has(node.kind)) return 'SELECT';
	switch (node.kind) {
		case 'insert':
		case 'update':
		case 'delete':
		case 'merge':
			return node.kind.toUpperCase();
		case 'into':
			return 'CREATE TABLE';
		case 'lockingClause':
			return source.slice(node.start, node.end).toUpperCase().replace(/\s+/g, ' ');
		default:
			return commandByWords(source, statement, node.start);
	}
}

/** The summary of a statement. `ast` is absent for a statement with an error. */
export function summarize(source: string, statement: ParsedStatement, ast: Statement | undefined): StatementSummary {
	if (ast === undefined) return { command: commandByWords(source, statement), returnsRows: false };
	const isInto = ast.kind === 'select' && ast.into !== null;
	return {
		command: commandOf(source, statement, ast),
		writes: writesOf(ast).map((node) => ({ command: commandOf(source, statement, node), isLock: node.kind === 'lockingClause', start: node.start, end: node.end })),
		returnsRows: (queryKinds.has(ast.kind) && !isInto) || rowKinds.has(ast.kind) || ('returning' in ast && ast.returning !== null),
	};
}
