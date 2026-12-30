import { isProduction, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstElement, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { QualifiedName } from '../types/node.ts';

const wordKinds = new Set([
	'ColId',
	'ColLabel',
	'BareColLabel',
	'name',
	'attr_name',
	'type_function_name',
	'NonReservedWord',
	'param_name',
	'columnElem',
	'cursor_name',
	'unreserved_keyword',
	'col_name_keyword',
	'type_func_name_keyword',
	'reserved_keyword',
	'bare_label_keyword',
]);

/** A node with a dotted name or a plain name, or a token of such a name. */
type NameElement =
	| CstToken
	| CstNodes[
		| 'any_name'
		| 'qualified_name'
		| 'func_name'
		| 'var_name'
		| 'attrs'
		| 'indirection'
		| 'indirection_el'
		| 'opt_qualified_name'
	]
	| CstNodes['ColId' | 'name' | 'attr_name' | 'type_function_name' | 'type_func_name_keyword'];

/**
 * The parts of a dotted name: any_name, qualified_name, func_name, var_name, attrs, or a plain
 * name rule such as ColId. The indirection of qualified_name and func_name may hold only `.name` steps.
 */
export function buildQualifiedName(ctx: BuildContext, node: NameElement): QualifiedName {
	const parts: string[] = [];
	collectNameParts(ctx, node, parts);
	return parts;
}

function collectNameParts(ctx: BuildContext, element: NameElement, parts: string[]): void {
	if (element.type === 'token') {
		if (element.kind === '.') return;
		parts.push(wordOf(ctx.source, element));
		return;
	}
	if (wordKinds.has(element.kind)) {
		parts.push(wordOf(ctx.source, element));
		return;
	}
	switch (element.kind) {
		case 'any_name':
		case 'qualified_name':
		case 'func_name':
		case 'var_name':
		case 'attrs':
		case 'indirection':
		case 'opt_qualified_name':
			for (const child of element.children) collectNameParts(ctx, child, parts);
			return;
		case 'indirection_el':
			if (!isProduction(ctx, element, '. attr_name')) throw unexpectedNode(element);
			collectNameParts(ctx, element.children[1], parts);
			return;
		default:
			throw unexpectedNode(element);
	}
}

/** The names of a list such as name_list, columnList or any_name_list of single names. */
export function buildNameList(ctx: BuildContext, list: CstNodes['name_list' | 'columnList']): string[] {
	const names: string[] = [];
	for (const child of list.children) {
		if (child.type === 'node') names.push(wordOf(ctx.source, child));
	}
	return names;
}

/** The names of `opt_name_list`: `( name_list )` or empty. */
export function buildOptionalNameList(ctx: BuildContext, node: CstNodes['opt_name_list']): string[] {
	const list = childrenOfKind(node, 'name_list')[0];
	return list === undefined ? [] : buildNameList(ctx, list);
}

/** The items of qualified_name_list or any_name_list. */
export function buildQualifiedNameList(
	ctx: BuildContext,
	list: CstNodes['qualified_name_list' | 'any_name_list'],
): QualifiedName[] {
	const names: QualifiedName[] = [];
	for (const child of list.children) {
		if (child.type === 'node') names.push(buildQualifiedName(ctx, child));
	}
	return names;
}

/** The text of an operator token or MathOp. `!=` is `<>`, as the Postgres lexer gives it. */
function operatorText(ctx: BuildContext, element: CstElement): string {
	let current = element;
	while (current.type === 'node') {
		if (current.children.length !== 1) throw unexpectedNode(current);
		current = current.children[0];
	}
	if (current.kind === 'NOT_EQUALS') return '<>';
	return ctx.source.slice(current.start, current.end);
}

/**
 * The name of an operator rule: qual_Op, qual_all_Op, any_operator or subquery_Op.
 * `OPERATOR(+)` gives `['+']`, `OPERATOR(s.+)` gives `['s', '+']`.
 * The LIKE forms of subquery_Op give the operators that Postgres uses for them.
 */
export function buildOperatorName(
	ctx: BuildContext,
	node: CstNodes['qual_Op' | 'subquery_Op' | 'qual_all_Op' | 'any_operator'],
): QualifiedName {
	switch (node.kind) {
		case 'any_operator': {
			const parts: string[] = [];
			for (const child of node.children) {
				if (child.type === 'token' && child.kind === '.') continue;
				if (child.type === 'node' && child.kind === 'ColId') parts.push(wordOf(ctx.source, child));
				else parts.push(operatorText(ctx, child));
			}
			return parts;
		}
		case 'qual_Op':
		case 'qual_all_Op':
		case 'subquery_Op': {
			const { text, matched } = matchProduction(ctx, node);
			switch (text) {
				case 'Op':
				case 'all_Op':
					return [operatorText(ctx, matched.children[0])];
				case 'OPERATOR ( any_operator )':
					return buildOperatorName(ctx, childrenOfKind(matched, 'any_operator')[0]);
				case 'LIKE':
					return ['~~'];
				case 'NOT_LA LIKE':
					return ['!~~'];
				case 'ILIKE':
					return ['~~*'];
				case 'NOT_LA ILIKE':
					return ['!~~*'];
			}
		}
	}
	throw unexpectedNode(node);
}
