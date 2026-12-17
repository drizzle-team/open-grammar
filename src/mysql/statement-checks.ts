import type { CheckContext, CheckError, GrammarCheck } from '../core/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../core/types.ts';
import { findNodes, firstToken, isNode, isToken, nameOf, nodesOf, partsOf, syntaxError } from './checks.ts';
import { characterSets } from './keywords.ts';

/** The SQLSTATE of each error of these checks, as the 9.7.4 server gives it. */
const sqlStates: Readonly<Record<number, string>> = {
	1105: 'HY000',
	1115: '42000',
	1225: 'HY000',
	1470: 'HY000',
	1277: 'HY000',
	1525: 'HY000',
	1791: 'HY000',
	6006: '0A000',
	6007: '0A000',
};

function statementError(mysqlCode: number, message: string, element: CstElement): CheckError {
	return { kind: 'check', message, code: sqlStates[mysqlCode], start: element.start, end: element.end };
}

/** The element as a node of the kind, or undefined. Unlike the type guard `isNode`, a miss says nothing about the element. */
export function nodeOf(element: CstElement | undefined, kind: string): CstNode | undefined {
	return element !== undefined && element.type === 'node' && element.kind === kind ? element : undefined;
}

/** The start of the first token at or after the offset: white space and comments come before it. */
export function nextTokenStart(source: string, offset: number): number {
	let index = offset;
	for (;;) {
		while (index < source.length && /\s/.test(source[index])) index++;
		if (source.startsWith('#', index) || (source.startsWith('--', index) && /^\s?$/.test(source[index + 2] ?? ''))) {
			const newline = source.indexOf('\n', index);
			index = newline < 0 ? source.length : newline;
		} else if (source.startsWith('/*', index) && source[index + 2] !== '!' && source[index + 2] !== '+') {
			const close = source.indexOf('*/', index + 2);
			index = close < 0 ? source.length : close + 2;
		} else return index;
	}
}

/** A syntax error at the token after the node, where the servers stop when a required part is missing. */
export function syntaxErrorAfter(node: CstNode, source: string): CheckError {
	const start = nextTokenStart(source, node.end);
	if (start >= source.length || source[start] === ';') return { kind: 'syntax', message: 'syntax error at the end of the statement', code: '42000', start, end: start };
	return { kind: 'syntax', message: `syntax error near "${source.slice(start, start + 1)}"`, code: '42000', start, end: start + 1 };
}

function tokenWord(element: CstElement | undefined): string {
	const token = element === undefined ? undefined : firstToken(element);
	return token === undefined ? '' : token.kind;
}

export function textOf(element: CstElement, source: string): string {
	return source.slice(element.start, element.end);
}

// Transactions.

/** AND CHAIN and RELEASE together would end the session and start a transaction. NO before one of them makes it valid. */
function checkTransactionEnd(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const chain = parts.find((part): part is CstNode => isNode(part, 'transaction_chain'));
	const release = parts.find((part): part is CstNode => isNode(part, 'transaction_release'));
	if (chain === undefined || release === undefined) return undefined;
	if (partsOf(chain).some((part) => isToken(part, 'NO')) || partsOf(release).some((part) => isToken(part, 'NO'))) return undefined;
	return syntaxError(release, source);
}

// Programs.

function checkCreateLibrary(node: CstNode, source: string): CheckError | undefined {
	if (findNodes(node, 'library_option', () => false).some((option) => isToken(option.children[0], 'LANGUAGE'))) return undefined;
	return syntaxError(partsOf(node).find((part) => isToken(part, 'AS'))!, source);
}

/** A function of a library has no DEFINER and no schema. The servers stop at RETURNS. */
function checkLoadableFunction(node: CstNode, source: string): CheckError | undefined {
	const rest = nodesOf(node, 'function_rest')[0];
	if (rest === undefined || isNode(rest.children[0], 'function_parameters')) return undefined;
	const name = nodesOf(node, 'qualified_name')[0];
	const hasDefiner = partsOf(node).some((part) => isNode(part, 'definer_clause'));
	if (!hasDefiner && name.children.length === 1) return undefined;
	return syntaxError(rest, source);
}

/** ALTER EVENT changes at least one part. */
function checkAlterEvent(node: CstNode, source: string): CheckError | undefined {
	const name = nodesOf(node, 'qualified_name')[0];
	return node.end === name.end ? syntaxErrorAfter(node, source) : undefined;
}

// EXPLAIN.

const explainFormats = new Set(['TRADITIONAL', 'JSON', 'TREE']);

