import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import {
	checkError,
	findNodes,
	isNode,
	isToken,
	nextTokenStart,
	ownTokens,
	stringValue,
	syntaxErrorAt,
	tokensOf,
	unwrap,
	upperWords,
} from './helpers.ts';
import { showForms, systemCommands } from './phrases.ts';

/** The code of BAD_ARGUMENTS, which the upstream parser raises for some forms after a complete parse. */
const badArguments = '36';

const wordsOf = (phrases: readonly string[]) => phrases.map((phrase) => phrase.split(' '));
const systemPhrases = wordsOf(systemCommands);
const showPhrases = wordsOf(showForms);

function startsWithPhrase(words: readonly string[], phrases: readonly (readonly string[])[]): boolean {
	return phrases.some((phrase) => phrase.every((word, index) => words[index] === word));
}

/** The words of a word list before its first value that is no name, in upper case. */
function leadingWords(source: string, node: CstNode): { words: string[]; tokens: CstToken[] } {
	const tokens = tokensOf(node).slice(1);
	const leading: CstToken[] = [];
	for (const token of tokens) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(source.slice(token.start, token.end))) break;
		leading.push(token);
	}
	return { words: upperWords(source, leading), tokens: leading };
}

/** SYSTEM takes the commands of ParserSystemQuery. The upstream parser fails at the first word of an unknown command. */
const system_statement: GrammarCheck = (node, source, context) => {
	const { words, tokens } = leadingWords(source, node);
	if (tokens.length === 0) return undefined;
	if (!startsWithPhrase(words, systemPhrases)) return syntaxErrorAt(source, tokens[0].start, tokens[0].end);
	if (
		['STOP', 'START', 'CANCEL', 'PAUSE', 'REFRESH', 'RESUME'].includes(words[0])
		&& !startsWithPhrase(words, systemPhrases.filter((phrase) => phrase.length > 1))
	) {
		const all = tokensOf(node);
		const value = all[2];
		if (value !== undefined && value.kind === 'NUMBER') return syntaxErrorAt(source, value.start, value.end);
		const on = all.findIndex((token) => token.kind === 'ON');
		if (on > 0) return syntaxErrorAt(source, all[on].start, all[on].end);
	}
	if (words[1] === 'ALL' && words[2] === 'BACKGROUND') {
		const on = tokensOf(node).find((token) => token.kind === 'ON');
		if (on !== undefined) return syntaxErrorAt(source, on.start, on.end);
	}
	return systemArguments(node, source, context);
};

const objectWords = new Set(['TABLE', 'VIEW', 'DATABASE', 'DICTIONARY']);

/** SHOW takes the forms of the SHOW parsers, and SHOW CREATE of an object needs its name. */
const show_statement: GrammarCheck = (node, source) => {
	const { words, tokens } = leadingWords(source, node);
	if (tokens.length === 0) return undefined;
	if (!startsWithPhrase(words, showPhrases)) return syntaxErrorAt(source, tokens[0].start, tokens[0].end);
	const rest = tokensOf(node).slice(1);
	const restWords = upperWords(source, rest);
	const isObjectOnly = (rest.length === 2 && objectWords.has(restWords[1]))
		|| (rest.length === 3 && restWords[1] === 'TEMPORARY' && objectWords.has(restWords[2]));
	if (restWords[0] === 'CREATE' && isObjectOnly) return syntaxErrorAt(source, nextTokenStart(source, node.end));
	return undefined;
};

/**
 * A common table expression has a name before `AS (query)`. The word SELECT cannot be that name: the upstream parser
 * reads it as the start of a query and fails at AS.
 */
const with_element: GrammarCheck = (node, source) => {
	const [first, as, third] = node.children;
	if (!isToken(as, 'AS') || isNode(third, 'name')) return undefined;
	const inner = unwrap(first);
	const isName = isToken(inner) && findNodes(first as CstNode, 'name').length > 0;
	const isNameWithColumns = isNode(inner, 'function_call');
	if (!(isName || isNameWithColumns) || source.slice(first.start, tokensOf(first)[0].end).toUpperCase() === 'SELECT') {
		return syntaxErrorAt(source, as.start, as.end);
	}
	return undefined;
};

/**
 * The words before JOIN. NATURAL takes no ON and no USING, and no CROSS or PASTE, PASTE takes no ANY or ALL, CROSS takes
 * no LATERAL, and every other join needs ON or USING.
 */
const join_clause: GrammarCheck = (node, source) => {
	const words = new Set(upperWords(source, isNode(node.children[0]) ? tokensOf(node.children[0]) : []));
	const condition = node.children.find((child) => isToken(child, 'ON') || isToken(child, 'USING')) as
		| CstToken
		| undefined;
	const table = node.children.find((child) => isNode(child, 'table_expression')) as CstNode;
	if (words.has('NATURAL')) {
		if (condition !== undefined) return syntaxErrorAt(source, nextTokenStart(source, condition.end));
		if (words.has('CROSS') || words.has('PASTE')) {
			return checkError('NATURAL JOIN cannot be used with CROSS or PASTE join', badArguments, node);
		}
		return undefined;
	}
	if ((words.has('SEMI') || words.has('ANTI')) && (words.has('FULL') || words.has('INNER') || words.has('CROSS'))) {
		return checkError('SEMI|ANTI JOIN should be LEFT or RIGHT', '62', node);
	}
	if (words.has('PASTE') && (words.has('ANY') || words.has('ALL'))) {
		return checkError('You must not specify ANY or ALL for PASTE JOIN', badArguments, node);
	}
	if (words.has('CROSS') && isToken(tokensOf(table)[0], 'LATERAL')) {
		return checkError('LATERAL is not supported with CROSS JOIN', badArguments, node);
	}
	if (condition === undefined && !words.has('CROSS') && !words.has('PASTE')) {
		return syntaxErrorAt(source, nextTokenStart(source, node.end));
	}
	if (condition?.kind === 'USING') {
		const empty = findNodes(node, 'operand').find((operand) =>
			operand.children.length === 2 && isToken(operand.children[0], '(')
		);
		if (
			empty !== undefined
			&& tokensOf(node).indexOf(empty.children[0] as CstToken) === tokensOf(node).indexOf(condition) + 1
		) return syntaxErrorAt(source, empty.children[1].start, empty.children[1].end);
	}
	return undefined;
};

