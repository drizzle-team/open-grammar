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
import {
	concat,
	exactText,
	group,
	hardLine,
	indent,
	join,
	type Layout,
	line,
	print,
} from '../../../shared/format/layout.ts';
import type { CstElement, CstNode, CstToken, ParseResult } from '../../../shared/parser/types.ts';
import { type MssqlOptions, parse, tokenize } from './dialect.ts';
import { highlightRules, keywordWordsOf } from './highlight.ts';

export interface FormatOptions extends LayoutOptions, MssqlOptions {}

const rules: Omit<FormatRules, 'parse' | 'tokenize'> = {
	highlight: highlightRules,
	punctuation: {
		QUERY_PARENTHESIS: '(',
		HINT_PARENTHESIS: '(',
		HINT_PARENTHESIS_BEFORE_ALIAS: '(',
		DOUBLE_COLON: '::',
		LEFT_BRACE: '{',
		RIGHT_BRACE: '}',
	},
	attachedParenthesisRules: new Set([
		'function_call',
		'special_function',
		'cast_function',
		'rowset_function',
		'function_table',
		'member_access',
		'static_member',
		'table_hint',
		'create_function',
		'predicate',
		'set_clause',
		'change_target',
	]),
	attachedRules: new Set([
		'data_type_optional_left_parenthesis_list_right_parenthesis',
		'data_type_optional_left_parenthesis_type_argument_right_parenthesis',
		'for_option_optional_left_parenthesis_STRING_right_parenthesis',
		'member_access_optional_left_parenthesis_optional_right_parenthesis',
		'static_member_optional_left_parenthesis_optional_right_parenthesis',
	]),
	separateWords: new Set([
		'AS',
		'WHEN',
		'THEN',
		'ELSE',
		',',
		'FROM',
		'USING',
		'AND',
		'OR',
		'NOT',
		'IN',
		'EXISTS',
		'ALL',
		'ANY',
		'SOME',
	]),
	quantifiers: new Set(),
	tightTokens: {},
	unspacedTokens: new Set(['::']),
	signRules: new Set(['expression', 'simple_value', 'set_value', 'type_argument', 'set_statement']),
	expressionRules: new Set(['expression', 'condition']),
	breakingOperators: new Set([
		'+',
		'-',
		'*',
		'/',
		'%',
		'^',
		'AMPERSAND',
		'VERTICAL_LINE',
		'LEFT_SHIFT',
		'RIGHT_SHIFT',
		'CONCAT',
	]),
	clauseRules: new Set([
		'select_statement',
		'select_body',
		'select_clause',
		'simple_select',
		'values_clause',
		'cte_statement',
		'insert_statement',
		'update_statement',
		'delete_statement',
		'merge_statement',
	]),
	columnListRules: new Set(['table_definition_table_element_list']),
	optionListRules: new Set(),
	ownLineRules: new Set(),
	innerClauseRules: new Set([
		'window_specification_optional_PARTITION_BY_expression_list',
		'window_specification_optional_sort_clause',
		'window_specification_optional_frame_clause',
	]),
	innerListRules: new Set(['window_specification']),
	breakingParts: {
		table_constraint: new Set(['REFERENCES', 'references_clause_optional_list']),
		column_constraint: new Set(['REFERENCES', 'references_clause_optional_list']),
		create_index: new Set(['ON', 'WITH', 'index_clause']),
	},
	queryOwnerRules: new Set(['create_view', 'create_table', 'cursor_declaration', 'set_statement']),
	listPrefixRules: new Set(),
	itemListRules: new Set(),
	expression: { prefix: 'select ', listRule: 'target_list' },
};

/** The clauses of a query or a write that `clausePart` lays out. */
const clausePartRules: ReadonlySet<string> = new Set([
	'with_clause',
	'into_clause',
	'from_clause',
	'where_clause',
	'group_clause',
	'having_clause',
	'window_clause',
	'sort_clause',
	'offset_clause',
	'for_clause',
	'option_clause',
	'output_clause',
	'select_statement',
	'select_body',
	'select_clause',
	'simple_select',
	'values_clause',
]);

