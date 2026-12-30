import {
	childrenOf,
	type FormatDialect,
	type FormatOptions as LayoutOptions,
	type FormatRules,
	formatText as formatWith,
	innermost,
	isOfKind,
	LayoutBuilder,
	quotedNamesOf,
} from '../../../shared/format/format.ts';
import { comment, concat, group, hardLine, indent, join, type Layout, line } from '../../../shared/format/layout.ts';
import { highlightStatement, type HighlightToken } from '../../../shared/highlight.ts';
import type { CstElement, CstNode, CstToken } from '../../../shared/parser/types.ts';
import { type MysqlOptions, parse, tokenize } from './dialect.ts';
import { highlightRules } from './highlight.ts';
import { functionKeywords, spacedFunctionKeywords } from './keywords.ts';

export interface FormatOptions extends LayoutOptions, MysqlOptions {}

const callRules: ReadonlySet<string> = new Set([
	'function_call',
	'aggregate_call',
	'window_function_call',
	'special_function',
	'current_time_value',
	'duality_object',
]);
const optionListRules: ReadonlySet<string> = new Set(['routine_characteristic_list']);

const rules: Omit<FormatRules, 'parse' | 'tokenize'> = {
	highlight: highlightRules,
	punctuation: {},
	attachedParenthesisRules: new Set([
		...callRules,
		'data_type',
		'operand',
		'values_clause_ROW_left_parenthesis_optional_right_parenthesis_list',
		'table_ref',
		'key_part',
		'account_name',
		'create_procedure',
	]),
	attachedRules: new Set([
		'type_size',
		'decimal_pair',
		'number_size',
		'type_length',
		'decimal_size',
		'fractional_seconds_precision',
		'type_arguments',
		'function_parameters',
		'call_statement_optional_left_parenthesis_optional_right_parenthesis',
	]),
	separateWords: new Set(['AS', 'WHEN', ',', 'MATCH', 'AGAINST']),
	quantifiers: new Set(['ANY', 'SOME', 'ALL']),
	tightTokens: {},
	unspacedTokens: new Set(),
	signRules: new Set(['expression', 'bounded_expression', 'operand', 'option_value', 'literal_default']),
	expressionRules: new Set(['expression', 'bounded_expression']),
	breakingOperators: new Set([
		'+',
		'-',
		'*',
		'/',
		'%',
		'^',
		'DIV',
		'MOD',
		'VERTICAL_BAR',
		'AMPERSAND',
		'SHIFT_LEFT',
		'SHIFT_RIGHT',
	]),
	clauseRules: new Set([
		'select_no_parens',
		'simple_select',
		'values_clause',
		'insert_statement',
		'replace_statement',
		'update_statement',
		'delete_statement',
	]),
	columnListRules: new Set([
		'table_element_list_table_element_list',
		'partition_definition_list_partition_definition_list',
	]),
	optionListRules,
	ownLineRules: new Set([...optionListRules, 'routine_body']),
	innerClauseRules: new Set([
		'window_specification_optional_PARTITION_BY_expression_list',
		'window_specification_optional_sort_clause',
		'window_specification_optional_frame_clause',
		'special_function_optional_sort_clause',
		'sort_clause',
	]),
	innerListRules: new Set(['window_specification']),
	breakingParts: {
		create_index_statement: new Set(['ON']),
		table_constraint: new Set(['references_clause', 'table_constraint_optional_list']),
		create_trigger: new Set(['BEFORE', 'AFTER', 'FOR']),
		create_event: new Set([
			'ON',
			'create_event_optional_event_completion',
			'create_event_optional_event_status',
			'create_event_optional_COMMENT_string_constant',
		]),
	},
	queryOwnerRules: new Set([
		'create_table_statement',
		'create_table_body',
		'table_query',
		'view_definition',
		'declaration',
		'explain_statement',
	]),
	listPrefixRules: new Set(),
	itemListRules: new Set(),
	expression: { prefix: 'select ', listRule: 'target_list' },
	isLeadingComment: (text) => /^\/\*!\d*$/.test(text),
};

const clausePartRules: ReadonlySet<string> = new Set([
	'with_clause',
	'from_clause',
	'where_clause',
	'group_clause',
	'having_clause',
	'window_clause',
	'qualify_clause',
	'sort_clause',
	'select_limit',
	'select_into',
	'for_locking_item',
	'select_no_parens_select_tail_part_list',
	'select_clause',
	'select_no_parens',
	'simple_select',
	'values_clause',
]);