/** The options come in the order ANALYZE, FORMAT, INTO and FOR SCHEMA. INTO takes FORMAT = JSON. */
function checkExplain(node: CstNode, source: string): CheckError | undefined {
	const options = findNodes(node, 'explain_option', (child) => child.kind === 'explainable_statement');
	const rank = (option: CstNode): number => ['ANALYZE', 'FORMAT', 'INTO', 'FOR'].indexOf(tokenWord(option));
	let previous = -1;
	let format: string | null = null;
	for (const option of options) {
		const current = rank(option);
		if (current <= previous) return syntaxError(option, source);
		previous = current;
		if (current === 1) {
			const value = option.children[2];
			const text = textOf(value, source);
			format = (value.type === 'token' && value.kind === 'TEXT_STRING' ? text.slice(1, -1) : nameOf(value, source)).toUpperCase();
			if (!explainFormats.has(format)) return statementError(1791, `Unknown EXPLAIN format name: '${value.type === 'token' && value.kind === 'TEXT_STRING' ? text.slice(1, -1) : text}'`, value);
		}
		if (current === 2) {
			if (format === null) return statementError(6006, 'EXPLAIN INTO does not support implicit FORMAT.', option);
			if (format !== 'JSON') return statementError(6007, `EXPLAIN INTO does not support FORMAT=${format}.`, option);
		}
	}
	return undefined;
}

// Accounts.

/** The words that cannot name a role without quotes. After SET ROLE, NONE means no role. */
const reservedRoleWords = new Set(['EVENT', 'EXECUTE', 'FILE', 'NONE', 'PROCESS', 'PROXY', 'RELOAD', 'REPLICATION', 'RESOURCE', 'RESTART', 'SHUTDOWN', 'SUPER']);
/** The privileges whose word a role name cannot be. */
const privilegeWords = new Set(['EVENT', 'EXECUTE', 'FILE', 'PROCESS', 'PROXY', 'RELOAD', 'SHUTDOWN', 'SUPER']);
/** The words that are no privilege after GRANT and before ON. */
const nonPrivilegeWords = new Set(['NONE', 'REPLICATION', 'RESOURCE', 'RESTART']);

/** The tokens of an element in their order, by a walk without recursion. */
export function tokensOf(element: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [element];
	while (pending.length > 0) {
		const current = pending.pop()!;
		if (current.type === 'token') tokens.push(current);
		else for (let index = current.children.length - 1; index >= 0; index--) pending.push(current.children[index]);
	}
	return tokens;
}

/** The tokens of an account name: the user, and the host when it has one. It reads the tokens, not the rules. */
function accountParts(account: CstNode, source: string): { user: string; host: string | null; userToken: CstToken } {
	const [userToken, ...rest] = tokensOf(account);
	const user = unquote(textOf(userToken, source));
	if (rest.length === 0) return { user, host: null, userToken };
	return { user, host: unquote(textOf(rest[rest.length - 1], source).replace(/^@/, '')), userToken };
}

/** A name or a string without its quotes, doubled quotes and backslash escapes. */
function unquote(text: string): string {
	const quote = text[0];
	if (quote !== "'" && quote !== '"' && quote !== '`') return text;
	const inner = text.slice(1, -1).replaceAll(quote + quote, quote);
	return quote === '`' ? inner : inner.replace(/\\(.)/gs, '$1');
}

function isPlainAccount(account: CstNode): boolean {
	const first = firstToken(account);
	return first !== undefined && first.kind !== 'TEXT_STRING' && first.kind !== 'IDENT' && account.end === first.end;
}

/** A host name cannot hold `@`, a user name has at most 32 characters and a host name at most 255. */
function checkAccountName(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	if (isToken(node.children[0], 'CURRENT_USER')) return undefined;
	const previous = context.length > 0 ? context.at(context.length - 1) : undefined;
	const beforePrevious = context.length > 1 ? context.at(context.length - 2) : undefined;
	if (isToken(previous, '=') && !isToken(beforePrevious, 'DEFINER')) return undefined;
	// A privilege of GRANT or REVOKE reads like an account, and a dynamic privilege can be longer than a user name.
	const isRevokeIfExists = isNode(previous) && previous.kind.endsWith('if_exists') && isToken(beforePrevious, 'REVOKE');
	if (isToken(previous, 'GRANT') || isToken(previous, 'REVOKE') || isRevokeIfExists || (isToken(previous, ',') && isNode(beforePrevious, 'grant_item_list'))) return undefined;
	return accountNameError(node, source);
}