/** The rules whose words keep the white space of the source between them, because they take any word and any operator. */
const wordRules: ReadonlySet<string> = new Set(['phrase_words', 'option_item', 'match_pattern']);

/** The tokens that the token filter joins from several words, such as AT TIME ZONE. */
const joinedKinds: ReadonlySet<string> = new Set([
	'AT_TIME_ZONE',
	'NEXT_VALUE_FOR',
	'WITHIN_GROUP',
	'NULLS_TREATMENT',
	'NULL_ON_NULL',
	'ABSENT_ON_NULL',
	'FOR_SYSTEM_TIME',
	'FOR_PATH',
	'WITH_CHECK_OPTION',
	'IF_EXISTS',
	'END_CONVERSATION',
	'START_UPDATE',
	'MERGE_RANGE',
	'DML_EVENT',
]);

class MssqlLayout extends LayoutBuilder {
	/** The root of the statement when a name of it is `go`. */
	readonly rootWithGo: CstNode | undefined;

	constructor(...[rules, source, options, comments, statement, tokens]: ConstructorParameters<typeof LayoutBuilder>) {
		super(rules, source, options, comments, statement, tokens);
		this.rootWithGo = tokens.some((token) => token.kind !== 'GO' && this.textOf(token).toUpperCase() === 'GO')
			? statement.cst
			: undefined;
		if (options.keywordCase !== 'preserve') {
			for (const start of keywordWordsOf(source, statement.cst)) this.keywords.add(start);
		}
		// The keyword case changes each word of a token that the filter made from several words.
		for (const token of tokens) {
			if (!this.keywords.has(token.start) || !joinedKinds.has(token.kind)) continue;
			for (const word of this.rules.tokenize(this.textOf(token)).tokens.slice(1)) {
				if (!word.isTrivia) this.keywords.add(token.start + word.start);
			}
		}
	}

	/**
	 * GO at the start of a line ends a batch, so a name `go` must not start a line. When the layout puts one there, the
	 * line joins the line before it. When a line comment ends the line before it, the statement keeps its text.
	 */
	override build(element: CstElement): Layout {
		const root = this.rootWithGo;
		if (root === undefined || element !== root) return super.build(element);
		const text = print(group(super.build(root)), this.options.lineWidth, this.options.indent);
		const tokens = this.rules.tokenize(text).tokens;
		let result = text;
		for (let index = tokens.length - 1; index > 0; index--) {
			if (tokens[index].kind !== 'GO') continue;
			const space = tokens[index - 1];
			if (space.kind !== 'whitespace' || tokens[index - 2]?.kind === 'line_comment') return this.verbatim(root);
			result = result.slice(0, space.start) + ' ' + result.slice(space.end);
		}
		return exactText(result);
	}

	/** A token that the filter made from several words keeps the text between them and gets the keyword case word by word. */
	override token(token: CstToken): Layout {
		if (!joinedKinds.has(token.kind) || !this.keywords.has(token.start)) return super.token(token);
		const text = this.textOf(token);
		const words = this.rules
			.tokenize(text)
			.tokens.map((word) => {
				const part = text.slice(word.start, word.end);
				return word.isTrivia ? part : this.options.keywordCase === 'upper' ? part.toUpperCase() : part.toLowerCase();
			})
			.join('');
		return this.withComments(token, words, token);
	}

	/** The first tokens of the statements whose comments before them stand outside the group of the statement. */
	readonly detached = new Set<CstToken>();

	override withComments(first: CstToken, text: Layout, last: CstToken): Layout {
		return this.detached.has(first)
			? concat([text, ...this.commentsAfter(last)])
			: super.withComments(first, text, last);
	}

