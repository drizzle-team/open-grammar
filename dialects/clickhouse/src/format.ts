import { tokensOf } from '../../../shared/ast/cst.ts';
import {
	childrenOf,
	type FormatDialect,
	type FormatOptions as LayoutOptions,
	type FormatRules,
	formatText as formatWith,
	innermost,
	isOfKind,
	LayoutBuilder,
} from '../../../shared/format/format.ts';
import { concat, exactText, group, hardLine, indent, join, type Layout, line } from '../../../shared/format/layout.ts';
import type { CstElement, CstNode, CstToken } from '../../../shared/parser/types.ts';
import { type ClickhouseOptions, parse, tokenize } from './dialect.ts';
import { highlightRules } from './highlight.ts';

export interface FormatOptions extends LayoutOptions, ClickhouseOptions {}

const rules: Omit<FormatRules, 'parse' | 'tokenize'> = {
	highlight: highlightRules,
	punctuation: { LEFT_BRACE: '{', RIGHT_BRACE: '}', DOUBLE_COLON: '::', QUESTION: '?', ARROW: '->' },
	attachedParenthesisRules: new Set([
		'function_head',
		'special_function',
		'table_function',
		'data_type',
		'columns_matcher',
		'column_transformer',
		'column_attribute',
		'table_element',
		'insert_target',
		'engine_clause_optional_left_parenthesis_optional_right_parenthesis',
		'key_value_function',
		'key_value_pair',
		'dictionary_clause',
		'alter_command',
	]),
	attachedRules: new Set(['engine_clause_optional_left_parenthesis_optional_right_parenthesis']),
	separateWords: new Set(['AS', 'WHEN', ',', 'VALUES']),
	quantifiers: new Set(['ANY', 'SOME', 'ALL']),
	tightTokens: {},
	unspacedTokens: new Set(['::']),
	signRules: new Set(['expression', 'between_bound', 'operand', 'type_argument', 'key_value_pair']),
	expressionRules: new Set(['expression', 'between_bound']),
	breakingOperators: new Set(['+', '-', '*', '/', '%', 'MOD', 'DIV', 'CONCAT']),
	clauseRules: new Set([
		'select_no_parens',
		'simple_select',
		'select_core',
		'set_operation',
		'leading_select',
		'query_statement',
		'insert_statement',
		'delete_statement',
		'update_statement',
	]),
	columnListRules: new Set([
		'table_elements',
		'create_dictionary_statement_optional_left_parenthesis_list_optional_right_parenthesis_dictionary_clauses_optional_dictionary_attribute_list',
	]),
	optionListRules: new Set(),
	ownLineRules: new Set(),
	innerClauseRules: new Set([
		'window_specification_optional_PARTITION_BY_element_list',
		'window_specification_optional_ORDER_BY_order_by_list',
		'window_specification_optional_window_frame',
	]),
	innerListRules: new Set(['window_specification']),
	breakingParts: {
		alter_table_statement: new Set(['alter_commands', 'settings_clause']),
	},
	queryOwnerRules: new Set(['explain_statement', 'create_source', 'modify_query', 'describe_statement']),
	listPrefixRules: new Set(),
	itemListRules: new Set(),
	expression: { prefix: 'select ', listRule: 'select_items' },
	// `#` alone is no comment: a space or `!` must follow it.
	commentText: (text) => (text.trimEnd() === '#' ? '# ' : text.trimEnd()),
};

/** The parts of a table, a view and a dictionary that stand on lines of their own after the columns. */
const definitionLineRules: ReadonlySet<string> = new Set([
	'storage_part',
	'storage',
	'sql_security',
	'table_tail',
	'comment_clause',
	'create_source',
	'refresh_clause',
	'create_view_statement_optional_refresh_clause',
	'create_view_statement_optional_view_population',
	'create_view_statement_optional_sql_security',
	'create_view_statement_optional_comment_clause',
	'table_definition_optional_sql_security',
	'table_definition_optional_table_tail',
	'dictionary_clauses',
]);

/** True for an operand that is a literal or a single token. A literal before `::` becomes the text of the cast, and that text names the result column. */
function isLiteralOperand(element: CstElement): boolean {
	const first = innermost(element);
	if (first.type === 'token') return true;
	const firstChild = childrenOf(first)[0];
	return isOfKind(first, 'constant')
		|| (firstChild?.type === 'token'
			&& (firstChild.kind === '(' || firstChild.kind === '[' || firstChild.kind === 'ARRAY'));
}