function accountNameError(node: CstNode, source: string): CheckError | undefined {
	const { user, host } = accountParts(node, source);
	if (host !== null && host.includes('@')) return statementError(1105, "Malformed hostname (illegal symbol: '@')", node);
	if ([...user].length > 32) return statementError(1470, `String '${user}' is too long for user name (should be no longer than 32)`, node);
	if (host !== null && [...host].length > 255) return statementError(1470, `String '${host}' is too long for host name (should be no longer than 255)`, node);
	return undefined;
}

/** The names of roles: after CREATE ROLE, DROP ROLE, SET ROLE, DEFAULT ROLE, WITH ROLE and EXCEPT. NONE means no role, except after CREATE ROLE and DROP ROLE. */
function checkAccountList(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	let index = context.length - 1;
	let previous = index >= 0 ? context.at(index) : undefined;
	if (isNode(previous) && previous.kind.endsWith('if_exists')) previous = --index >= 0 ? context.at(index) : undefined;
	if (isNode(previous) && previous.kind.endsWith('if_not_exists')) previous = --index >= 0 ? context.at(index) : undefined;
	const isRoleList = isToken(previous, 'ROLE') || isToken(previous, 'EXCEPT');
	if (!isRoleList) return undefined;
	const isRoleStatement = (isToken(context.at(0), 'CREATE') || isToken(context.at(0), 'DROP')) && isToken(context.at(1), 'ROLE');
	for (const account of node.children) {
		if (!isNode(account) || !isPlainAccount(account)) continue;
		const word = tokenWord(account);
		if (reservedRoleWords.has(word) && (isRoleStatement || word !== 'NONE')) return syntaxError(account, source);
	}
	return undefined;
}

/** REQUIRE names CIPHER, ISSUER and SUBJECT once each. */
function checkRequire(node: CstNode, source: string): CheckError | undefined {
	const seen = new Set<string>();
	for (const option of findNodes(node, 'tls_option', () => false)) {
		const word = tokenWord(option);
		if (seen.has(word)) return statementError(1225, `Option '${word}' used twice in statement`, option);
		seen.add(word);
	}
	return undefined;
}

/** The kind of a part of the authentication of an account. */
function authenticationKind(part: CstNode): string {
	const first = part.children[0];
	if (isNode(first, 'identification')) return 'identification';
	const word = tokenWord(first);
	if (word === 'NUM') return 'registration';
	return word;
}

/** IDENTIFIED BY, or IDENTIFIED WITH a plugin and BY or AS: the forms that set a password that REPLACE and RETAIN refer to. */
function setsPassword(identification: CstNode): boolean {
	return partsOf(identification).some((part) => isToken(part, 'BY') || isToken(part, 'AS'));
}

/**
 * The parts of the authentication of one account, in the orders that the servers take. CREATE USER takes up to three
 * identifications joined by AND, or a plugin and its INITIAL AUTHENTICATION. ALTER USER takes one identification with
 * REPLACE and RETAIN, DISCARD OLD PASSWORD, ADD, MODIFY or DROP of up to two factors, or one registration.
 */
function checkAuthentication(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const parts = node.children.filter((part): part is CstNode => isNode(part, 'authentication_part'));
	for (const part of parts) {
		const factor = part.children.find((child): child is CstToken => isToken(child, 'NUM'));
		if (factor !== undefined && !['2', '3'].includes(textOf(factor, source))) return statementError(1525, `Incorrect nth factor value: '${textOf(factor, source)}'`, factor);
	}
	const isCreate = isToken(context.at(0), 'CREATE');
	const kinds = parts.map(authenticationKind);
	const first = parts[0];
	const firstIdentification = nodeOf(first.children[0], 'identification');
	const allowed = (index: number): boolean => {
		const kind = kinds[index];
		if (isCreate) {
			if (index === 0) return kind === 'identification';
			if (kind === 'AND') return kinds.slice(0, index).every((previous) => previous !== 'INITIAL') && index <= 2;
			if (kind === 'INITIAL') return index === 1 && firstIdentification !== undefined && partsOf(firstIdentification).length === 3;
			return false;
		}
		if (index === 0) return kind !== 'AND' && kind !== 'INITIAL' && kind !== 'REPLACE' && kind !== 'RETAIN';
		const previous = kinds[index - 1];
		if (kind === 'REPLACE') return previous === 'identification' && firstIdentification !== undefined && setsPassword(firstIdentification);
		if (kind === 'RETAIN') return (previous === 'identification' || previous === 'REPLACE') && firstIdentification !== undefined && setsPassword(firstIdentification);
		if (kind === 'ADD' || kind === 'MODIFY' || kind === 'DROP') return index === 1 && kinds[0] === kind;
		return false;
	};
	for (let index = 0; index < parts.length; index++) if (!allowed(index)) return syntaxError(parts[index], source);
	return undefined;
}