/** The rules that chain the commands of ALTER TABLE, with a comma between two commands. */
const alterCommandRules: ReadonlySet<string> = new Set([
	'alter_table_command_list',
	'alter_command_items',
	'alter_option_items',
	'alter_order_items',
]);

/** The start of a version comment `/*!NNNNN`, whose text is SQL, and its end `*\/`. */
function isVersionCommentPart(text: string): boolean {
	return text === '*/' || rules.isLeadingComment?.(text) === true;
}

/** True for an expression that is a column name, with or without its table and schema. */
function isColumnName(expression: CstNode): boolean {
	const inner = innermost(expression);
	return isOfKind(inner, 'column_ref')
		|| (inner.type === 'token' && (inner.tokenClass === 'identifier' || inner.tokenClass === 'quoted_identifier'));
}

/**
 * The result expressions without an alias that are no column name and whose text names their column: in CREATE VIEW and
 * ALTER VIEW without a column list and in CREATE TABLE ... SELECT, and where a quoted name of the statement has the text
 * of the expression, as `d.\`a+1\`` in `SELECT d.\`a+1\` FROM (SELECT a+1 FROM t) d`. MySQL names such a column by the
 * text of its expression. A star over a subquery or a CTE takes the names of the inner select list, so the expressions
 * of every select list of the statement count.
 */
function namingExpressionsOf(source: string, root: CstNode): Set<CstNode> {
	const found = new Set<CstNode>();
	const statement = innermost(root, (node) => node.kind === 'statement');
	const command = statement.type === 'node' ? childrenOf(statement)[0] : undefined;
	if (command === undefined || command.type !== 'node') return found;
	const view = command.kind === 'create_view_statement' || command.kind === 'alter_view_statement'
		? childrenOf(command).find((child) => isOfKind(child, 'view_definition'))
		: undefined;
	const isView = view !== undefined
		&& !childrenOf(view).some((child) => child.type === 'node' && child.kind.endsWith('name_list_in_parentheses'));
	const body = command.kind === 'create_table_statement'
		? childrenOf(command).find((child) => isOfKind(child, 'create_table_body'))
		: undefined;
	const isTableFromQuery = body !== undefined
		&& childrenOf(body).some((child) =>
			isOfKind(innermost(child, (node) => node.kind === 'table_query'), 'table_query')
		);
	const quotedNames = quotedNamesOf(source, command);
	if (!isView && !isTableFromQuery && quotedNames.size === 0) return found;
	const isNamedByText = (expression: CstNode) =>
		isView || isTableFromQuery || quotedNames.has(source.slice(expression.start, expression.end));
	const pending: CstElement[] = [command];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === 'target_el') {
			const [expression, alias] = element.children;
			if (
				isOfKind(expression, 'expression') && (alias === undefined || alias.start === alias.end)
				&& !isColumnName(expression) && isNamedByText(expression)
			) found.add(expression);
		}
		pending.push(...element.children);
	}
	return found;
}

/** The options whose value is a word that a reader reads as a keyword, such as DYNAMIC in `ROW_FORMAT = DYNAMIC`. */
const wordOptions: ReadonlySet<string> = new Set(['ROW_FORMAT', 'INSERT_METHOD', 'ALGORITHM', 'LOCK']);

/** The keyword tokens that the parser reads as a name in the value of an option of `wordOptions`. */
function optionWordsOf(source: string, root: CstNode): CstToken[] {
	const found: CstToken[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		pending.push(...element.children);
		if (element.kind !== 'definition_option') continue;
		const [name, ...rest] = childrenOf(element);
		const value = innermost(rest[rest.length - 1] ?? name);
		if (
			isOfKind(name, 'option_name') && wordOptions.has(source.slice(name.start, name.end).toUpperCase())
			&& value.type === 'token' && value.tokenClass === 'keyword'
		) found.push(value);
	}
	return found;
}

type Comments = ConstructorParameters<typeof LayoutBuilder>[3];

/**
 * The block comments before a token up to the last start `/*!NNNNN` or end `*\/` of a version comment moved to the
 * token before it. There they stay on the line of that token, so a layout cannot move a comma or a line comment
 * across them, and a second run finds them in the same place.
 */
