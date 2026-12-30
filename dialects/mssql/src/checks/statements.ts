// The checks of the server for the names of hints, SET options and index options, ORDER BY in a view or a subquery, and
// OUTPUT after a constant. The names of the hints and of the SET options are the ones of tests/mssql/conformance/catalog.json:
// the pages of the docs and the enums of ScriptDOM. The index options are the names of IndexOptionHelper.cs of ScriptDOM at
// 3ea69b6. tests/mssql/parse.test.ts parses each name of catalog.json.
import { firstToken } from '../../../../shared/ast/cst.ts';
import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { checkOptions } from './options.ts';

/** The table hints: the hints of the docs and of ScriptDOM, and the options of a bulk load that INSERT takes as hints. */
export const tableHints: ReadonlySet<string> = new Set([
	'FORCESCAN',
	'FORCESEEK',
	'FORCE_ANN_ONLY',
	'HOLDLOCK',
	'INDEX',
	'NOEXPAND',
	'NOLOCK',
	'NOWAIT',
	'PAGLOCK',
	'READCOMMITTED',
	'READCOMMITTEDLOCK',
	'READPAST',
	'READUNCOMMITTED',
	'REPEATABLEREAD',
	'ROWLOCK',
	'SERIALIZABLE',
	'SNAPSHOT',
	'SPATIAL_WINDOW_MAX_CELLS',
	'TABLOCK',
	'TABLOCKX',
	'UPDLOCK',
	'XLOCK',
	'FASTFIRSTROW',
	'KEEPIDENTITY',
	'KEEPDEFAULTS',
	'IGNORE_CONSTRAINTS',
	'IGNORE_TRIGGERS',
]);

/** The first words of the query hints of OPTION: the hints of the docs and of ScriptDOM. */
export const queryHintWords: ReadonlySet<string> = new Set([
	'CONCAT',
	'DISABLE',
	'DISABLE_OPTIMIZED_PLAN_FORCING',
	'EXPAND',
	'FAST',
	'FOR',
	'FORCE',
	'HASH',
	'IGNORE_NONCLUSTERED_COLUMNSTORE_INDEX',
	'KEEP',
	'KEEPFIXED',
	'LOOP',
	'MAXDOP',
	'MAXRECURSION',
	'MAX_GRANT_PERCENT',
	'MERGE',
	'MIN_GRANT_PERCENT',
	'NO_PERFORMANCE_SPOOL',
	'OPTIMIZE',
	'ORDER',
	'PARAMETERIZATION',
	'QUERYTRACEON',
	'RECOMPILE',
	'ROBUST',
	'TABLE',
	'USE',
	'LABEL',
	'KEEPUNION',
	'ALTERCOLUMN',
	'SHRINKDB',
	'BYPASS',
	'CHECKCONSTRAINTS',
	'USEPLAN',
	'CARDINALITY_TUNER_LIMIT',
]);

/** The SET options that take ON or OFF: the SET statements of the docs and the SET options of ScriptDOM. */
export const onOffSetOptions: ReadonlySet<string> = new Set([
	'ANSI_DEFAULTS',
	'ANSI_NULLS',
	'ANSI_NULL_DFLT_OFF',
	'ANSI_NULL_DFLT_ON',
	'ANSI_PADDING',
	'ANSI_WARNINGS',
	'ARITHABORT',
	'ARITHIGNORE',
	'CONCAT_NULL_YIELDS_NULL',
	'CURSOR_CLOSE_ON_COMMIT',
	'FMTONLY',
	'FORCEPLAN',
	'IMPLICIT_TRANSACTIONS',
	'NOCOUNT',
	'NOEXEC',
	'NUMERIC_ROUNDABORT',
	'PARSEONLY',
	'QUOTED_IDENTIFIER',
	'REMOTE_PROC_TRANSACTIONS',
	'RESULT_SET_CACHING',
	'SHOWPLAN_ALL',
	'SHOWPLAN_TEXT',
	'SHOWPLAN_XML',
	'XACT_ABORT',
	'DISABLE_DEF_CNST_CHK',
	'NO_BROWSETABLE',
	'FIPS_FLAGGER',
]);

