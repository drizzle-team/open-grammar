/** Thrown when an AST is asked for a statement that has parse errors, a repair, or no content. */
export class AstBuildError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'AstBuildError';
	}
}

/** Thrown when an AST is asked for a statement kind that no builder covers yet. */
export class AstNotImplementedError extends Error {
	/** The CST kind of the statement, for example `CreateStmt`. */
	readonly cstKind: string;

	constructor(cstKind: string) {
		super(`The AST does not cover the statement kind ${cstKind} yet.`);
		this.name = 'AstNotImplementedError';
		this.cstKind = cstKind;
	}
}
