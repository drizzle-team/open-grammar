import type { CstElement, CstNode } from '../../../shared/parser/types.ts';
import { childrenOf, formatText as formatWith, innermost, isOfKind, LayoutBuilder, type FormatDialect, type FormatOptions, type FormatRules } from '../../../shared/format/format.ts';
import { concat, group, hardLine, indent, join, line, type Layout } from '../../../shared/format/layout.ts';
import { highlightRules } from './highlight.ts';
import { parse, tokenize } from './dialect.ts';

export type { FormatOptions };

const optionListRules: ReadonlySet<string> = new Set(['opt_createfunc_opt_list', 'createfunc_opt_list']);

const rules: FormatRules = {
	parse,
	tokenize,
	highlight: highlightRules,
	punctuation: {},
	attachedParenthesisRules: new Set([
		'func_application', 'func_expr_common_subexpr', 'json_aggregate_func', 'AexprConst', 'SimpleTypename', 'BitWithLength', 'CharacterWithLength',
		'ConstDatetime', 'interval_second', 'CreateTrigStmt',
		'CreateEventTrigStmt', 'tablesample_clause', 'opt_repeatable_clause', 'explicit_row', 'row', 'c_expr', 'rollup_clause', 'cube_clause', 'xmltable',
		'json_table', 'json_table_column_definition', 'qual_Op', 'qual_all_Op', 'subquery_Op', 'xml_attributes',
	]),
	attachedRules: new Set(['opt_type_modifiers', 'opt_float', 'func_args', 'func_args_with_defaults', 'aggr_args', 'execute_param_clause']),
	separateWords: new Set(['FOR', 'COLUMNS', 'WHEN', 'AS', ',']),
	quantifiers: new Set(['ANY', 'SOME', 'ALL']),
	tightTokens: { func_type: '%' },
	unspacedTokens: new Set(['TYPECAST', ':']),
	signRules: new Set(['a_expr', 'b_expr', 'NumericOnly', 'SignedIconst']),
	expressionRules: new Set(['a_expr', 'b_expr']),
	breakingOperators: new Set(['+', '-', '*', '/', '%', '^', 'Op']),
	clauseRules: new Set(['select_no_parens', 'simple_select', 'values_clause', 'InsertStmt', 'UpdateStmt', 'DeleteStmt', 'MergeStmt']),
	columnListRules: new Set(['OptTableElementList', 'TableElementList', 'TypedTableElementList']),
	optionListRules,
	ownLineRules: new Set([...optionListRules, 'opt_routine_body']),
	innerClauseRules: new Set(['opt_partition_clause', 'opt_sort_clause', 'sort_clause', 'opt_frame_clause', 'json_returning_clause_opt', 'json_behavior_clause_opt', 'json_passing_clause_opt']),
	innerListRules: new Set(),
	breakingParts: {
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
	},
	queryOwnerRules: new Set(['ViewStmt', 'CreateAsStmt', 'CreateMatViewStmt', 'ExplainStmt', 'PrepareStmt', 'DeclareCursorStmt']),
	listPrefixRules: new Set(),
	itemListRules: new Set(),
	expression: { prefix: 'select ', listRule: 'target_list' },
};

const clausePartRules: ReadonlySet<string> = new Set([
	'with_clause', 'from_clause', 'using_clause', 'where_clause', 'group_clause', 'having_clause', 'window_clause', 'sort_clause', 'returning_clause',
	'where_or_current_clause', 'opt_on_conflict', 'merge_when_list', 'merge_when_clause', 'select_clause', 'select_no_parens', 'simple_select', 'values_clause',
]);

