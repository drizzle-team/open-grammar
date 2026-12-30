import type { Statement } from '../ast/dialects.ts';
import type { CompletionDialect } from '../completion/index.ts';
import type { HighlightRules } from '../highlight.ts';
import type { KnowledgeDialect } from '../knowledge/index.ts';
import type { ParsedStatement } from '../parser/types.ts';
import type { NameDialect, ProblemRules } from '../problems/name-problems.ts';
import type { SummaryWords } from '../summary.ts';

/**
 * A dialect with all that the document, the completion, the highlighting and the name problems need beyond the parse.
 * `S` is the statement type of the dialect, which its AST builder gives. The completion, the knowledge and the name
 * problems each declare the part that they read.
 */
export interface DocumentDialect<S extends Statement = Statement>
	extends CompletionDialect, KnowledgeDialect, NameDialect
{
	/** The AST of a statement without errors. Throws for a statement kind without an AST builder. */
	buildAst(source: string, statement: ParsedStatement): S;
	readonly highlight: HighlightRules;
	readonly summary: SummaryWords;
	readonly problems: ProblemRules;
}
