import type { Dialect } from '../../../shared/parser/dialect.ts';
import type { LexToken, ParsedStatement } from '../../../shared/parser/types.ts';
import type { DocumentDialect } from '../../../shared/dialect.ts';
import type { SummaryWords } from '../../../shared/summary.ts';
import type { Statement } from '../../../shared/ast/dialects.ts';
import { completionRules } from './completion/marks.ts';
import { readStatementNames, scopeAt } from './completion/scope.ts';
import { highlightRulesOf } from './highlight.ts';
import { dequote } from './lexer.ts';
import { nameDialectOf } from './name-rules.ts';

/** The value of a name or a string token, without quotes. A keyword keeps its spelling. */
function tokenValue(source: string, token: LexToken): string {
	return dequote(source.slice(token.start, token.end));
}

/**
 * The document dialect of a dialect that uses the lexer, the CST and the AST of SQLite, such as SQLite itself or a dialect
 * with a grammar change on it. `keywords` maps each keyword in lower case to its token, as `keywordTokens` does.
 * This file loads no tables, so a dialect with its own tables loads none of SQLite.
 */
export function documentDialectOf<S extends Statement>(dialect: Dialect, keywords: ReadonlyMap<string, string>, buildAst: (source: string, statement: ParsedStatement) => S, summary: SummaryWords): DocumentDialect<S> {
	const recovery = dialect.recovery;
	if (recovery === undefined) throw new TypeError('The dialect has no recovery costs, so a document cannot use it.');
	return {
		...dialect,
		...nameDialectOf(dialect.tables, keywords),
		recovery,
		keywords: [...keywords].map(([name, token]) => ({ name, token })),
		tokenValue,
		buildAst,
		scopeAt,
		readStatementNames,
		completion: completionRules,
		highlight: highlightRulesOf(dialect.tables),
		summary,
	};
}