/** The options of an index and of a key constraint in `WITH (...)`: the names of IndexOptionHelper.cs of ScriptDOM. */
export const indexOptions: ReadonlySet<string> = new Set([
	'ALLOW_PAGE_LOCKS',
	'ALLOW_ROW_LOCKS',
	'BUCKET_COUNT',
	'COMPRESSION_DELAY',
	'COMPRESS_ALL_ROW_GROUPS',
	'DATA_COMPRESSION',
	'DROP_EXISTING',
	'FILESTREAM_ON',
	'FILLFACTOR',
	'IGNORE_DUP_KEY',
	'LOB_COMPACTION',
	'MAXDOP',
	'MAX_DURATION',
	'METRIC',
	'ONLINE',
	'OPTIMIZE_FOR_ARRAY_SEARCH',
	'OPTIMIZE_FOR_SEQUENTIAL_KEY',
	'ORDER',
	'PAD_INDEX',
	'RESUMABLE',
	'SORT_IN_TEMPDB',
	'STATISTICS_INCREMENTAL',
	'STATISTICS_NORECOMPUTE',
	'TYPE',
	'WAIT_AT_LOW_PRIORITY',
	'XML_COMPRESSION',
]);

/** The kinds of index whose options are other ones, such as the grids of a spatial index. */
const otherIndexKinds: ReadonlySet<string> = new Set(['SPATIAL', 'FULLTEXT', 'XML', 'SELECTIVE', 'JSON', 'VECTOR']);

function text(source: string, element: CstElement): string {
	return source.slice(element.start, element.end);
}

function nodeChildren(node: CstNode): CstNode[] {
	return node.children.filter((child): child is CstNode => child.type === 'node');
}

function syntaxErrorAt(source: string, token: CstToken, code = '102'): CheckError {
	return {
		kind: 'syntax',
		message: `Incorrect syntax near '${text(source, token)}'.`,
		code,
		start: token.start,
		end: token.end,
	};
}

/** A table hint names a known hint. */
const checkTableHint: GrammarCheck = (node, source) => {
	const first = firstToken(node);
	if (first === undefined || first.kind === 'HOLDLOCK' || first.kind === 'INDEX') return undefined;
	if (tableHints.has(text(source, first).toUpperCase())) return undefined;
	return {
		kind: 'check',
		message: `'${text(source, first)}' is not a recognized table hints option.`,
		code: '321',
		start: first.start,
		end: first.end,
	};
};

/** Each hint of OPTION starts with the word of a known hint. */
const checkOptionClause: GrammarCheck = (node, source) => {
	const list = nodeChildren(node).find((child) => child.kind === 'option_list');
	if (list === undefined) return undefined;
	for (const item of nodeChildren(list)) {
		const first = firstToken(item);
		if (first !== undefined && !queryHintWords.has(text(source, first).toUpperCase())) {
			return syntaxErrorAt(source, first);
		}
	}
	return undefined;
};

/** `SET a, b ON` names known options. */
const checkSetStatement: GrammarCheck = (node, source) => {
	const names = node.children[1];
	const last = node.children[node.children.length - 1];
	if (
		names?.type !== 'node' || names.kind !== 'name_list' || last.type !== 'token'
		|| (last.kind !== 'ON' && last.kind !== 'OFF')
	) return undefined;
	for (const name of nodeChildren(names)) {
		const token = firstToken(name);
		if (token !== undefined && !onOffSetOptions.has(text(source, token).toUpperCase())) {
			return syntaxErrorAt(source, token);
		}
	}
	return undefined;
};

/** True when the query has TOP, OFFSET or FOR XML, with which ORDER BY is valid in a view or a subquery. */
function allowsOrderBy(body: CstNode): boolean {
	const visit = (node: CstNode): boolean => {
		for (const child of nodeChildren(node)) {
			if (child.kind === 'select_with_parens') continue;
			if (
				(child.kind === 'simple_select_optional_top_clause' || child.kind === 'offset_clause'
					|| child.kind === 'for_clause') && child.children.length > 0
			) return true;
			if (visit(child)) return true;
		}
		return false;
	};
	return visit(body);
}

/**
 * ORDER BY is invalid in a view, an inline function, a derived table, a subquery and a CTE, unless the query has TOP,
 * OFFSET or FOR XML (error 1033 of the server).
 */
function checkOrderBy(body: CstNode | undefined): CheckError | undefined {
	if (body === undefined) return undefined;
	const sort = nodeChildren(body).find((child) => child.kind === 'select_body_optional_sort_clause');
	if (sort === undefined || sort.children.length === 0 || allowsOrderBy(body)) return undefined;
	return {
		kind: 'check',
		message:
			'The ORDER BY clause is invalid in views, inline functions, derived tables, subqueries, and common table expressions, unless TOP, OFFSET or FOR XML is also specified.',
		code: '1033',
		start: body.start,
		end: body.end,
	};
}

