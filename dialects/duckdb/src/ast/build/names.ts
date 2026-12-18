import type { QualifiedName } from '../../../../../shared/ast/node.ts';
import type { CstNode } from '../../../../../shared/parser/types.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import { childOf, childrenOfKind, findChild, productionOf, wordOf, type BuildContext } from '../cst.ts';

/** The names of `.name` steps of an `indirection`, `attrs` or `qualify_list`. A subscript in a name is no name. */
export function attributeNames(ctx: BuildContext, node: CstNode): string[] {
	const names: string[] = [];
	for (const child of node.children) {
		if (child.type !== 'node') continue;
		if (child.kind === 'attr_name') names.push(wordOf(ctx, child));
		else if (child.kind === 'indirection_el' || child.kind === 'qualify_el') {
			const attribute = findChild(child, 'attr_name');
			if (attribute === null) throw new AstBuildError('A subscript cannot be part of a name.');
			names.push(wordOf(ctx, attribute));
		}
	}
	return names;
}

/** `qualified_name`, `any_name` and `qualified_column`: a word with the names of its indirection. */
export function buildQualifiedName(ctx: BuildContext, node: CstNode): QualifiedName {
	const first = node.children[0];
	if (first === undefined || first.type !== 'node') return [wordOf(ctx, node)];
	const rest = node.children[1];
	return [wordOf(ctx, first), ...(rest !== undefined && rest.type === 'node' ? attributeNames(ctx, rest) : [])];
}

/** The words of a list of word nodes, such as `name_list` or `columnList`, with or without a trailing comma. */
export function buildNameList(ctx: BuildContext, node: CstNode | null, itemKind: string): string[] {
	if (node === null) return [];
	let list = node;
	for (;;) {
		const inner = list.children.find((child): child is CstNode => child.type === 'node' && child.kind !== itemKind && list.kind.startsWith(child.kind));
		if (inner === undefined) break;
		list = inner;
	}
	return childrenOfKind(list, itemKind).map((item) => wordOf(ctx, item));
}

/** `name_list_opt_comma` and `name_list_opt_comma_opt_bracket`. */
export function buildNames(ctx: BuildContext, node: CstNode | null): string[] {
	if (node === null || node.children.length === 0) return [];
	if (node.kind === 'name_list') return childrenOfKind(node, 'name').map((item) => wordOf(ctx, item));
	const inner = node.children.find((child): child is CstNode => child.type === 'node');
	return inner === undefined ? [] : buildNames(ctx, inner);
}

/** `columnList`, `columnList_opt_comma` and `opt_column_list`. */
export function buildColumnList(ctx: BuildContext, node: CstNode | null): string[] {
	if (node === null || node.children.length === 0) return [];
	if (node.kind === 'columnList') return childrenOfKind(node, 'columnElem').map((item) => wordOf(ctx, item));
	const inner = node.children.find((child): child is CstNode => child.type === 'node');
	return inner === undefined ? [] : buildColumnList(ctx, inner);
}

/** `any_name_list` and `qualified_name_list`. */
export function buildQualifiedNameList(ctx: BuildContext, node: CstNode, itemKind: string): QualifiedName[] {
	return childrenOfKind(node, itemKind).map((item) => buildQualifiedName(ctx, item));
}

/** `var_name`: dotted words, as one setting name. */
export function buildDottedWords(ctx: BuildContext, node: CstNode): string {
	return childrenOfKind(node, 'ColId').map((item) => wordOf(ctx, item)).join('.');
}

/** `DottedName`, whose text is the name, because the checks reject whitespace between its parts. */
export function dottedText(ctx: BuildContext, node: CstNode): string {
	return ctx.source.slice(node.start, node.end);
}

export { childOf, productionOf };
