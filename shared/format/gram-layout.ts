import type { CstElement, CstNode } from '../parser/types.ts';
import { childrenOf, innermost, isOfKind, LayoutBuilder } from './format.ts';
import { concat, group, indent, join, type Layout, line } from './layout.ts';

/** The rule names of a grammar of the gram.y family of Postgres that the layout of its queries and writes reads. */
export interface GramRuleNames {
	/** `VALUES (...), (...)`. */
	readonly values: string;
	/** A query with its WITH, ORDER BY and LIMIT. */
	readonly query: string;
	/** One SELECT, VALUES or set operation. */
	readonly select: string;
	/** An operand of a set operation. */
	readonly selectClause: string;
	/** The rules of the select list of SELECT. */
	readonly targetLists: ReadonlySet<string>;
	readonly insert: string;
	/** The part of INSERT after the target: the columns and the query. */
	readonly insertRest: string;
	/** The query of INSERT. */
	readonly insertQuery: string;
	/** The table of UPDATE and DELETE. */
	readonly writeTarget: string;
	readonly withClause: string;
	/** FROM and USING, with one entry per join. */
	readonly fromClauses: ReadonlySet<string>;
	/** The clauses of a keyword and one content, such as WHERE and ORDER BY. */
	readonly clauses: ReadonlySet<string>;
	/** `WHERE ...` or `WHERE CURRENT OF ...`. */
	readonly whereOrCurrent: string;
	/** `ON CONFLICT ... DO ...`, and the list of SET in it. */
	readonly onConflict: string;
	readonly setList: string;
	/** Every rule that `clausePart` lays out, also those of the dialect. */
	readonly clauseParts: ReadonlySet<string>;
	readonly joinedTable: string;
	/** `ON ...` or `USING (...)` of a join. */
	readonly joinQualifier: string;
	readonly caseExpression: string;
	readonly whenList: string;
}

/** The layout of the queries and the writes of a grammar of the gram.y family: Postgres and DuckDB. */
export abstract class GramLayout extends LayoutBuilder {
	abstract readonly names: GramRuleNames;

	separator(left: CstElement, right: CstElement, parent: CstNode): string {
		// The lexer reads N'text' as the keyword NCHAR, which is the letter N, and the string. A space between them would make N a name.
		const previous = this.tokensByEnd.get(left.end);
		if (
			previous !== undefined && previous.kind === 'NCHAR' && previous.end - previous.start === 1
			&& previous.end === right.start
		) return '';
		return super.separator(left, right, parent);
	}

	/** The layout of a clause part of the dialect, which `names.clauseParts` lists. */
	ownClausePart(node: CstNode): Layout[] {
		return [this.build(node)];
	}

