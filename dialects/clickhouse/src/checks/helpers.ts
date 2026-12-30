import { firstToken, tokensOf } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';

/** The code of the ClickHouse error SYNTAX_ERROR. */
export const syntaxErrorCode = '62';

/** A syntax error at the offset, which is where the upstream parser stops. */
export function syntaxErrorAt(source: string, start: number, end = start): CheckError {
	const text = source.slice(start, end);
	return {
		kind: 'syntax',
		message: text === '' ? 'syntax error at the end of the statement' : `syntax error near "${text}"`,
		code: syntaxErrorCode,
		start,
		end,
	};
}

/** A syntax error at the first token of the element. */
export function syntaxErrorAtElement(source: string, element: CstElement): CheckError {
	const token = firstToken(element) ?? element;
	return syntaxErrorAt(source, token.start, token.end);
}

/** An error that the upstream parser raises after a complete parse, with its error code. */
export function checkError(message: string, code: string, element: CstElement): CheckError {
	return { kind: 'check', message, code, start: element.start, end: element.end };
}

export function isNode(element: CstElement | undefined, kind?: string): element is CstNode {
	return element !== undefined && element.type === 'node' && (kind === undefined || element.kind === kind);
}

export function isToken(element: CstElement | undefined, kind?: string): element is CstToken {
	return element !== undefined && element.type === 'token' && (kind === undefined || element.kind === kind);
}

/** The element below the chains of nodes with one child. */
export function unwrap(element: CstElement): CstElement {
	let current = element;
	while (current.type === 'node' && current.children.length === 1) current = current.children[0];
	return current;
}

/** The nodes of a kind below the node, without the parts below the nodes for which `isBoundary` is true. */
export function findNodes(
	node: CstNode,
	kind: string,
	isBoundary: (node: CstNode) => boolean = () => false,
): CstNode[] {
	const found: CstNode[] = [];
	const pending: CstNode[] = [node];
	while (pending.length > 0) {
		const current = pending.pop()!;
		for (let index = current.children.length - 1; index >= 0; index--) {
			const child = current.children[index];
			if (!isNode(child)) continue;
			if (child.kind === kind) found.push(child);
			if (!isBoundary(child)) pending.push(child);
		}
	}
	return found.reverse();
}

/** The tokens of the node that are not inside a nested node of one of the kinds. */
export function ownTokens(node: CstNode, nestedKinds: ReadonlySet<string>): CstToken[] {
	const result: CstToken[] = [];
	const pending: CstElement[] = [node];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') {
			if (!element.isMissing) result.push(element);
			continue;
		}
		if (element !== node && nestedKinds.has(element.kind)) continue;
		for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
	return result;
}

/** The words of the tokens in upper case, as the upstream parser compares a keyword. */
export function upperWords(source: string, tokens: readonly CstToken[]): string[] {
	return tokens.map((token) => source.slice(token.start, token.end).toUpperCase());
}

/** The value of a string literal in single quotes, with its escapes. */
export function stringValue(source: string, token: CstToken): string {
	const text = source.slice(token.start + 1, token.end - 1);
	return text.replace(/''|\\(.)/g, (match, escaped: string | undefined) => (escaped === undefined ? "'" : escaped));
}

/** The offset of the next token after the offset: white space and comments are skipped. */
export function nextTokenStart(source: string, offset: number): number {
	let index = offset;
	for (;;) {
		while (index < source.length && /\s/.test(source[index])) index++;
		if (source.startsWith('--', index)) {
			const newline = source.indexOf('\n', index);
			index = newline < 0 ? source.length : newline;
		} else if (source.startsWith('/*', index)) {
			const close = source.indexOf('*/', index + 2);
			index = close < 0 ? source.length : close + 2;
		} else {
			return index;
		}
	}
}

export { tokensOf };