/** True for the text of a token that the token filter made from two words. */
function isPhrase(text: string): boolean {
	return /[^\w]/.test(text);
}

class ClickhouseLayout extends LayoutBuilder {
	/** The token before the inline data of an INSERT, and the data token. */
	dataBefore: CstToken | undefined;
	data: CstToken | undefined;

	constructor(...[rules, source, options, comments, statement, tokens]: ConstructorParameters<typeof LayoutBuilder>) {
		super(rules, source, options, comments, statement, tokens);
		// The server keeps the case of a function name in the arguments of CODEC and STATISTICS, also of the operator NOT.
		// These words keep their case.
		const pending: CstElement[] = [statement.cst];
		while (pending.length > 0) {
			const element = pending.pop() as CstElement;
			if (element.type === 'token') {
				this.keywords.delete(element.start);
				continue;
			}
			const codec = element.children.findIndex((child) =>
				child.type === 'token' && (child.kind === 'CODEC' || child.kind === 'STATISTICS')
			);
			for (const [index, child] of element.children.entries()) {
				if (codec >= 0 && index > codec) pending.push(...tokensOf(child));
				else if (child.type === 'node') pending.push(child);
			}
		}
		// The token filter makes one token of two words, such as IN PARTITION. The keyword case changes each word.
		for (const token of tokens) {
			if (!this.keywords.has(token.start) || !isPhrase(this.textOf(token))) continue;
			const words = this.rules.tokenize(this.textOf(token)).tokens.filter((word) => !word.isTrivia);
			for (const word of words.slice(1)) this.keywords.add(token.start + word.start);
		}
		const index = tokens.findIndex((token) => token.kind === 'INSERT_DATA');
		if (index > 0) {
			this.data = tokens[index];
			this.dataBefore = tokens[index - 1];
		}
	}

	/**
	 * The inline data of an INSERT keeps its bytes, and so does the text between it and the token before it, where the
	 * client finds the start of the data. After VALUES, white space alone becomes one space, because the format of the
	 * rows skips it.
	 */
	override token(token: CstToken): Layout {
		if (token === this.data) return '';
		if ((token !== this.dataBefore || this.data === undefined) && !this.keywords.has(token.start)) {
			return super.token(token);
		}
		const text = this.wordsOf(token);
		if (token !== this.dataBefore || this.data === undefined) return this.withComments(token, text, token);
		const gap = this.source.slice(token.end, this.data.start);
		const isValues = token.kind === 'VALUES' && gap.trim() === '';
		return this.withComments(token, exactText(`${text}${isValues ? ' ' : gap}${this.textOf(this.data)}`), this.data);
	}

	/** The text of a token with the keyword case, word by word. The text between two words stays. */
	wordsOf(token: CstToken): string {
		const text = this.textOf(token);
		if (!this.keywords.has(token.start)) return text;
		if (!isPhrase(text)) return this.options.keywordCase === 'upper' ? text.toUpperCase() : text.toLowerCase();
		return this.rules
			.tokenize(text)
			.tokens.map((word) => {
				const part = text.slice(word.start, word.end);
				return word.isTrivia ? part : this.options.keywordCase === 'upper' ? part.toUpperCase() : part.toLowerCase();
			})
			.join('');
	}

	override separator(left: CstElement, right: CstElement, parent: CstNode): string {
		const previous = this.tokensByEnd.get(left.end);
		const next = this.tokensByStart.get(right.start);
		if (next !== undefined && next === this.data) return '';
		if (previous !== undefined && next !== undefined) {
			const before = this.kindOf(previous);
			const after = this.kindOf(next);
			if (parent.kind === 'word_list' && after === '(') return previous.end === next.start ? '' : ' ';
			if (after === '[' && right.type === 'node' && before !== '(' && before !== '[') return ' ';
			if (before === '{' || after === '}' || before === 'DOUBLE_AT') return '';
			if (after === ':' && parent.kind !== 'expression') return '';
			// A subcolumn `a.:Int64`, `a.^b` and `a.@b`.
			if (parent.kind === 'operand' && (before === ':' || before === '^' || before === 'AT_SIGN')) return '';
			// The name and the host of a user, as `u@'%'`, keep the space that the source has.
			if (before === 'AT_SIGN' || after === 'AT_SIGN') return previous.end === next.start ? '' : ' ';
			if (parent.kind === 'group_by_clause' && after === '(' && (before === 'ROLLUP' || before === 'CUBE')) return '';
		}
		return super.separator(left, right, parent);
	}