const viewParts = new Set([
	'select_statement',
	'table_elements',
	'qualified_name',
	'refresh_clause',
	'sql_security',
	'comment_clause',
	'on_cluster',
]);
const storageWords = new Set(['ENGINE', 'PARTITION', 'PRIMARY', 'ORDER', 'SAMPLE', 'TTL', 'SETTINGS', 'UNIQUE']);

/**
 * The parts of a view by its kind: only a materialized view has TO, a storage, POPULATE, EMPTY and REFRESH. A temporary
 * view has no OR REPLACE, REPLACE alone stands only before TABLE and DICTIONARY, and OR REPLACE takes no IF NOT EXISTS.
 */
const create_view_statement: GrammarCheck = (node, source) => {
	const tokens = ownTokens(node, viewParts);
	const words = upperWords(source, tokens);
	const at = (index: number) => syntaxErrorAt(source, tokens[index].start, tokens[index].end);
	const view = words.indexOf('VIEW');
	if (words[0] === 'REPLACE') return at(1);
	if (words[0] === 'CREATE' && words[1] === 'OR' && words.includes('TEMPORARY')) return at(view);
	if (words[1] === 'OR' && words[view + 1] === 'IF') return at(view + 2);
	if (words.slice(0, view).includes('MATERIALIZED')) return undefined;
	for (let index = view + 1; index < words.length; index++) {
		const word = words[index];
		if (word === 'TO' || word === 'POPULATE' || word === 'EMPTY' || storageWords.has(word)) return at(index);
	}
	if (findNodes(node, 'refresh_clause').length > 0) {
		return syntaxErrorAtElement(source, findNodes(node, 'refresh_clause')[0]);
	}
	return undefined;
};
const create_view_statement_with_refresh: GrammarCheck = (node, source, context) =>
	create_view_statement(node, source, context) ?? refreshWithPopulate(node, source) ?? viewComments(node);

/** A view takes a comment before AS or after the query, and not both. */
function viewComments(node: CstNode): CheckError | undefined {
	const comments = findNodes(
		node,
		'comment_clause',
		(child) => child.kind === 'select_statement' || child.kind === 'comment_clause',
	);
	return comments.length > 1
		? checkError(
			'Comment for a view cannot be specified both before and after AS SELECT; please use only one',
			'62',
			node,
		)
		: undefined;
}

function syntaxErrorAtElement(source: string, element: CstElement): CheckError {
	return syntaxErrorAt(source, element.start, tokensOf(element)[0]?.end ?? element.end);
}

/** A command takes only the objects of its verb, and MODIFY COLUMN takes more than the name of the column. */
const alter_command: GrammarCheck = (node, source) => {
	const tokens = ownTokens(node, new Set(['partition', 'qualified_name']));
	const words = upperWords(source, tokens);
	const objects = alterObjects[words[0]];
	if (objects !== undefined && words[1] !== undefined && !objects.has(words[1]) && words[1] !== 'TTL') {
		return syntaxErrorAt(source, tokens[1].start, tokens[1].end);
	}
	const declaration = node.children.find((child) => isNode(child, 'column_declaration'));
	if (
		words[0] === 'MODIFY' && isNode(declaration)
		&& tokensOf(declaration).length === tokensOf(declaration.children[0]).length
		&& tokens.at(-1)!.end === declaration.end
	) {
		return syntaxErrorAt(source, node.end);
	}
	return undefined;
};

/** The words that ParserDataType does not take as the name of a type, because they are attributes of a column or literals. */
const reservedTypeNames = new Set([
	'NOT',
	'NULL',
	'DEFAULT',
	'MATERIALIZED',
	'EPHEMERAL',
	'ALIAS',
	'AUTO',
	'PRIMARY',
	'TTL',
	'COMMENT',
	'CODEC',
	'SETTINGS',
	'STATISTICS',
	'TRUE',
	'FALSE',
	'INF',
	'INFINITY',
	'NAN',
]);

/**
 * The name of a type is a word of letters, digits, `_` and `$` that starts with no digit, also in quotes. A dotted name is an
 * argument of JSON only, and a cast is an argument only in the function of an aggregate type.
 */