// GRANT and REVOKE.

const columnPrivileges = new Set(['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']);

function grantItems(node: CstNode): CstNode[] {
	const list = findNodes(node, 'grant_item_list', (child) => child.kind === 'grant_item_list')[0];
	return list.children.filter((item): item is CstNode => isNode(item, 'grant_item'));
}

/** A role, or a privilege whose word is no keyword or not reserved, such as SUPER. */
function itemAccount(item: CstNode): CstNode | undefined {
	return nodeOf(item.children[0], 'account_name');
}

/**
 * Privileges ON an object, PROXY alone ON an account, or roles without ON. A privilege word in a list of roles, a role
 * with a host before ON and a column list of a privilege that has no columns are syntax errors there.
 */
function checkGrant(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	if (findNodes(node, 'grant_item_list', (child) => child.kind === 'grant_item_list').length === 0) return undefined;
	const items = grantItems(node);
	const hasOn = findNodes(node, 'grant_target', (child) => child.kind === 'grant_target').length > 0 || parts.some((part) => isToken(part, 'ON'));
	for (const item of items) {
		const columns = partsOf(item).find((part) => isNode(part, 'name_list_in_parentheses'));
		if (columns !== undefined && isNode(item.children[0], 'privilege') && !columnPrivileges.has(tokenWord(item.children[0]))) return syntaxError(columns, source);
	}
	if (hasOn) {
		for (const [index, item] of items.entries()) {
			const account = itemAccount(item);
			if (account === undefined) continue;
			const word = tokenWord(account);
			if (firstToken(account)!.end !== account.end) return syntaxError(account, source);
			if (isPlainAccount(account) && word === 'REPLICATION') return syntaxErrorAfter(item, source);
			if (isPlainAccount(account) && nonPrivilegeWords.has(word)) return syntaxError(account, source);
			if (isPlainAccount(account) && word === 'PROXY' && items.length > 1) return index === 0 ? syntaxErrorAfter(item, source) : syntaxError(account, source);
		}
		return undefined;
	}
	const isRevoke = isToken(parts[0], 'REVOKE');
	if (isRevoke && isToken(firstToken(items[0]), 'ALL') && isNode(items[0].children[0], 'privilege')) {
		const second = items[1];
		if (second !== undefined && textOf(second, source).toUpperCase().replace(/\s+/g, ' ') === 'GRANT OPTION' && items.length === 2) return undefined;
		return syntaxError(second ?? parts.find((part) => isToken(part, 'FROM'))!, source);
	}
	for (const item of items) {
		const account = itemAccount(item);
		if (account !== undefined && isPlainAccount(account) && continuedWords.has(tokenWord(account))) return syntaxErrorAfter(item, source);
		if (account === undefined || (isPlainAccount(account) && (reservedRoleWords.has(tokenWord(account)) || privilegeWords.has(tokenWord(account))))) return syntaxError(item, source);
		const error = accountNameError(account, source);
		if (error !== undefined) return error;
	}
	return undefined;
}

/** PROXY and REPLICATION start a longer form, GRANT PROXY ON and REPLICATION CLIENT, so the servers stop at the word after them. */
const continuedWords = new Set(['PROXY', 'REPLICATION']);

// SHOW.

/** The words before the listing that are valid at the start of some SHOW: one scope, or EXTENDED and FULL in this order, or STORAGE. */
export const modifierPrefixes: readonly string[] = ['GLOBAL', 'SESSION', 'LOCAL', 'EXTENDED', 'EXTENDED FULL', 'FULL', 'STORAGE'];

interface ShowRule {
	readonly modifiers: readonly string[];
	readonly hasSource: boolean;
	readonly filters: readonly string[];
}

const scopes = ['', 'GLOBAL', 'SESSION', 'LOCAL'];
const like = ['LIKE', 'WHERE'];

