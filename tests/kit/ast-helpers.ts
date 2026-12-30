import assert from 'node:assert/strict';

/** The AST as plain data without the offsets, for `deepStrictEqual`. */
export function data(value: unknown): unknown {
	return JSON.parse(
		JSON.stringify(value, (key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item)),
	);
}

/** The part of a document that the helpers read. */
interface AstDocument<Statement> {
	readonly statements: readonly unknown[];
	readonly errors: readonly unknown[];
	ast(index: number): Statement;
}

/**
 * The helpers of the AST tests of a dialect, for a function that gives the document of a text. `ast` fails unless the
 * text has one statement without errors.
 */
export function astHelpers<Statement, Expression, Options = undefined>(
	createDocument: (sql: string, options?: Options) => AstDocument<Statement>,
) {
	/** The AST of a source with one statement. */
	function ast(sql: string, options?: Options): Statement {
		const document = createDocument(sql, options);
		assert.equal(document.statements.length, 1, `Expected one statement in ${sql}`);
		assert.deepEqual(document.errors, [], sql);
		return document.ast(0);
	}
	/** The AST of a statement as plain data without offsets. */
	function statementData(sql: string, options?: Options): unknown {
		return data(ast(sql, options));
	}
	/** The expression of `SELECT <text>`. */
	function expression(text: string, options?: Options): Expression {
		const select = ast(`SELECT ${text}`, options) as Statement & {
			readonly targets: readonly { readonly expression: Expression }[];
		};
		return select.targets[0].expression;
	}
	/** The expression of `SELECT <text>` as plain data without offsets. */
	function expressionData(text: string, options?: Options): unknown {
		return data(expression(text, options));
	}
	/** Checks that each source gives the same AST data as the first. */
	function assertSameAst(sources: string[], build: (sql: string) => unknown = (sql) => statementData(sql)): void {
		const expected = build(sources[0]);
		for (const source of sources.slice(1)) {
			assert.deepStrictEqual(build(source), expected, `${source} differs from ${sources[0]}`);
		}
	}
	return { ast, data, statementData, expression, expressionData, assertSameAst };
}
