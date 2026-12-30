import type { HighlightRules } from '../../../shared/highlight.ts';
import type { CstElement, CstNode, CstToken } from '../../../shared/parser/types.ts';
import { showForms, systemCommands } from './checks/phrases.ts';

/** The words after which a word list of ClickHouse names an object: a table, a database, a user, a role or an alias. */
const nameWords: ReadonlySet<string> = new Set([
	'FROM',
	'IN',
	'ON',
	'TO',
	'TABLE',
	'DATABASE',
	'DICTIONARY',
	'VIEW',
	'USER',
	'USERS',
	'ROLE',
	'ROLES',
	'QUOTA',
	'POLICY',
	'PROFILE',
	'AS',
	'FOR',
	'EXCEPT',
	'NAMED',
	'COLLECTION',
	'FUNCTION',
	'REPLICA',
	'DISK',
]);

const ifWords: ReadonlySet<string> = new Set(['IF', 'NOT', 'EXISTS']);

/** The words of SHOW besides its form: the object words of SHOW CREATE and the clauses. */
const showWords: ReadonlySet<string> = new Set([
	'TABLE',
	'DATABASE',
	'DICTIONARY',
	'VIEW',
	'TEMPORARY',
	'USER',
	'ROLE',
	'QUOTA',
	'POLICY',
	'ROW',
	'PROFILE',
	'SETTINGS',
	'FROM',
	'IN',
	'LIKE',
	'ILIKE',
	'NOT',
	'WHERE',
	'LIMIT',
	'FULL',
]);

/** The words of an expression after WHERE of SHOW that are operators. The other words there are columns. */
const operatorWords: ReadonlySet<string> = new Set([
	'AND',
	'OR',
	'NOT',
	'LIKE',
	'ILIKE',
	'IN',
	'IS',
	'NULL',
	'BETWEEN',
	'TRUE',
	'FALSE',
	'LIMIT',
]);

const toPhrases = (list: readonly string[]): readonly (readonly string[])[] => list.map((phrase) => phrase.split(' '));
const systemPhrases = toPhrases(systemCommands);
const showPhrases = toPhrases(showForms);

function tokensIn(element: CstElement, into: CstToken[] = []): CstToken[] {
	if (element.type === 'token') into.push(element);
	else for (const child of element.children) tokensIn(child, into);
	return into;
}

/** The length of the longest phrase at the start of the words. */
function phraseLength(words: readonly string[], phrases: readonly (readonly string[])[]): number {
	let best = 0;
	for (const phrase of phrases) {
		if (phrase.length > best && phrase.every((word, index) => words[index] === word)) best = phrase.length;
	}
	return best;
}

/**
 * The names in a statement of SHOW, SYSTEM, BACKUP, RESTORE or access management, which the grammar reads as a list of
 * words. The words of the command of SYSTEM and of the form of SHOW are keywords. In SYSTEM, the words after the command
 * are names, apart from ON CLUSTER. In SHOW, the words after the form are names, apart from its clauses and the operators
 * of WHERE, and a word after an object word such as TABLE or FROM is a name. In the other statements, these words are
 * names: a word that is no keyword, the objects that CREATE, ALTER, DROP and MOVE name first, a word after a word that
 * names an object and after a comma of such a list, a word before `=`, a called name outside GRANT and REVOKE, and the words in brackets, such as the columns of
 * a privilege. A word next to a dot is a name everywhere. The other words are keywords, so the keyword case of the
 * formatter changes them and no name.
 */