function withVersionPartsMoved(source: string, comments: Comments, tokens: readonly CstToken[]): Comments {
	const after = new Map(comments.after);
	const before = new Map(comments.before);
	for (let index = 1; index < tokens.length; index++) {
		const trivia = before.get(tokens[index]) ?? [];
		let count = 0;
		for (let item = 0; item < trivia.length && trivia[item].kind === 'block_comment'; item++) {
			if (isVersionCommentPart(source.slice(trivia[item].start, trivia[item].end))) count = item + 1;
		}
		if (count === 0) continue;
		after.set(tokens[index - 1], [...(after.get(tokens[index - 1]) ?? []), ...trivia.slice(0, count)]);
		before.set(tokens[index], trivia.slice(count));
	}
	return { after, before };
}

class MysqlLayout extends LayoutBuilder {
	readonly namingExpressions: ReadonlySet<CstNode>;

	constructor(...[rules, source, options, comments, statement, tokens]: ConstructorParameters<typeof LayoutBuilder>) {
		super(
			rules,
			source,
			options,
			withVersionPartsMoved(source, comments, [
				...tokens,
				...(statement.terminator !== undefined ? [statement.terminator] : []),
			]),
			statement,
			tokens,
		);
		this.namingExpressions = namingExpressionsOf(source, statement.cst);
		if (options.keywordCase !== 'preserve') {
			for (const token of optionWordsOf(source, statement.cst)) this.keywords.add(token.start);
			// The names of the types are keyword tokens, so the keyword case changes them too.
			const classes: HighlightToken[] = [];
			highlightStatement(rules.highlight, source, statement, classes);
			for (const token of classes) {
				if (token.class === 'type' && this.tokensByStart.get(token.start)?.tokenClass === 'keyword') {
					this.keywords.add(token.start);
				}
			}
		}
	}

	/** The result expression that names its column, when the element is one or holds one as its only child. */
	namingExpressionIn(element: CstElement): CstNode | undefined {
		for (let current = element; current.type === 'node';) {
			if (this.namingExpressions.has(current)) return current;
			const children = childrenOf(current);
			if (children.length !== 1) return undefined;
			current = children[0];
		}
		return undefined;
	}

	/**
	 * A result expression that names its column keeps its text. A statement without clauses, such as `DROP TABLE a, b`,
	 * breaks at its commas only when it does not fit.
	 */
	override build(element: CstElement): Layout {
		const expression = this.namingExpressionIn(element);
		if (expression !== undefined) return this.verbatim(expression);
		return isOfKind(element, 'statement_or_empty') ? group(super.build(element)) : super.build(element);
	}

	override content(element: CstElement): Layout {
		return this.namingExpressionIn(element) !== undefined ? this.build(element) : super.content(element);
	}

	/**
	 * The start and the end of a version comment, and a block comment inside it, stay on the line of their token. A space
	 * follows the start, because a digit directly after `/*!80000` would become a part of the version.
	 */
	override commentsAfter(token: CstToken): Layout[] {
		const trivia = this.comments.after.get(token) ?? [];
		let end = -1;
		trivia.forEach((item, index) => {
			if (this.textOf(item) === '*/') end = index;
		});
		const result: Layout[] = [];
		let inline: string[] = [];
		const flush = (): void => {
			if (inline.length > 0) result.push(' ', inline.join(' '));
			inline = [];
		};
		trivia.forEach((item, index) => {
			const text = this.textOf(item).trimEnd();
			if (item.kind === 'block_comment' && (index < end || isVersionCommentPart(text))) {
				inline.push(text);
				return;
			}
			flush();
			result.push(comment(text, 'lineEnd'));
		});
		const last = inline[inline.length - 1];
		flush();
		if (last !== undefined && last !== '*/') result.push(' ');
		return result;
	}