	/** A statement of a list as a group. The comments before it stand outside the group, so that they do not break its lines. */
	statementGroup(element: CstElement): Layout {
		const first = this.tokensByStart.get(element.start);
		if (first === undefined || !this.comments.before.has(first)) return group(this.build(element));
		// A copy of the token has no comments after it, so only the comments before the token come out.
		const comments = super.withComments(first, '', { ...first });
		this.detached.add(first);
		return concat([comments, group(this.build(element))]);
	}

	override separator(left: CstElement, right: CstElement, parent: CstNode): string {
		const previous = this.tokensByEnd.get(left.end);
		const next = this.tokensByStart.get(right.start);
		if (previous !== undefined && next !== undefined) {
			const gap = previous.end === next.start ? '' : ' ';
			if (
				wordRules.has(parent.kind) || previous.kind === 'PROCEDURE_SEMICOLON' || next.kind === 'PROCEDURE_SEMICOLON'
			) return gap;
			// The name of a function before `(` and the parameters of CREATE FUNCTION.
			if (parent.kind === 'create_function' && this.kindOf(next) === '(') return left.type === 'node' ? '' : ' ';
			// A name directly before `:` would become a label.
			if (this.kindOf(next) === ':') {
				return previous.tokenClass === 'identifier' || previous.tokenClass === 'quoted_identifier'
						|| previous.tokenClass === 'keyword'
					? ' '
					: '';
			}
		}
		return super.separator(left, right, parent);
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		switch (node.kind) {
			case 'select_statement':
			case 'select_body':
			case 'cte_statement':
				return children.flatMap((child) => this.clausePart(child));
			case 'select_clause':
				return this.setOperation(node, children);
			case 'simple_select': {
				const targets = children.findIndex((child) => isOfKind(child, 'target_list'));
				return [
					this.clause(children.slice(0, targets + 1), node),
					...children.slice(targets + 1).flatMap((child) => this.clausePart(child)),
				];
			}
			case 'values_clause':
				return [this.rows(children[0], this.partsOf(children[1] as CstNode))];
			case 'insert_statement':
				return this.insert(node, children);
			case 'merge_statement':
				return this.merge(node, children);
			default:
				return this.write(node, children);
		}
	}

	/** A chain of set operations nests to the left, once per operation, so the walk uses a loop. */
	setOperation(node: CstNode, children: readonly CstElement[]): Layout[] {
		if (children.length === 1) return this.clauses(children[0]);
		const operations: { node: CstNode; children: readonly CstElement[] }[] = [{ node, children }];
		for (;;) {
			const left = innermost(operations[operations.length - 1].children[0], (inner) => inner.kind === 'select_clause');
			if (!isOfKind(left, 'select_clause') || childrenOf(left).length === 1) break;
			operations.push({ node: left, children: childrenOf(left) });
		}
		const result = this.clauses(operations[operations.length - 1].children[0]);
		for (const operation of operations.reverse()) {
			const right = operation.children.length - 1;
			result.push(
				this.sequence(operation.children.slice(1, right), operation.node),
				...this.clauses(operation.children[right]),
			);
		}
		return result;
	}

	/** INSERT: the target with its columns, then OUTPUT, the rows, the query or EXECUTE, then OPTION. */
	insert(node: CstNode, children: readonly CstElement[]): Layout[] {
		const source = children.findIndex((child) => isOfKind(child, 'insert_source'));
		const output = children.findIndex((child) => this.clausePartOf(child) !== undefined);
		const head = output >= 0 && output < source ? output : source;
		const result: Layout[] = [this.sequence(children.slice(0, head), node)];
		for (const child of children.slice(head, source)) result.push(...this.clausePart(child));
		const [first, ...rest] = childrenOf(children[source] as CstNode);
		if (rest.length === 0 && first.type === 'node') {
			result.push(...(this.clauseStatement(first) !== undefined ? this.clauses(first) : [this.build(first)]));
		} else result.push(this.sequence([first, ...rest], children[source] as CstNode));
		for (const child of children.slice(source + 1)) result.push(...this.clausePart(child));
		return result;
	}