function* wordNames(node: CstNode, source: string): Iterable<CstToken> {
	if (node.kind === 'word_list' || node.kind === 'word_item') return;
	const tokens = tokensIn(node).filter((token) => !token.isMissing);
	const words = tokens.map((token) => source.slice(token.start, token.end).toUpperCase());
	if (words[0] === 'SYSTEM' || words[0] === 'SHOW') {
		const isSystem = words[0] === 'SYSTEM';
		const end = 1 + phraseLength(words.slice(1), isSystem ? systemPhrases : showPhrases);
		let isWhere = false;
		for (let index = end; index < tokens.length; index++) {
			const token = tokens[index];
			if (token.tokenClass !== 'keyword') {
				if (token.tokenClass === 'identifier') yield token;
				continue;
			}
			const word = words[index];
			if (tokens[index - 1]?.kind === '.' || tokens[index + 1]?.kind === '.') {
				yield token;
				continue;
			}
			if (isSystem) {
				if (!((word === 'ON' && words[index + 1] === 'CLUSTER') || (word === 'CLUSTER' && words[index - 1] === 'ON'))) {
					yield token;
				}
				continue;
			}
			if (word === 'WHERE') isWhere = true;
			const isKeyword = isWhere
				? operatorWords.has(word) || word === 'WHERE'
				: showWords.has(word) && !(index > end && nameWords.has(words[index - 1]) && words[index - 1] !== 'IN');
			if (!isKeyword) yield token;
		}
		return;
	}
	// CREATE, ALTER, DROP and MOVE of an access object or a named object name the objects first, after IF [NOT] EXISTS.
	const list = node.children.find((child) => child.type === 'node' && child.kind === 'word_list');
	let first = list === undefined || ['GRANT', 'REVOKE', 'SET', 'CHECK', 'EXECUTE'].includes(words[0])
		? -1
		: tokens.indexOf(tokensIn(list)[0]);
	while (first >= 0 && ifWords.has(words[first])) first++;
	const isGrant = words[0] === 'GRANT' || words[0] === 'REVOKE';
	let depth = 0;
	let isNameList = false;
	for (const [index, token] of tokens.entries()) {
		if (first >= 0 && index >= first) {
			if (token.kind === ',' || index === first || tokens[index - 1]?.kind === ',') {
				if (token.kind !== ',') yield token;
				continue;
			}
			first = -1;
		}
		const previous = tokens[index - 1];
		const next = tokens[index + 1];
		if (token.kind === '(' || token.kind === '[') depth++;
		else if (token.kind === ')' || token.kind === ']') depth--;
		else if (
			token.tokenClass === 'identifier' || depth > 0 || previous?.kind === '.' || next?.kind === '.'
			|| next?.kind === '=' || (next?.kind === '(' && !isGrant)
			|| (isNameList && !ifWords.has(words[index]) && (nameWords.has(previous.kind) || previous.kind === ','))
		) {
			yield token;
			continue;
		}
		if (token.kind === ',') continue;
		isNameList = nameWords.has(token.kind);
	}
}

/**
 * The rule names of the ClickHouse CST that decide the class of a token. The lexer reserves no word, so a keyword that the
 * parser reads as a name stands in `name` or `bare_alias` and is a name. The words of SHOW, SYSTEM, BACKUP, RESTORE and the
 * statements of access management are keywords, apart from the names of objects among them. The name before `(` of a
 * call, a table function, an engine or a source of a dictionary is a function. The names of types are types. Function
 * names and most type names are case sensitive in ClickHouse, so the keyword case changes neither. The inline data of an
 * INSERT is data, which the editor leaves without a mark.
 */
export const highlightRules: HighlightRules = {
	nameRules: new Set(['name', 'bare_alias']),
	typeRules: new Set(['data_type']),
	typeArgumentRules: new Set(['type_argument_list']),
	literalRules: new Set(['constant', 'insert_source_optional_INSERT_DATA']),
	literalClasses: { NULL: 'null', TRUE: 'boolean', FALSE: 'boolean', INSERT_DATA: 'data' },
	callRules: {
		rules: new Set(['function_head', 'table_function', 'engine_clause', 'key_value_function', 'insert_target']),
		opening: '(',
		names: new Set(['name']),
	},
	wordRules: new Set([
		'word_list',
		'word_item',
		'show_statement',
		'system_statement',
		'backup_statement',
		'access_statement',
		'named_object_statement',
		'create_function_statement',
	]),
	wordNames,
};
