import type { CstElement, CstNode } from '../core/types.ts';
import { childrenOf, formatText as formatWith, innermost, isOfKind, LayoutBuilder, type FormatDialect, type FormatOptions, type FormatRules } from '../shared/format/format.ts';
import { concat, group, hardLine, indent, join, line, type Layout } from '../shared/format/layout.ts';
import { highlightRules } from './highlight.ts';
import { parse, tokenize } from './parse.ts';

export type { FormatOptions };

const rules: FormatRules = {
	parse,
	tokenize,
	highlight: highlightRules,
	punctuation: { LP: '(', RP: ')', COMMA: ',', SEMI: ';', DOT: '.', PLUS: '+', MINUS: '-', STAR: '*', SLASH: '/', REM: '%' },
	attachedParenthesisRules: new Set(['expr', 'typetoken', 'seltablist']),
	attachedRules: new Set(['paren_exprlist']),
	separateWords: new Set(['AS', 'WHEN', ',', 'IN', 'EXISTS', 'JOIN']),
	quantifiers: new Set(),
	tightTokens: {},
	signRules: new Set(['expr', 'ccons', 'plus_num', 'minus_num']),
	expressionRules: new Set(['expr']),
	breakingOperators: new Set(['+', '-', '*', '/', '%', 'CONCAT', 'BITAND', 'BITOR', 'LSHIFT', 'RSHIFT', 'PTR']),
	clauseRules: new Set(['select', 'selectnowith', 'oneselect', 'values', 'mvalues', 'trigger_cmd']),
	columnListRules: new Set(),
	optionListRules: new Set(),
	ownLineRules: new Set(),
	innerClauseRules: new Set(['orderby_opt', 'frame_opt', 'ORDER']),
	innerListRules: new Set(['window']),
	breakingParts: {
		cmd: new Set(['ON', 'where_opt']),
		trigger_decl: new Set(['trigger_time', 'foreach_clause', 'when_clause']),
		tcons: new Set(['REFERENCES', 'refargs']),
		ccons: new Set(['refargs']),
	},
	queryOwnerRules: new Set(['input', 'cmd', 'create_table_args']),
	listPrefixRules: new Set(['sclp']),
	itemListRules: new Set(['selcollist', 'setlist', 'sortlist', 'eidlist']),
	expression: { prefix: 'select ', listRule: 'selcollist' },
};

const clausePartRules: ReadonlySet<string> = new Set([
	'with', 'from', 'where_opt', 'where_opt_ret', 'groupby_opt', 'having_opt', 'window_clause', 'orderby_opt', 'limit_opt', 'upsert', 'returning',
	'select', 'selectnowith', 'oneselect', 'values', 'mvalues',
]);

class SqliteLayout extends LayoutBuilder {
	/** A `cmd` of INSERT, UPDATE or DELETE starts with the rule `with`, which can be empty. */
	override isClauseStatement(node: CstNode): boolean {
		return super.isClauseStatement(node) || (node.kind === 'cmd' && isOfKind(node.children[0], 'with'));
	}

	/** `(` belongs to the name of a pragma and to the module of a virtual table. */
	override isAttached(left: CstElement, right: CstElement, parent: CstNode): boolean {
		if (parent.kind === 'cmd' && right.type === 'token') return this.isToken(parent.children[0], 'PRAGMA') || isOfKind(left, 'create_vtab');
		return super.isAttached(left, right, parent);
	}

	override expression(node: CstNode): Layout {
		const children = childrenOf(node);
		return this.isToken(children[0], 'CASE') ? this.caseExpression(node, children) : super.expression(node);
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		switch (node.kind) {
			case 'select': {
				if (children.length === 1) return this.clauses(children[0]);
				const list = children.findIndex((child) => isOfKind(child, 'wqlist'));
				return [this.withClause(node, children.slice(0, list), children[list] as CstNode), ...children.slice(list + 1).flatMap((child) => this.clauses(child))];
			}
			case 'selectnowith':
				return this.partsOf(node).flatMap((part) => (isOfKind(part, 'multiselect_op') ? [this.build(part)] : this.clauses(part)));
			case 'oneselect': {
				if (!this.isToken(children[0], 'SELECT')) return this.clauses(children[0]);
				const list = children.findIndex((child) => isOfKind(child, 'selcollist'));
				return [this.clause(children.slice(0, list + 1), node), ...children.slice(list + 1).flatMap((child) => this.clausePart(child))];
			}
			case 'values':
				return [this.values(children[0], children.slice(1), node)];
			case 'mvalues': {
				const [first, ...rest] = this.partsOf(node);
				const [word, ...row] = childrenOf(first as CstNode);
				return [this.values(word, [...row, ...rest], node)];
			}
			default:
				return this.write(node, children);
		}
	}