	/** The ternary breaks before `?` and `:`. */
	override expression(node: CstNode): Layout {
		const children = childrenOf(node);
		if (children.length === 5 && this.isToken(children[1], '?')) {
			const [condition, question, then, colon, otherwise] = children;
			return group(
				this.build(condition),
				indent(line, this.build(question), ' ', this.build(then), line, this.build(colon), ' ', this.build(otherwise)),
			);
		}
		return super.expression(node);
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		switch (node.kind) {
			case 'query_statement':
				return [...this.clauses(children[0]), ...this.outputClauses(children[1])];
			case 'select_no_parens':
				return this.clauses(children[0]);
			case 'simple_select':
				return this.simpleSelect(node, children);
			case 'select_core':
				return this.selectCore(node, children);
			case 'set_operation':
			case 'leading_select':
				return children.length === 1 ? this.clauses(children[0]) : this.setOperation(node, children);
			case 'insert_statement':
				return this.insert(node, children);
			default:
				return this.write(node, children);
		}
	}

	/** INTO OUTFILE, FORMAT and SETTINGS after a statement, each on a line of its own. */
	outputClauses(element: CstElement): Layout[] {
		if (element.type === 'token' || element.kind === 'into_outfile' || element.kind === 'format_clause') {
			return [this.build(element)];
		}
		const result: Layout[] = [];
		const parts = childrenOf(element);
		for (let index = 0; index < parts.length; index++) {
			if (this.isToken(parts[index], 'SETTINGS')) {
				result.push(this.clause(parts.slice(index, index + 2), element));
				index++;
			} else {
				result.push(...this.outputClauses(parts[index]));
			}
		}
		return result;
	}

	simpleSelect(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result = this.clauses(children[0]);
		for (let index = 1; index < children.length; index++) {
			const child = children[index];
			if (this.isToken(child, 'SETTINGS')) {
				result.push(this.clause(children.slice(index, index + 2), node));
				index++;
			} else {
				for (const step of childrenOf(child as CstNode)) result.push(this.pipeStep(step as CstNode));
			}
		}
		return result;
	}

	/** `|> WHERE x`, `|> SELECT a` and the other operators of the pipe syntax. */
	pipeStep(step: CstNode): Layout {
		const parts = childrenOf(step);
		const last = parts[parts.length - 1];
		if (parts.length === 3 && last.type === 'node' && (last.kind === 'element' || last.kind === 'select_list')) {
			return this.clause(parts, step);
		}
		return this.sequence(parts, step);
	}

	selectCore(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		let index = 0;
		for (
			;
			index < children.length && !this.isToken(children[index], 'SELECT')
			&& !this.isToken(children[index], 'IMPLICIT_SELECT');
			index++
		) {
			const child = children[index];
			if (isOfKind(child, 'select_tail')) break;
			result.push(...this.clausePart(child));
		}
		if (index < children.length && !isOfKind(children[index], 'select_tail')) {
			const list = children.findIndex((child, place) => place > index && isOfKind(child, 'select_list'));
			result.push(this.clause(children.slice(index, list + 1), node));
			index = list + 1;
		}
		for (const child of children.slice(index)) result.push(...this.clausePart(child));
		return result;
	}

