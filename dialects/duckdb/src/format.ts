import {
	childrenOf,
	type FormatDialect,
	type FormatOptions,
	type FormatRules,
	formatText as formatWith,
	innermost,
	isOfKind,
} from '../../../shared/format/format.ts';
import { GramLayout, type GramRuleNames } from '../../../shared/format/gram-layout.ts';
import { concat, group, hardLine, indent, join, type Layout, line } from '../../../shared/format/layout.ts';
import type { CstElement, CstNode } from '../../../shared/parser/types.ts';
import { parse, tokenize } from './dialect.ts';
import { highlightRules } from './highlight.ts';

export type { FormatOptions };

const rules: FormatRules = {
	parse,
	tokenize,
	highlight: highlightRules,
	punctuation: { SINGLE_COLON: ':', SORTED_LIST: '(', EXPLAIN_OPTIONS: '(' },
	attachedParenthesisRules: new Set([
		'func_application',
		'func_expr_common_subexpr',
		'AexprConst',
		'SimpleTypename',
		'BitWithLength',
		'CharacterWithLength',
		'ConstDatetime',
		'opt_repeatable_clause',
		'row',
		'qualified_row',
		'c_expr',
		'rollup_clause',
		'cube_clause',
		'qual_Op',
		'qual_all_Op',
		'subquery_Op',
		'Typename',
		'param_list',
	]),
	attachedRules: new Set(['opt_type_modifiers', 'opt_float', 'func_args', 'opt_func_arguments', 'param_list']),
	separateWords: new Set(['FOR', 'WHEN', 'AS', ',']),
	quantifiers: new Set(['ANY', 'SOME', 'ALL', 'COLUMNS']),
	tightTokens: { sample_count: '%' },
	unspacedTokens: new Set(['TYPECAST']),
	signRules: new Set(['a_expr', 'b_expr', 'NumericOnly', 'SignedIconst', 'opt_slice_bound']),
	expressionRules: new Set(['a_expr', 'b_expr']),
	breakingOperators: new Set(['+', '-', '*', '/', '%', '^', 'Op', 'POWER_OF', 'INTEGER_DIVISION', 'BITWISE_OPERATOR']),
	clauseRules: new Set([
		'select_no_parens',
		'simple_select',
		'values_clause',
		'InsertStmt',
		'UpdateStmt',
		'DeleteStmt',
		'MergeIntoStmt',
	]),
	columnListRules: new Set(['OptTableElementList', 'TableElementList']),
	optionListRules: new Set(),
	ownLineRules: new Set(),
	innerClauseRules: new Set(['opt_partition_clause', 'opt_sort_clause', 'sort_clause', 'opt_frame_clause']),
	innerListRules: new Set(),
	breakingParts: {
		IndexStmt: new Set(['ON', 'where_clause']),
		ConstraintElem: new Set(['REFERENCES', 'key_actions']),
		ColConstraintElem: new Set(['key_actions']),
		GrantStmt: new Set(['ON', 'TO']),
		RevokeStmt: new Set(['ON', 'FROM']),
		AlterTableStmt: new Set(['alter_table_cmds']),
	},
	queryOwnerRules: new Set(['ViewStmt', 'CreateAsStmt', 'ExplainStmt', 'PrepareStmt', 'table_macro_definition']),
	listPrefixRules: new Set(),
	itemListRules: new Set(),
	expression: { prefix: 'select ', listRule: 'target_list' },
	hasBraceGroups: true,
};

const names: GramRuleNames = {
	values: 'values_clause',
	query: 'select_no_parens',
	select: 'simple_select',
	selectClause: 'select_clause',
	targetLists: new Set(['target_list', 'opt_target_list_opt_comma', 'target_list_opt_comma']),
	insert: 'InsertStmt',
	insertRest: 'insert_rest',
	insertQuery: 'SelectStmt',
	writeTarget: 'relation_expr_opt_alias',
	withClause: 'with_clause',
	fromClauses: new Set(['from_clause', 'using_clause']),
	clauses: new Set([
		'where_clause',
		'group_clause',
		'having_clause',
		'window_clause',
		'qualify_clause',
		'sample_clause',
		'sort_clause',
		'returning_clause',
	]),
	whereOrCurrent: 'where_or_current_clause',
	onConflict: 'opt_on_conflict',
	setList: 'set_clause_list_opt_comma',
	clauseParts: new Set([
		'with_clause',
		'from_clause',
		'using_clause',
		'where_clause',
		'group_clause',
		'having_clause',
		'window_clause',
		'qualify_clause',
		'sample_clause',
		'sort_clause',
		'returning_clause',
		'where_or_current_clause',
		'opt_on_conflict',
		'merge_match_list',
		'select_clause',
		'select_no_parens',
		'simple_select',
		'values_clause',
	]),
	joinedTable: 'joined_table',
	joinQualifier: 'join_qual',
	caseExpression: 'case_expr',
	whenList: 'when_clause_list',
};

/** The rules of a subscript or a slice, in which `:` has no space on either side. */
const sliceRules: ReadonlySet<string> = new Set(['indirection_el', 'extended_indirection_el', 'opt_array_bounds']);

class DuckdbLayout extends GramLayout {
	readonly names = names;

	/** A list rule with an optional comma at its end counts as the list. */
	partsOf(node: CstNode): CstElement[] {
		const [first, ...rest] = childrenOf(node);
		if (node.kind.endsWith('_opt_comma') && first?.type === 'node') return [...this.partsOf(first), ...rest];
		return super.partsOf(node);
	}