class PostgresLayout extends LayoutBuilder {
	separator(left: CstElement, right: CstElement, parent: CstNode): string {
		// The lexer reads N'text' as the keyword NCHAR, which is the letter N, and the string. A space between them would make N a name.
		const previous = this.tokensByEnd.get(left.end);
		if (previous !== undefined && previous.kind === 'NCHAR' && previous.end - previous.start === 1 && previous.end === right.start) return '';
		return super.separator(left, right, parent);
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		switch (node.kind) {
			case 'values_clause': {
				const [word, ...rest] = this.partsOf(node);
				return [this.values(word, rest, node)];
			}
			case 'select_no_parens':
				return children.flatMap((child) => this.clausePart(child));
			case 'simple_select': {
				if (!this.isToken(children[0], 'SELECT')) {
					if (children[0].type === 'token' || children.length === 1) return [this.sequence(children, node)];
					// A chain of set operations nests in the first child. The loop walks the chain, so that a long chain does not exceed the call stack.
					const tails: Layout[][] = [];
					let current = node;
					let parts = children;
					for (;;) {
						const right = parts.length - 1;
						tails.push([this.sequence(parts.slice(1, right), current), ...this.clauses(parts[right])]);
						const left = this.clauseStatement(parts[0]);
						if (left === undefined || left.kind !== 'simple_select') break;
						const leftParts = childrenOf(left);
						if (leftParts[0].type === 'token' || leftParts.length === 1) break;
						current = left;
						parts = leftParts;
					}
					return [...this.clauses(parts[0]), ...tails.reverse().flat()];
				}
				const targets = children.findIndex((child) => child.type === 'node' && (child.kind === 'target_list' || child.kind === 'opt_target_list'));
				result.push(targets < 0 ? this.build(children[0]) : this.clause(children.slice(0, targets + 1), node));
				for (const child of children.slice(targets < 0 ? 1 : targets + 1)) result.push(...this.clausePart(child));
				return result;
			}
			case 'InsertStmt': {
				const restIndex = children.findIndex((child) => isOfKind(child, 'insert_rest'));
				const start = this.isToken(children[0], 'INSERT') ? 0 : 1;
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
				const using = children.findIndex((child) => this.isToken(child, 'USING'));
				const on = children.findIndex((child) => this.isToken(child, 'ON'));
				const start = this.isToken(children[0], 'MERGE') ? 0 : 1;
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
				if (this.isToken(children[next], 'SET')) {
					result.push(this.clause(children.slice(next, next + 2), node));
					next += 2;
				}
				for (const child of children.slice(next)) result.push(...this.clausePart(child));
				return result;
			}
		}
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
				return this.partsOf(node).flatMap((child) => this.clausePart(child));
			case 'merge_when_clause': {
				const then = children.findIndex((child) => this.isToken(child, 'THEN'));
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

	/** The FROM or USING clause: one entry per join, and the joins stand at the level of the clause. */
	from(node: CstNode): Layout[] {
		const children = childrenOf(node);
		const list = children[children.length - 1] as CstNode;
		const items = this.partsOf(list);
		if (items.length > 1) return [group(this.sequence(children.slice(0, -1), node), indent(line, this.sequence(items, list)))];
		const [first, ...joins] = this.joins(items[0]);
		return [concat([this.sequence(children.slice(0, -1), node), ' ', first]), ...joins];
	}

	/** The first table of a FROM item, and then each join. */
	joins(element: CstElement): Layout[] {
		const joins: Layout[] = [];
		let current = element;
		for (;;) {
			const inner = innermost(current, (node) => node.kind === 'joined_table');
			if (!isOfKind(inner, 'joined_table')) break;
			const children = childrenOf(inner);
			if (children[0].type === 'token') break;
			const qualifier = children[children.length - 1];
			const isCondition = isOfKind(qualifier, 'join_qual') && this.isToken(childrenOf(qualifier)[0], 'ON');
			const parts = isCondition ? children.slice(1, -1) : children.slice(1);
			const table = this.sequence(parts, inner);
			joins.push(isCondition ? group(table, indent(line, this.build(childrenOf(qualifier)[0]), ' ', this.content(childrenOf(qualifier)[1]))) : table);
			current = children[0];
		}
		return [this.build(current), ...joins.reverse()];
	}

	caseExpression(node: CstNode, children: readonly CstElement[]): Layout {
		const list = children.findIndex((child) => isOfKind(child, 'when_clause_list'));
		const lines = [...this.partsOf(children[list] as CstNode), ...children.slice(list + 1, -1)];
		return group(this.sequence(children.slice(0, list), node), indent(...lines.flatMap((child): Layout[] => [line, this.build(child)])), line, this.build(children[children.length - 1]));
	}

	layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		if (node.kind === 'case_expr') return this.caseExpression(node, children);
		if (node.kind === 'joined_table' && children[0].type === 'node') return group(indent(join(this.joins(node), line)));
		if (node.kind === 'alter_table_cmds' && children.length > 1) return join(this.commaItems(node), hardLine);
		if (node.kind === 'OptSchemaEltList') return indent(hardLine, join(this.partsOf(node).map((child) => this.build(child)), hardLine));
		if (node.kind === 'opt_routine_body' && children.length > 1) return this.routineBody(node, children);
		return undefined;
	}

	routineBody(node: CstNode, children: readonly CstElement[]): Layout {
		const last = children.length - 1;
		const list = children.slice(2, last).flatMap((child) => (child.type === 'node' ? this.partsOf(child) : [child]));
		const statements: Layout[] = [];
		for (const child of list) {
			if (this.isToken(child, ';') && statements.length > 0) statements[statements.length - 1] = concat([statements[statements.length - 1], this.build(child)]);
			else statements.push(this.build(child));
		}
		return concat([this.sequence(children.slice(0, 2), node), indent(...statements.flatMap((statement): Layout[] => [hardLine, statement])), hardLine, this.build(children[last])]);
	}
}

const postgresFormat: FormatDialect = { rules, builder: PostgresLayout };

/**
 * Formats a Postgres SQL text. See `formatText` of the shared formatter.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	return formatWith(postgresFormat, source, options, onKept);
}

/**
 * Formats a Postgres SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments stay. A statement with a syntax error keeps its text, and the statements around it are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