	clausePart(element: CstElement): Layout[] {
		const node = innermost(
			element,
			(inner) =>
				[
					'with_clause',
					'from_clause',
					'select_tail',
					'group_by_clause',
					'order_by_clause',
					'limit_section',
					'window_clause',
				].includes(inner.kind),
		);
		if (node.type === 'token') return [this.build(node)];
		const children = childrenOf(node);
		switch (node.kind) {
			case 'with_clause': {
				const list = children.findIndex((child) => isOfKind(child, 'with_clause_with_element_list'));
				return [
					concat([
						this.sequence(children.slice(0, list), node),
						' ',
						this.sequence(
							[...this.partsOf(children[list] as CstNode), ...children.slice(list + 1)],
							children[list] as CstNode,
						),
					]),
				];
			}
			case 'from_clause':
				return this.from(children[0], children[1] as CstNode, node);
			case 'select_tail':
				return this.selectTail(children);
			case 'group_by_clause':
				return [
					isOfKind(children[children.length - 1], 'element_list')
						? this.clause(children, node)
						: group(this.sequence(children, node)),
				];
			case 'order_by_clause': {
				const list = children.findIndex((child) => isOfKind(child, 'order_by_list'));
				const clause = this.clause(children.slice(0, list + 1), node);
				return [clause, ...children.slice(list + 1).map((child) => group(this.build(child)))];
			}
			case 'limit_section': {
				const by = children.findIndex((child) => this.isToken(child, 'BY'));
				if (by < 0) return [group(this.build(node))];
				const rest = children.slice(by + 2);
				return [
					group(this.sequence(children.slice(0, by + 2), node)),
					...rest.map((child) => group(this.build(child))),
				];
			}
			case 'window_clause':
				return [this.clause(children, node)];
			default:
				return this.clauses(node);
		}
	}

	/** PREWHERE, WHERE, GROUP BY, HAVING, WINDOW, QUALIFY, ORDER BY and LIMIT, each on a line of its own. WITH TOTALS stays on the line of GROUP BY. */
	selectTail(children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		for (const child of children) {
			const node = child as CstNode;
			const parts = childrenOf(node);
			if (node.kind.endsWith('_list') && this.isToken(childrenOf(parts[0] as CstNode)[0] ?? parts[0], 'WITH')) {
				const words = this.sequence(parts, node);
				if (result.length === 0) result.push(words);
				else result[result.length - 1] = concat([result[result.length - 1], ' ', words]);
			} else if (parts.length === 2 && parts[0].type === 'token' && isOfKind(parts[1], 'element')) {
				result.push(this.clause(parts, node));
			} else {
				result.push(...this.clausePart(child));
			}
		}
		return result;
	}

	/** FROM and the tables: the tables after a comma stay on the line of FROM or of the join, and each join and ARRAY JOIN starts a line. */
	from(word: CstElement, tables: CstNode, parent: CstNode): Layout[] {
		const entries: CstElement[][] = [[word]];
		for (const part of this.partsOf(tables)) {
			if (isOfKind(part, 'join_clause') || isOfKind(part, 'array_join_clause')) entries.push([part]);
			else entries[entries.length - 1].push(part);
		}
		return entries.map(([head, ...rest], index) => {
			if (index === 0) {
				return rest.length > 1
					? group(this.build(head), indent(line, this.sequence(rest, tables)))
					: this.sequence([head, ...rest], parent);
			}
			const first = this.join(head as CstNode);
			if (rest.length === 0) return first;
			return group(
				first,
				indent(
					...rest.flatMap((
						part,
					): Layout[] => (this.isToken(part, ',') ? [this.build(part)] : [line, group(this.build(part))])),
				),
			);
		});
	}

	/** A join with ON: the condition stays on the line when it fits, otherwise it is indented below. */
	join(node: CstNode): Layout {
		const children = childrenOf(node);
		const on = children.findIndex((child) => this.isToken(child, 'ON'));
		if (on < 0) return group(this.sequence(children, node));
		return group(
			this.sequence(children.slice(0, on), node),
			indent(line, this.build(children[on]), ' ', this.content(children[on + 1])),
		);
	}

	/** A set operation nests to the left once per operation, so the walk uses a loop. */
	setOperation(node: CstNode, children: readonly CstElement[]): Layout[] {
		const tails: Layout[][] = [];
		let current = node;
		let parts = children;
		for (;;) {
			const right = parts.length - 1;
			tails.push([this.sequence(parts.slice(1, right), current), ...this.clauses(parts[right])]);
			const left = innermost(parts[0], (inner) => inner.kind === 'set_operation' || inner.kind === 'leading_select');
			if (
				left.type === 'token' || (left.kind !== 'set_operation' && left.kind !== 'leading_select')
				|| childrenOf(left).length < 3
			) break;
			current = left;
			parts = childrenOf(left);
		}
		return [...this.clauses(parts[0]), ...tails.reverse().flat()];
	}

