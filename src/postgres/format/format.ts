import type { CstElement, CstNode, CstToken, ParsedStatement, ParseResult, Trivia } from '../../core/types.ts';
import { comment, concat, group, hardLine, indent, join, line, print, softLine, type Layout } from '../../shared/format/layout.ts';
import { highlightStatement, type HighlightToken } from '../../shared/highlight.ts';
import { firstNode, highlightRules, isReading } from '../highlight.ts';
import { parse, tokenize } from '../parse.ts';

export interface FormatOptions {
	/** The width that a line should not exceed. A long name or string can exceed it. The default is 80. */
	readonly lineWidth?: number;
	/** The text of one indentation step. The default is two spaces. */
	readonly indent?: string;
	/** The case of the keywords. Names, types and function names keep theirs. The default is `preserve`. */
	readonly keywordCase?: 'preserve' | 'upper' | 'lower';
}

/** The rules in which `(` belongs to the word before it: calls, type modifiers and argument lists. */
const attachedParenthesisRules: ReadonlySet<string> = new Set([
	'func_application', 'func_expr_common_subexpr', 'json_aggregate_func', 'AexprConst', 'SimpleTypename', 'BitWithLength', 'CharacterWithLength',
	'ConstDatetime', 'interval_second', 'CreateTrigStmt',
	'CreateEventTrigStmt', 'tablesample_clause', 'opt_repeatable_clause', 'explicit_row', 'row', 'c_expr', 'rollup_clause', 'cube_clause', 'xmltable',
	'json_table', 'json_table_column_definition', 'qual_Op', 'qual_all_Op', 'subquery_Op', 'xml_attributes',
]);
/** The rules that start with a `(` that belongs to the word before the node. */
const attachedRules: ReadonlySet<string> = new Set(['opt_type_modifiers', 'opt_float', 'func_args', 'func_args_with_defaults', 'aggr_args', 'execute_param_clause']);
/** The words after which `(` has a space in all rules. */
const separateWords: ReadonlySet<string> = new Set(['FOR', 'COLUMNS', 'WHEN', 'AS', ',']);
const quantifiers: ReadonlySet<string> = new Set(['ANY', 'SOME', 'ALL']);
/** The rules in which a leading `+` or `-` is a sign. */
const signRules: ReadonlySet<string> = new Set(['a_expr', 'b_expr', 'NumericOnly', 'SignedIconst']);
const expressionRules: ReadonlySet<string> = new Set(['a_expr', 'b_expr']);
/** The operators at which a long expression can break. */
const breakingOperators: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%', '^', 'Op']);
/** The rules of a statement that has clauses. */
const clauseRules: ReadonlySet<string> = new Set(['select_no_parens', 'simple_select', 'values_clause', 'InsertStmt', 'UpdateStmt', 'DeleteStmt', 'MergeStmt']);
/** The rules whose columns always stand on lines of their own. */
const columnListRules: ReadonlySet<string> = new Set(['OptTableElementList', 'TableElementList', 'TypedTableElementList']);
/** The rules of one function option per line. */
const optionListRules: ReadonlySet<string> = new Set(['opt_createfunc_opt_list', 'createfunc_opt_list']);
/** The parts inside parentheses before which a long list can break. */
const innerClauseRules: ReadonlySet<string> = new Set(['opt_partition_clause', 'opt_sort_clause', 'sort_clause', 'opt_frame_clause', 'json_returning_clause_opt', 'json_behavior_clause_opt', 'json_passing_clause_opt']);
/** For the long statements without clauses: the rules and the words before which they can break. */
const breakingParts: Readonly<Record<string, ReadonlySet<string>>> = {
	CreatePolicyStmt: new Set(['RowSecurityDefaultPermissive', 'RowSecurityDefaultForCmd', 'RowSecurityDefaultToRole', 'RowSecurityOptionalExpr', 'RowSecurityOptionalWithCheck']),
	AlterPolicyStmt: new Set(['RowSecurityOptionalToRole', 'RowSecurityOptionalExpr', 'RowSecurityOptionalWithCheck']),
	CreateTrigStmt: new Set(['TriggerActionTime', 'AFTER', 'OptConstrFromTable', 'TriggerReferencing', 'TriggerForSpec', 'FOR', 'TriggerWhen', 'EXECUTE']),
	IndexStmt: new Set(['ON', 'opt_include', 'opt_reloptions', 'where_clause']),
	ConstraintElem: new Set(['REFERENCES', 'key_actions']),
	ColConstraintElem: new Set(['key_actions']),
	GrantStmt: new Set(['ON', 'TO']),
	RevokeStmt: new Set(['ON', 'FROM']),
	RuleStmt: new Set(['ON', 'DO']),
	AlterTableStmt: new Set(['alter_table_cmds', 'partition_cmd']),
	CreateStmt: new Set(['PARTITION', 'PartitionBoundSpec']),
	common_table_expr: new Set(['opt_search_clause', 'opt_cycle_clause']),
};