/** Which words before it, which database after it and which filter each listing of SHOW takes, from its manual page. */
export function showRuleOf(listing: string): ShowRule {
	if (listing === 'STATUS' || listing === 'VARIABLES') return { modifiers: scopes, hasSource: false, filters: like };
	if (listing === 'TABLES' || listing.startsWith('COLUMNS') || listing.startsWith('FIELDS')) return { modifiers: ['', 'EXTENDED', 'EXTENDED FULL', 'FULL'], hasSource: true, filters: like };
	if (/^(INDEX|INDEXES|KEYS) /.test(listing)) return { modifiers: ['', 'EXTENDED'], hasSource: true, filters: ['WHERE'] };
	if (['TABLE STATUS', 'OPEN TABLES', 'EVENTS', 'TRIGGERS'].includes(listing)) return { modifiers: [''], hasSource: true, filters: like };
	if (['DATABASES', 'SCHEMAS', 'CHARACTER SET', 'CHARSET', 'COLLATION', 'FUNCTION STATUS', 'PROCEDURE STATUS', 'LIBRARY STATUS'].includes(listing)) return { modifiers: [''], hasSource: false, filters: like };
	if (listing === 'PROCESSLIST') return { modifiers: ['', 'FULL'], hasSource: false, filters: [] };
	if (listing === 'ENGINES') return { modifiers: ['', 'STORAGE'], hasSource: false, filters: [] };
	return { modifiers: [''], hasSource: false, filters: [] };
}

function checkShow(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const listing = parts.find((part): part is CstNode => isNode(part, 'show_listing'));
	if (listing === undefined) return undefined;
	const modifierList = parts.find((part): part is CstNode => isNode(part, 'show_modifier_list'));
	const modifiers = modifierList === undefined ? [] : modifierList.children.filter((child): child is CstToken => child.type === 'token');
	for (let count = 1; count <= modifiers.length; count++) {
		if (!modifierPrefixes.includes(modifiers.slice(0, count).map((word) => word.kind).join(' '))) return syntaxError(modifiers[count - 1], source);
	}
	const words = listing.children.filter((child): child is CstToken => child.type === 'token').map((token) => token.kind);
	const rule = showRuleOf(words.join(' '));
	if (!rule.modifiers.includes(modifiers.map((word) => word.kind).join(' '))) return syntaxError(listing, source);
	const showSource = parts.find((part): part is CstNode => isNode(part, 'show_source'));
	if (showSource !== undefined && !rule.hasSource) return syntaxError(showSource, source);
	const filter = parts.find((part): part is CstNode => isNode(part, 'show_filter'));
	if (filter !== undefined && !rule.filters.includes(tokenWord(filter))) return syntaxError(filter, source);
	return undefined;
}

// Administration.

const maintenanceOptions: Readonly<Record<string, ReadonlySet<string>>> = {
	CHECK: new Set(['FOR', 'QUICK', 'FAST', 'MEDIUM', 'EXTENDED', 'CHANGED']),
	CHECKSUM: new Set(['QUICK', 'EXTENDED']),
	REPAIR: new Set(['QUICK', 'EXTENDED', 'USE_FRM']),
	ANALYZE: new Set(),
	OPTIMIZE: new Set(),
};

/** CHECK and CHECKSUM are not written to the binary log, so they take no NO_WRITE_TO_BINLOG. CHECKSUM takes one option. */
function checkMaintenance(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const statement = tokenWord(parts[0]);
	const binlog = parts.find((part) => isNode(part, 'no_binlog') || isToken(part, 'NO_WRITE_TO_BINLOG') || isToken(part, 'LOCAL'));
	if (binlog !== undefined && (statement === 'CHECK' || statement === 'CHECKSUM')) return syntaxError(binlog, source);
	const histogram = findNodes(node, 'histogram_clause', (child) => child.kind === 'histogram_clause')[0];
	if (histogram !== undefined && statement !== 'ANALYZE') return syntaxError(histogram, source);
	const options = findNodes(node, 'maintenance_option', () => false);
	for (const [index, option] of options.entries()) {
		if (!maintenanceOptions[statement].has(tokenWord(option)) || (statement === 'CHECKSUM' && index > 0)) return syntaxError(option, source);
	}
	return undefined;
}

/**
 * An option with FOR CHANNEL stands alone in FLUSH and RESET. The servers stop at the name of the channel when the
 * statement has other options.
 */
function checkChannelAlone(itemKind: string): GrammarCheck {
	return (node, source) => {
		const items = findNodes(node, itemKind, (child) => child.kind === itemKind);
		if (items.length < 2) return undefined;
		for (const item of items) {
			const channel = findNodes(item, 'channel_clause', () => false)[0];
			if (channel !== undefined) return syntaxError(channel.children[channel.children.length - 1], source);
		}
		return undefined;
	};
}