	separator(left: CstElement, right: CstElement, parent: CstNode): string {
		const previousToken = this.tokensByEnd.get(left.end);
		const nextToken = this.tokensByStart.get(right.start);
		if (previousToken === undefined || nextToken === undefined) return ' ';
		const previous = this.kindOf(previousToken);
		const next = this.kindOf(nextToken);
		// `$name` and `#1` are one parameter and one column number, and `5!` reads as one factorial.
		if (previous === '$' || previous === '#' || next === 'FACTORIAL') return '';
		if (next === ':') return '';
		if (previous === ':') return sliceRules.has(parent.kind) ? '' : ' ';
		if (sliceRules.has(parent.kind) && previous === '-' && next === ':') return '';
		if (previous === '*' && next === 'COLUMNS') return '';
		if (next === '(' && parent.kind === 'tablesample_entry') return isOfKind(left, 'opt_sample_func') ? '' : ' ';
		// The lexer reads `**-` as the operator `**` and a sign, and `** -` as the operator POWER_OF.
		if (
			previousToken.tokenClass === 'operator' && (next === '-' || next === '+') && previousToken.end === nextToken.start
		) return '';
		// A list literal is no subscript, so it has a space after a word.
		if (
			next === '[' && this.parenthesisOwner(right.type === 'node' ? right : parent) === 'list_expr'
			&& !['(', '[', '{', '.'].includes(previous)
		) return ' ';
		return super.separator(left, right, parent);
	}

	layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		// The grammar checks reject a dotted name with a space in it, such as the `my-pointing.example` of an extension repository.
		if (node.kind === 'DottedName') return this.verbatim(node);
		if (node.kind === 'alter_table_cmds' && children.length > 1) return join(this.commaItems(node), hardLine);
		return super.layoutOf(node, children);
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		if (node.kind === 'MergeIntoStmt') return this.merge(node, children);
		if (node.kind === 'simple_select' && this.isToken(children[0], 'FROM')) return this.fromFirst(node, children);
		if (
			node.kind === 'simple_select' && children[0].type === 'node'
			&& (children[0].kind === 'pivot_keyword' || children[0].kind === 'unpivot_keyword')
		) return this.pivot(node, children);
		return super.statementClauses(node, children);
	}

	/** `FROM t SELECT a WHERE ...`: FROM with its joins, then SELECT with its list, then the other clauses. */
	fromFirst(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result = this.fromList(children.slice(0, 1), children[1] as CstNode, node);
		let next = 2;
		if (this.isToken(children[2], 'SELECT')) {
			const targets = children.findIndex((child) => child.type === 'node' && names.targetLists.has(child.kind));
			result.push(this.clause(children.slice(2, targets + 1), node));
			next = targets + 1;
		} else if (isOfKind(children[2], 'opt_select')) {
			const select = childrenOf(children[2]);
			result.push(this.clause(select, children[2]));
			next = 3;
		}
		for (const child of children.slice(next)) result.push(...this.clausePart(child));
		return result;
	}

	/** PIVOT and UNPIVOT statements: the table, then each of ON, USING, GROUP BY and INTO on a line of its own. */
	pivot(node: CstNode, children: readonly CstElement[]): Layout[] {
		const starts = ['ON', 'USING', 'GROUP_P', 'INTO'];
		const result: Layout[] = [];
		let start = 0;
		for (let index = 1; index <= children.length; index++) {
			if (index < children.length && !starts.some((word) => this.isToken(children[index], word))) continue;
			const part = children.slice(start, index);
			result.push(part.length > 1 ? this.clause(part, node) : this.build(part[0]));
			start = index;
		}
		return result;
	}

	/** MERGE INTO, then USING with its condition, then each WHEN. */
	merge(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		const using = children.findIndex((child) => this.isToken(child, 'USING'));
		const start = this.isToken(children[0], 'MERGE') ? 0 : 1;
		if (start === 1) result.push(...this.clausePart(children[0]));
		result.push(this.sequence(children.slice(start, using), node));
		const qualifier = children[using + 2] as CstNode;
		const [on, condition] = childrenOf(qualifier);
		const table = this.sequence(children.slice(using, using + 2), node);
		result.push(
			this.isToken(on, 'ON')
				? group(table, indent(line, this.build(on), ' ', this.content(condition)))
				: concat([table, ' ', this.build(qualifier)]),
		);
		for (const child of children.slice(using + 3)) result.push(...this.clausePart(child));
		return result;
	}

	/** The WHEN clauses of MERGE, each with its action on the same line or indented below. */
	ownClausePart(node: CstNode): Layout[] {
		return this.partsOf(node).map((item) => {
			const clause = innermost(item) as CstNode;
			const parts = childrenOf(clause);
			const then = parts.findIndex((part) => this.isToken(part, 'THEN'));
			return group(
				this.sequence(parts.slice(0, then + 1), clause),
				indent(line, this.sequence(parts.slice(then + 1), clause)),
			);
		});
	}
}

const duckdbFormat: FormatDialect = { rules, builder: DuckdbLayout };

/**
 * Formats a DuckDB SQL text. See `formatText` of the shared formatter.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	return formatWith(duckdbFormat, source, options, onKept);
}

/**
 * Formats a DuckDB SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments stay. A statement with a syntax error keeps its text, and the statements around it are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