function isEmpty(element: CstElement): boolean {
	return element.start === element.end;
}

function childrenOf(node: CstNode): CstElement[] {
	return node.children.filter((child) => !isEmpty(child));
}

/**
 * The children of a node. A list rule nests once per item in its first child, so the items of all levels come in one list.
 */
function partsOf(node: CstNode): CstElement[] {
	const levels: CstElement[][] = [];
	let current = node;
	for (;;) {
		const children = childrenOf(current);
		const first = children[0];
		if (first === undefined || first.type === 'token' || first.kind !== node.kind || children.length === 1) {
			levels.push(children);
			break;
		}
		levels.push(children.slice(1));
		current = first;
	}
	return levels.reverse().flat();
}

/** The node below the nodes that hold nothing but one other node, or the node of one of the kinds on the way to it. */
function innermost(element: CstElement, kinds?: ReadonlySet<string>): CstElement {
	let current = element;
	while (current.type === 'node' && kinds?.has(current.kind) !== true) {
		const children = childrenOf(current);
		if (children.length !== 1) break;
		current = children[0];
	}
	return current;
}

function isToken(element: CstElement | undefined, kind: string): boolean {
	return element?.type === 'token' && element.kind === kind;
}

function isOfKind(element: CstElement | undefined, kind: string): element is CstNode {
	return element?.type === 'node' && element.kind === kind;
}

function clauseStatement(element: CstElement): CstNode | undefined {
	const inner = innermost(element, clauseRules);
	return inner.type === 'node' && clauseRules.has(inner.kind) ? inner : undefined;
}

type OperatorLevel = 'OR' | 'AND' | 'other';

/** The level of an expression with a left operand, or undefined for any other expression. */
function operatorLevelOf(element: CstElement): OperatorLevel | undefined {
	if (element.type === 'token' || !expressionRules.has(element.kind)) return undefined;
	const [left, operator] = childrenOf(element);
	if (operator === undefined || left.type === 'token' || !expressionRules.has(left.kind)) return undefined;
	return isToken(operator, 'OR') ? 'OR' : isToken(operator, 'AND') ? 'AND' : 'other';
}

/** The first operand, and the operator with its operand for each further one. */
function operandsOf(node: CstNode, level: OperatorLevel): { first: CstElement; rest: CstElement[][] } {
	const rest: CstElement[][] = [];
	let current: CstElement = node;
	while (operatorLevelOf(current) === level) {
		const children = childrenOf(current as CstNode);
		rest.push(children.slice(1));
		current = children[0];
	}
	return { first: current, rest: rest.reverse() };
}

interface Comments {
	/** The comments that stand at the end of the line of a token. */
	readonly after: ReadonlyMap<CstToken, readonly Trivia[]>;
	/** The comments between a token and the token before it, without those at the end of the line of that token. */
	readonly before: ReadonlyMap<CstToken, readonly Trivia[]>;
}

/** Builds the layout of one statement. */
class LayoutBuilder {
	readonly source: string;
	readonly options: Required<FormatOptions>;
	readonly comments: Comments;
	readonly keywords = new Set<number>();
	readonly tokensByStart = new Map<number, CstToken>();
	readonly tokensByEnd = new Map<number, CstToken>();

	constructor(source: string, options: Required<FormatOptions>, comments: Comments, statement: ParsedStatement, tokens: readonly CstToken[]) {
		this.source = source;
		this.options = options;
		this.comments = comments;
		for (const token of tokens) {
			this.tokensByStart.set(token.start, token);
			this.tokensByEnd.set(token.end, token);
		}
		const classes: HighlightToken[] = [];
		if (options.keywordCase !== 'preserve') highlightStatement(highlightRules, statement, classes);
		for (const token of classes) if (token.class === 'keyword' || token.class === 'boolean' || token.class === 'null') this.keywords.add(token.start);
	}