const data_type: GrammarCheck = (node, source, context) => {
	const nameNode = node.children[0];
	if (!isNode(nameNode, 'name')) return undefined;
	const suffix = node.children.find((child) =>
		isNode(child, 'type_name_suffix') || isToken(child, 'CHAR') || isToken(child, 'CHARACTER')
	);
	if (suffix !== undefined) {
		const allowed = typeSuffixes[source.slice(nameNode.start, nameNode.end).toUpperCase()];
		const first = tokensOf(suffix)[0];
		if (allowed === undefined || !allowed.has(source.slice(first.start, first.end).toUpperCase())) {
			return syntaxErrorAt(source, first.start, first.end);
		}
	}
	const typeName = source.slice(nameNode.start, nameNode.end).toUpperCase();
	if (typeName !== 'JSON') {
		for (const argument of findNodes(node, 'type_argument', (child) => child.kind === 'data_type')) {
			if (isNode(argument.children[0], 'dotted_path')) {
				const dot = tokensOf(argument.children[0])[1];
				return syntaxErrorAt(source, dot.start, dot.end);
			}
		}
	}
	const cast = findNodes(node, 'type_argument', (child) => child.kind === 'data_type').find((argument) =>
		isToken(argument.children[1], 'DOUBLE_COLON')
	);
	if (cast !== undefined) {
		const stack = Array.from({ length: context.length }, (_, index) => context.at(index));
		const isInAggregate = stack.some((element) =>
			isNode(element, 'name')
			&& ['AGGREGATEFUNCTION', 'SIMPLEAGGREGATEFUNCTION'].includes(
				source.slice(element.start, element.end).toUpperCase(),
			)
		);
		if (!isInAggregate) return syntaxErrorAt(source, cast.children[1].start, cast.children[1].end);
	}
	const token = tokensOf(nameNode)[0];
	if (!isToken(token, 'QUOTED_IDENT')) return undefined;
	const text = source.slice(token.start + 1, token.end - 1);
	if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(text) || reservedTypeNames.has(text.toUpperCase())) {
		return syntaxErrorAt(source, nextTokenStart(source, token.end));
	}
	return undefined;
};

/** A collation is a name, and no keyword. */
const column_attribute: GrammarCheck = (node, source, context) => {
	if (!isToken(node.children[0], 'COLLATE')) return defaultAttribute(node, source, context);
	const token = tokensOf(node.children[1])[0];
	if (token !== undefined && token.kind !== 'IDENT' && token.kind !== 'QUOTED_IDENT') {
		return syntaxErrorAt(source, token.start, token.end);
	}
	return undefined;
};

/** A table has one primary key: in its columns, in its list of elements, or in its storage. */
const create_table_statement: GrammarCheck = (node, source) => {
	let count = 0;
	for (const element of findNodes(node, 'table_element', (child) => child.kind === 'select_statement')) {
		const words = upperWords(source, tokensOf(element).slice(0, 2));
		if (words[0] === 'PRIMARY' && words[1] === 'KEY') count++;
	}
	if (
		findNodes(node, 'column_attribute', (child) => child.kind === 'select_statement').some((attribute) =>
			isToken(attribute.children[0], 'PRIMARY')
		)
	) count++;
	for (const clause of findNodes(node, 'storage_clause', (child) => child.kind === 'select_statement')) {
		if (isToken(clause.children[0], 'PRIMARY')) count++;
	}
	if (count > 1) return checkError('Multiple primary keys are not allowed', badArguments, node);
	const uuid = node.children.findIndex((child) => isNode(child) && isToken(child.children[0], 'UUID'));
	const isAttach = isToken(node.children[0], 'ATTACH')
		|| (isNode(node.children[0]) && isToken(node.children[0].children[0], 'ATTACH'));
	const definition = node.children.find((child) => isNode(child, 'table_definition'));
	if (!isAttach && isNode(definition) && isToken(definition.children[0], 'FROM')) {
		return syntaxErrorAt(source, definition.children[0].start, definition.children[0].end);
	}
	if (isAttach) {
		const value = uuid >= 0 ? (node.children[uuid] as CstNode).children[1] : undefined;
		if (isToken(value, 'STRING') && /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(stringValue(source, value))) {
			return checkError('ATTACH queries cannot use a Nil UUID', badArguments, node);
		}
	}
	return undefined;
};

/** A frame starts with no UNBOUNDED FOLLOWING and ends with no UNBOUNDED PRECEDING. */
const window_frame: GrammarCheck = (node, source) => {
	const bounds = findNodes(node, 'frame_bound');
	const words = bounds.map((bound) => upperWords(source, tokensOf(bound)).join(' '));
	if (words[0] === 'UNBOUNDED FOLLOWING') {
		return checkError('Frame start cannot be UNBOUNDED FOLLOWING', badArguments, node);
	}
	if (words.length === 2 && words[1] === 'UNBOUNDED PRECEDING') {
		return checkError('Frame end cannot be UNBOUNDED PRECEDING', badArguments, node);
	}
	return undefined;
};

/** EXPLAIN in a subquery explains a SELECT. */
const select_with_parens: GrammarCheck = (node, _source, context) => {
	const explain = node.children[1];
	if (!isNode(explain, 'explain_statement')) return undefined;
	const before = context.length > 0 ? context.at(context.length - 1) : undefined;
	if (
		before !== undefined
		&& (isToken(before, 'EXPLAIN') || (isNode(before) && before.kind.startsWith('explain_statement')))
	) return undefined;
	const explained = explain.children.at(-1);
	if (isNode(explained) && !isNode(explained.children[0], 'select_statement')) {
		return checkError('EXPLAIN inside subquery supports only SELECT queries', badArguments, node);
	}
	return undefined;
};

/** WITH TIES needs ORDER BY. */
const select_core: GrammarCheck = (node, source) => {
	const tail = node.children.find((child) => isNode(child, 'select_tail'));
	if (!isNode(tail)) return undefined;
	const words = upperWords(
		source,
		ownTokens(tail, new Set(['expression', 'element', 'element_list', 'order_by_list'])),
	);
	if (words.includes('TIES') && !words.includes('ORDER')) {
		return checkError('Can not use WITH TIES without ORDER BY', '476', node);
	}
	return undefined;
};

