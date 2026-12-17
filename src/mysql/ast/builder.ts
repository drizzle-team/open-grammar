import type { Tables } from '../../core/tables.ts';
import type { CstElement, CstNode, ParsedStatement } from '../../core/types.ts';
import type { AstBuilder } from '../../shared/ast/builder.ts';
import { assertBuildable, buildStatementWith, findChild, productionOf, readProductionTexts } from '../../shared/ast/cst.ts';
import { AstBuildError, AstNotImplementedError } from '../../shared/ast/errors.ts';
import { lexicalModeOf, type LexicalMode } from '../lexer.ts';
import { defaultVersion } from '../dialect.ts';
import type { BuildContext, BuildersByKind } from './cst.ts';
import type { Statement } from './types/statement.ts';

const defaultMode = lexicalModeOf('', defaultVersion);

/** The number of each `?` in the order of the text, from 1. */
function numberParameters(root: CstNode): Map<number, number> {
	const parameters = new Map<number, number>();
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') {
			for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
		} else if (element.kind === 'PARAM_MARKER') {
			parameters.set(element.start, parameters.size + 1);
		}
	}
	return parameters;
}

/**
 * The AST build for the CSTs of MySQL tables. A statement kind is the rule name of the child of `statement`, such as
 * `select_statement`, or the production of `statement` for a statement without a rule of its own.
 */
export function createAstBuilder(tables: Tables, builders: BuildersByKind): AstBuilder<Statement> & { buildWith(source: string, statement: ParsedStatement, mode: LexicalMode): Statement } {
	const productionTexts = readProductionTexts(tables);
	const buildWith = (source: string, statement: ParsedStatement, mode: LexicalMode): Statement => {
		assertBuildable(statement);
		const root = statement.cst;
		const node = findChild(root, 'statement');
		if (node === null) throw new AstBuildError('The statement is empty, so it has no AST.');
		const child = node.children[0];
		const ctx: BuildContext = { source, productionTexts, builders, mode, parameters: numberParameters(root) };
		// A statement that a file adds to `statement` without a rule of its own is keyed by its production.
		if (child.type !== 'node') throw new AstNotImplementedError(productionOf(ctx, node));
		return buildStatementWith<BuildContext, Statement>(ctx, child.kind, child);
	};
	return {
		buildWith,
		build: (source, statement) => buildWith(source, statement, defaultMode),
		hasBuilder(kind) {
			return Object.hasOwn(builders, kind);
		},
	};
}
