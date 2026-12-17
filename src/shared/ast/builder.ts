import type { ParsedStatement } from '../../core/types.ts';

/** The AST build of a dialect with the statement type `S`, for the CSTs of one set of tables. */
export interface AstBuilder<S> {
	/**
	 * Builds the AST of one statement of a parse result.
	 * Throws `AstBuildError` if the statement has errors, a repair or no content,
	 * and `AstNotImplementedError` if no builder covers its statement kind.
	 */
	build(source: string, statement: ParsedStatement): S;
	/** True if a builder covers the statement kind. */
	hasBuilder(kind: string): boolean;
}