	/**
	 * The space before `(` after a built-in function name such as COUNT stays as the source has it, because it decides
	 * whether the name is a call or a name. The same holds for any call, so that a layout never changes a call. A
	 * variable, an account name, a character set introducer, `.` and `:`, as in the host and port of CLONE, keep their
	 * space too.
	 */
	override separator(left: CstElement, right: CstElement, parent: CstNode): string {
		const previous = this.tokensByEnd.get(left.end);
		const next = this.tokensByStart.get(right.start);
		if (previous !== undefined && next !== undefined) {
			// The start of a version comment brings its own space.
			const lastAfter = this.comments.after.get(previous)?.at(-1);
			if (
				lastAfter !== undefined && lastAfter.kind === 'block_comment'
				&& rules.isLeadingComment?.(this.textOf(lastAfter)) === true
			) return '';
			const gap = previous.end !== next.start ? ' ' : '';
			if (
				previous.kind === '.' || next.kind === '.' || previous.kind === ':' || next.kind === ':'
				|| previous.kind === 'AT_AT' || previous.kind === 'AT_SIGN' || previous.kind === 'CHARSET_INTRODUCER'
			) return gap;
			if (parent.kind === 'account_name' && (next.kind === 'USER_VARIABLE' || next.kind === 'AT_SIGN')) return gap;
			if (next.kind === '(' && (previous.tokenClass === 'identifier' || previous.tokenClass === 'keyword')) {
				const word = this.textOf(previous).toUpperCase();
				if (callRules.has(parent.kind) || functionKeywords.has(word) || spacedFunctionKeywords.has(word)) return gap;
			}
		}
		return super.separator(left, right, parent);
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		switch (node.kind) {
			case 'values_clause':
				return [this.rows(children[0], this.partsOf(children[1] as CstNode), children[1] as CstNode)];
			case 'select_no_parens':
				return children.flatMap((child) => this.clausePart(child));
			case 'simple_select': {
				if (!this.isToken(children[0], 'SELECT')) {
					if (children[0].type === 'token' || children.length === 1) return [this.sequence(children, node)];
					// A set operation nests to the left, once per operation.
					const operations: { node: CstNode; children: readonly CstElement[] }[] = [{ node, children }];
					for (;;) {
						const left = this.clauseStatement(operations[operations.length - 1].children[0]);
						const leftChildren = left === undefined ? [] : childrenOf(left);
						if (left?.kind !== 'simple_select' || leftChildren[0].type === 'token' || leftChildren.length === 1) break;
						operations.push({ node: left, children: leftChildren });
					}
					result.push(...this.clauses(operations[operations.length - 1].children[0]));
					for (const operation of operations.reverse()) {
						const right = operation.children.length - 1;
						result.push(
							this.sequence(operation.children.slice(1, right), operation.node),
							...this.clauses(operation.children[right]),
						);
					}
					return result;
				}
				const targets = children.findIndex((child) => isOfKind(child, 'target_list'));
				result.push(this.clause(children.slice(0, targets + 1), node));
				for (const child of children.slice(targets + 1)) result.push(...this.clausePart(child));
				return result;
			}
			case 'insert_statement':
			case 'replace_statement':
				return this.insert(node, children);
			case 'update_statement': {
				const start = this.clausePartOf(children[0])?.kind === 'with_clause' ? 1 : 0;
				if (start === 1) result.push(...this.clausePart(children[0]));
				const list = children.findIndex((child) => isOfKind(child, 'from_list'));
				result.push(...this.tableLines(children.slice(start, list), children[list] as CstNode, node));
				result.push(this.clause(children.slice(list + 1, list + 3), node));
				for (const child of children.slice(list + 3)) result.push(...this.clausePart(child));
				return result;
			}
			default: {
				// DELETE: the words up to the tables, then FROM or USING with the tables and the joins, then the other clauses.
				const start = this.clausePartOf(children[0])?.kind === 'with_clause' ? 1 : 0;
				if (start === 1) result.push(...this.clausePart(children[0]));
				const rest = childrenOf(children[children.length - 1] as CstNode);
				const words = children.slice(start, -1);
				const list = rest.findIndex((child) => isOfKind(child, 'from_list'));
				if (list >= 0) {
					result.push(group(this.sequence([...words, ...rest.slice(0, list - 1)], node)));
					result.push(...this.tableLines([rest[list - 1]], rest[list] as CstNode, node));
					for (const child of rest.slice(list + 1)) result.push(...this.clausePart(child));
					return result;
				}
				const clauses = rest.findIndex((child) => this.clausePartOf(child) !== undefined);
				const end = clauses < 0 ? rest.length : clauses;
				result.push(this.sequence([...words, ...rest.slice(0, end)], node));
				for (const child of rest.slice(end)) result.push(...this.clausePart(child));
				return result;
			}
		}
	}

