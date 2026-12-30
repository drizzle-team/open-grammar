import type { AstNode as AnyDialectNode, Statement as AnyDialectStatement } from '../../../shared/ast/dialects.ts';
import type { QualifiedName } from '../../../shared/ast/node.ts';
import * as shared from '../../../shared/ast/walk.ts';
import type { ParsedStatement } from '../../../shared/parser/types.ts';
import {
	type DialectEffect,
	type StatementSummary,
	type StatementWrite,
	summarize,
	type SummaryWords,
} from '../../../shared/summary.ts';
import { buildAst } from './ast/index.ts';
import { childFields } from './ast/schema.ts';
import type { FunctionCall } from './ast/types/expressions.ts';
import type { AstNode } from './ast/types/nodes.ts';
import type { Statement } from './ast/types/statement.ts';
import { nativeFunctionArguments } from './checks/functions.ts';
import { dataVersions, serverFunctions } from './completion/data.ts';
import { calledTokensOf } from './completion/marks.ts';
import { type MysqlOptions, parse, tokenize } from './dialect.ts';
import { tables } from './generated/tables.ts';

// The rules of this file come from the manual pages "EXPLAIN Statement" (EXPLAIN ANALYZE runs the statement, and INTO
// writes a user variable), "Optimizer Hints" (SET_VAR changes a variable for one statement only) and "Comments" (a
// version comment is SQL for a server of that version or a later one), "Function Name Parsing and Resolution" (a name
// that is no built-in function names a stored function, which can write), "Locking Functions", "Information Functions"
// (LAST_INSERT_ID with an argument sets the value of the next call) and "Miscellaneous Functions" (UUID_SHORT counts up a
// value of the server).

/** The queries, which read unless a part of them writes. */
const queryKinds: ReadonlySet<string> = new Set(['select', 'values', 'setOperation', 'parenthesizedQuery']);

/** The statements that only read, apart from the parts of a query that write. Every other statement is a write. */
const readKinds: ReadonlySet<string> = new Set([
	...queryKinds,
	'show',
	'showCreate',
	'showLogEvents',
	'showEngine',
	'showDiagnostics',
	'showGrants',
	'showProfile',
	'describe',
	'help',
	'explainConnection',
	'handlerRead',
]);

/** The statements besides the reads that give rows. CALL and EXECUTE run statements that can give rows. */
const rowKinds: ReadonlySet<string> = new Set([...readKinds, 'execute', 'call', 'maintenance']);

/**
 * The parts of a query that write: a locking clause (a lock, which changes no row), INTO OUTFILE and INTO DUMPFILE (a file
 * of the server), and the assignments of user variables by INTO and `:=`. A user variable is no part of the database, but
 * a later statement of the session reads it, so it counts as a write, as SET does.
 */
const partCommands: Readonly<Record<string, string | null>> = {
	lockingClause: null,
	intoOutfile: 'INTO OUTFILE',
	intoDumpfile: 'INTO DUMPFILE',
	intoVariables: 'INTO',
	variableAssignment: 'SET',
};

type Write = DialectEffect['writes'][number];

/** The versions of a function of the server data that every supported version has. */
const allVersions = (1 << dataVersions.length) - 1;

let builtInFunctions: ReadonlySet<string> | undefined;

/**
 * The functions that every supported version has, in upper case: the functions of the help tables that the servers take
 * a call of, the native functions, and the functions whose name is a keyword of the grammar.
 */
function builtInFunctionNames(): ReadonlySet<string> {
	builtInFunctions ??= new Set([
		...serverFunctions.filter(([, versions]) => versions === allVersions).map(([name]) => name),
		...nativeFunctionArguments.keys(),
		...calledTokensOf(tables),
	]);
	return builtInFunctions;
}

/** The built-in functions that change the session or the server, which the servers answered and the manual names. */
const writingFunctions: ReadonlySet<string> = new Set(['GET_LOCK', 'RELEASE_LOCK', 'RELEASE_ALL_LOCKS', 'UUID_SHORT']);

/** True for a call that can write: a stored or a loadable function, or a built-in function that changes a state. */
function canWrite(call: FunctionCall): boolean {
	if (call.name.length !== 1) return true;
	const name = call.name[0].toUpperCase();
	if (name === 'LAST_INSERT_ID') return call.arguments.length > 0;
	return writingFunctions.has(name) || !builtInFunctionNames().has(name);
}

