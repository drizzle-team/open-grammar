import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstNode } from '../../../../shared/parser/types.ts';
import { firstToken } from '../../../../shared/ast/cst.ts';
import { partsOf } from '../../../mysql/src/ast/cst.ts';
import { findNodes, isNode, isToken, syntaxError } from '../../../mysql/src/checks/helpers.ts';
import { syntaxErrorAfter } from '../../../mysql/src/checks/statements.ts';

/** The privileges of one word that is not reserved, from the manual page "GRANT". Another name before ON is a role. */
const privilegeWords = new Set(['EVENT', 'EXECUTE', 'FILE', 'PROCESS', 'RELOAD', 'SHUTDOWN', 'SUPER']);
const columnPrivileges = new Set(['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']);

/**
 * Privileges ON an object, or roles without ON. Before ON, a name that is no privilege is a syntax error at the token
 * after it when it is the first item, as a role could follow, and at the name after a privilege. A column list belongs
 * only to SELECT, INSERT, UPDATE and REFERENCES.
 */
export function checkGrant(node: CstNode, source: string): CheckError | undefined {
	const list = findNodes(node, 'grant_item_list', (child) => child.kind === 'grant_item_list')[0];
	if (list === undefined) return undefined;
	const items = list.children.filter((item): item is CstNode => isNode(item, 'grant_item'));
	const hasOn = partsOf(node).some((part) => isToken(part, 'ON'));
	for (const item of items) {
		const columns = partsOf(item).find((part) => isNode(part, 'name_list_in_parentheses'));
		const word = firstToken(item)?.kind ?? '';
		if (columns !== undefined && !columnPrivileges.has(word)) return syntaxError(columns, source);
	}
	if (!hasOn) return undefined;
	for (const [index, item] of items.entries()) {
		const account = item.children[0];
		if (!isNode(account, 'account_name')) continue;
		const token = firstToken(account)!;
		if (token.end === account.end && token.tokenClass === 'keyword' && privilegeWords.has(token.kind)) continue;
		return index === 0 ? syntaxErrorAfter(item, source) : syntaxError(item, source);
	}
	return undefined;
}