/** The name of a user or a role in quotes is no query parameter, and it is not empty. */
const access_statement: GrammarCheck = (node, source) => {
	const tokens = tokensOf(node);
	const words = upperWords(source, tokens);
	const objectEnd = words.findIndex((word, index) => index > 0 && (word === 'USER' || word === 'ROLE'));
	const name = objectEnd >= 0 ? tokens[objectEnd + 1] : undefined;
	if (isToken(name, 'STRING')) {
		const value = stringValue(source, name);
		if (/^\{[^{}:]+:[^{}]+\}$/.test(value)) {
			return checkError(
				"String literals don't support query parameters substitution, remove single quotes surrounding the query parameter",
				badArguments,
				node,
			);
		}
		if (value === '' && tokens.length === objectEnd + 2) return syntaxErrorAt(source, nextTokenStart(source, node.end));
	}
	const rename = words.findIndex((word, index) => word === 'RENAME' && words[index + 1] === 'TO');
	if (rename >= 0 && isToken(tokens[rename + 2], 'STRING') && stringValue(source, tokens[rename + 2]) === '') {
		return syntaxErrorAt(source, nextTokenStart(source, node.end));
	}
	const identified = words.indexOf('IDENTIFIED');
	if (
		identified >= 0 && words[identified + 1] === 'WITH' && words[identified + 2] === 'JWT' && words.includes('CREATE')
	) return checkError('CREATE USER is not supported for JWT', badArguments, node);
	const quotaError = quotaValueError(source, tokens, words);
	if (quotaError !== undefined) return checkError(quotaError.message, quotaError.code, node);
	const using = words.indexOf('USING');
	if (words.includes('POLICY') && using >= 0 && tokens[using + 1]?.kind === '(') {
		let depth = 0;
		for (let index = using + 1; index < tokens.length; index++) {
			if (tokens[index].kind === '(') depth++;
			else if (tokens[index].kind === ')' && --depth === 0) {
				const after = words[index + 1];
				if (
					(after === undefined || after === 'TO' || after === 'AS')
					&& words.slice(using + 1, index).some((word, offset) =>
						word === 'AS' && depthAt(tokens, using + 1, using + 1 + offset) === 1
					)
				) {
					return checkError('Top-level aliases are not allowed in row policy filter expressions', badArguments, node);
				}
				break;
			}
		}
	}
	if (words[0] === 'GRANT') {
		let segmentStart = 1;
		for (let index = 1; index <= tokens.length; index++) {
			const isEnd = index === tokens.length
				|| ((tokens[index].kind === ',' || words[index] === 'TO') && depthAt(tokens, 1, index) === 0);
			if (!isEnd) continue;
			const segment = tokens.slice(segmentStart, index);
			const on = segment.findIndex((token) => token.kind === 'ON');
			if (
				on > 0 && segment.slice(0, on).some((token) => token.kind === '(') && segment.slice(on).some((token) =>
					token.kind === '*'
				) && words[index] === 'TO'
			) {
				return syntaxErrorAt(source, tokens[index].start, tokens[index].end);
			}
			if (words[index] === 'TO') break;
			segmentStart = index + 1;
		}
	}
	return undefined;
};

/** The depth of the round brackets at the token `index`, from the token `start` on. */
function depthAt(tokens: readonly CstToken[], start: number, index: number): number {
	let depth = 0;
	for (let position = start; position < index; position++) {
		if (tokens[position].kind === '(') depth++;
		else if (tokens[position].kind === ')') depth--;
	}
	return depth;
}

/** A value of a quota in quotes is a count, or a number of seconds for execution_time. */
function quotaValueError(
	source: string,
	tokens: readonly CstToken[],
	words: readonly string[],
): { message: string; code: string } | undefined {
	if (!words.includes('QUOTA')) return undefined;
	for (let index = 0; index + 2 < tokens.length; index++) {
		if (tokens[index + 1].kind !== '=' || !isToken(tokens[index + 2], 'STRING')) continue;
		const value = stringValue(source, tokens[index + 2]).trim();
		const isTime = words[index] === 'EXECUTION_TIME';
		if (value.startsWith('-') && !isTime) return { message: "Unsigned type must not contain '-' symbol", code: '72' };
		if (!(isTime ? /^\d+(\.\d*)?([KMGTPE]i?)?$/i : /^\d+([KMGTPE]i?)?$/i).test(value)) {
			return { message: 'Cannot parse input: expected eof', code: '27' };
		}
	}
	return undefined;
}

/** DEFAULT, MATERIALIZED and ALIAS take an expression with a value, and no asterisk. */
const defaultAttribute: GrammarCheck = (node, source) => {
	const [keyword, value] = node.children;
	if (!isToken(keyword) || !['DEFAULT', 'MATERIALIZED', 'ALIAS'].includes(keyword.kind) || value === undefined) {
		return undefined;
	}
	const inner = unwrap(value);
	if (isToken(inner, '*') || (isNode(inner, 'operand') && isToken(inner.children.at(-1), '*'))) {
		return syntaxErrorAt(source, nextTokenStart(source, value.end));
	}
	return undefined;
};