	/** INSERT and REPLACE: the target with its columns, then the rows, SET or the query, then ON DUPLICATE KEY UPDATE. */
	insert(node: CstNode, children: readonly CstElement[]): Layout[] {
		const restIndex = children.findIndex((child) => isOfKind(child, 'insert_rest'));
		const rest = children[restIndex] as CstNode;
		const parts = childrenOf(rest);
		const columns = isOfKind(parts[0], 'insert_column_list') ? 1 : 0;
		const result: Layout[] = [this.sequence([...children.slice(0, restIndex), ...parts.slice(0, columns)], node)];
		const body = parts.slice(columns);
		if (this.isToken(body[0], 'VALUES') || this.isToken(body[0], 'VALUE')) {
			const rows = this.rows(body[0], this.partsOf(body[1] as CstNode), rest);
			result.push(body.length > 2 ? concat([rows, ' ', this.sequence(body.slice(2), rest)]) : rows);
		} else if (this.isToken(body[0], 'SET')) {
			const set = this.clause(body.slice(0, 2), rest);
			result.push(body.length > 2 ? concat([set, ' ', this.sequence(body.slice(2), rest)]) : set);
		} else {
			result.push(...this.clauses(body[0]));
		}
		for (const child of children.slice(restIndex + 1)) {
			result.push(this.clause(childrenOf(child as CstNode), child as CstNode));
		}
		return result;
	}

	/** VALUES or VALUE and its rows, all on one line when they fit, otherwise one row per line. */
	rows(word: CstElement, elements: readonly CstElement[], parent: CstNode): Layout {
		const rows: Layout[] = [];
		let row: CstElement[] = [];
		const flush = (): void => {
			if (row.length > 0) rows.push(row.length === 1 ? this.build(row[0]) : this.sequence(row, parent));
			row = [];
		};
		for (const element of elements) {
			if (!this.isToken(element, ',')) {
				row.push(element);
				continue;
			}
			flush();
			rows[rows.length - 1] = concat([rows[rows.length - 1], this.build(element)]);
		}
		flush();
		return rows.length === 1
			? concat([this.build(word), ' ', rows[0]])
			: group(this.build(word), indent(line, join(rows, line)));
	}

	/** The clause of `clausePartRules` that the element holds, or undefined. */
	clausePartOf(element: CstElement): CstNode | undefined {
		const inner = innermost(element, (node) => clausePartRules.has(node.kind));
		return inner.type === 'node' && clausePartRules.has(inner.kind) ? inner : undefined;
	}

	clausePart(element: CstElement): Layout[] {
		const node = innermost(element, (inner) => clausePartRules.has(inner.kind));
		if (node.type === 'token') return [this.build(node)];
		const children = childrenOf(node);
		switch (node.kind) {
			case 'with_clause': {
				const list = children[children.length - 1] as CstNode;
				return [concat([this.sequence(children.slice(0, -1), node), ' ', this.sequence(this.partsOf(list), list)])];
			}
			case 'from_clause':
				return isOfKind(children[1], 'from_list')
					? this.tableLines(children.slice(0, 1), children[1], node)
					: [this.sequence(children, node)];
			case 'where_clause':
			case 'having_clause':
			case 'window_clause':
			case 'qualify_clause':
			case 'sort_clause':
				return [this.clause(children, node)];
			case 'group_clause': {
				const list = children.findIndex((child) => child.type === 'node' && child.kind.endsWith('_list'));
				const clause = this.clause(children.slice(0, list + 1), node);
				return [
					list === children.length - 1 ? clause : concat([clause, ' ', this.sequence(children.slice(list + 1), node)]),
				];
			}
			case 'select_limit':
				// `LIMIT 5, 10` breaks after its comma only when it does not fit.
				return [group(this.build(node))];
			case 'select_no_parens_select_tail_part_list':
				return this.partsOf(node).flatMap((child) => this.clausePart(child));
			case 'select_clause':
			case 'select_no_parens':
			case 'simple_select':
			case 'values_clause':
				return this.clauses(node);
			default:
				return [this.build(node)];
		}
	}

	/** The words and a list of tables: one entry per join, and the joins stand at the level of the clause. */
	tableLines(words: readonly CstElement[], list: CstNode, parent: CstNode): Layout[] {
		const items = this.partsOf(list);
		if (items.length > 1) return [group(this.sequence(words, parent), indent(line, this.sequence(items, list)))];
		const [first, ...joins] = this.joins(items[0]);
		return [words.length === 0 ? first : concat([this.sequence(words, parent), ' ', first]), ...joins];
	}

