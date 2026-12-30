// Compares the query entry point with the full Postgres parser on the statements of the conformance corpus.
//
// node tests/postgres/conformance/query-subset.ts
//
// For a statement whose kind is in the subset, both must accept or give the same first error, and both ASTs must be equal.
// The full parser gives the kind: the child of `stmt` in its CST, also in a repaired CST.
// For a statement of another kind, the query entry point must give a syntax error.

import { buildAst } from '../../../dialects/postgres/src/ast/index.ts';
import { parse as parsePostgres } from '../../../dialects/postgres/src/dialect.ts';
import { parse } from '../../../dialects/postgres/src/query/index.ts';
import type { CstNode, ParsedStatement, ParseError } from '../../../shared/parser/types.ts';
import { type CorpusEntry, corpusPath, readJson } from './report.ts';

export const subsetKinds: ReadonlySet<string> = new Set(['SelectStmt', 'ViewStmt', 'CreateMatViewStmt']);

/** The statement kind in the CST of the full parser, `empty` for an empty statement, or undefined for an error root. */
export function statementKind(statement: ParsedStatement): string | undefined {
	if (statement.cst.kind === 'error') return undefined;
	const topLevel = (statement.cst.children[0] as CstNode).children[0] as CstNode;
	const first = topLevel.children[0] as CstNode;
	if (first.kind !== 'stmt') return first.kind;
	return first.children.length === 0 ? 'empty' : (first.children[0] as CstNode).kind;
}

export interface SubsetComparison {
	/** Statements of a subset kind. */
	inSubset: number;
	/** Statements of a subset kind that both parsers accept with equal ASTs. */
	acceptedWithEqualAst: number;
	/** Statements of a subset kind that both parsers reject with the same first error. */
	rejectedWithSameError: number;
	/** Statements of another kind. */
	outside: number;
	/** Statements of another kind that the query entry point rejects with a syntax error at the first token. */
	rejectedAtFirstToken: number;
	/** Statements of another kind that the query entry point rejects at a later token, by the first keyword of the statement. */
	rejectedLater: Map<string, number>;
	/** Statements of another kind whose first error is a lexical error that the full parser gives too. */
	rejectedWithLexicalError: number;
	/** Statements that the full parser cannot read into any statement kind. The query entry point must reject them. */
	unknownKind: number;
	/** Empty statements. */
	empty: number;
	readonly differences: string[];
}

function errorText(error: ParseError | undefined): string {
	if (error === undefined) return 'accepted';
	return JSON.stringify({
		kind: error.kind,
		message: error.message,
		code: error.code,
		start: error.start,
		end: error.end,
		detail: error.detail,
		hint: error.hint,
	});
}

/** The text of each statement with its terminator, because the query entry point parses one statement at a time. */
function statementTexts(sql: string): string[] {
	const { statements } = parsePostgres(sql);
	return statements.length < 2
		? [sql]
		: statements.map((statement) => sql.slice(statement.start, statement.terminator?.end ?? statement.end));
}

/** Compares the two parsers on each statement of the SQL texts. The statements are parsed one by one. */
export function compareQuerySubset(texts: readonly string[]): SubsetComparison {
	const comparison: SubsetComparison = {
		inSubset: 0,
		acceptedWithEqualAst: 0,
		rejectedWithSameError: 0,
		outside: 0,
		rejectedAtFirstToken: 0,
		rejectedLater: new Map(),
		rejectedWithLexicalError: 0,
		unknownKind: 0,
		empty: 0,
		differences: [],
	};
	const addDifference = (sql: string, text: string): void => {
		if (comparison.differences.length < 50) comparison.differences.push(`${JSON.stringify(sql)}: ${text}`);
	};
	for (const sql of texts.flatMap(statementTexts)) {
		const full = parsePostgres(sql);
		const parsed = parse(sql);
		for (const fullStatement of full.statements) {
			const kind = statementKind(fullStatement);
			const fullError = fullStatement.errors[0];
			const error = parsed.errors[0];
			if (kind === 'empty') {
				comparison.empty++;
				if (errorText(error) !== errorText(fullError)) {
					addDifference(sql, `empty statement: ${errorText(error)} against ${errorText(fullError)}`);
				}
			} else if (kind !== undefined && subsetKinds.has(kind)) {
				comparison.inSubset++;
				if (errorText(error) !== errorText(fullError)) {
					addDifference(sql, `${errorText(error)} against ${errorText(fullError)}`);
				} else if (error !== undefined) {
					comparison.rejectedWithSameError++;
				} else if (JSON.stringify(parsed.ast) !== JSON.stringify(buildAst(sql, fullStatement))) {
					addDifference(sql, 'the ASTs differ');
				} else {
					comparison.acceptedWithEqualAst++;
				}
			} else {
				if (kind === undefined) comparison.unknownKind++;
				else comparison.outside++;
				if (error === undefined) {
					addDifference(sql, `the query entry point accepts a statement of the kind ${kind ?? 'unknown'}`);
				} else if (kind === undefined) {
					// The full parser has no tree for the statement, so its kind and the first token of the subset error are open.
				} else if (error.kind === 'lexical' && errorText(error) === errorText(fullError)) {
					comparison.rejectedWithLexicalError++;
				} else if (error.kind !== 'syntax' || !error.message.startsWith('syntax error at ')) {
					addDifference(sql, `the statement of the kind ${kind} gets ${errorText(error)}`);
				} else if (error.start === fullStatement.start) {
					comparison.rejectedAtFirstToken++;
				} else {
					const keyword = sql.slice(fullStatement.start).match(/^\w+/)?.[0].toUpperCase() ?? sql[fullStatement.start];
					comparison.rejectedLater.set(keyword, (comparison.rejectedLater.get(keyword) ?? 0) + 1);
				}
			}
		}
	}
	return comparison;
}

export function formatSubsetComparison(comparison: SubsetComparison): string {
	const later = [...comparison.rejectedLater].sort((left, right) => right[1] - left[1]);
	return [
		`subset kinds: ${comparison.inSubset} statements, ${comparison.acceptedWithEqualAst} accepted with equal ASTs, ${comparison.rejectedWithSameError} rejected with the same error`,
		`other kinds: ${comparison.outside} statements, ${comparison.rejectedAtFirstToken} rejected at the first token, `
		+ `${comparison.rejectedWithLexicalError} with the same lexical error, ${
			later.reduce((total, [, count]) => total + count, 0)
		} at a later token`,
		`  later token, by first word: ${later.map(([keyword, count]) => `${keyword} ${count}`).join(', ')}`,
		`unknown kind: ${comparison.unknownKind}, empty: ${comparison.empty}`,
		`differences: ${comparison.differences.length}`,
		...comparison.differences.map((difference) => `  ${difference}`),
	].join('\n');
}

if (import.meta.main) {
	const entries = readJson<CorpusEntry[]>(corpusPath);
	console.log(formatSubsetComparison(compareQuerySubset(entries.map((entry) => entry.sql))));
}