/** The parts of the statement that write. EXPLAIN without ANALYZE evaluates the assignments and the calls, and takes no lock and fills no variable of INTO. */
function partWrites(statement: AnyDialectNode, isEvaluatedOnly = false): Write[] {
	const writes: Write[] = [];
	shared.walk(childFields, statement, {
		enter(node) {
			// The trees of the MySQL builders hold MySQL nodes only.
			if (node.kind === 'functionCall' && canWrite(node as FunctionCall)) writes.push({ node, command: 'FUNCTION' });
			else if (Object.hasOwn(partCommands, node.kind) && (!isEvaluatedOnly || node.kind === 'variableAssignment')) {
				writes.push({ node, command: partCommands[node.kind] });
			}
		},
	});
	return writes;
}

/** The words of the object types of DROP. */
const dropWords: Readonly<Record<string, string>> = {
	undoTablespace: 'UNDO TABLESPACE',
	logfileGroup: 'LOGFILE GROUP',
	resourceGroup: 'RESOURCE GROUP',
	maskingPolicy: 'MASKING POLICY',
};

/** The words of a camelCase name, such as `CREATE SPATIAL REFERENCE SYSTEM` for `createSpatialReferenceSystem`. */
function wordsOfKind(kind: string): string {
	return kind.replace(/([A-Z])/g, ' $1').toUpperCase();
}

/** The command of a statement of the MySQL AST. */
export function commandOf(statement: Statement): string {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
		case 'parenthesizedQuery':
			return 'SELECT';
		case 'insert':
			return statement.isReplace ? 'REPLACE' : 'INSERT';
		case 'createTableAs':
		case 'createTableLike':
			return 'CREATE TABLE';
		case 'createStoredFunction':
		case 'createLoadableFunction':
			return 'CREATE FUNCTION';
		case 'alterRoutine':
			return `ALTER ${statement.routineType.toUpperCase()}`;
		case 'drop':
			return `DROP ${dropWords[statement.objectType] ?? statement.objectType.toUpperCase()}`;
		case 'dropAccount':
			return `DROP ${statement.accountType.toUpperCase()}`;
		case 'alterUserDefaultRole':
			return 'ALTER USER';
		case 'renameTables':
			return 'RENAME TABLE';
		case 'logfileGroup':
			return `${statement.isAlter ? 'ALTER' : 'CREATE'} LOGFILE GROUP`;
		case 'grantPrivileges':
		case 'grantRoles':
		case 'grantProxy':
			return 'GRANT';
		case 'revokePrivileges':
		case 'revokeRoles':
		case 'revokeProxy':
			return 'REVOKE';
		case 'beginTransaction':
			return 'START TRANSACTION';
		case 'commitTransaction':
			return 'COMMIT';
		case 'rollbackTransaction':
		case 'rollbackToSavepoint':
			return 'ROLLBACK';
		case 'deallocate':
			return 'DEALLOCATE PREPARE';
		case 'unlock':
			return `UNLOCK ${statement.target.toUpperCase()}`;
		case 'xa':
			return `XA ${statement.action.toUpperCase()}`;
		case 'setVariables':
			return 'SET';
		case 'doExpressions':
			return 'DO';
		case 'handlerOpen':
		case 'handlerRead':
		case 'handlerClose':
			return 'HANDLER';
		case 'loadData':
			return `LOAD ${statement.format.toUpperCase()}`;
		case 'cloneLocal':
		case 'cloneInstance':
			return 'CLONE';
		case 'show':
		case 'showCreate':
		case 'showLogEvents':
		case 'showEngine':
		case 'showDiagnostics':
		case 'showGrants':
		case 'showProfile':
			return 'SHOW';
		case 'explain':
		case 'explainConnection':
			return 'EXPLAIN';
		case 'changeReplication':
			return statement.target === 'filter' ? 'CHANGE REPLICATION FILTER' : 'CHANGE REPLICATION SOURCE';
		case 'groupReplication':
			return `${statement.action.toUpperCase()} GROUP_REPLICATION`;
		case 'resetReplication':
			return 'RESET';
		case 'flush':
		case 'flushTables':
			return 'FLUSH';
		case 'serverCommand':
			return statement.command.toUpperCase();
		case 'maintenance':
			return `${statement.operation.toUpperCase()} TABLE`;
		case 'install':
		case 'uninstall':
			return `${statement.kind.toUpperCase()} ${statement.objectType.toUpperCase()}`;
	}
	return wordsOfKind(statement.kind);
}

