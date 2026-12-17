import type { ParsedStatement } from '../core/types.ts';
import type { AstNode } from '../postgres/ast/types/nodes.ts';
import type { Statement } from '../postgres/ast/types/statement.ts';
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

/** The keywords that name the command of a statement. All words are in upper case. */
export interface SummaryWords {
	/** The last word of each kind of object in CREATE, ALTER and DROP. */
	readonly objectWords: ReadonlySet<string>;
	/** The words between the command and the object that do not change the kind of the object. */
	readonly modifiers: ReadonlySet<string>;
	/** The command for a first word that is another spelling of it, such as `SELECT` for `VALUES`. */
	readonly aliases: Readonly<Record<string, string>>;
}

const queryKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation']);
const rowKinds: ReadonlySet<string> = new Set(['show', 'explain', 'fetch', 'execute']);

/** The command by the first words from an offset, which also a broken statement has. */
function commandByWords(words: SummaryWords, source: string, statement: ParsedStatement, from = statement.start): string {
	const found: string[] = [];
	walk(statement.cst, {
		enter(element) {
			if (element.type === 'node' || element.isMissing || element.start < from || element.kind === '(') return undefined;
			if (element.tokenClass !== 'keyword') return 'stop';
			found.push(source.slice(element.start, element.end).toUpperCase());
			return words.objectWords.has(found[found.length - 1]) ? 'stop' : undefined;
		},
	});
	const [command = '', ...rest] = found;
	if (command !== 'CREATE' && command !== 'ALTER' && command !== 'DROP') return words.aliases[command] ?? command;
	return [command, ...rest.filter((word) => !words.modifiers.has(word))].join(' ');
}

function commandOf(words: SummaryWords, source: string, statement: ParsedStatement, node: AstNode): string {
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
			return commandByWords(words, source, statement, node.start);
	}
}

/** The summary of a statement. `ast` is absent for a statement with an error. */
export function summarize(words: SummaryWords, source: string, statement: ParsedStatement, ast: Statement | undefined): StatementSummary {
	if (ast === undefined) return { command: commandByWords(words, source, statement), returnsRows: false };
	const isInto = ast.kind === 'select' && ast.into !== null;
	return {
		command: commandOf(words, source, statement, ast),
		writes: writesOf(ast).map((node) => ({ command: commandOf(words, source, statement, node), isLock: node.kind === 'lockingClause', start: node.start, end: node.end })),
		returnsRows: (queryKinds.has(ast.kind) && !isInto) || rowKinds.has(ast.kind) || ('returning' in ast && ast.returning !== null),
	};
}
