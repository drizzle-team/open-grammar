import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childOf, childrenOfKind, findChild, productionOf, wordOf } from '../cst.ts';

/** The names of `.name` steps of an `indirection` or `attrs`. A subscript in a name is no name. */
export function attributeNames(
	ctx: BuildContext,
	node: CstNodes['indirection' | 'opt_indirection' | 'attrs'],
): string[] {
	const names: string[] = [];
	for (const child of node.children) {
		if (child.type !== 'node') continue;
		if (child.kind === 'attr_name') names.push(wordOf(ctx, child));
		else if (child.kind === 'indirection_el') {
			const attribute = findChild(child, 'attr_name');
			if (attribute === null) throw new AstBuildError('A subscript cannot be part of a name.');
			names.push(wordOf(ctx, attribute));
		}
	}
	return names;
}

/** `qualified_name`, `any_name` and `qualified_column`: a word with the names of its indirection. */
export function buildQualifiedName(ctx: BuildContext, node: CstNodes['qualified_name' | 'any_name']): QualifiedName {
	const first = node.children[0];
	if (first === undefined || first.type !== 'node') return [wordOf(ctx, node)];
	const rest = node.children[1];
	return [wordOf(ctx, first), ...(rest !== undefined && rest.type === 'node' ? attributeNames(ctx, rest) : [])];
}

/** `name_list_opt_comma` and `name_list_opt_comma_opt_bracket`. */
export function buildNames(
	ctx: BuildContext,
	node: CstNodes['name_list_opt_comma' | 'name_list' | 'name_list_opt_comma_opt_bracket'] | null,
): string[] {
	if (node === null || node.children.length === 0) return [];
	if (node.kind === 'name_list') return childrenOfKind(node, 'name').map((item) => wordOf(ctx, item));
	return buildNames(ctx, findChild(node, 'name_list') ?? findChild(node, 'name_list_opt_comma'));
}

/** `columnList`, `columnList_opt_comma` and `opt_column_list`. */
export function buildColumnList(
	ctx: BuildContext,
	node: CstNodes['opt_column_list' | 'columnList' | 'columnList_opt_comma'] | null,
): string[] {
	if (node === null || node.children.length === 0) return [];
	if (node.kind === 'columnList') return childrenOfKind(node, 'columnElem').map((item) => wordOf(ctx, item));
	return buildColumnList(ctx, findChild(node, 'columnList'));
}

/** `var_name`: dotted words, as one setting name. */
export function buildDottedWords(ctx: BuildContext, node: CstNodes['var_name']): string {
	return childrenOfKind(node, 'ColId').map((item) => wordOf(ctx, item)).join('.');
}

export { childOf, productionOf };