/** The effect of a MySQL statement. Every statement that the list of reads does not hold is a write. */
function effectOf(statement: AnyDialectStatement): DialectEffect {
	// The summary of MySQL reads only the trees that the MySQL builders made, which hold MySQL nodes only.
	const node = statement as Statement;
	if (node.kind === 'explain') {
		const writes: Write[] = node.into === null ? [] : [{ node: node.into, command: 'INTO' }];
		// A server with super_read_only refuses EXPLAIN of a change of rows, although EXPLAIN without ANALYZE runs nothing.
		if (!readKinds.has(node.statement.kind)) writes.push({ node: node.statement, command: commandOf(node.statement) });
		else writes.push(...partWrites(node.statement, !node.isAnalyze));
		return {
			writes: writes.sort((left, right) => left.node.start - right.node.start),
			returnsRows: node.into === null,
		};
	}
	if (readKinds.has(node.kind)) {
		const writes = partWrites(node);
		const isInto = writes.some((write) => write.node.kind.startsWith('into'));
		return { writes, returnsRows: !queryKinds.has(node.kind) || !isInto };
	}
	const returnsRows = rowKinds.has(node.kind) || (node.kind === 'xa' && node.action === 'recover');
	return { writes: [{ node, command: commandOf(node) }], returnsRows };
}

/** The words of the MySQL commands for a statement with an error, which has no AST, and the effect of each statement. */
export const summaryWords: SummaryWords = {
	objectWords: new Set([
		'TABLE',
		'TABLES',
		'VIEW',
		'INDEX',
		'DATABASE',
		'SCHEMA',
		'TRIGGER',
		'PROCEDURE',
		'FUNCTION',
		'EVENT',
		'USER',
		'ROLE',
		'TABLESPACE',
		'SERVER',
		'LIBRARY',
		'GROUP',
		'SYSTEM',
		'POLICY',
		'INSTANCE',
	]),
	modifiers: new Set([
		'TEMPORARY',
		'UNIQUE',
		'FULLTEXT',
		'SPATIAL',
		'OR',
		'REPLACE',
		'UNDO',
		'AGGREGATE',
		'EXTERNAL',
		'MATERIALIZED',
		'JSON',
		'RELATIONAL',
		'DUALITY',
	]),
	aliases: { VALUES: 'SELECT', TABLE: 'SELECT', WITH: 'SELECT', BEGIN: 'START TRANSACTION', DESC: 'DESCRIBE' },
	effectOf,
};

/** The nodes that write, by the same rules as the summary. A tree that the MySQL builders made holds MySQL nodes only. */
export function writesOf(statement: Statement): AstNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[];
export function writesOf(statement: AnyDialectStatement): AnyDialectNode[] {
	return effectOf(statement).writes.map(({ node }) => node);
}

/** The readings of the backslash and the double quote that a text without a known sql_mode can have. */
const alternativeModes = ['NO_BACKSLASH_ESCAPES', 'ANSI_QUOTES'];

/** The text of a statement: from the end of the statement before it to its terminator, with the comments around it. */
interface StatementText {
	readonly start: number;
	readonly end: number;
}

/**
 * The version comments of the text that servers of different versions read differently: a comment with a number above
 * 80000 is SQL for some MySQL 8 and 9 servers and a comment for others, and 8.0 reads only five of six digits. A comment
 * with a lower number, such as `/*!40101 ... *\/`, is SQL for every supported server.
 */
function versionCommentWrites(source: string, text: StatementText, options: MysqlOptions): StatementWrite[] {
	const writes: StatementWrite[] = [];
	const tokens = tokenize(source.slice(text.start, text.end), options).tokens;
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		const value = source.slice(text.start + token.start, text.start + token.end);
		const digits = /^\/\*!(\d*)/.exec(value)?.[1];
		if (token.kind !== 'block_comment' || digits === undefined) continue;
		if (digits.length < 5 || (digits.length === 5 && Number(digits) <= 80000)) continue;
		let end = token.end;
		if (!value.endsWith('*/')) {
			const close = tokens.slice(index + 1).find((item) =>
				item.kind === 'block_comment' && source.slice(text.start + item.start, text.start + item.end) === '*/'
			);
			end = close?.end ?? text.end - text.start;
		}
		writes.push({ command: 'VERSION COMMENT', isLock: false, start: text.start + token.start, end: text.start + end });
	}
	return writes;
}