	/**
	 * The first table of a FROM item, and then each join. A join without ON or USING nests to the right and a join with
	 * them to the left, once per join, so the walk uses its own stack.
	 */
	joins(element: CstElement): Layout[] {
		const lines: Layout[] = [];
		type Part = { readonly line: Layout } | {
			readonly table: CstElement;
			readonly words: readonly CstElement[];
			readonly parent: CstNode | undefined;
		};
		const pending: Part[] = [{ table: element, words: [], parent: undefined }];
		while (pending.length > 0) {
			const part = pending.pop() as Part;
			if ('line' in part) {
				lines.push(part.line);
				continue;
			}
			const { table, words, parent } = part;
			const inner = innermost(table, (node) => node.kind === 'join_expression');
			if (!isOfKind(inner, 'join_expression')) {
				lines.push(
					words.length === 0 || parent === undefined
						? this.build(table)
						: concat([this.sequence(words, parent), ' ', this.build(table)]),
				);
				continue;
			}
			const children = childrenOf(inner);
			const qualifier = children[children.length - 1];
			if (!isOfKind(qualifier, 'join_qual')) {
				pending.push({ table: qualifier, words: children.slice(1, -1), parent: inner });
			} else {
				const [keyword, condition] = childrenOf(qualifier);
				const isCondition = this.isToken(keyword, 'ON');
				const sequence = this.sequence(isCondition ? children.slice(1, -1) : children.slice(1), inner);
				pending.push({
					line: isCondition
						? group(sequence, indent(line, this.build(keyword), ' ', this.content(condition)))
						: sequence,
				});
			}
			pending.push({ table: children[0], words, parent });
		}
		return lines;
	}

	caseExpression(node: CstNode, children: readonly CstElement[]): Layout {
		const list = children.findIndex((child) => isOfKind(child, 'case_expression_when_clause_list'));
		const lines = [...this.partsOf(children[list] as CstNode), ...children.slice(list + 1, -1)];
		return group(
			this.sequence(children.slice(0, list), node),
			indent(...lines.flatMap((child): Layout[] => [line, this.build(child)])),
			line,
			this.build(children[children.length - 1]),
		);
	}

	layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		if (node.kind === 'case_expression') return this.caseExpression(node, children);
		if (node.kind === 'join_expression') return group(indent(join(this.joins(node), line)));
		if (node.kind === 'create_table_body' && isOfKind(children[0], 'table_element_list')) {
			return this.tableBody(node, children);
		}
		if (
			node.kind === 'alter_table_command_list' && children.length === 1 && !isOfKind(children[0], 'alter_table_command')
		) return this.alterCommands(node);
		if (node.kind === 'create_trigger' || node.kind === 'create_event') return this.program(node, children);
		if (node.kind === 'load_statement') return this.load(node, children);
		if (node.kind === 'routine_tail') {
			return concat(children.flatMap((child): Layout[] => [hardLine, this.build(child)]));
		}
		if (node.kind === 'case_statement') {
			const branches = children.length - 1;
			return concat([this.sequence(children.slice(0, branches), node), hardLine, this.build(children[branches])]);
		}
		// The handler of a declaration stays on its line.
		if (node.kind === 'declaration') return this.sequence(children, node);
		if (children.some((child) => isOfKind(child, 'program_statement_list') || isOfKind(child, 'declaration_list'))) {
			return this.body(node, children);
		}
		return undefined;
	}

	/** The columns and the constraints of CREATE TABLE, one per line, then the table options, the partitions and the query. */
	tableBody(node: CstNode, children: readonly CstElement[]): Layout {
		const parts: Layout[] = [this.build(children[0])];
		for (const child of children.slice(1)) {
			const inner = innermost(child, (inside) => inside.kind === 'definition_option_list');
			if (isOfKind(inner, 'definition_option_list')) parts.push(' ', this.tableOptions(inner));
			else {parts.push(
					hardLine,
					...this.clauses(child).flatMap((clause, index): Layout[] => (index === 0 ? [clause] : [hardLine, clause])),
				);}
		}
		return concat(parts);
	}

	/** The options of a table on one line when they fit, otherwise each further option on a line of its own. */
	tableOptions(list: CstNode): Layout {
		const items: Layout[] = [];
		for (const part of this.partsOf(list)) {
			if (this.isToken(part, ',')) items[items.length - 1] = concat([items[items.length - 1], this.build(part)]);
			else items.push(this.build(part));
		}
		return group(indent(join(items, line)));
	}

	/** The header of CREATE TRIGGER or CREATE EVENT, which breaks when it is long, and the body on a line of its own. */
	program(node: CstNode, children: readonly CstElement[]): Layout {
		const body = children.length - 1;
		const header = this.statement({
			...node,
			children: children.slice(0, this.isToken(children[body - 1], 'DO') ? body - 1 : body),
		});
		if (!this.isToken(children[body - 1], 'DO')) return concat([header, hardLine, this.build(children[body])]);
		return concat([header, hardLine, this.build(children[body - 1]), indent(hardLine, this.build(children[body]))]);
	}

	/** LOAD DATA and LOAD XML: the source, then INTO and each part after the table on a line of its own when it is long. */
	load(node: CstNode, children: readonly CstElement[]): Layout {
		const into = children.findIndex((child) => this.isToken(child, 'INTO'));
		const table = children.findIndex((child, index) => index > into && isOfKind(child, 'qualified_name'));
		const breaking = new Set<CstElement>([
			children[into],
			...children.slice(table + 1).filter((child) =>
				!this.isToken(innermost(childrenOf(child as CstNode)[0] ?? child), 'PARTITION')
			),
		]);
		return group(
			this.sequence(children.slice(0, into), node),
			indent(line, this.sequence(children.slice(into), node, (element) => breaking.has(element))),
		);
	}

	/** The commands of ALTER TABLE, one per line when there are more than one. */
	alterCommands(node: CstNode): Layout {
		const items: CstElement[] = [];
		const pending: CstElement[] = [node];
		while (pending.length > 0) {
			const element = pending.pop() as CstElement;
			if (element.type === 'node' && alterCommandRules.has(element.kind)) {
				const children = childrenOf(element);
				for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]);
			} else {
				items.push(element);
			}
		}
		if (items.length === 1) return this.build(items[0]);
		const lines: Layout[] = [];
		for (const item of items) {
			if (this.isToken(item, ',')) lines[lines.length - 1] = concat([lines[lines.length - 1], this.build(item)]);
			else lines.push(group(this.build(item)));
		}
		return indent(hardLine, join(lines, hardLine));
	}

	/** A compound statement: the statements of each list indented on lines of their own, and the words after a list on a new line. */
	body(node: CstNode, nodeChildren: readonly CstElement[]): Layout {
		// The branches of IF and CASE nest to the right, once per branch.
		const children = [...nodeChildren];
		for (let last = children[children.length - 1]; isOfKind(last, node.kind); last = children[children.length - 1]) {
			children.splice(-1, 1, ...childrenOf(last));
		}
		const parts: Layout[] = [];
		let words: CstElement[] = [];
		let isAfterList = false;
		const flush = (): void => {
			if (words.length > 0) parts.push(this.sequence(words, node));
			words = [];
		};
		for (const child of children) {
			if (isOfKind(child, 'program_statement_list') || isOfKind(child, 'declaration_list')) {
				flush();
				parts.push(indent(...this.partsOf(child).flatMap((item): Layout[] => [hardLine, this.build(item)])));
				isAfterList = true;
				continue;
			}
			if (isAfterList) {
				parts.push(hardLine);
				isAfterList = false;
			}
			words.push(child);
		}
		flush();
		return concat(parts);
	}
}

const mysqlFormat: FormatDialect = { rules: { ...rules, parse, tokenize }, builder: MysqlLayout };

/**
 * Formats a MySQL SQL text. See `formatText` of the shared formatter. `sqlMode` and `version` read the text as `parse` does.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	const { sqlMode, version } = options;
	const dialect = sqlMode === undefined && version === undefined
		? mysqlFormat
		: {
			...mysqlFormat,
			rules: {
				...mysqlFormat.rules,
				parse: (text: string) => parse(text, { sqlMode, version }),
				tokenize: (text: string) => tokenize(text, { sqlMode, version }),
			},
		};
	return formatWith(dialect, source, options, onKept);
}

/**
 * Formats a MySQL SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments, optimizer hints and version comments stay. A statement with a syntax error keeps its text, and the
 * statements around it are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