/** The body of the query of a select statement, or undefined. */
function queryBody(node: CstNode | undefined): CstNode | undefined {
	if (node === undefined) return undefined;
	if (node.kind === 'select_body') return node;
	return nodeChildren(node).find((child) => child.kind === 'select_body');
}

/** OUTPUT after a value of a parameter needs a variable (error 179). */
const checkExecuteValue: GrammarCheck = (node) => {
	const mode = node.children[1];
	const value = node.children[0];
	if (mode?.type !== 'node' || mode.children.length === 0 || value.type !== 'node') return undefined;
	const token = firstToken(value);
	if (token === undefined || token.kind === 'VARIABLE') return undefined;
	const output = firstToken(mode)!;
	return {
		kind: 'check',
		message: 'Cannot use the OUTPUT option when passing a constant to a stored procedure.',
		code: '179',
		start: output.start,
		end: output.end,
	};
};

/** The first error of the `WITH (...)` clauses of an index or a constraint below the node: an unknown option, or an option of the table that does not match. */
function unknownIndexOption(node: CstNode, source: string, table: string): CheckError | undefined {
	for (const child of nodeChildren(node)) {
		if (
			child.kind === 'index_clause' && child.children[0]?.type === 'token' && child.children[0].kind === 'WITH'
			&& child.children[2]?.type === 'node'
		) {
			for (const item of nodeChildren(child.children[2])) {
				const first = firstToken(item);
				if (first !== undefined && !indexOptions.has(text(source, first).toUpperCase())) {
					return {
						kind: 'check',
						message: `'${text(source, first)}' is not a recognized CREATE INDEX option.`,
						code: '155',
						start: first.start,
						end: first.end,
					};
				}
			}
			const error = checkOptions(table, child.children[2], source);
			if (error !== undefined) return error;
			continue;
		}
		if (child.kind === 'option_list' || child.kind === 'condition') continue;
		const error = unknownIndexOption(child, source, table);
		if (error !== undefined) return error;
	}
	return undefined;
}

/** The options of CREATE INDEX are the ones of IndexOptionHelper, apart from the kinds of index with options of their own. */
const checkCreateIndex: GrammarCheck = (node, source) => {
	const kinds = nodeChildren(node).find((child) => child.kind === 'create_index_optional_index_kind_list');
	const words = kinds === undefined ? [] : collectTokens(kinds).map((token) => text(source, token).toUpperCase());
	if (words.some((word) => otherIndexKinds.has(word))) return undefined;
	return unknownIndexOption(node, source, 'indexOption');
};

function collectTokens(element: CstElement): CstToken[] {
	return element.type === 'token' ? [element] : element.children.flatMap(collectTokens);
}

/** The first query in brackets below the node. */
function subqueryOf(node: CstNode): CstNode | undefined {
	for (const child of nodeChildren(node)) {
		if (child.kind === 'select_with_parens') return child;
		const found = subqueryOf(child);
		if (found !== undefined) return found;
	}
	return undefined;
}

/** CHECK and DEFAULT of a constraint take no subquery (error 1046), and an index of a key takes known options. */
const checkConstraint: GrammarCheck = (node, source) => {
	const first = firstToken(node);
	const keyword = first?.kind === 'CONSTRAINT' ? nodeChildren(node).flatMap(collectTokens)[0] : first;
	const words = collectTokens(node).map((token) => token.kind);
	const subquery = words.includes('CHECK') || words.includes('DEFAULT') ? subqueryOf(node) : undefined;
	if (keyword !== undefined && subquery !== undefined) {
		const select = collectTokens(subquery)[1];
		return {
			kind: 'check',
			message: 'Subqueries are not allowed in this context. Only scalar expressions are allowed.',
			code: '1046',
			start: select.start,
			end: select.end,
		};
	}
	return unknownIndexOption(node, source, 'constraintIndexOption');
};

export const statementChecks: Record<string, GrammarCheck> = {
	create_index: checkCreateIndex,
	column_constraint: checkConstraint,
	table_constraint: checkConstraint,
	table_hint: checkTableHint,
	option_clause: checkOptionClause,
	set_statement: checkSetStatement,
	execute_value: checkExecuteValue,
	select_with_parens: (node) => checkOrderBy(queryBody(node)),
	common_table_expr: (node) =>
		checkOrderBy(queryBody(nodeChildren(node).find((child) => child.kind === 'select_with_parens'))),
	create_view: (node) => checkOrderBy(queryBody(nodeChildren(node).find((child) => child.kind === 'select_statement'))),
};