/** True for a view that the text defines before the statement with a call that can write. */
export type ViewTest = (name: QualifiedName) => boolean;

/** True when the view calls a function that can write, also through another view that the test knows. */
export function viewCanWrite(query: AnyDialectNode, isWritingView: ViewTest): boolean {
	return shared.some(
		childFields,
		query,
		(node) =>
			(node.kind === 'functionCall' && canWrite(node as FunctionCall))
			|| (node.kind === 'relation' && isWritingView(node.name)),
	);
}

/** The writes of the text when the server reads it with another sql_mode. */
function otherModeWrites(source: string, statement: ParsedStatement, options: MysqlOptions): StatementWrite[] {
	const text = source.slice(statement.start, statement.end);
	if (!text.includes('\\') && !text.includes('"')) return [];
	const whole: StatementWrite = { command: 'SQL_MODE', isLock: false, start: statement.start, end: statement.end };
	const writes: StatementWrite[] = [];
	for (const sqlMode of alternativeModes) {
		const other = parse(text, { sqlMode, version: options.version });
		const contents = other.statements.filter((item) => item.cst.children.length > 0);
		// A server rejects a text whose first statement has an error. With multi-statements, it runs the statements of
		// the text up to the first statement with an error, so another split is a write.
		if (contents.length === 0 || contents[0].errors.length > 0) continue;
		if (contents.length !== 1) {
			writes.push(whole);
			continue;
		}
		let ast: Statement;
		try {
			ast = buildAst(text, contents[0], { sqlMode, version: options.version });
		} catch {
			writes.push(whole);
			continue;
		}
		for (const write of summarize(summaryWords, text, contents[0], ast).writes ?? [whole]) {
			writes.push({ ...write, start: write.start + statement.start, end: write.end + statement.start });
		}
	}
	return writes;
}

/**
 * The summary of a MySQL statement. `ast` is absent for a statement with an error, which has the writes undefined. What the
 * text cannot decide counts as a write: without the version option, a version comment that the supported servers read
 * differently, also one that the parse skips, because a later server reads it as SQL; without the sql_mode option, the writes of the text with NO_BACKSLASH_ESCAPES and with
 * ANSI_QUOTES, which can move the end of a string, and another split into statements. A reading whose first statement has
 * a parse error adds nothing, because the server then rejects the text. A query of a view for which `isWritingView` is
 * true writes, because the view calls a function that can write.
 */
export function summarizeMysql(
	source: string,
	statement: ParsedStatement,
	text: StatementText,
	ast: Statement | undefined,
	options: MysqlOptions,
	isWritingView: ViewTest,
): StatementSummary {
	const summary = summarize(summaryWords, source, statement, ast);
	if (ast === undefined && statement.cst.children.length === 0 && options.version === undefined) {
		// An empty statement of comments only holds a version comment that a later server reads, which the splitter keeps.
		const writes = versionCommentWrites(source, text, options);
		if (writes.length > 0) return { command: 'VERSION COMMENT', writes, returnsRows: false };
	}
	if (ast === undefined || summary.writes === undefined) return summary;
	const views: StatementWrite[] = [];
	if (readKinds.has(ast.kind) || ast.kind === 'explain') {
		for (const relation of shared.findAll(childFields, ast, 'relation')) {
			if (isWritingView(relation.name)) {
				views.push({ command: 'FUNCTION', isLock: false, start: relation.start, end: relation.end });
			}
		}
	}
	const extra = [
		...views,
		...(options.version === undefined ? versionCommentWrites(source, text, options) : []),
		...(options.sqlMode === undefined ? otherModeWrites(source, statement, options) : []),
	];
	const writes = [...summary.writes, ...extra].sort((left, right) => left.start - right.start);
	return { command: commandOf(ast), writes, returnsRows: summary.returnsRows };
}
