import type { AstBuilder } from '../../../../shared/ast/builder.ts';
import {
	assertBuildable,
	buildStatementWith,
	childOf,
	firstToken,
	readProductionTexts,
} from '../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../shared/ast/errors.ts';
import type { Tables } from '../../../../shared/parser/tables.ts';
import type { CstElement, CstNode, ParsedStatement } from '../../../../shared/parser/types.ts';
import { tokenValue } from '../lexer.ts';
import type { BuildContext, BuildersByKind, ParameterNumber } from './cst.ts';
import type { Statement } from './types/statement.ts';

/**
 * The numbers of the parameters in the order of the text: `?` takes the number after the highest one before it, `?2` and
 * `$2` take 2, and `$name` takes the number of its first use among the named parameters. DuckDB rejects a statement that
 * mixes named and numbered parameters.
 */
function numberParameters(source: string, root: CstNode): Map<number, ParameterNumber> {
	const parameters = new Map<number, ParameterNumber>();
	const named = new Map<string, number>();
	let highest = 0;
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop()!;
		if (element.type === 'node') {
			for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
			if (element.kind === 'param_expr' && element.children.length === 2) {
				const token = firstToken(element.children[1]);
				if (token === undefined) continue;
				const name = tokenValue(source, token);
				let number = named.get(name);
				if (number === undefined) {
					number = named.size + 1;
					named.set(name, number);
				}
				parameters.set(element.start, { number, name });
			}
			continue;
		}
		if (element.kind === '?') parameters.set(element.start, { number: ++highest, name: null });
		else if (element.kind === 'PARAM') {
			const number = Number(source.slice(element.start + 1, element.end));
			highest = Math.max(highest, number);
			parameters.set(element.start, { number, name: null });
		}
	}
	return parameters;
}

/** The AST build for the CSTs of DuckDB tables. A statement kind is the child kind of `stmt`, such as `SelectStmt`. */
export function createAstBuilder(tables: Tables, builders: BuildersByKind): AstBuilder<Statement> {
	const productionTexts = readProductionTexts(tables);
	return {
		build(source, statement: ParsedStatement) {
			assertBuildable(statement);
			const node = childOf(childOf(statement.cst, 'stmtmulti'), 'stmt').children[0];
			if (node === undefined || node.type !== 'node') {
				throw new AstBuildError('The statement is empty, so it has no AST.');
			}
			const ctx: BuildContext = {
				source,
				productionTexts,
				builders: builders as BuildContext['builders'],
				parameters: numberParameters(source, node),
				overrides: new Map(),
			};
			return buildStatementWith<BuildContext, Statement>(ctx, node.kind, node);
		},
		hasBuilder(kind) {
			return Object.hasOwn(builders, kind);
		},
	};
}