	/** INSERT, UPDATE and DELETE: the words up to the target, then SET with its list, the query, and the other clauses. */
	write(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		const start = isOfKind(children[0], 'with') ? 1 : 0;
		if (start === 1) result.push(...this.clausePart(children[0]));
		let next = children.findIndex((child, index) => index >= start && (this.isToken(child, 'SET') || (child.type === 'node' && clausePartRules.has(child.kind))));
		if (next < 0) next = children.length;
		result.push(this.sequence(children.slice(start, next), node));
		if (this.isToken(children[next], 'SET')) {
			result.push(this.clause(children.slice(next, next + 2), node));
			next += 2;
		}
		for (const child of children.slice(next)) result.push(...this.clausePart(child));
		return result;
	}

	withClause(node: CstNode, words: readonly CstElement[], list: CstNode): Layout {
		return concat([this.sequence(words, node), ' ', this.sequence(this.partsOf(list), list)]);
	}

	clausePart(element: CstElement): Layout[] {
		const node = innermost(element, (inner) => clausePartRules.has(inner.kind));
		if (node.type === 'token') return [this.build(node)];
		const children = childrenOf(node);
		switch (node.kind) {
			case 'with':
				return [this.withClause(node, children.slice(0, -1), children[children.length - 1] as CstNode)];
			case 'from':
				return this.from(node, children);
			case 'where_opt':
			case 'groupby_opt':
			case 'having_opt':
			case 'window_clause':
			case 'orderby_opt':
			case 'returning':
				return [this.clause(children, node)];
			case 'where_opt_ret': {
				const returning = children.findIndex((child) => this.isToken(child, 'RETURNING'));
				if (returning <= 0) return [this.clause(children, node)];
				return [this.clause(children.slice(0, returning), node), this.clause(children.slice(returning), node)];
			}
			case 'upsert': {
				if (this.isToken(children[0], 'RETURNING')) return [this.clause(children, node)];
				const set = children.findIndex((child) => this.isToken(child, 'SET'));
				const end = set >= 0 ? set + 2 : children.findIndex((child) => this.isToken(child, 'NOTHING')) + 1;
				const head = set >= 0 ? this.clause(children.slice(0, end), node) : this.sequence(children.slice(0, end), node);
				return [head, ...children.slice(end).flatMap((child) => this.clausePart(child))];
			}
			case 'select':
			case 'selectnowith':
			case 'oneselect':
			case 'values':
			case 'mvalues':
				return this.clauses(node);
			default:
				return [this.build(node)];
		}
	}

	/** FROM with one entry per join. The joins stand at the level of the clause when the list has no comma. */
	from(node: CstNode, children: readonly CstElement[]): Layout[] {
		const items = this.tableItems(children[1] as CstNode);
		if (items.length > 1) return [group(this.build(children[0]), indent(line, this.tableList(items)))];
		const [first, ...joins] = items[0].lines;
		return [concat([this.build(children[0]), ' ', first]), ...joins];
	}

	/**
	 * The items of a list of tables, split at each comma, with the first table and each join of an item as its lines.
	 * `seltablist` nests once per table in `stl_prefix`.
	 */
	tableItems(list: CstNode): { comma?: Layout; lines: Layout[] }[] {
		const joins: { joinop: CstElement; parts: CstElement[]; node: CstNode }[] = [];
		let current = list;
		for (;;) {
			const children = childrenOf(current);
			if (!isOfKind(children[0], 'stl_prefix')) break;
			const [left, joinop] = childrenOf(children[0]);
			joins.push({ joinop, parts: children.slice(1), node: current });
			current = left as CstNode;
		}
		const items: { comma?: Layout; lines: Layout[] }[] = [{ lines: [this.build(current)] }];
		for (const { joinop, parts, node } of joins.reverse()) {
			const comma = innermost(joinop);
			if (this.isToken(comma, ',')) items.push({ comma: this.build(comma), lines: [this.joinLine(parts, node)] });
			else items[items.length - 1].lines.push(this.joinLine([joinop, ...parts], node));
		}
		return items;
	}

	/** A table and its join words, with the condition after ON indented below when it does not fit. */
	joinLine(parts: readonly CstElement[], node: CstNode): Layout {
		const last = parts[parts.length - 1];
		const qualifier = isOfKind(last, 'on_using') ? childrenOf(last) : [];
		if (!this.isToken(qualifier[0], 'ON')) return this.sequence(parts, node);
		return group(this.sequence(parts.slice(0, -1), node), indent(line, this.build(qualifier[0]), ' ', this.content(qualifier[1])));
	}