	/** INSERT: the target with its columns, then FROM INFILE and SETTINGS, then VALUES, FORMAT or the query, then its FORMAT. */
	insert(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		const start = isOfKind(children[0], 'with_clause') || isOfKind(innermost(children[0]), 'with_clause') ? 1 : 0;
		if (start === 1) result.push(...this.clausePart(children[0]));
		const source = children.findIndex((child) => isOfKind(child, 'insert_source'));
		const head: CstElement[] = [];
		for (const child of children.slice(start, source < 0 ? children.length : source)) {
			if (isOfKind(child, 'settings_clause')) {
				result.push(this.sequence(head.splice(0), node), this.clause(childrenOf(child), child));
			} else head.push(child);
		}
		if (head.length > 0) result.push(this.sequence(head, node));
		if (source < 0) return result;
		const parts = childrenOf(children[source] as CstNode);
		if (isOfKind(parts[0], 'select_statement')) {
			result.push(...this.clauses(parts[0]));
			if (parts[1] !== undefined) result.push(this.sequence(childrenOf(parts[1] as CstNode), parts[1] as CstNode));
			return result;
		}
		const lines: CstElement[] = [];
		for (const part of parts) {
			if (isOfKind(part, 'settings_clause')) {
				if (lines.length > 0) result.push(this.sequence(lines.splice(0), children[source] as CstNode));
				result.push(this.clause(childrenOf(part), part));
			} else {
				lines.push(part);
			}
		}
		if (lines.length > 0) result.push(this.sequence(lines, children[source] as CstNode));
		return result;
	}

	/** DELETE and UPDATE: the words up to the table, then SET with its list, IN PARTITION, WHERE and SETTINGS. */
	write(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		let words: CstElement[] = [];
		for (let index = 0; index < children.length; index++) {
			const child = children[index];
			const isClause = this.isToken(child, 'SET') || this.isToken(child, 'WHERE')
				|| (child.type === 'node' && (child.kind === 'settings_clause' || child.kind.includes('in_partition')));
			if (!isClause) {
				words.push(child);
				continue;
			}
			if (words.length > 0) result.push(this.sequence(words, node));
			words = [];
			if (child.type === 'token') {
				result.push(this.clause(children.slice(index, index + 2), node));
				index++;
			} else {
				result.push(group(this.build(child)));
			}
		}
		if (words.length > 0) result.push(this.sequence(words, node));
		return result;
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
		switch (node.kind) {
			case 'case_expression':
				return this.caseExpression(node, children);
			case 'special_function':
				// The server can keep the text of a literal in CAST(literal AS type), as for `::`.
				if (
					this.isToken(children[0], 'CAST_FUNCTION') && this.isToken(children[3], 'AS') && isLiteralOperand(children[2])
				) {
					const close = children.length - 1;
					return concat([
						this.build(children[0]),
						this.build(children[1]),
						this.verbatim(children[2] as CstNode),
						' ',
						this.sequence(children.slice(3, close), node),
						this.build(children[close]),
					]);
				}
				return undefined;
			case 'query_parameter':
				// The server reads the text of a parameter, so it keeps its text.
				return this.verbatim(node);
			case 'operand': {
				// A literal before `::` keeps its text. A chain such as `[1]::Array(UInt8)[1]::UInt8` nests to the left, and the
				// layout reads it as one list of parts.
				const suffixes: CstElement[][] = [];
				let base: CstElement = node;
				for (
					let parts = children;
					isOfKind(parts[0], 'operand') && parts.length > 1;
					parts = childrenOf(base as CstNode)
				) {
					suffixes.push(parts.slice(1));
					base = parts[0];
				}
				suffixes.reverse();
				return suffixes.length > 0 && this.isToken(suffixes[0][0], '::') && isLiteralOperand(base)
					? concat([this.verbatim(base as CstNode), this.elements(suffixes.flat(), node)])
					: undefined;
			}
			case 'table_elements':
				return join(this.commaItems(children), hardLine);
			case 'table_definition':
			case 'create_view_statement':
			case 'create_dictionary_statement_optional_left_parenthesis_list_optional_right_parenthesis_dictionary_clauses_optional':
				return this.definition(node, children);
			case 'storage':
			case 'storage_part':
			case 'table_tail':
				return join(this.storageLines(node), hardLine);
			case 'dictionary_clauses':
				return join(childrenOf(children[0] as CstNode).map((child) => group(this.build(child))), hardLine);
			case 'storage_clause':
				return this.storageClause(node, children);
			case 'alter_commands': {
				// The commands of ALTER get one line each when there are more than one.
				const items = this.commaItems(children);
				return items.length > 1 ? join(items, hardLine) : undefined;
			}
			case 'explain_statement':
				return children.some((child) => this.isToken(child, '(')) ? this.sequence(children, node) : undefined;
			default:
				return undefined;
		}
	}