	/** UPDATE and DELETE: the words up to the target and its hints, then SET with its list, then the other clauses. */
	write(node: CstNode, children: readonly CstElement[]): Layout[] {
		const set = children.findIndex((child) => this.isToken(child, 'SET'));
		const clauses = children.findIndex((child, index) => index > set && this.clausePartOf(child) !== undefined);
		const end = set >= 0 ? set : clauses < 0 ? children.length : clauses;
		const result: Layout[] = [this.sequence(children.slice(0, end), node)];
		if (set >= 0) result.push(this.clause(children.slice(set, set + 2), node));
		for (const child of children.slice(set >= 0 ? set + 2 : end)) result.push(...this.clausePart(child));
		return result;
	}

	/** MERGE: the target, USING with its condition, then each WHEN, OUTPUT and OPTION on a line of its own. */
	merge(node: CstNode, children: readonly CstElement[]): Layout[] {
		const using = children.findIndex((child) => this.isToken(child, 'USING'));
		const on = children.findIndex((child) => this.isToken(child, 'ON'));
		const result: Layout[] = [this.sequence(children.slice(0, using), node)];
		result.push(
			group(
				this.sequence(children.slice(using, on), node),
				indent(line, this.build(children[on]), ' ', this.content(children[on + 1])),
			),
		);
		for (const child of children.slice(on + 2)) {
			if (isOfKind(child, 'merge_statement_merge_when_clause_list')) {
				result.push(...childrenOf(child).map((when) => this.whenClause(when as CstNode)));
			} else result.push(...this.clausePart(child));
		}
		return result;
	}

	/** `WHEN ... THEN` and its action, which goes on the next line when it does not fit. */
	whenClause(node: CstNode): Layout {
		const children = childrenOf(node);
		const then = children.findIndex((child) => this.isToken(child, 'THEN'));
		return group(this.sequence(children.slice(0, then + 1), node), indent(line, this.build(children[then + 1])));
	}