	textOf(range: { readonly start: number; readonly end: number }): string {
		return this.source.slice(range.start, range.end);
	}

	token(token: CstToken): Layout {
		let text = this.textOf(token);
		if (this.keywords.has(token.start)) text = this.options.keywordCase === 'upper' ? text.toUpperCase() : text.toLowerCase();
		const before = this.comments.before.get(token) ?? [];
		const after = this.comments.after.get(token) ?? [];
		if (before.length === 0 && after.length === 0) return text;
		return concat([
			...before.flatMap((trivia, index): Layout[] => {
				const content = this.textOf(trivia).trimEnd();
				const next = before[index + 1] ?? token;
				const isOnLineOfNext = trivia.kind === 'block_comment' && !this.source.slice(trivia.end, next.start).includes('\n');
				return isOnLineOfNext ? [content, ' '] : [comment(content, 'ownLine')];
			}),
			text,
			...this.commentsAfter(token),
		]);
	}

	commentsAfter(token: CstToken): Layout[] {
		return (this.comments.after.get(token) ?? []).map((trivia) => comment(this.textOf(trivia).trimEnd(), 'lineEnd'));
	}

	/** The space between two neighbors, or nothing. `parent` is the node that holds both. */
	separator(left: CstElement, right: CstElement, parent: CstNode): string {
		const previous = this.tokensByEnd.get(left.end);
		const next = this.tokensByStart.get(right.start);
		if (previous === undefined || next === undefined) return ' ';
		if (previous.kind === '(' || previous.kind === '[' || previous.kind === '.' || previous.kind === 'TYPECAST') return '';
		if (next.kind === ')' || next.kind === ']' || next.kind === ',' || next.kind === ';' || next.kind === '.' || next.kind === 'TYPECAST') return '';
		if (previous.kind === ':' || next.kind === ':') return '';
		if (next.kind === '[') return previous.kind === ',' ? ' ' : '';
		if (parent.kind === 'func_type' && (previous.kind === '%' || next.kind === '%')) return '';
		if (next.kind === '(') {
			if (quantifiers.has(previous.kind) && expressionRules.has(parent.kind)) return '';
			const isAttached = right.type === 'node' ? attachedRules.has(this.parenthesisOwner(right)) : attachedParenthesisRules.has(parent.kind);
			return isAttached && !separateWords.has(previous.kind) ? '' : ' ';
		}
		if ((previous.kind === '-' || previous.kind === '+') && left.type === 'token' && signRules.has(parent.kind) && childrenOf(parent)[0] === left) {
			return /^[-+*/<>=~!@#%^&|`?]/.test(this.textOf(next)) ? ' ' : '';
		}
		return ' ';
	}

	/** The rule that holds the `(` with which a node starts. */
	parenthesisOwner(node: CstNode): string {
		let current = node;
		for (;;) {
			const first = childrenOf(current)[0];
			if (first === undefined || first.type === 'token') return current.kind;
			current = first;
		}
	}

	/** The elements with a space where one belongs, a possible line break after each comma, and each pair of parentheses as a group. */
	sequence(elements: readonly CstElement[], parent: CstNode, breaksBefore?: (element: CstElement) => boolean): Layout {
		const parts: Layout[] = [];
		for (let index = 0; index < elements.length; index++) {
			const element = elements[index];
			const previous = elements[index - 1];
			if (previous !== undefined) {
				const space = this.separator(previous, element, parent);
				const isLine = space !== '' && (isToken(previous, ',') || isToken(previous, ';') || breaksBefore?.(element) === true);
				parts.push(isLine ? line : space);
			}
			const [open, close] = isToken(element, '[') ? ['[', ']'] : ['(', ')'];
			if (!isToken(element, open)) {
				// An item of a list breaks on its own, not together with the list.
				const isItem = isToken(previous, ',') || isToken(elements[index + 1], ',');
				parts.push(isItem ? group(this.build(element)) : this.build(element));
				continue;
			}
			let depth = 1;
			let end = index + 1;
			for (; end < elements.length; end++) {
				if (isToken(elements[end], open)) depth++;
				else if (isToken(elements[end], close) && --depth === 0) break;
			}
			parts.push(this.parentheses(element, elements.slice(index + 1, end), elements[end], parent));
			index = end;
		}
		return concat(parts);
	}

	parentheses(open: CstElement, inner: readonly CstElement[], close: CstElement, parent: CstNode): Layout {
		if (inner.length === 0) return concat([this.build(open), this.build(close)]);
		const isColumnList = inner.length === 1 && inner[0].type === 'node' && columnListRules.has(inner[0].kind);
		const content =
			inner.length === 1 ? this.content(inner[0]) : this.sequence(inner, parent, (element) => element.type === 'node' && innerClauseRules.has(element.kind));
		const lines = [this.build(open), indent(isColumnList ? hardLine : softLine, content), isColumnList ? hardLine : softLine];
		// A comment after the closing parenthesis does not break the group.
		if (close.type === 'token' && !this.comments.before.has(close)) return concat([group(...lines, this.textOf(close)), ...this.commentsAfter(close)]);
		return group(...lines, this.build(close));
	}

	/** The content of parentheses or of a clause: its lines break together with those of the owner. */
	content(element: CstElement): Layout {
		const statement = clauseStatement(element);
		if (statement !== undefined) return join(this.clauses(statement), line);
		const inner = innermost(element, expressionRules);
		return this.logical(inner) ?? this.logical(innermost(element)) ?? this.build(element);
	}

	/** AND or OR with one condition per line. */
	logical(element: CstElement): Layout | undefined {
		const level = operatorLevelOf(element);
		if (level !== 'AND' && level !== 'OR') return undefined;
		const { first, rest } = operandsOf(element as CstNode, level);
		return concat([this.build(first), ...rest.flatMap((part): Layout[] => [line, this.sequence(part, element as CstNode)])]);
	}

	expression(node: CstNode): Layout {
		const level = operatorLevelOf(node);
		if (level === undefined) return this.sequence(childrenOf(node), node);
		if (level !== 'other') return group(indent(this.logical(node) as Layout));
		const { first, rest } = operandsOf(node, level);
		const parts: Layout[] = [this.build(first)];
		let previous = first;
		for (const part of rest) {
			const operator = innermost(part[0]);
			const space = this.separator(previous, part[0], node);
			parts.push(space !== '' && operator.type === 'token' && breakingOperators.has(operator.kind) ? line : space, this.sequence(part, node));
			previous = part[part.length - 1];
		}
		return group(indent(...parts));
	}

	/** A clause: its words, and its content on the same line or indented below. */
	clause(elements: readonly CstElement[], parent: CstNode): Layout {
		const content = elements[elements.length - 1];
		if (elements.length === 1) return this.build(content);
		return group(this.sequence(elements.slice(0, -1), parent), indent(line, this.content(content)));
	}

	/** The FROM or USING clause: one entry per join, and the joins stand at the level of the clause. */
	from(node: CstNode): Layout[] {
		const children = childrenOf(node);
		const list = children[children.length - 1] as CstNode;
		const items = partsOf(list);
		if (items.length > 1) return [group(this.sequence(children.slice(0, -1), node), indent(line, this.sequence(items, list)))];
		const [first, ...joins] = this.joins(items[0]);
		return [concat([this.sequence(children.slice(0, -1), node), ' ', first]), ...joins];
	}

	/** The first table of a FROM item, and then each join. */
	joins(element: CstElement): Layout[] {
		const joins: Layout[] = [];
		let current = element;
		for (;;) {
			const inner = innermost(current, new Set(['joined_table']));
			if (!isOfKind(inner, 'joined_table')) break;
			const children = childrenOf(inner);
			if (children[0].type === 'token') break;
			const qualifier = children[children.length - 1];
			const isCondition = isOfKind(qualifier, 'join_qual') && isToken(childrenOf(qualifier)[0], 'ON');
			const parts = isCondition ? children.slice(1, -1) : children.slice(1);
			const table = this.sequence(parts, inner);
			joins.push(isCondition ? group(table, indent(line, this.build(childrenOf(qualifier)[0]), ' ', this.content(childrenOf(qualifier)[1]))) : table);
			current = children[0];
		}
		return [this.build(current), ...joins.reverse()];
	}

	values(node: CstNode): Layout {
		const [word, ...rest] = partsOf(node);
		const rows: Layout[] = [];
		for (let index = 0; index < rest.length; index++) {
			if (isToken(rest[index], ',')) {
				rows[rows.length - 1] = concat([rows[rows.length - 1], this.build(rest[index])]);
				continue;
			}
			rows.push(this.parentheses(rest[index], [rest[index + 1]], rest[index + 2], node));
			index += 2;
		}
		return rows.length === 1 ? concat([this.build(word), ' ', rows[0]]) : group(this.build(word), indent(line, join(rows, line)));
	}

	/** The clauses of a query or of INSERT, UPDATE, DELETE and MERGE, each one for a line of its own. */
	clauses(element: CstElement): Layout[] {
		const node = clauseStatement(element);
		if (node === undefined) return [this.build(element)];
		const children = childrenOf(node);
		const result: Layout[] = [];
		switch (node.kind) {
			case 'values_clause':
				return [this.values(node)];
			case 'select_no_parens':
				return children.flatMap((child) => this.clausePart(child));
			case 'simple_select': {
				if (!isToken(children[0], 'SELECT')) {
					if (children[0].type === 'token' || children.length === 1) return [this.sequence(children, node)];
					const right = children.length - 1;
					return [...this.clauses(children[0]), this.sequence(children.slice(1, right), node), ...this.clauses(children[right])];
				}
				const targets = children.findIndex((child) => child.type === 'node' && (child.kind === 'target_list' || child.kind === 'opt_target_list'));
				result.push(targets < 0 ? this.build(children[0]) : this.clause(children.slice(0, targets + 1), node));
				for (const child of children.slice(targets < 0 ? 1 : targets + 1)) result.push(...this.clausePart(child));
				return result;
			}
			case 'InsertStmt': {
				const restIndex = children.findIndex((child) => isOfKind(child, 'insert_rest'));
				const start = isToken(children[0], 'INSERT') ? 0 : 1;
				const rest = children[restIndex] as CstNode;
				const restChildren = childrenOf(rest);
				const query = restChildren.findIndex((child) => isOfKind(child, 'SelectStmt'));
				const head = query < 0 ? restChildren : restChildren.slice(0, query);
				if (start === 1) result.push(...this.clausePart(children[0]));
				const target = this.sequence(children.slice(start, restIndex), node);
				result.push(head.length === 0 ? target : concat([target, ' ', this.sequence(head, rest)]));
				if (query >= 0) result.push(...this.clauses(restChildren[query]));
				for (const child of children.slice(restIndex + 1)) result.push(...this.clausePart(child));
				return result;
			}
			case 'MergeStmt': {
				const using = children.findIndex((child) => isToken(child, 'USING'));
				const on = children.findIndex((child) => isToken(child, 'ON'));
				const start = isToken(children[0], 'MERGE') ? 0 : 1;
				if (start === 1) result.push(...this.clausePart(children[0]));
				result.push(this.sequence(children.slice(start, using), node));
				result.push(group(this.sequence(children.slice(using, on), node), indent(line, this.build(children[on]), ' ', this.content(children[on + 1]))));
				for (const child of children.slice(on + 2)) result.push(...this.clausePart(child));
				return result;
			}
			default: {
				// UPDATE and DELETE: the words up to the target, then SET with its list, then the other clauses.
				const start = children[0].type === 'token' ? 0 : 1;
				if (start === 1) result.push(...this.clausePart(children[0]));
				const target = children.findIndex((child) => isOfKind(child, 'relation_expr_opt_alias'));
				result.push(this.sequence(children.slice(start, target + 1), node));
				let next = target + 1;
				if (isToken(children[next], 'SET')) {
					result.push(this.clause(children.slice(next, next + 2), node));
					next += 2;
				}
				for (const child of children.slice(next)) result.push(...this.clausePart(child));
				return result;
			}
		}
	}

	clausePart(element: CstElement): Layout[] {
		const node = innermost(element, clausePartRules);
		if (node.type === 'token') return [this.build(node)];
		const children = childrenOf(node);
		switch (node.kind) {
			case 'with_clause': {
				const list = children[children.length - 1] as CstNode;
				return [concat([this.sequence(children.slice(0, -1), node), ' ', this.sequence(partsOf(list), list)])];
			}
			case 'from_clause':
			case 'using_clause':
				return this.from(node);
			case 'where_clause':
			case 'group_clause':
			case 'having_clause':
			case 'window_clause':
			case 'sort_clause':
			case 'returning_clause':
				return [this.clause(children, node)];
			case 'where_or_current_clause':
				return [children.length === 2 ? this.clause(children, node) : this.sequence(children, node)];
			case 'opt_on_conflict': {
				const list = children.findIndex((child) => isOfKind(child, 'set_clause_list'));
				if (list < 0) return [this.sequence(children, node)];
				return [this.clause(children.slice(0, list + 1), node), ...children.slice(list + 1).flatMap((child) => this.clausePart(child))];
			}
			case 'merge_when_list':
				return partsOf(node).flatMap((child) => this.clausePart(child));
			case 'merge_when_clause': {
				const then = children.findIndex((child) => isToken(child, 'THEN'));
				return [group(this.sequence(children.slice(0, then + 1), node), indent(line, this.sequence(children.slice(then + 1), node)))];
			}
			case 'select_clause':
			case 'select_no_parens':
			case 'simple_select':
			case 'values_clause':
				return this.clauses(node);
			default:
				return [this.build(node)];
		}
	}

	caseExpression(node: CstNode): Layout {
		const children = childrenOf(node);
		const list = children.findIndex((child) => isOfKind(child, 'when_clause_list'));
		const lines = [...partsOf(children[list] as CstNode), ...children.slice(list + 1, -1)];
		return group(this.sequence(children.slice(0, list), node), indent(...lines.flatMap((child): Layout[] => [line, this.build(child)])), line, this.build(children[children.length - 1]));
	}

	build(element: CstElement): Layout {
		let current = element;
		for (;;) {
			if (current.type === 'token') return this.token(current);
			const children = childrenOf(current);
			if (expressionRules.has(current.kind) && children.length > 1) return this.expression(current);
			if (clauseRules.has(current.kind) && (children.length > 1 || current.kind === 'values_clause')) return join(this.clauses(current), hardLine);
			if (current.kind === 'case_expr') return this.caseExpression(current);
			if (current.kind === 'joined_table' && children[0].type === 'node') return group(indent(join(this.joins(current), line)));
			if (current.kind === 'alter_table_cmds' && children.length > 1) return join(this.commaItems(current), hardLine);
			if (optionListRules.has(current.kind)) return join(partsOf(current).map((child) => this.build(child)), hardLine);
			if (current.kind === 'OptSchemaEltList') return indent(hardLine, join(partsOf(current).map((child) => this.build(child)), hardLine));
			if (current.kind === 'opt_routine_body' && children.length > 1) return this.routineBody(current);
			if (columnListRules.has(current.kind) && children.length > 1) return join(this.commaItems(current), hardLine);
			if (children.length !== 1) return this.statement(current);
			current = children[0];
		}
	}

	/** The items of a list, each with the comma after it. */
	commaItems(list: CstNode): Layout[] {
		const items: Layout[] = [];
		for (const child of partsOf(list)) {
			if (isToken(child, ',')) items[items.length - 1] = concat([items[items.length - 1], this.build(child)]);
			else items.push(group(this.build(child)));
		}
		return items;
	}

	routineBody(node: CstNode): Layout {
		const children = childrenOf(node);
		const last = children.length - 1;
		const list = children.slice(2, last).flatMap((child) => (child.type === 'node' ? partsOf(child) : [child]));
		const statements: Layout[] = [];
		for (const child of list) {
			if (isToken(child, ';') && statements.length > 0) statements[statements.length - 1] = concat([statements[statements.length - 1], this.build(child)]);
			else statements.push(this.build(child));
		}
		return concat([this.sequence(children.slice(0, 2), node), indent(...statements.flatMap((statement): Layout[] => [hardLine, statement])), hardLine, this.build(children[last])]);
	}

	/** Any node without a layout of its own. A query or a function option in it starts on a new line. */
	statement(node: CstNode): Layout {
		const parts = partsOf(node);
		const isOnNewLine = (element: CstElement): boolean => {
			if (element.type === 'token') return false;
			if (optionListRules.has(element.kind) || element.kind === 'opt_routine_body') return true;
			return queryOwnerRules.has(node.kind) && clauseStatement(element) !== undefined;
		};
		const first = parts.findIndex(isOnNewLine);
		const breaking = breakingParts[node.kind];
		if (first < 0) {
			if (breaking === undefined) return this.sequence(parts, node);
			const start = parts.findIndex((part) => breaking.has(part.kind));
			if (start < 1) return this.sequence(parts, node);
			const breaks = (element: CstElement): boolean => breaking.has(element.kind);
			return group(this.sequence(parts.slice(0, start), node), indent(line, this.sequence(parts.slice(start), node, breaks)));
		}
		const lines = parts.slice(first).map((part) => this.build(part));
		return concat([...(first > 0 ? [this.sequence(parts.slice(0, first), node), hardLine] : []), join(lines, hardLine)]);
	}
}

const clausePartRules: ReadonlySet<string> = new Set([
	'with_clause', 'from_clause', 'using_clause', 'where_clause', 'group_clause', 'having_clause', 'window_clause', 'sort_clause', 'returning_clause',
	'where_or_current_clause', 'opt_on_conflict', 'merge_when_list', 'merge_when_clause', 'select_clause', 'select_no_parens', 'simple_select', 'values_clause',
]);
/** The statements that hold a query without parentheses. */
const queryOwnerRules: ReadonlySet<string> = new Set(['ViewStmt', 'CreateAsStmt', 'CreateMatViewStmt', 'ExplainStmt', 'PrepareStmt', 'DeclareCursorStmt']);

function tokensIn(root: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') tokens.push(element);
		else for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
	return tokens;
}

/** Gives each comment of the text to the token before it on the same line, or to the token after it. */
function attachComments(source: string, tokens: readonly CstToken[], trailing: readonly Trivia[]): Comments & { readonly trailing: readonly Trivia[] } {
	const after = new Map<CstToken, Trivia[]>();
	const before = new Map<CstToken, Trivia[]>();
	const hasLineBreak = (trivia: Trivia): boolean => trivia.kind !== 'block_comment' && source.slice(trivia.start, trivia.end).includes('\n');
	const split = (trivia: readonly Trivia[], previous: CstToken | undefined, isEnd: boolean): Trivia[] => {
		const lineEnd = trivia.findIndex(hasLineBreak);
		const end = lineEnd < 0 ? (isEnd ? trivia.length : 0) : trivia[lineEnd].kind === 'line_comment' ? lineEnd + 1 : lineEnd;
		const isComment = (item: Trivia): boolean => item.kind !== 'whitespace';
		const own = previous === undefined ? [] : trivia.slice(0, end).filter(isComment);
		if (previous !== undefined && own.length > 0) after.set(previous, own);
		return trivia.slice(previous === undefined ? 0 : end).filter(isComment);
	};
	let previous: CstToken | undefined;
	for (const token of tokens) {
		if (token.leading.length > 0) {
			const rest = split(token.leading, previous, false);
			if (rest.length > 0) before.set(token, rest);
		}
		previous = token;
	}
	return { after, before, trailing: split(trailing, previous, true) };
}

/** The tokens and the comments of a text. Two texts with the same signature hold the same SQL. */
function signatureOf(source: string): string {
	const tokens: string[] = [];
	const comments: string[] = [];
	for (const token of tokenize(source).tokens) {
		const text = source.slice(token.start, token.end);
		if (!token.isTrivia) tokens.push(`${token.kind} ${token.tokenClass === 'keyword' ? text.toLowerCase() : text}`);
		else if (token.kind !== 'whitespace') comments.push(text.trimEnd());
	}
	return JSON.stringify([tokens, comments.sort()]);
}

/** True when the text between two offsets has an empty line. */
function hasEmptyLine(source: string, start: number, end: number): boolean {
	return /\n[^\S\n]*\n/.test(source.slice(start, end));
}

function formatStatement(result: ParseResult, statement: ParsedStatement, comments: Comments, options: Required<FormatOptions>, onKept: (text: string) => void): string {
	const { source } = result;
	const tokens = tokensIn(statement.cst).filter((token) => !token.isMissing);
	const all = statement.terminator !== undefined ? [...tokens, statement.terminator] : tokens;
	const last = all[all.length - 1];
	const lineEnd = (comments.after.get(last) ?? []).map((trivia) => ` ${source.slice(trivia.start, trivia.end).trimEnd()}`).join('');
	const original = source.slice(all[0].start, last.end) + lineEnd;
	if (tokens.length === 0 || statement.errors.length > 0 || statement.hasRepair) return original;
	const first = tokens[0];
	const withoutFirst: Comments = { ...comments, before: new Map([...all].filter((token) => token !== first).flatMap((token) => (comments.before.has(token) ? [[token, comments.before.get(token) as readonly Trivia[]]] : []))) };
	try {
		const builder = new LayoutBuilder(source, options, withoutFirst, statement, tokens);
		const layout = builder.build(statement.cst);
		const text = print(statement.terminator !== undefined ? concat([layout, builder.token(statement.terminator)]) : layout, options.lineWidth, options.indent);
		if (signatureOf(text) === signatureOf(original)) return text;
		onKept(text);
	} catch (error) {
		// A very deep nesting exceeds the call stack. Such a statement keeps its text.
		if (!(error instanceof RangeError)) throw error;
		onKept('');
	}
	return original;
}

const expressionPrefix = 'select ';

/** Formats a text that is an expression, or a list of them, and no statement. Undefined when it is something else. */
function formatExpression(source: string, options: Required<FormatOptions>): string | undefined {
	const result = parse(expressionPrefix + source);
	if (!isReading('expression', result)) return undefined;
	const [statement] = result.statements;
	const list = firstNode(statement.cst, 'target_list') as CstElement;
	const tokens = tokensIn(list);
	const comments = attachComments(result.source, tokensIn(statement.cst), result.trailing);
	const builder = new LayoutBuilder(result.source, options, comments, statement, tokens);
	const layouts = [group(builder.content(list)), ...comments.trailing.map((trivia) => comment(builder.textOf(trivia).trimEnd(), 'ownLine'))];
	const text = print(concat(layouts), options.lineWidth, options.indent);
	return signatureOf(text) === signatureOf(source) ? text : undefined;
}

/**
 * Formats a Postgres SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments stay. A statement with a syntax error keeps its text, and the statements around it are formatted.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	const resolved: Required<FormatOptions> = { lineWidth: options.lineWidth ?? 80, indent: options.indent ?? '  ', keywordCase: options.keywordCase ?? 'preserve' };
	const result = parse(source);
	if (result.statements.length === 1 && result.errors.length > 0) {
		const expression = formatExpression(source, resolved);
		if (expression !== undefined) return expression;
	}
	const statements = result.statements.filter((statement) => statement.end > statement.start || statement.terminator !== undefined);
	const tokens = statements.flatMap((statement) => [...tokensIn(statement.cst).filter((token) => !token.isMissing), ...(statement.terminator !== undefined ? [statement.terminator] : [])]);
	const comments = attachComments(source, tokens, result.trailing);

	let output = '';
	let previousEnd = 0;
	/** True when the last part of the output has several lines. */
	let wasLong = false;
	const add = (text: string, start: number, end: number, isStatement: boolean): void => {
		const isLong = isStatement && text.includes('\n');
		if (output !== '') output += hasEmptyLine(source, previousEnd, start) || wasLong || (isLong && !output.endsWith('*/') && !/(^|\n)--[^\n]*$/.test(output)) ? '\n\n' : '\n';
		output += text;
		previousEnd = end;
		wasLong = isLong;
	};
	for (const statement of statements) {
		const first = tokensIn(statement.cst).find((token) => !token.isMissing) ?? (statement.terminator as CstToken);
		for (const trivia of comments.before.get(first) ?? []) add(source.slice(trivia.start, trivia.end).trimEnd(), trivia.start, trivia.end, false);
		const last = statement.terminator ?? { end: statement.end };
		const after = statement.terminator !== undefined ? comments.after.get(statement.terminator) : undefined;
		add(formatStatement(result, statement, comments, resolved, onKept), first.start, after !== undefined ? after[after.length - 1].end : last.end, true);
	}
	for (const trivia of comments.trailing) add(source.slice(trivia.start, trivia.end).trimEnd(), trivia.start, trivia.end, false);
	return output;
}