	/** The items of a list with the comma after each, and a comma at the end of the list. */
	commaItems(elements: CstNode | readonly CstElement[]): Layout[] {
		const items: Layout[] = [];
		const flat: CstElement[] = [];
		const pending = [...(Array.isArray(elements) ? elements : this.partsOf(elements as CstNode))].reverse();
		while (pending.length > 0) {
			const element = pending.pop() as CstElement;
			if (
				element.type === 'node' && (element.kind.endsWith('_list') || element.kind === 'table_elements_optional_comma')
			) pending.push(...childrenOf(element).reverse());
			else flat.push(element);
		}
		for (const child of flat) {
			if (this.isToken(child, ',')) items[items.length - 1] = concat([items[items.length - 1], this.build(child)]);
			else items.push(group(this.build(child)));
		}
		return items;
	}

	/**
	 * CREATE TABLE, CREATE VIEW and the body of CREATE DICTIONARY: the header with the columns, then each part of the
	 * storage, the comment and the query on lines of their own. AS before the query ends the line before the query.
	 */
	definition(node: CstNode, children: readonly CstElement[]): Layout {
		const lines: Layout[] = [];
		let words: CstElement[] = [];
		const flush = (): void => {
			if (words.length > 0) lines.push(this.sequence(words, node));
			words = [];
		};
		for (const child of children) {
			if (this.isToken(child, 'AS') && (lines.length === 0 || words.length > 0)) {
				words.push(child);
				continue;
			}
			const isQuery = this.clauseStatement(child) !== undefined;
			if (child.type === 'node' && (definitionLineRules.has(child.kind) || isQuery)) {
				flush();
				lines.push(isQuery ? join(this.clauses(child), hardLine) : this.build(child));
			} else if (this.isToken(child, 'AS')) {
				flush();
				lines.push(this.build(child));
			} else {
				words.push(child);
			}
		}
		flush();
		const isHeader = node.kind === 'create_view_statement' || this.isToken(children[0], '(')
			|| isOfKind(children[0], 'create_source');
		return isHeader ? join(lines, hardLine) : concat(lines.flatMap((item): Layout[] => [hardLine, item]));
	}

	/** The engine and each clause of the storage on a line of their own. */
	storageLines(node: CstNode): Layout[] {
		const lines: Layout[] = [];
		const pending: CstElement[] = [node];
		while (pending.length > 0) {
			const element = pending.pop() as CstElement;
			if (
				element.type === 'node'
				&& (element.kind === 'storage' || element.kind === 'storage_part' || element.kind === 'storage_clauses'
					|| element.kind === 'table_tail')
			) {
				const children = childrenOf(element);
				for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]);
			} else {
				lines.push(
					element.type === 'node' && this.clauseStatement(element) !== undefined
						? join(this.clauses(element), hardLine)
						: group(this.build(element)),
				);
			}
		}
		return lines;
	}

	/** ORDER BY, PARTITION BY, TTL and SETTINGS of a table: the content on the line of the words when it fits. */
	storageClause(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		const words = children.findIndex((child) => child.type === 'node');
		if (words < 1 || words !== children.length - 1 || this.isToken(children[0], '(')) return undefined;
		return this.clause(children, node);
	}
}

const clickhouseFormat: FormatDialect = { rules: { ...rules, parse, tokenize }, builder: ClickhouseLayout };

/**
 * Formats a ClickHouse SQL text. See `formatText` of the shared formatter. `settingsAfterFormatInInsert` and
 * `implicitSelect` read the text as `parse` does. `onKept` is called for a correct statement that keeps its text,
 * because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	const { settingsAfterFormatInInsert, implicitSelect } = options;
	const dialect = settingsAfterFormatInInsert === undefined && implicitSelect === undefined
		? clickhouseFormat
		: {
			...clickhouseFormat,
			rules: {
				...clickhouseFormat.rules,
				parse: (text: string) => parse(text, options),
				tokenize: (text: string) => tokenize(text, options),
			},
		};
	return formatWith(dialect, source, options, onKept);
}

/**
 * Formats a ClickHouse SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments and the inline data of INSERT stay. A statement with a syntax error keeps its text, and the statements
 * around it are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