	/** VALUES and its rows, all on one line when they fit, otherwise one row per line. */
	rows(word: CstElement, elements: readonly CstElement[]): Layout {
		const rows: Layout[] = [];
		for (const element of elements) {
			if (this.isToken(element, ',')) rows[rows.length - 1] = concat([rows[rows.length - 1], this.build(element)]);
			else rows.push(this.build(element));
		}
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
				return [concat([this.build(children[0]), ' ', this.sequence(this.partsOf(list), list)])];
			}
			case 'from_clause':
				return this.tableLines(children[0], children[1] as CstNode);
			case 'where_clause':
			case 'having_clause':
			case 'window_clause':
			case 'sort_clause':
				return [this.clause(children, node)];
			case 'group_clause': {
				const list = children.findIndex((child) => child.type === 'node' && child.kind.endsWith('_list'));
				const clause = this.clause(children.slice(0, list + 1), node);
				return [
					list === children.length - 1 ? clause : concat([clause, ' ', this.sequence(children.slice(list + 1), node)]),
				];
			}
			case 'output_clause':
				return children.map((part) => this.outputPart(part as CstNode));
			case 'into_clause':
			case 'offset_clause':
			case 'for_clause':
			case 'option_clause':
				return [group(this.build(node))];
			case 'select_statement':
			case 'select_body':
			case 'select_clause':
			case 'simple_select':
			case 'values_clause':
				return this.clauses(node);
			default:
				return [this.build(node)];
		}
	}

	/** `OUTPUT list [INTO target]`: the list on the line of OUTPUT when it fits, and INTO indented below when the clause does not fit. */
	outputPart(node: CstNode): Layout {
		const [word, list, ...rest] = childrenOf(node);
		const clause = this.clause([word, list], node);
		return rest.length === 0 ? clause : group(clause, indent(line, this.sequence(rest, node)));
	}

	/** FROM and its tables: one entry per join, and the joins stand at the level of the clause. */
	tableLines(word: CstElement, list: CstNode): Layout[] {
		const items = this.partsOf(list);
		if (items.length > 1) return [group(this.build(word), indent(line, this.sequence(items, list)))];
		const [first, ...joins] = this.joins(items[0]);
		return [concat([this.build(word), ' ', first]), ...joins];
	}

	/** The first table of a FROM item, and then each join and APPLY. A chain of joins nests to the left, so the walk uses a loop. */
	joins(element: CstElement): Layout[] {
		const joins: Layout[] = [];
		let current = element;
		for (;;) {
			const inner = innermost(current, (node) => node.kind === 'joined_table');
			if (!isOfKind(inner, 'joined_table')) break;
			const children = childrenOf(inner);
			const on = children.findIndex((child) => this.isToken(child, 'ON'));
			const table = this.sequence(children.slice(1, on < 0 ? children.length : on), inner);
			joins.push(
				on < 0 ? table : group(table, indent(line, this.build(children[on]), ' ', this.content(children[on + 1]))),
			);
			current = children[0];
		}
		return [this.build(current), ...joins.reverse()];
	}

	caseExpression(node: CstNode, children: readonly CstElement[]): Layout {
		const list = children.findIndex((child) => child.type === 'node' && child.kind.endsWith('_when_list'));
		const lines = [...childrenOf(children[list] as CstNode), ...children.slice(list + 1, -1)];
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
			case 'joined_table':
				return group(indent(join(this.joins(node), line)));
			case 'block_statement':
			case 'try_statement':
			case 'atomic_block_statement':
				return this.block(node, children);
			case 'if_statement':
				return this.ifStatement(node);
			case 'while_statement':
				return concat([this.clause(children.slice(0, 2), node), this.branch(children[2] as CstNode)]);
			case 'create_procedure':
			case 'create_function':
			case 'create_trigger':
				return this.module(node, children);
			case 'declare_statement':
				return isOfKind(children[1], 'declare_statement_variable_declaration_list')
					? group(this.build(children[0]), indent(line, this.sequence(this.partsOf(children[1]), children[1])))
					: undefined;
			case 'execute_statement':
				return this.execute(node, children);
			case 'merge_action':
				return this.isToken(children[1], 'SET') ? this.clause(children, node) : undefined;
			case 'table_constraint':
			case 'column_constraint':
				return this.statement(this.flattened(node, new Set(['references_clause'])));
			case 'create_index':
				return this.statement(this.flattened(node, new Set(['index_rest', 'create_index_clauses'])));
			default:
				return undefined;
		}
	}

	/** The node with the children of its nodes of the kinds in their place, so that `breakingParts` can name the parts of those nodes. */
	flattened(node: CstNode, kinds: ReadonlySet<string>): CstNode {
		const flat = (
			element: CstElement,
		): CstElement[] => (element.type === 'node' && kinds.has(element.kind)
			? childrenOf(element).flatMap(flat)
			: [element]);
		return { ...node, children: childrenOf(node).flatMap(flat) };
	}

	/** The statements of a list, each with the `;` after it. */
	statementLines(list: CstNode): Layout[] {
		const lines: Layout[] = [];
		for (const child of childrenOf(list)) {
			if (this.isToken(child, ';') && lines.length > 0) {
				lines[lines.length - 1] = concat([lines[lines.length - 1], this.build(child)]);
			} else lines.push(this.statementGroup(child));
		}
		return lines;
	}

	/** The statements of a list indented on lines of their own. */
	indentedStatements(list: CstNode): Layout {
		return indent(...this.statementLines(list).flatMap((item): Layout[] => [hardLine, item]));
	}

	/** BEGIN ... END, TRY ... CATCH and BEGIN ATOMIC: the statements indented, and BEGIN and END on lines of their own. */
	block(node: CstNode, children: readonly CstElement[]): Layout {
		const parts: Layout[] = [];
		let words: CstElement[] = [];
		const flush = (): void => {
			if (words.length > 0) parts.push(this.sequence(words, node));
			words = [];
		};
		for (const child of children) {
			const list = innermost(child, (inner) => inner.kind === 'statement_list');
			if (isOfKind(list, 'statement_list')) {
				flush();
				parts.push(this.indentedStatements(list), hardLine);
				continue;
			}
			if ((this.isToken(child, 'BEGIN') || this.isToken(child, 'END')) && (parts.length > 0 || words.length > 0)) {
				flush();
				parts.push(hardLine);
			}
			words.push(child);
		}
		flush();
		return concat(parts);
	}

	/** True for a statement that is a block, which stands at the level of the words before it. */
	isBlock(element: CstElement): boolean {
		const inner = innermost(element);
		return isOfKind(inner, 'block_statement') || isOfKind(inner, 'try_statement')
			|| isOfKind(inner, 'atomic_block_statement');
	}

	/** A branch of IF, ELSE or WHILE on a line of its own: indented, unless it is a block. */
	branch(node: CstNode): Layout {
		const [statement, semicolons] = childrenOf(node);
		const layout = semicolons === undefined
			? this.statementGroup(statement)
			: concat([this.statementGroup(statement), this.build(semicolons)]);
		return this.isBlock(statement) ? concat([hardLine, layout]) : indent(hardLine, layout);
	}

	/** IF with its branches. ELSE IF stays on one line, and a chain of them nests to the right, so the walk uses a loop. */
	ifStatement(node: CstNode): Layout {
		const parts: Layout[] = [];
		for (let current: CstNode | undefined = node; current !== undefined;) {
			const [word, condition, then, otherwise, rest] = childrenOf(current);
			parts.push(this.clause([word, condition], current), this.branch(then as CstNode));
			current = undefined;
			if (otherwise === undefined) break;
			parts.push(hardLine, this.build(otherwise));
			const [statement, semicolons] = childrenOf(rest as CstNode);
			const inner = innermost(statement);
			if (semicolons === undefined && isOfKind(inner, 'if_statement')) {
				parts.push(' ');
				current = inner;
			} else {
				parts.push(this.branch(rest as CstNode));
			}
		}
		return concat(parts);
	}

	/**
	 * CREATE PROCEDURE, FUNCTION and TRIGGER: the header, one parameter per line, then RETURNS, the options, the events, AS
	 * and the body on lines of their own. The statements of a body without BEGIN are indented.
	 */
	module(node: CstNode, children: readonly CstElement[]): Layout {
		const lines: Layout[][] = [[]];
		const add = (part: Layout): void => {
			const current = lines[lines.length - 1];
			current.push(...(current.length > 0 ? [' ', part] : [part]));
		};
		const startsLine = new Set(['WITH', 'FOR', 'AFTER', 'INSTEAD', 'RETURNS', 'AS', 'RETURN', 'EXTERNAL']);
		let body: Layout | undefined;
		for (let index = 0; index < children.length; index++) {
			const child = children[index];
			const first = this.tokensByStart.get(child.start);
			if (isOfKind(child, 'module_body')) {
				const list = childrenOf(child)[0];
				const statements = isOfKind(list, 'statement_list')
					? childrenOf(list).filter((item) => !this.isToken(item, ';'))
					: [];
				if (!isOfKind(list, 'statement_list')) body = this.build(child);
				else {body = statements.length === 1 && this.isBlock(statements[0])
						? join(this.statementLines(list), hardLine)
						: this.indentedStatements(list);}
				break;
			}
			if (this.isBlock(child)) {
				body = this.build(child);
				break;
			}
			const parameters = innermost(child, (inner) => inner.kind === 'procedure_parameters');
			if (isOfKind(parameters, 'procedure_parameters')) {
				const parts = childrenOf(parameters);
				if (parts.length === 1) lines[lines.length - 1].push(this.parameterLines(parts[0]));
				else {lines[lines.length - 1].push(
						' ',
						this.build(parts[0]),
						this.parameterLines(parts[1]),
						hardLine,
						this.build(parts[2]),
					);}
				continue;
			}
			if (node.kind === 'create_function' && this.isToken(child, '(')) {
				const list = isOfKind(children[index + 1], 'create_function_optional_list') ? children[++index] : undefined;
				const parts = [
					this.build(child),
					...(list === undefined ? [] : [this.parameterLines(childrenOf(list as CstNode)[0]), hardLine]),
					this.build(children[++index]),
				];
				lines[lines.length - 1].push(...parts);
				continue;
			}
			const isQuery = this.clauseStatement(child) !== undefined && first !== undefined && this.kindOf(first) !== '(';
			if (
				isQuery
				|| (first !== undefined && startsLine.has(first.kind) && lines[lines.length - 1].length > 0
					&& !this.isToken(children[index - 1], 'RETURN'))
			) lines.push([]);
			add(isQuery ? join(this.clauses(child), hardLine) : this.build(child));
		}
		const result = join(
			lines.filter((parts) => parts.length > 0).map((parts) => group(...parts)),
			hardLine,
		);
		return body === undefined ? result : concat([result, hardLine, body]);
	}

	/** The parameters of a procedure or a function, one per line and indented. */
	parameterLines(list: CstElement): Layout {
		const items = this.commaItemsOf(list);
		return indent(...items.flatMap((item): Layout[] => [hardLine, item]));
	}

	/** The items of a list, each with the comma after it. */
	commaItemsOf(list: CstElement): Layout[] {
		return list.type === 'node' ? this.commaItems(list) : [this.build(list)];
	}

	/** EXECUTE: the procedure, then its arguments and options indented below when they do not fit. */
	execute(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		const start = children.findIndex((child) =>
			isOfKind(child, 'execute_statement_optional_execute_arguments')
			|| isOfKind(child, 'execute_statement_optional_execute_options')
		);
		if (start < 0) return undefined;
		const rest = children.slice(start).flatMap((
			child,
			index,
		): Layout[] => [
			index === 0 || isOfKind(child, 'execute_statement_optional_execute_options') ? line : ' ',
			this.build(child),
		]);
		return group(this.sequence(children.slice(0, start), node), indent(...rest.slice(0, 2)), ...rest.slice(2));
	}
}