/** WITH ROLLUP, WITH CUBE and WITH TOTALS stand once each. */
const select_tail: GrammarCheck = (node, source) => {
	const seen = new Set<string>();
	const words = upperWords(
		source,
		ownTokens(
			node,
			new Set([
				'expression',
				'element',
				'element_list',
				'order_by_clause',
				'limit_section',
				'group_by_clause',
				'window_clause',
			]),
		),
	);
	for (let index = 0; index + 1 < words.length; index++) {
		if (words[index] !== 'WITH') continue;
		if (seen.has(words[index + 1])) return syntaxErrorAt(source, nextTokenStart(source, node.end));
		seen.add(words[index + 1]);
	}
	return undefined;
};

/** The predicate of DELETE and UPDATE has no alias. */
const predicateWithoutAlias = (node: CstNode, source: string) => {
	const where = node.children.findIndex((child) => isToken(child, 'WHERE'));
	const predicate = node.children[where + 1];
	if (where < 0 || predicate === undefined) return undefined;
	const inner = unwrap(predicate);
	const element = isNode(inner, 'operand') && inner.children.length === 3 ? unwrap(inner.children[1]) : undefined;
	if (isNode(element, 'element') && isToken(element.children[1], 'AS')) {
		return syntaxErrorAt(source, nextTokenStart(source, node.end));
	}
	return undefined;
};

