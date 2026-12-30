import { readProductionTexts } from '../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../shared/ast/errors.ts';
import { ParseRunner } from '../../../../shared/parser/dialect-parser.ts';
import type { CstNode, ParseError } from '../../../../shared/parser/types.ts';
import { buildSelectStatement } from '../ast/build/queries.ts';
import { buildCreateMaterializedView, buildCreateView } from '../ast/build/views.ts';
import { createAstBuilder } from '../ast/builder.ts';
import { nodeAt } from '../ast/cst.ts';
import type { SelectStatement } from '../ast/types/queries.ts';
import type { CreateMaterializedView, CreateView } from '../ast/types/tables.ts';
import type { AstDefinition } from './definition.ts';
import { queryDialect } from './dialect.ts';

export interface ParsedAst<Result> {
	/** The AST, or null if the text has an error. It is also null for a text without SQL where the definition or `parse` accepts one, for example an empty text for `ast.with`. */
	readonly ast: Result | null;
	/** The root node. Its kind is `error` if the text has a syntax error. */
	readonly cst: CstNode;
	/** The first error as Postgres reports it, or no error. For `parse`, a second statement is an error too. For a definition of one node kind, a node of another kind is an error too. */
	readonly errors: readonly ParseError[];
}

/** A statement that `parse` accepts: a query, a CREATE VIEW or a CREATE MATERIALIZED VIEW. */
export type QueryStatement = SelectStatement | CreateView | CreateMaterializedView;

const runner = new ParseRunner(queryDialect);
const productionTexts = readProductionTexts(queryDialect.tables);
const statementBuilder = createAstBuilder(queryDialect.tables, {
	SelectStmt: buildSelectStatement,
	ViewStmt: buildCreateView,
	CreateMatViewStmt: buildCreateMaterializedView,
});

/**
 * Parses a text that holds what the definition describes and nothing else, for example a column default.
 *
 * @example
 * parseAst("lower(email) <> 'x'", ast.expression).ast?.kind; // 'binaryExpression'
 */
export function parseAst<Result>(source: string, definition: AstDefinition<Result>): ParsedAst<Result> {
	const { cst, errors } = runner.parseWhole(source, definition.mode);
	if (errors.length > 0) return { cst, ast: null, errors };
	const node = nodeAt(cst, 1);
	let result: Result;
	try {
		result = definition.build({ source, productionTexts, builders: {} }, node);
	} catch (error) {
		// A text that the grammar accepts and the server rejects, such as a repeated DEFAULT, is an error of the text.
		if (!(error instanceof AstBuildError)) throw error;
		return {
			cst,
			ast: null,
			errors: [{ kind: 'check', message: error.message, start: node.start, end: node.end, statement: 0 }],
		};
	}
	const { kind } = definition;
	if (kind === undefined) return { cst, ast: result, errors };
	const nodes = (Array.isArray(result) ? result : [result]) as ({ readonly kind: string } | null)[];
	const other = nodes.find((item) => item?.kind !== kind);
	if (other === undefined) return { cst, ast: result, errors };
	return {
		cst,
		ast: null,
		errors: [{
			kind: 'check',
			message: `expected ${kind} but found ${other?.kind ?? 'no node'}`,
			start: node.start,
			end: node.end,
			statement: 0,
		}],
	};
}

/**
 * Builds the result of a definition from a CST node that the caller has, for example a node inside the CST of a larger text.
 * The node must be a node of the rule where the definition starts, and it must come from a parse of this entry point.
 * `source` is the text of that parse.
 */
export function buildAst<Result>(definition: AstDefinition<Result>, node: CstNode, source: string): Result {
	return definition.build({ source, productionTexts, builders: {} }, node);
}

/**
 * Parses a text that holds one query or one view definition, for example the definition of a view. A semicolon can
 * follow it. A statement of another kind is a syntax error, and a second statement is an error too. A text without a
 * statement has no error, and its `ast` is null.
 *
 * @example
 * parse('select id from users').ast?.kind; // 'select'
 */
export function parse(source: string): ParsedAst<QueryStatement> {
	const result = runner.parse(source);
	const statements = result.statements.filter((statement) =>
		statement.start !== statement.end || statement.errors.length > 0
	);
	if (statements.length === 1) {
		const [{ cst, errors }] = statements;
		// The statement builder has only the builders of the three statement kinds.
		return {
			cst,
			ast: errors.length > 0 ? null : (statementBuilder.build(source, statements[0]) as QueryStatement),
			errors,
		};
	}
	const { cst } = runner.parseWhole(source);
	if (statements.length === 0) return { cst, ast: null, errors: [] };
	const [, { start, end, index }] = statements;
	return {
		cst,
		ast: null,
		errors: [
			result.errors[0]
				?? { kind: 'check', message: 'the text has more than one statement', start, end, statement: index },
		],
	};
}