/** The names of ALTER INSTANCE that are no keywords. */
function checkAlterInstance(node: CstNode, source: string): CheckError | undefined {
	const names = findNodes(node, 'identifier', () => false);
	const action = partsOf(node).find((part) => part.type === 'token' && ['ENABLE', 'DISABLE', 'ROTATE'].includes(part.kind));
	if (action === undefined) return undefined;
	const expected = action.type === 'token' && action.kind === 'ROTATE' ? [['INNODB', 'BINLOG']] : [['INNODB'], ['REDO_LOG']];
	for (const [index, choices] of expected.entries()) {
		const name = names[index];
		if (name !== undefined && !choices.includes(nameOf(name, source).toUpperCase())) return syntaxError(name, source);
	}
	return undefined;
}

/** The translations of character sets that SET CHARACTER SET takes besides the character sets. */
const translations = new Set(['cp1250_latin2', 'cp1251_koi8']);

/** A character set of SET NAMES, SET CHARACTER SET and of a data type is one that the servers know. */
function checkCharacterSet(node: CstNode, source: string): CheckError | undefined {
	const word = tokenWord(node);
	if (!['NAMES', 'CHARACTER', 'CHAR', 'CHARSET'].includes(word)) return undefined;
	const name = nodesOf(node, 'encoding_name')[0];
	if (name === undefined || isToken(name.children[0], 'BINARY')) return undefined;
	const text = nameOf(name, source);
	const value = /^'.*'$/s.test(text) ? text.slice(1, -1) : text;
	if (characterSets.has(value.toLowerCase()) || (word !== 'NAMES' && translations.has(value.toLowerCase()))) return undefined;
	return statementError(1115, `Unknown character set: '${value}'`, name);
}

/** GLOBAL, SESSION, LOCAL, PERSIST and PERSIST_ONLY before a dot are the scope of the next name, so the dot is a syntax error. */
function checkVariableName(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const parts = node.children;
	if (parts.length !== 3) return undefined;
	const scopeWord = tokenWord(parts[0]);
	if (!['GLOBAL', 'SESSION', 'LOCAL', 'PERSIST', 'PERSIST_ONLY'].includes(scopeWord)) return undefined;
	const previous = context.length > 0 ? context.at(context.length - 1) : undefined;
	return isToken(previous, 'AT_AT') ? undefined : syntaxError(parts[1], source);
}

// Replication.

const commonSourceOptions = ['PRIVILEGE_CHECKS_USER', 'REQUIRE_ROW_FORMAT', 'REQUIRE_TABLE_PRIMARY_KEY_CHECK', 'ASSIGN_GTIDS_TO_ANONYMOUS_TRANSACTIONS', 'RELAY_LOG_FILE', 'RELAY_LOG_POS', 'SOURCE_CONNECTION_AUTO_FAILOVER', 'NETWORK_NAMESPACE', 'IGNORE_SERVER_IDS', 'GTID_ONLY'];
const sourceOptionSuffixes = ['BIND', 'HOST', 'USER', 'PASSWORD', 'PORT', 'LOG_FILE', 'LOG_POS', 'AUTO_POSITION', 'HEARTBEAT_PERIOD', 'CONNECT_RETRY', 'RETRY_COUNT', 'DELAY', 'COMPRESSION_ALGORITHMS', 'ZSTD_COMPRESSION_LEVEL', 'SSL', 'SSL_CA', 'SSL_CAPATH', 'SSL_CERT', 'SSL_CRL', 'SSL_CRLPATH', 'SSL_KEY', 'SSL_CIPHER', 'SSL_VERIFY_SERVER_CERT', 'TLS_VERSION', 'TLS_CIPHERSUITES', 'PUBLIC_KEY_PATH'];

/**
 * The names of `name = value` of each statement, from the manual pages of CHANGE REPLICATION SOURCE TO, CHANGE MASTER
 * TO, CHANGE REPLICATION FILTER, START REPLICA and START GROUP_REPLICATION. 8.0 takes the names with SOURCE_ and with
 * MASTER_ in both forms of CHANGE.
 */