	statementClauses(node: CstNode, children: readonly CstElement[]): Layout[] {
		const { names } = this;
		const result: Layout[] = [];
		switch (node.kind) {
			case names.values: {
				const [word, ...rest] = this.partsOf(node);
				return [this.values(word, rest, node)];
			}
			case names.query:
				return children.flatMap((child) => this.clausePart(child));
			case names.select: {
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
						if (left === undefined || left.kind !== names.select) break;
						const leftParts = childrenOf(left);
						if (leftParts[0].type === 'token' || leftParts.length === 1) break;
						current = left;
						parts = leftParts;
					}
					return [...this.clauses(parts[0]), ...tails.reverse().flat()];
				}
				const targets = children.findIndex((child) => child.type === 'node' && names.targetLists.has(child.kind));
				result.push(targets < 0 ? this.build(children[0]) : this.clause(children.slice(0, targets + 1), node));
				for (const child of children.slice(targets < 0 ? 1 : targets + 1)) result.push(...this.clausePart(child));
				return result;
			}
			case names.insert: {
				const restIndex = children.findIndex((child) => isOfKind(child, names.insertRest));
				const start = this.isToken(children[0], 'INSERT') ? 0 : 1;
				const rest = children[restIndex] as CstNode;
				const restChildren = childrenOf(rest);
				const query = restChildren.findIndex((child) => isOfKind(child, names.insertQuery));
				const head = query < 0 ? restChildren : restChildren.slice(0, query);
				if (start === 1) result.push(...this.clausePart(children[0]));
				const target = this.sequence(children.slice(start, restIndex), node);
				result.push(head.length === 0 ? target : concat([target, ' ', this.sequence(head, rest)]));
				if (query >= 0) result.push(...this.clauses(restChildren[query]));
				for (const child of children.slice(restIndex + 1)) result.push(...this.clausePart(child));
				return result;
			}
			default:
				return this.write(node, children);
		}
	}

	/** UPDATE and DELETE: the words up to the target, then SET with its list, then the other clauses. */
	write(node: CstNode, children: readonly CstElement[]): Layout[] {
		const result: Layout[] = [];
		const start = children[0].type === 'token' ? 0 : 1;
		if (start === 1) result.push(...this.clausePart(children[0]));
		const target = children.findIndex((child) => isOfKind(child, this.names.writeTarget));
		result.push(this.sequence(children.slice(start, target + 1), node));
		let next = target + 1;
		if (this.isToken(children[next], 'SET')) {
			result.push(this.clause(children.slice(next, next + 2), node));
			next += 2;
		}
		for (const child of children.slice(next)) result.push(...this.clausePart(child));
		return result;
	}

	clausePart(element: CstElement): Layout[] {
		const { names } = this;
		const node = innermost(element, (inner) => names.clauseParts.has(inner.kind));
		if (node.type === 'token') return [this.build(node)];
		const children = childrenOf(node);
		if (node.kind === names.withClause) {
			const list = children[children.length - 1] as CstNode;
			return [concat([this.sequence(children.slice(0, -1), node), ' ', this.sequence(this.partsOf(list), list)])];
		}
		if (names.fromClauses.has(node.kind)) return this.from(node);
		if (names.clauses.has(node.kind)) return [this.clause(children, node)];
		if (node.kind === names.whereOrCurrent) {
			return [children.length === 2 ? this.clause(children, node) : this.sequence(children, node)];
		}
		if (node.kind === names.onConflict) {
			const list = children.findIndex((child) => isOfKind(child, names.setList));
			if (list < 0) return [this.sequence(children, node)];
			return [
				this.clause(children.slice(0, list + 1), node),
				...children.slice(list + 1).flatMap((child) => this.clausePart(child)),
			];
		}
		if (
			node.kind === names.selectClause || node.kind === names.query || node.kind === names.select
			|| node.kind === names.values
		) return this.clauses(node);
		if (names.clauseParts.has(node.kind)) return this.ownClausePart(node);
		return [this.build(node)];
	}

	/** The FROM or USING clause: one entry per join, and the joins stand at the level of the clause. */
	from(node: CstNode): Layout[] {
		const children = childrenOf(node);
		return this.fromList(children.slice(0, -1), children[children.length - 1] as CstNode, node);
	}

	/** The words of a FROM clause and its list of tables, in `parent`. */
	fromList(words: readonly CstElement[], list: CstNode, parent: CstNode): Layout[] {
		const items = this.partsOf(list);
		if (items.length > 1) return [group(this.sequence(words, parent), indent(line, this.sequence(items, list)))];
		const [first, ...joins] = this.joins(items[0]);
		return [concat([this.sequence(words, parent), ' ', first]), ...joins];
	}

	/** The first table of a FROM item, and then each join. */
	joins(element: CstElement): Layout[] {
		const { names } = this;
		const joins: Layout[] = [];
		let current = element;
		for (;;) {
			const inner = innermost(current, (node) => node.kind === names.joinedTable);
			if (!isOfKind(inner, names.joinedTable)) break;
			const children = childrenOf(inner);
			if (children[0].type === 'token') break;
			const qualifier = children[children.length - 1];
			const isCondition = isOfKind(qualifier, names.joinQualifier) && this.isToken(childrenOf(qualifier)[0], 'ON');
			const parts = isCondition ? children.slice(1, -1) : children.slice(1);
			const table = this.sequence(parts, inner);
			joins.push(
				isCondition
					? group(
						table,
						indent(line, this.build(childrenOf(qualifier)[0]), ' ', this.content(childrenOf(qualifier)[1])),
					)
					: table,
			);
			current = children[0];
		}
		return [this.build(current), ...joins.reverse()];
	}

	caseExpression(node: CstNode, children: readonly CstElement[]): Layout {
		const list = children.findIndex((child) => isOfKind(child, this.names.whenList));
		const lines = [...this.partsOf(children[list] as CstNode), ...children.slice(list + 1, -1)];
		return group(
			this.sequence(children.slice(0, list), node),
			indent(...lines.flatMap((child): Layout[] => [line, this.build(child)])),
			line,
			this.build(children[children.length - 1]),
		);
	}

	layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined {
		if (node.kind === this.names.caseExpression) return this.caseExpression(node, children);
		if (node.kind === this.names.joinedTable && children[0].type === 'node') {
			return group(indent(join(this.joins(node), line)));
		}
		return undefined;
	}
}