/** A SYSTEM command that drops a replica from a ZooKeeper path needs a path below the root. */
const systemArguments: GrammarCheck = (node, source) => {
	const tokens = tokensOf(node);
	const words = upperWords(source, tokens);
	const path = words.indexOf('ZKPATH');
	if (
		words[1] === 'DROP' && path > 0 && isToken(tokens[path + 1], 'STRING')
		&& /^\/*$/.test(stringValue(source, tokens[path + 1]))
	) {
		return checkError('ZooKeeper path in DROP REPLICA is empty or refers to the root', badArguments, node);
	}
	return undefined;
};

/** The partition of a command is a literal, a tuple, a cast of a literal or a query parameter. */
const partition: GrammarCheck = (node, source) => {
	const expression = node.children[0];
	if (!isNode(expression, 'expression')) return undefined;
	const inner = unwrap(expression);
	if (inner.type === 'token') return undefined;
	const [first, second] = inner.children;
	const isAllowed = inner.kind === 'constant'
		|| inner.kind === 'query_parameter'
		|| (inner.kind === 'operand' && (isToken(first, '(') || isToken(first, '[') || isToken(second, 'DOUBLE_COLON')))
		|| (inner.kind === 'expression' && isToken(first, '-'))
		|| (inner.kind === 'special_function' && isToken(first, 'CAST_FUNCTION'))
		|| (inner.kind === 'function_call'
			&& ['tuple', '_CAST'].includes(source.slice(inner.start, tokensOf(inner)[0].end)));
	return isAllowed ? undefined : syntaxErrorAt(source, nextTokenStart(source, node.end));
};

/** A refreshable materialized view takes no POPULATE. */
const refreshWithPopulate = (node: CstNode, source: string) => {
	const words = upperWords(source, ownTokens(node, viewParts));
	if (findNodes(node, 'refresh_clause').length > 0 && words.includes('POPULATE')) {
		return checkError("When creating a refreshable materialized view you can't declare POPULATE", badArguments, node);
	}
	return undefined;
};

const nilUuid = /^0{8}-0{4}-0{4}-0{4}-0{12}$/;

/** A table of a TimeSeries table has no Nil UUID. */
const storage_clause: GrammarCheck = (node, source) => {
	const tokens = tokensOf(node);
	const words = upperWords(source, tokens);
	const inner = words.indexOf('INNER');
	if (
		inner > 0 && words[inner + 1] === 'UUID' && isToken(tokens[inner + 2], 'STRING')
		&& nilUuid.test(stringValue(source, tokens[inner + 2]))
	) {
		return checkError(`${words.slice(0, inner).join(' ')} INNER UUID cannot use a Nil UUID`, badArguments, node);
	}
	if (words[0] === 'ORDER') {
		const expression = node.children[2];
		const operand = isNode(expression) ? unwrap(expression) : undefined;
		const isSingle = isNode(operand, 'operand') && operand.children.length === 3 && isToken(operand.children[0], '(');
		const element = isSingle && isNode(operand)
			? findNodes(operand, 'element').find((item) => isToken(item.children[1], 'AS'))
			: undefined;
		if (element !== undefined) {
			const direction = node.children[3];
			if (isNode(direction) && direction.children.length > 0) return syntaxErrorAtElement(source, direction);
			return syntaxErrorAt(source, nextTokenStart(source, node.end));
		}
	}
	return undefined;
};

/** The groups of the attributes of a column: the null modifier, the default and the attributes in any order. */
const nullWords = new Set(['NULL', 'NOT']);
const defaultWords = new Set(['DEFAULT', 'MATERIALIZED', 'ALIAS', 'EPHEMERAL', 'AUTO_INCREMENT']);

/**
 * The attributes of a column, as IParserColumnDeclaration reads them: COLLATE and NULL or NOT NULL, the default, NULL or
 * NOT NULL, and then COMMENT, CODEC, STATISTICS, TTL, COLLATE, PRIMARY KEY and SETTINGS in any order, each once. NULL
 * and NOT NULL need a type in ALTER.
 */
const column_declaration: GrammarCheck = (node, source, context) => {
	const attributes = findNodes(node, 'column_attribute');
	const hasType = node.children.some((child) => isNode(child, 'data_type'));
	let phase = 0;
	const seen = new Set<string>();
	for (const attribute of attributes) {
		const first = tokensOf(attribute)[0];
		const word = first.kind === 'SETTINGS_BRACKET' ? 'SETTINGS' : source.slice(first.start, first.end).toUpperCase();
		if (nullWords.has(word)) {
			if (phase > 1 || seen.has('NULL')) return syntaxErrorAt(source, first.start, first.end);
			seen.add('NULL');
			continue;
		}
		if (defaultWords.has(word)) {
			if (phase > 1 || seen.has('DEFAULT')) return syntaxErrorAt(source, first.start, first.end);
			seen.add('DEFAULT');
			phase = 1;
			continue;
		}
		if (word === 'COLLATE' && phase === 0 && !seen.has('COLLATE')) {
			seen.add('COLLATE');
			continue;
		}
		if (seen.has(word)) return syntaxErrorAt(source, first.start, first.end);
		seen.add(word);
		phase = 2;
	}
	const isModify = Array.from({ length: context.length }, (_, index) => context.at(index)).some((element) =>
		isToken(element, 'MODIFY')
	);
	if (
		isModify && !hasType
		&& attributes.some((attribute) =>
			nullWords.has(source.slice(attribute.start, tokensOf(attribute)[0].end).toUpperCase())
		)
	) {
		return checkError('NULL / NOT NULL modifier requires an explicit column type', badArguments, node);
	}
	return undefined;
};

/** A comment stands before AS or after the query, not in both places. After a storage, AS takes a query. */
const table_tail: GrammarCheck = (node) => {
	const comments = node.children.filter((child) =>
		child.type === 'node'
		&& (child.kind === 'comment_clause'
			|| child.children.some((inner) => inner.type === 'node' && inner.kind === 'comment_clause'))
	);
	if (comments.length > 1) {
		return checkError('Comment for a table cannot be specified both before and after AS', badArguments, node);
	}
	return undefined;
};

/** The query of a table function view or obfuscate stands only in FROM, in a table function. */
const function_head: GrammarCheck = (node, source, context) => {
	const query = node.children[2];
	if (!isNode(query, 'leading_select')) return undefined;
	for (let index = context.length - 1; index >= 0; index--) {
		const element = context.at(index);
		if (
			element.type === 'token'
			&& (element.kind === 'FROM' || element.kind === 'JOIN' || element.kind === 'TABLE' || element.kind === 'AS'
				|| element.kind === 'DESCRIBE' || element.kind === 'DESC')
		) return undefined;
	}
	const second = tokensOf(query)[1];
	return second === undefined ? undefined : syntaxErrorAt(source, second.start, second.end);
};

/** A name in the quotes of Unicode is not empty. */
const name: GrammarCheck = (node, source) => {
	const token = node.children[0];
	if (isToken(token, 'QUOTED_IDENT') && source.slice(token.start, token.end) === '\u201c\u201d') {
		return syntaxErrorAt(source, token.start, token.end);
	}
	return undefined;
};

/** WITH TIES does not follow a range of LIMIT. */
const limit_clause: GrammarCheck = (node, source) => {
	const tokens = tokensOf(node);
	const words = upperWords(source, tokens);
	const ties = words.indexOf('TIES');
	if (ties > 0 && (words.includes('AFTER') || words.includes('UNTIL'))) {
		return syntaxErrorAt(source, tokens[ties - 1].start, tokens[ties - 1].end);
	}
	return undefined;
};

/** Only DROP takes several tables, and only DETACH takes PERMANENTLY. */
const drop_statement: GrammarCheck = (node, source) => {
	const tokens = ownTokens(node, new Set(['qualified_name', 'on_cluster']));
	const words = upperWords(source, tokens);
	const list = findNodes(node, 'qualified_name_list')[0];
	if (words[0] !== 'DROP' && list !== undefined && tokensOf(list).some((token) => token.kind === ',')) {
		return checkError('Only Support DROP multiple tables currently', '62', node);
	}
	const permanently = words.indexOf('PERMANENTLY');
	if (permanently >= 0 && words[0] !== 'DETACH') {
		return syntaxErrorAt(source, tokens[permanently].start, tokens[permanently].end);
	}
	return undefined;
};

/** Each option of OPTIMIZE stands once. */
const optimize_statement: GrammarCheck = (node, source) => {
	const seen = new Set<string>();
	for (const option of findNodes(node, 'optimize_option')) {
		const first = tokensOf(option)[0];
		const word = source.slice(first.start, first.end).toUpperCase();
		if (seen.has(word)) return syntaxErrorAt(source, first.start, first.end);
		seen.add(word);
	}
	return undefined;
};

/** The objects that each verb of ALTER takes: MATERIALIZE and CLEAR take no constraint. */
const alterObjects: Readonly<Record<string, ReadonlySet<string>>> = {
	CLEAR: new Set(['COLUMN', 'INDEX', 'PROJECTION', 'STATISTICS']),
	MATERIALIZE: new Set(['COLUMN', 'INDEX', 'PROJECTION', 'STATISTICS', 'TTL']),
};

/** The second words of the types of several words, by their first word. */
const typeSuffixes: Readonly<Record<string, ReadonlySet<string>>> = {
	DOUBLE: new Set(['PRECISION']),
	BINARY: new Set(['VARYING', 'LARGE']),
	CHARACTER: new Set(['VARYING', 'LARGE']),
	CHAR: new Set(['VARYING', 'LARGE']),
	NCHAR: new Set(['VARYING', 'LARGE']),
	NATIONAL: new Set(['CHAR', 'CHARACTER']),
	...Object.fromEntries(
		[
			'INT8',
			'INT16',
			'INT32',
			'INT64',
			'INT128',
			'INT256',
			'UINT8',
			'UINT16',
			'UINT32',
			'UINT64',
			'UINT128',
			'UINT256',
			'TINYINT',
			'SMALLINT',
			'MEDIUMINT',
			'INT',
			'INTEGER',
			'BIGINT',
			'INT1',
		].map((name) => [name, new Set(['SIGNED', 'UNSIGNED'])]),
	),
};

/** The kinds of EXPLAIN that take another statement than a query: AST takes every statement, and the others a query, CREATE TABLE, INSERT or SYSTEM. */
const explain_statement: GrammarCheck = (node, source) => {
	const kind = node.children[1];
	const kindWords = isNode(kind) ? upperWords(source, tokensOf(kind)).join(' ') : '';
	const explained = node.children.at(-1);
	if (kindWords === 'AST' || !isNode(explained)) return undefined;
	const first = tokensOf(explained)[0];
	if (first === undefined) return undefined;
	const head = upperWords(source, tokensOf(explained).slice(0, 2)).join(' ');
	const isQuery = isNode(explained.children[0], 'select_statement') || first.kind === '(';
	const isAllowed = isQuery
		|| (kindWords !== 'QUERY TREE'
			&& (/^(CREATE|ATTACH|REPLACE)\b.*TABLE/.test(upperWords(source, tokensOf(explained).slice(0, 5)).join(' '))
				|| head.startsWith('INSERT') || head.startsWith('WITH') || head.startsWith('SYSTEM')));
	if (isAllowed) return undefined;
	const second = tokensOf(explained)[1] ?? first;
	return syntaxErrorAt(source, second.start, second.end);
};

/** An operand that is the name FROM takes no alias without AS. */
const aliased_expression: GrammarCheck = (node, source) => {
	const [value, alias] = node.children;
	if (!isNode(alias) || isToken(alias.children[0], 'AS')) return undefined;
	const inner = unwrap(value);
	if (isToken(inner) && source.slice(inner.start, inner.end).toUpperCase() === 'FROM') {
		return syntaxErrorAt(source, nextTokenStart(source, node.end));
	}
	return undefined;
};

/** The items of a word list at its top level. */
function wordItems(node: CstNode): CstNode[] {
	const list = findNodes(node, 'word_list', (child) => child.kind === 'word_item')[0];
	return list === undefined ? [] : findNodes(list, 'word_item', (child) => child.kind === 'word_item');
}

/** The upper case word of an item that is a bare word, or null. */
function wordOf(source: string, item: CstNode | undefined): string | null {
	if (item === undefined) return null;
	const name = item.children[0];
	if (!isNode(name, 'name')) return null;
	const token = name.children[0];
	return isToken(token) && token.kind !== 'QUOTED_IDENT' ? source.slice(token.start, token.end).toUpperCase() : null;
}

function isStringItem(item: CstNode | undefined): boolean {
	return item !== undefined && tokensOf(item).length === 1 && tokensOf(item)[0].kind === 'STRING';
}

function isBracketItem(item: CstNode | undefined): boolean {
	return item !== undefined && isToken(item.children[0], '(');
}

/** The clauses of CREATE FUNCTION with LANGUAGE WASM, as ParserCreateFunctionQuery reads them. */
const wasmClauses: ReadonlySet<string> = new Set([
	'ABI',
	'FROM',
	'ARGUMENTS',
	'RETURNS',
	'SHA256_HASH',
	'DETERMINISTIC',
	'NOT',
	'SETTINGS',
]);

/**
 * LANGUAGE WASM takes each clause once: ABI with a name, FROM with a string, ARGUMENTS with a list in brackets, and RETURNS
 * with one type, which it needs. Another language takes no clause.
 */
const create_function_statement: GrammarCheck = (node, source) => {
	const items = wordItems(node);
	if (items.length === 0) return undefined;
	const at = (item: CstNode) => syntaxErrorAt(source, tokensOf(item)[0].start, tokensOf(item)[0].end);
	if (wordOf(source, items[0]) !== 'WASM') return items[1] === undefined ? undefined : at(items[1]);
	const seen = new Set<string>();
	for (let index = 1; index < items.length; index++) {
		const word = wordOf(source, items[index]);
		if (word === null || !wasmClauses.has(word)) continue;
		if (seen.has(word)) return at(items[index]);
		seen.add(word);
		const value = items[index + 1];
		if (word === 'ABI' && value !== undefined && wordOf(source, value) === null) return at(value);
		if (word === 'FROM' && value !== undefined && !isStringItem(value)) return at(value);
		if (word === 'ARGUMENTS' && value !== undefined && !isBracketItem(value)) return at(value);
		if (word === 'RETURNS' && value !== undefined && isBracketItem(value)) return at(value);
	}
	if (!seen.has('RETURNS')) return syntaxErrorAt(source, node.end);
	return undefined;
};

/**
 * An element of BACKUP and RESTORE starts with TABLE, DICTIONARY, VIEW, TEMPORARY TABLE, DATABASE, ALL or FROM SNAPSHOT.
 * ON CLUSTER stands before TO or FROM.
 */
const backup_statement: GrammarCheck = (node, source) => {
	const items = wordItems(node);
	const [first] = items;
	if (first === undefined) return undefined;
	const word = wordOf(source, first);
	if (word === null || !['TABLE', 'DICTIONARY', 'VIEW', 'TEMPORARY', 'DATABASE', 'ALL', 'FROM'].includes(word)) {
		return syntaxErrorAt(source, tokensOf(first)[0].start, tokensOf(first)[0].end);
	}
	const direction = isToken(node.children[0], 'RESTORE') ? 'FROM' : 'TO';
	const destination = items.findIndex((item, index) => index > 0 && wordOf(source, item) === direction);
	if (destination < 0) return undefined;
	const after = destination + (isBracketItem(items[destination + 2]) ? 3 : 2);
	const on = items.slice(after).find((item) => wordOf(source, item) === 'ON');
	return on === undefined ? undefined : syntaxErrorAt(source, tokensOf(on)[0].start, tokensOf(on)[0].end);
};

/** DESCRIBE TEMPORARY TABLE takes the name of a table, and no table function or query. */
const describe_statement: GrammarCheck = (node, source) => {
	if (
		!node.children.some((child) =>
			isToken(child, 'TEMPORARY')
			|| (isNode(child) && tokensOf(child).some((token) => token.kind === 'TEMPORARY')
				&& child.kind.includes('TEMPORARY'))
		)
	) return undefined;
	const table = findNodes(node, 'table_source', (child) => child.kind === 'table_source')[0];
	const isName = table !== undefined && table.children.length === 1 && isNode(table.children[0], 'qualified_name');
	return isName ? undefined : syntaxErrorAt(source, node.end);
};

/** A dictionary attribute takes each of its options once, in any order. */
const dictionary_attribute: GrammarCheck = (node, source) => {
	const seen = new Set<string>();
	for (const token of ownTokens(node, new Set(['name', 'data_type', 'expression']))) {
		const word = source.slice(token.start, token.end).toUpperCase();
		if (seen.has(word)) return syntaxErrorAt(source, token.start, token.end);
		seen.add(word);
	}
	return undefined;
};

/** The commands of ALTER stand all in brackets or all without them. */
const alter_commands: GrammarCheck = (node, source) => {
	const isNested = (child: CstNode) => child.kind === 'alter_command' || child.kind === 'modify_query';
	const commands = findNodes(node, 'alter_command', isNested);
	const query = findNodes(node, 'modify_query', isNested)[0];
	const isQueryInBrackets = ownTokens(node, new Set(['alter_command', 'modify_query'])).some((token) =>
		token.kind === '('
	);
	const items = [
		...(query === undefined ? [] : [{ node: query, isInBrackets: isQueryInBrackets }]),
		...commands.map((command) => ({ node: command, isInBrackets: isToken(command.children[0], '(') })),
	];
	items.sort((left, right) => left.node.start - right.node.start);
	const mismatch = items.find((item) => item.isInBrackets !== items[0].isInBrackets);
	return mismatch === undefined ? undefined : syntaxErrorAtElement(source, mismatch.node);
};

/** Tables in brackets join two tables at least. */
const table_source: GrammarCheck = (node, source) => {
	const [first, inner, last] = node.children;
	if (!isToken(first, '(') || !isNode(inner, 'tables') || last === undefined) return undefined;
	return ownTokens(inner, new Set(['table_expression'])).length === 0
		? syntaxErrorAt(source, last.start, last.end)
		: undefined;
};

/** `()` is no statement. */
const non_query_statement: GrammarCheck = (node, source) => {
	const [first, second] = node.children;
	return isToken(first, '(') && second !== undefined ? syntaxErrorAt(source, second.start, second.end) : undefined;
};

/** A query in brackets after the table of an INSERT is the source of the rows, and only FORMAT follows it. */
const insert_statement: GrammarCheck = (node, source) => {
	const columns = node.children.find((child) => isNode(child, 'insert_columns'));
	if (
		!isNode(columns)
		|| !columns.children.some((child) => isNode(child, 'select_no_parens') || isNode(child, 'select_with_parens'))
	) return undefined;
	const sourceNode = node.children.find((child) => isNode(child, 'insert_source'));
	const first = isNode(sourceNode) ? tokensOf(sourceNode)[0] : undefined;
	return first === undefined || first.kind === 'FORMAT' ? undefined : syntaxErrorAt(source, first.start, first.end);
};

/** A map is the value of a setting only with string keys and string values, unless the setting is a query parameter. */
const setting: GrammarCheck = (node, source) => {
	const map = node.children[2];
	if (!isNode(map, 'map_literal') || source.slice(node.start, node.children[0].end).startsWith('param_')) {
		return undefined;
	}
	const tokens = tokensOf(map).slice(1, -1);
	for (const [index, token] of tokens.entries()) {
		const expected = index % 2 === 0 ? 'STRING' : index % 4 === 1 ? ':' : ',';
		if (token.kind !== expected) return syntaxErrorAt(source, token.start, token.end);
	}
	return undefined;
};

export const statementChecks: Record<string, GrammarCheck> = {
	non_query_statement,
	insert_statement,
	table_source,
	alter_commands,
	dictionary_attribute,
	setting,
	aliased_expression,
	drop_statement,
	optimize_statement,
	explain_statement,
	storage_clause,
	column_declaration,
	table_tail,
	function_head,
	name,
	limit_clause,
	partition,
	access_statement,
	delete_statement: predicateWithoutAlias,
	update_statement: predicateWithoutAlias,
	select_tail,
	system_statement,
	show_statement,
	with_element,
	join_clause,
	create_view_statement: create_view_statement_with_refresh,
	alter_command,
	data_type,
	column_attribute,
	create_table_statement,
	window_frame,
	select_with_parens,
	select_core,
	create_function_statement,
	backup_statement,
	describe_statement,
};