const sourceOptions = new Set([
	...commonSourceOptions,
	...sourceOptionSuffixes.flatMap((suffix) => [`SOURCE_${suffix}`, `MASTER_${suffix}`]),
	'GET_SOURCE_PUBLIC_KEY',
	'GET_MASTER_PUBLIC_KEY',
]);
const optionNames: Readonly<Record<string, ReadonlySet<string>>> = {
	SOURCE: sourceOptions,
	MASTER: sourceOptions,
	FILTER: new Set(['REPLICATE_DO_DB', 'REPLICATE_IGNORE_DB', 'REPLICATE_DO_TABLE', 'REPLICATE_IGNORE_TABLE', 'REPLICATE_WILD_DO_TABLE', 'REPLICATE_WILD_IGNORE_TABLE', 'REPLICATE_REWRITE_DB']),
	REPLICA: new Set(['SQL_BEFORE_GTIDS', 'SQL_AFTER_GTIDS', 'SOURCE_LOG_FILE', 'SOURCE_LOG_POS', 'MASTER_LOG_FILE', 'MASTER_LOG_POS', 'RELAY_LOG_FILE', 'RELAY_LOG_POS', 'USER', 'PASSWORD', 'DEFAULT_AUTH', 'PLUGIN_DIR']),
	GROUP_REPLICATION: new Set(['USER', 'PASSWORD', 'DEFAULT_AUTH']),
};

/** The values that an option takes, by the end of its name or by its name: a string, a number, or a list of words. */
function valueKind(name: string): 'string' | 'number' | 'account' | 'list' | readonly string[] {
	if (name === 'PRIVILEGE_CHECKS_USER') return 'account';
	if (name === 'REQUIRE_TABLE_PRIMARY_KEY_CHECK') return ['STREAM', 'ON', 'OFF', 'GENERATE'];
	if (name === 'ASSIGN_GTIDS_TO_ANONYMOUS_TRANSACTIONS') return ['OFF', 'LOCAL', 'string'];
	if (name === 'IGNORE_SERVER_IDS' || name.startsWith('REPLICATE_')) return 'list';
	if (/_(POS|PORT|PERIOD|RETRY|COUNT|DELAY|LEVEL|AUTO_POSITION|SSL|VERIFY_SERVER_CERT|PUBLIC_KEY|FAILOVER|FORMAT|ONLY)$/.test(name) && !name.endsWith('_PATH')) return 'number';
	return 'string';
}

/** The kind of an option value: a string, NULL, a number, a list in parentheses, a word, or an account with a host. */
function valueKindOf(value: CstNode, source: string): string {
	const tokens = tokensOf(value);
	const first = tokens[0];
	if (first.kind === '(') return 'list';
	if (first.kind === 'NULL') return 'NULL';
	if (first.kind === 'NUM' || first.kind === 'DECIMAL_NUM' || first.kind === 'FLOAT_NUM') return 'number';
	if (tokens.length > 1) return 'account';
	if (first.kind === 'TEXT_STRING') return 'string';
	return nameOf(first, source).toUpperCase();
}

function isValueAllowed(name: string, value: CstNode, source: string): boolean {
	const expected = valueKind(name);
	const actual = valueKindOf(value, source);
	if (Array.isArray(expected)) return expected.includes(actual);
	if (expected === 'account') return actual !== 'number' && actual !== 'list';
	if (expected === 'string') return actual === 'string' || (actual === 'NULL' && name.endsWith('TLS_CIPHERSUITES'));
	return actual === expected;
}

/** START REPLICA UNTIL takes one GTID set, a file and a position of the source or of the relay log, or SQL_AFTER_MTS_GAPS. */
const untilCombinations = ['SQL_BEFORE_GTIDS', 'SQL_AFTER_GTIDS', 'SQL_AFTER_MTS_GAPS', 'SOURCE_LOG_FILE SOURCE_LOG_POS', 'MASTER_LOG_FILE MASTER_LOG_POS', 'RELAY_LOG_FILE RELAY_LOG_POS'];

function checkStartReplica(node: CstNode, source: string): CheckError | undefined {
	const tail = findNodes(node, 'replica_start_tail', (child) => child.kind === 'replica_start_tail')[0];
	if (tail === undefined || !isToken(tail.children[0], 'UNTIL')) return undefined;
	const names: string[] = [];
	for (const part of partsOf(tail)) {
		if (isToken(part, 'SQL_AFTER_MTS_GAPS')) names.push('SQL_AFTER_MTS_GAPS');
		else if (isNode(part, 'option_setting')) names.push(nameOf(part.children[0], source).toUpperCase());
	}
	if (untilCombinations.includes([...names].sort().join(' ')) || untilCombinations.includes(names.join(' '))) return undefined;
	return statementError(1277, 'Incorrect parameter or combination of parameters for START REPLICA UNTIL', tail);
}