	tableList(items: readonly { comma?: Layout; lines: Layout[] }[]): Layout {
		return concat(
			items.flatMap(({ comma, lines }): Layout[] => [...(comma !== undefined ? [comma, line] : []), lines.length === 1 ? group(lines[0]) : group(indent(join(lines, line)))]),
		);
	}

	caseExpression(node: CstNode, children: readonly CstElement[]): Layout {
		const list = children.findIndex((child) => isOfKind(child, 'case_exprlist'));
		const parts = this.partsOf(children[list] as CstNode);
		const whens: Layout[] = [];
		for (let index = 0; index < parts.length; index += 4) whens.push(this.sequence(parts.slice(index, index + 4), children[list] as CstNode));
		const lines = [...whens, ...children.slice(list + 1, -1).map((child) => this.build(child))];
		return group(this.sequence(children.slice(0, list), node), indent(...lines.flatMap((part): Layout[] => [line, part])), line, this.build(children[children.length - 1]));
	}

	layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		// SQLite gives each argument of a virtual table to its module as text.
		if (node.kind === 'vtabarglist') return this.verbatim(node);
		if (node.kind === 'seltablist' && isOfKind(children[0], 'stl_prefix')) return this.tableList(this.tableItems(node));
		if (node.kind === 'create_table_args' && this.isToken(children[0], '(')) return this.tableElements(node, children);
		if (node.kind === 'cmd' && children.some((child) => isOfKind(child, 'trigger_cmd_list'))) return this.trigger(node, children);
		// A list of names without parentheses, as in `UPDATE OF a, b`, breaks only when it does not fit on its own.
		if (node.kind === 'idlist' && children.length > 1) return group(this.statement(node));
		return undefined;
	}

	/** The columns and the constraints of CREATE TABLE, one per line. A table constraint can follow the one before it without a comma. */
	tableElements(node: CstNode, children: readonly CstElement[]): Layout {
		const close = children.findIndex((child) => this.isToken(child, ')'));
		const elements = children.slice(1, close).flatMap((child) => (child.type === 'node' ? this.partsOf(child).flatMap((part) => (isOfKind(part, 'conslist') ? this.partsOf(part) : [part])) : [child]));
		const items: Layout[] = [];
		let item: CstElement[] = [];
		const flush = (): void => {
			if (item.length > 0) items.push(group(this.sequence(item, node)));
			item = [];
		};
		for (const element of elements) {
			const part = isOfKind(element, 'tconscomma') ? innermost(element) : element;
			if (this.isToken(part, ',')) {
				flush();
				items[items.length - 1] = concat([items[items.length - 1], this.build(part)]);
				continue;
			}
			if (isOfKind(part, 'tcons')) flush();
			item.push(part);
		}
		flush();
		const table = this.enclose(children[0], join(items, hardLine), children[close], hardLine);
		const options = children.slice(close + 1);
		return options.length === 0 ? table : concat([table, ' ', group(this.sequence(options, node))]);
	}

	/** CREATE TRIGGER: BEGIN on a line of its own, and each statement of the body indented on its own line. */
	trigger(node: CstNode, children: readonly CstElement[]): Layout {
		const begin = children.findIndex((child) => this.isToken(child, 'BEGIN'));
		const statements: Layout[] = [];
		for (const part of this.partsOf(children[begin + 1] as CstNode)) {
			if (this.isToken(part, ';')) statements[statements.length - 1] = concat([statements[statements.length - 1], this.build(part)]);
			else statements.push(this.build(part));
		}
		return concat([
			this.sequence(children.slice(0, begin), node),
			hardLine,
			this.build(children[begin]),
			indent(...statements.flatMap((statement): Layout[] => [hardLine, statement])),
			hardLine,
			this.build(children[children.length - 1]),
		]);
	}
}

const sqliteFormat: FormatDialect = { rules, builder: SqliteLayout };

/**
 * Formats a SQLite SQL text. See `formatText` of the shared formatter.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(source: string, options: FormatOptions, onKept: (text: string) => void): string {
	return formatWith(sqliteFormat, source, options, onKept);
}

/**
 * Formats a SQLite SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments stay. A statement with a syntax error keeps its text, and the statements around it are formatted.
 */
export function format(source: string, options: FormatOptions = {}): string {
	return formatText(source, options, () => {});
}
