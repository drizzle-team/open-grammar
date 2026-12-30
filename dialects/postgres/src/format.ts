import {
	childrenOf,
	type FormatDialect,
	type FormatOptions,
	type FormatRules,
	formatText as formatWith,
} from '../../../shared/format/format.ts';
import { GramLayout, type GramRuleNames } from '../../../shared/format/gram-layout.ts';
import { concat, group, hardLine, indent, join, type Layout, line } from '../../../shared/format/layout.ts';
import type { CstElement, CstNode } from '../../../shared/parser/types.ts';
import { parse, tokenize } from './dialect.ts';
import { highlightRules } from './highlight.ts';

export type { FormatOptions };

const optionListRules: ReadonlySet<string> = new Set(['opt_createfunc_opt_list', 'createfunc_opt_list']);

const rules: FormatRules = {
	parse,
	tokenize,
	highlight: highlightRules,
	punctuation: {},
	attachedParenthesisRules: new Set([
		'func_application',
		'func_expr_common_subexpr',
		'json_aggregate_func',
		'AexprConst',
		'SimpleTypename',
		'BitWithLength',
		'CharacterWithLength',
		'ConstDatetime',
		'interval_second',
		'CreateTrigStmt',
		'CreateEventTrigStmt',
		'tablesample_clause',
		'opt_repeatable_clause',
		'explicit_row',
		'row',
		'c_expr',
		'rollup_clause',
		'cube_clause',
		'xmltable',
		'json_table',
		'json_table_column_definition',
		'qual_Op',
		'qual_all_Op',
		'subquery_Op',
		'xml_attributes',
	]),
	attachedRules: new Set([
		'opt_type_modifiers',
		'opt_float',
		'func_args',
		'func_args_with_defaults',
		'aggr_args',
		'execute_param_clause',
	]),
	separateWords: new Set(['FOR', 'COLUMNS', 'WHEN', 'AS', ',']),
	quantifiers: new Set(['ANY', 'SOME', 'ALL']),
	tightTokens: { func_type: '%' },
	unspacedTokens: new Set(['TYPECAST', ':']),
	signRules: new Set(['a_expr', 'b_expr', 'NumericOnly', 'SignedIconst']),
	expressionRules: new Set(['a_expr', 'b_expr']),
	breakingOperators: new Set(['+', '-', '*', '/', '%', '^', 'Op']),
	clauseRules: new Set([
		'select_no_parens',
		'simple_select',
		'values_clause',
		'InsertStmt',
		'UpdateStmt',
		'DeleteStmt',
		'MergeStmt',
	]),
	columnListRules: new Set(['OptTableElementList', 'TableElementList', 'TypedTableElementList']),
	optionListRules,
	ownLineRules: new Set([...optionListRules, 'opt_routine_body']),
	innerClauseRules: new Set([
		'opt_partition_clause',
		'opt_sort_clause',
		'sort_clause',
		'opt_frame_clause',
		'json_returning_clause_opt',
		'json_behavior_clause_opt',
		'json_passing_clause_opt',
	]),
	innerListRules: new Set(),
	breakingParts: {
		CreatePolicyStmt: new Set([
			'RowSecurityDefaultPermissive',
			'RowSecurityDefaultForCmd',
			'RowSecurityDefaultToRole',
			'RowSecurityOptionalExpr',
			'RowSecurityOptionalWithCheck',
		]),
		AlterPolicyStmt: new Set(['RowSecurityOptionalToRole', 'RowSecurityOptionalExpr', 'RowSecurityOptionalWithCheck']),
		CreateTrigStmt: new Set([
			'TriggerActionTime',
			'AFTER',
			'OptConstrFromTable',
			'TriggerReferencing',
			'TriggerForSpec',
			'FOR',
			'TriggerWhen',
			'EXECUTE',
		]),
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
	queryOwnerRules: new Set([
		'ViewStmt',
		'CreateAsStmt',
		'CreateMatViewStmt',
		'ExplainStmt',
		'PrepareStmt',
		'DeclareCursorStmt',
	]),
	listPrefixRules: new Set(),
	itemListRules: new Set(),
	expression: { prefix: 'select ', listRule: 'target_list' },
};

const names: GramRuleNames = {
	values: 'values_clause',
	query: 'select_no_parens',
	select: 'simple_select',
	selectClause: 'select_clause',
	targetLists: new Set(['target_list', 'opt_target_list']),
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
		'sort_clause',
		'returning_clause',
	]),
	whereOrCurrent: 'where_or_current_clause',
	onConflict: 'opt_on_conflict',
	setList: 'set_clause_list',
	clauseParts: new Set([
		'with_clause',
		'from_clause',
		'using_clause',
		'where_clause',
		'group_clause',
		'having_clause',
		'window_clause',
		'sort_clause',
		'returning_clause',
		'where_or_current_clause',
		'opt_on_conflict',
		'merge_when_list',
		'merge_when_clause',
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

class PostgresLayout extends GramLayout {
	readonly names = names;

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		if (node.kind !== 'MergeStmt') return super.statementClauses(node, children);
		const result: Layout[] = [];
		const using = children.findIndex((child) => this.isToken(child, 'USING'));
		const on = children.findIndex((child) => this.isToken(child, 'ON'));
		const start = this.isToken(children[0], 'MERGE') ? 0 : 1;
		if (start === 1) result.push(...this.clausePart(children[0]));
		result.push(this.sequence(children.slice(start, using), node));
		result.push(
			group(
				this.sequence(children.slice(using, on), node),
				indent(line, this.build(children[on]), ' ', this.content(children[on + 1])),
			),
		);
		for (const child of children.slice(on + 2)) result.push(...this.clausePart(child));
		return result;
	}

	ownClausePart(node: CstNode): Layout[] {
		if (node.kind === 'merge_when_list') return this.partsOf(node).flatMap((child) => this.clausePart(child));
		const children = childrenOf(node);
		const then = children.findIndex((child) => this.isToken(child, 'THEN'));
		return [
			group(
				this.sequence(children.slice(0, then + 1), node),
				indent(line, this.sequence(children.slice(then + 1), node)),
			),
		];
	}

	layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		const shared = super.layoutOf(node, children);
		if (shared !== undefined) return shared;
		if (node.kind === 'alter_table_cmds' && children.length > 1) return join(this.commaItems(node), hardLine);
		if (node.kind === 'OptSchemaEltList') {
			return indent(
				hardLine,
				join(this.partsOf(node).map((child) => this.build(child)), hardLine),
			);
		}
		if (node.kind === 'opt_routine_body' && children.length > 1) return this.routineBody(node, children);
		return undefined;
	}

	routineBody(node: CstNode, children: readonly CstElement[]): Layout {
		const last = children.length - 1;
		const list = children.slice(2, last).flatMap((child) => (child.type === 'node' ? this.partsOf(child) : [child]));
		const statements: Layout[] = [];
		for (const child of list) {
			if (this.isToken(child, ';') && statements.length > 0) {
				statements[statements.length - 1] = concat([statements[statements.length - 1], this.build(child)]);
			} else statements.push(this.build(child));
		}
		return concat([
			this.sequence(children.slice(0, 2), node),
			indent(...statements.flatMap((statement): Layout[] => [hardLine, statement])),
			hardLine,
			this.build(children[last]),
		]);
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
