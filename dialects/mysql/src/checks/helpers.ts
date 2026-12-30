import { firstToken } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { unquote } from '../ast/build/names.ts';

/** The SQLSTATE of each MySQL error that a grammar check of a MySQL file reports, as the 9.7.4 server gives it. */
const sqlStates: Readonly<Record<number, string>> = {
	1054: '42S22',
	1059: '42000',
	1063: '42000',
	1066: '42000',
	1067: '42000',
	1074: '42000',
	1101: '42000',
	1105: 'HY000',
	1109: '42S02',
	1115: '42000',
	1221: 'HY000',
	1225: 'HY000',
	1234: '42000',
	1235: '42000',
	1248: '42000',
	1253: '42000',
	1277: 'HY000',
	1291: 'HY000',
	1294: 'HY000',
	1300: 'HY000',
	1302: 'HY000',
	1303: '2F003',
	1308: '42000',
	1309: '42000',
	1310: '42000',
	1313: '42000',
	1314: '0A000',
	1319: '42000',
	1320: '42000',
	1324: '42000',
	1327: '42000',
	1330: '42000',
	1331: '42000',
	1332: '42000',
	1333: '42000',
	1336: '0A000',
	1337: '42000',
	1338: '42000',
	1350: 'HY000',
	1351: 'HY000',
	1357: '2F003',
	1363: 'HY000',
	1391: 'HY000',
	1407: '42000',
	1413: '42000',
	1415: '0A000',
	1422: 'HY000',
	1425: '42000',
	1426: '42000',
	1427: '42000',
	1439: '42000',
	1445: 'HY000',
	1470: 'HY000',
	1480: 'HY000',
	1492: 'HY000',
	1504: 'HY000',
	1525: 'HY000',
	1531: 'HY000',
	1564: 'HY000',
	1576: 'HY000',
	1582: '42000',
	1583: '42000',
	1641: '42000',
	1653: 'HY000',
	1657: 'HY000',
	1690: '22003',
	1791: 'HY000',
	1800: 'HY000',
	1801: 'HY000',
	1818: 'HY000',
	3566: 'HY000',
	3708: 'SR006',
	3709: 'SR006',
	3710: 'SR006',
	3714: 'SR000',
	3770: 'HY000',
	3854: 'HY000',
	3953: 'HY000',
	3954: 'HY000',
	3980: 'HY000',
	6006: '0A000',
	6007: '0A000',
	6448: 'HY000',
	6477: 'HY000',
	6484: 'HY000',
	6513: 'HY000',
};

/** The error of a check with the MySQL error code, which gives its SQLSTATE. */
export function checkError(mysqlCode: number, message: string, element: CstElement): CheckError {
	return { kind: 'check', message, code: sqlStates[mysqlCode], start: element.start, end: element.end };
}

/** A syntax error at the first token of the element, where the servers stop. */
export function syntaxError(element: CstElement, source: string): CheckError {
	const token = firstToken(element) ?? element;
	return {
		kind: 'syntax',
		message: `syntax error near "${source.slice(token.start, token.end)}"`,
		code: '42000',
		start: token.start,
		end: token.end,
	};
}

export function isNode(element: CstElement | undefined, kind?: string): element is CstNode {
	return element !== undefined && element.type === 'node' && (kind === undefined || element.kind === kind);
}

export function isToken(element: CstElement | undefined, kind: string): element is CstToken {
	return element !== undefined && element.type === 'token' && element.kind === kind;
}

/** The nodes of a kind below the node, without the parts below the nodes for which `isBoundary` is true. */
export function findNodes(node: CstNode, kind: string, isBoundary: (node: CstNode) => boolean): CstNode[] {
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

/** The name that an identifier node or token stands for, without its quotes. */
export function nameOf(element: CstElement, source: string): string {
	const text = source.slice(element.start, element.end);
	const quote = text[0];
	if ((quote === '`' || quote === '"') && text.endsWith(quote) && text.length >= 2) {
		return text.slice(1, -1).replaceAll(quote + quote, quote);
	}
	return text;
}

/** The value of a string token. A check does not know the sql_mode, so a backslash escapes as in the default mode. */
export function stringValue(token: CstElement, source: string): string {
	return unquote(source.slice(token.start, token.end), true);
}