/** The statement of an option on the stack: the word after CHANGE REPLICATION or CHANGE, or after START. */
function optionStatement(context: CheckContext): string | undefined {
	if (context.length < 2) return undefined;
	const first = context.at(0);
	const words: string[] = [];
	for (let index = 1; index < Math.min(context.length, 3); index++) words.push(...tokensOf(context.at(index)).map((token) => token.kind));
	if (isToken(first, 'CHANGE')) return words[0] === 'MASTER' ? 'MASTER' : words[1] === 'FILTER' ? 'FILTER' : 'SOURCE';
	if (isToken(first, 'START')) return words[0] === 'GROUP_REPLICATION' ? 'GROUP_REPLICATION' : 'REPLICA';
	return undefined;
}

/**
 * The name of an option is one that the statement takes. A filter of tables takes `schema.table`, and the servers stop
 * after a table without a schema. A filter with wildcards takes strings.
 */
function checkOptionSetting(node: CstNode, source: string, context: CheckContext): CheckError | undefined {
	const statement = optionStatement(context);
	if (statement === undefined) return undefined;
	const name = nameOf(node.children[0], source).toUpperCase();
	if (!optionNames[statement].has(name)) return syntaxError(node.children[0], source);
	const value = node.children[2] as CstNode;
	if (!isValueAllowed(name, value, source)) return syntaxError(value, source);
	if (statement !== 'FILTER') return undefined;
	for (const item of findNodes(node, 'option_list_item', (child) => child.kind === 'option_list_item')) {
		const qualified = nodeOf(item.children[0], 'qualified_name');
		if ((name.endsWith('_DO_DB') || name.endsWith('_IGNORE_DB')) && (qualified === undefined || qualified.children.length > 1)) return syntaxError(item, source);
		if (name.endsWith('_DO_TABLE') || name.endsWith('_IGNORE_TABLE')) {
			if (name.includes('WILD')) {
				if (!isNode(item.children[0], 'string_constant')) return syntaxError(item, source);
			} else if (qualified === undefined || qualified.children.length === 1) return syntaxErrorAfter(item, source);
		}
	}
	return undefined;
}

const scopeWords = new Set(['GLOBAL', 'SESSION', 'LOCAL', 'PERSIST', 'PERSIST_ONLY']);

/** `@@scope.name` and `@@scope.component.name`: a name of three parts after `@@` needs a scope first. */
function checkSetAssignment(node: CstNode, source: string): CheckError | undefined {
	const error = checkCharacterSet(node, source);
	if (error !== undefined || !isToken(node.children[0], 'AT_AT')) return error;
	const name = node.children[1] as CstNode;
	const dots = name.children.filter((child) => isToken(child, '.'));
	return dots.length === 2 && !scopeWords.has(nameOf(name.children[0], source).toUpperCase()) ? syntaxError(dots[1], source) : undefined;
}

/** The servers read the host, `:` and the port of CLONE INSTANCE only without white space or a comment between them. */
function checkClonePort(node: CstNode, source: string): CheckError | undefined {
	const parts = partsOf(node);
	const colon = parts.findIndex((part) => isToken(part, ':'));
	if (colon < 0) return undefined;
	return parts[colon - 1].end !== parts[colon].start || parts[colon].end !== parts[colon + 1].start ? syntaxError(parts[colon], source) : undefined;
}

/** The checks of the statements of accounts, sessions and administration, keyed by rule name. */
export const statementChecks: Readonly<Record<string, GrammarCheck>> = {
	commit_statement: checkTransactionEnd,
	rollback_statement: checkTransactionEnd,
	create_library: checkCreateLibrary,
	alter_event: checkAlterEvent,
	explain_statement: checkExplain,
	account_name: checkAccountName,
	account_list: checkAccountList,
	require_clause: checkRequire,
	authentication_list: checkAuthentication,
	grant_statement: checkGrant,
	revoke_statement: checkGrant,
	show_statement: checkShow,
	maintenance_statement: checkMaintenance,
	flush_statement: checkChannelAlone('flush_option'),
	reset_statement: checkChannelAlone('reset_target'),
	option_setting: checkOptionSetting,
	start_replica: checkStartReplica,
	set_assignment: checkSetAssignment,
	alter_instance: checkAlterInstance,
	type_attribute: checkCharacterSet,
	create_function: checkLoadableFunction,
	variable_name: checkVariableName,
	clone_statement: checkClonePort,
};
