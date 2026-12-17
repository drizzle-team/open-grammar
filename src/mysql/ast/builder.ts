import type { Tables } from '../../core/tables.ts';
import type { CstElement, CstNode, ParsedStatement } from '../../core/types.ts';
import type { AstBuilder } from '../../shared/ast/builder.ts';
import { assertBuildable, buildStatementWith, findChild, readProductionTexts } from '../../shared/ast/cst.ts';
import { AstBuildError } from '../../shared/ast/errors.ts';
import { lexicalModeOf, type LexicalMode } from '../lexer.ts';
import { defaultVersion } from '../dialect.ts';
import { createNodeOf, type BuildContext, type BuildersByKind } from './cst.ts';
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
 * Builds a `statement` node, at the top level or in a program body. A statement that a file adds to `statement` without
 * a rule of its own has the builder of the kind `statement`.
 */
export function buildStatementNode(ctx: BuildContext, node: CstNode): Statement {
	const child = node.children[0];
	if (child.type === 'node') return buildStatementWith<BuildContext, Statement>(ctx, child.kind, child);
	return buildStatementWith<BuildContext, Statement>(ctx, 'statement', node);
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
		const ctx: BuildContext = { source, productionTexts, builders, mode, parameters: numberParameters(root), localNames: new Set(), isTriggerBody: false };
		const node = findChild(root, 'statement');
		if (node !== null) return buildStatementNode(ctx, node);
		// BEGIN [WORK] starts a transaction only at the top level, so it is a production of the start rule.
		if (root.children.some((child) => child.type === 'token' && child.kind === 'BEGIN')) return createNodeOf(root, { kind: 'beginTransaction', hasConsistentSnapshot: false, accessMode: null });
		throw new AstBuildError('The statement is empty, so it has no AST.');
	};
	return {
		buildWith,
		build: (source, statement) => buildWith(source, statement, defaultMode),
		hasBuilder(kind) {
			return Object.hasOwn(builders, kind);
		},
	};
}