/** The format for a setting of QUOTED_IDENTIFIER and the form of a text that is no statement: a value or a search condition. */
function formatOf(options: MssqlOptions, isCondition: boolean): FormatDialect {
	// The check for the form of the text and the format parse the same text one after the other.
	let last: { readonly text: string; readonly result: ParseResult } | undefined;
	const parseText = (text: string): ParseResult => {
		if (last?.text !== text) last = { text, result: parse(text, options) };
		return last.result;
	};
	return {
		rules: {
			...rules,
			parse: parseText,
			tokenize: (text: string) => tokenize(text, options),
			expression: isCondition ? { prefix: 'select 1 where ', listRule: 'condition' } : rules.expression,
		},
		builder: MssqlLayout,
	};
}

const formats = [false, true].flatMap((isOff) =>
	[false, true].map((isCondition) => formatOf(isOff ? { quotedIdentifier: false } : {}, isCondition))
);

/**
 * Formats a SQL Server text. See `formatText` of the shared formatter. `quotedIdentifier` reads the text as `parse` does.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	// A comparison is no value in SQL Server, so a text that is a search condition, such as `a = 1 and b = 2`, takes the
	// form `select 1 where ...`.
	const isOff = options.quotedIdentifier === false;
	const format = formats[isOff ? 2 : 0];
	const isCondition = format.rules.parse(source).errors.length > 0
		&& format.rules.parse(format.rules.expression.prefix + source).errors.length > 0;
	return formatWith(formats[(isOff ? 2 : 0) + (isCondition ? 1 : 0)], source, options, onKept);
}

/**
 * Formats a SQL Server text. It changes only the whitespace, and the case of the keywords when the options say so. It
 * adds and removes no `;`. Comments stay. A statement with a syntax error keeps its text, and the statements around it
 * are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
