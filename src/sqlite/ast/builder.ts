import type { Tables } from '../../core/tables.ts';
import type { CstElement, CstNode, ParsedStatement } from '../../core/types.ts';
import type { AstBuilder } from '../../shared/ast/builder.ts';
import { assertBuildable, buildStatementWith, childOf, findChild, productionOf, readProductionTexts } from '../../shared/ast/cst.ts';
import { AstBuildError } from '../../shared/ast/errors.ts';
import type { BuildContext, BuildersByKind, ParameterNumber } from './cst.ts';
import type { Statement } from './types/statement.ts';

/** The statement kind of EXPLAIN, which wraps a statement in the start rule instead of in `cmd`. */
export const explainKind = 'explain cmdx';

/**
 * The numbers of the parameters in the order of the text, as SQLite gives them: `?` takes the number after the highest
 * number so far, `?5` takes 5, and a named parameter takes a number at its first use and keeps it.
 */
function numberParameters(source: string, root: CstNode): Map<number, ParameterNumber> {
	const parameters = new Map<number, ParameterNumber>();
	const named = new Map<string, number>();
	let highest = 0;
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') {
			for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
			continue;
		}
		if (element.kind !== 'VARIABLE') continue;
		const text = source.slice(element.start, element.end);
		if (text === '?') {
			parameters.set(element.start, { number: ++highest, name: null });
		} else if (text[0] === '?') {
			const number = Number(text.slice(1));
			highest = Math.max(highest, number);
			parameters.set(element.start, { number, name: null });
		} else {
			let number = named.get(text);
			if (number === undefined) {
				number = ++highest;
				named.set(text, number);
			}
			parameters.set(element.start, { number, name: text });
		}
	}
	return parameters;
}

/** The AST build for the CSTs of SQLite tables. A statement kind is the production of `cmd`, or `explain cmdx`. */
export function createAstBuilder(tables: Tables, builders: BuildersByKind): AstBuilder<Statement> {
	const productionTexts = readProductionTexts(tables);
	return {
		build(source, statement: ParsedStatement) {
			assertBuildable(statement);
			const root = statement.cst;
			const command = findChild(root, 'cmdx');
			if (command === null) throw new AstBuildError('The statement is empty, so it has no AST.');
			const ctx: BuildContext = { source, productionTexts, builders, parameters: numberParameters(source, root) };
			if (findChild(root, 'explain') !== null) return buildStatementWith<BuildContext, Statement>(ctx, explainKind, root);
			const node = childOf(command, 'cmd');
			return buildStatementWith<BuildContext, Statement>(ctx, productionOf(ctx, node), node);
		},
		hasBuilder(kind) {
			return Object.hasOwn(builders, kind);
		},
	};
}
