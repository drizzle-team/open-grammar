import { firstToken, tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstNode } from '../../../../shared/parser/types.ts';
import { nodePartsOf } from '../ast/cst.ts';
import { checkError, findNodes, isNode, nameOf, syntaxError } from './helpers.ts';
import { itemsOf } from './options.ts';

const viewModifierOrder = ['OR', 'ALGORITHM', 'MATERIALIZED', 'DEFINER', 'SQL'];

/** The modifiers come in the order of `viewModifierOrder`, each at most once, and ALTER has no OR REPLACE. */
function checkViewModifiers(node: CstNode, isAlter: boolean, source: string): CheckError | undefined {
	const list = nodePartsOf(node, 'view_modifier_list')[0];
	if (list === undefined) return undefined;
	const parts = itemsOf(list);
	let place = -1;
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		const word = firstToken(part)!;
		const modifier = isNode(part, 'definer_clause') ? 'DEFINER' : word.kind;
		const order = viewModifierOrder.indexOf(modifier);
		if (order <= place || (isAlter && modifier === 'OR')) return syntaxError(word, source);
		place = order;
		if (modifier === 'OR') index += 1;
		else if (modifier === 'ALGORITHM' || modifier === 'SQL') index += 2;
	}
	return undefined;
}

export function checkCreateView(node: CstNode, source: string): CheckError | undefined {
	const modifierError = checkViewModifiers(node, false, source);
	if (modifierError !== undefined) return modifierError;
	const ifNotExists = nodePartsOf(node, 'if_not_exists_clause')[0];
	const list = nodePartsOf(node, 'view_modifier_list')[0];
	if (ifNotExists !== undefined && list !== undefined && firstToken(list)?.kind === 'OR') {
		return syntaxError(ifNotExists, source);
	}
	return checkViewDefinition(node, source);
}

export function checkAlterView(node: CstNode, source: string): CheckError | undefined {
	return checkViewModifiers(node, true, source) ?? checkViewDefinition(node, source);
}

function checkViewDefinition(node: CstNode, source: string): CheckError | undefined {
	const definition = nodePartsOf(node, 'view_definition')[0];
	const isDuality = tokensOf(nodePartsOf(node, 'view_kind')[0]).some((token) => token.kind === 'DUALITY');
	if (isDuality) {
		if (nodePartsOf(definition, 'name_list_in_parentheses').length > 0) {
			return checkError(
				6477,
				'Invalid JSON duality view definition: Specifying column list is not supported for duality views.',
				definition,
			);
		}
		if (tokensOf(definition).some((token) => token.kind === 'WITH_CHECK_OPTION')) {
			return checkError(
				6448,
				'Invalid JSON duality view definition: WITH [LOCAL/CASCADED] CHECK OPTION clause is not supported.',
				definition,
			);
		}
	}
	const query = nodePartsOf(definition, 'select_statement')[0];
	const tailInto = findNodes(query, 'select_tail_part', () => false).find((part) =>
		isNode(part.children[0], 'select_into')
	);
	if (tailInto !== undefined) return syntaxError(tailInto, source);
	const into = findNodes(query, 'select_into', () => false)[0];
	if (into !== undefined) return checkError(1350, "View's SELECT contains a 'INTO' clause", into);
	const variable = tokensOf(query).find((token) =>
		['PARAM_MARKER', 'USER_VARIABLE', 'AT_AT', 'AT_SIGN'].includes(token.kind)
	);
	if (variable !== undefined) return checkError(1351, "View's SELECT contains a variable or parameter", variable);
	return undefined;
}

/** The name must be JSON_DUALITY_OBJECT, and it can stand only in a JSON duality view. */
export function checkDualityObject(node: CstNode, source: string): CheckError | undefined {
	const name = nodePartsOf(node, 'function_name')[0];
	if (nameOf(name, source).toUpperCase() !== 'JSON_DUALITY_OBJECT') {
		const marker = tokensOf(node).find((token) => token.kind === ':' || token.kind === 'WITH')!;
		return syntaxError(marker, source);
	}
	return undefined;
}

export function checkDualityPlacement(statement: CstNode): CheckError | undefined {
	// A statement in a program body has a check of its own.
	const objects = findNodes(statement, 'duality_object', (node) => node.kind === 'statement');
	if (objects.length === 0) return undefined;
	const inner = statement.children[0];
	const view = isNode(inner, 'create_view_statement') || isNode(inner, 'alter_view_statement')
		? nodePartsOf(inner, 'view_kind')[0]
		: undefined;
	const isDuality = view !== undefined && tokensOf(view).some((token) => token.kind === 'DUALITY');
	return isDuality
		? undefined
		: checkError(6484, 'JSON_DUALITY_OBJECT() can only be used to define a JSON duality view.', objects[0]);
}
