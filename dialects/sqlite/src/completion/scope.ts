import { findAll } from '../../../../shared/ast/cst-walk.ts';
import { hasToken, tokensOf } from '../../../../shared/ast/cst.ts';
import type { TextRange } from '../../../../shared/ast/node.ts';
import {
	childOfKind,
	hasMissingToken,
	pathTo,
	rangeOf,
	resolvedRelation,
} from '../../../../shared/completion/index.ts';
import type { StatementNames } from '../../../../shared/knowledge/index.ts';
import {
	isSameName as isSameNameOf,
	type JoinSides,
	type Scope,
	type ScopeRelation,
	type SelectAlias,
	type UsingJoin,
} from '../../../../shared/names/index.ts';
import type { CstElement, CstNode, CstToken } from '../../../../shared/parser/types.ts';
import { childNodes } from '../ast/build/names.ts';
import { dequote } from '../lexer.ts';
import { nameRules } from '../names.ts';

const isSameName = (left: string, right: string): boolean => isSameNameOf(nameRules, left, right);

type MutableRelation = { -readonly [K in keyof ScopeRelation]: ScopeRelation[K] };

function firstTokenKind(node: CstNode): string | undefined {
	const first = node.children.find((child) => child.type === 'token' || child.children.length > 0);
	if (first === undefined) return undefined;
	return first.type === 'token' ? first.kind : firstTokenKind(first);
}

/** The DML statement of a `cmd` or `trigger_cmd` node: the keyword of the statement, after WITH. */
function changeKindOf(node: CstNode): 'insert' | 'update' | 'delete' | undefined {
	for (const child of node.children) {
		if (child.type === 'token') {
			if (child.kind === 'UPDATE') return 'update';
			if (child.kind === 'DELETE') return 'delete';
		} else if (child.kind === 'insert_cmd') {
			return 'insert';
		}
	}
	return undefined;
}

/** The items of a list that nests on the left, such as `wqlist`, `idlist` or `eidlist`: the nodes of the item kind in source order. */
function listItems(list: CstNode | undefined, itemKind: string): CstNode[] {
	const items: CstNode[] = [];
	for (let current = list; current !== undefined;) {
		const own = childNodes(current).filter((child) => child.kind === itemKind);
		const inner = childOfKind(current, current.kind);
		items.unshift(...own);
		current = inner;
	}
	return items;
}

/** The FROM items of a `seltablist`, left to right. Each item is a `seltablist` node whose own part follows its `stl_prefix`. */
function itemsOf(list: CstNode): CstNode[] {
	const items: CstNode[] = [];
	for (let current: CstNode | undefined = list; current !== undefined;) {
		items.unshift(current);
		const prefix = childOfKind(current, 'stl_prefix');
		current = prefix !== undefined ? childOfKind(prefix, 'seltablist') : undefined;
	}
	return items;
}

/** The children of a FROM item without the items before it and without its ON or USING. */
function ownParts(item: CstNode): CstElement[] {
	return item.children.filter((child) =>
		child.type === 'token' || (child.kind !== 'stl_prefix' && child.kind !== 'on_using')
	);
}

class ScopeReader {
	readonly source: string;
	readonly placeholder: CstToken;
	/** The ancestors of the placeholder. A subquery is not visible inside itself. */
	readonly path: ReadonlySet<CstElement>;
	readonly usingJoins: UsingJoin[] = [];
	/** The FROM items after an ON that cannot name them. A plain column name of one of them is ambiguous in the ON. */
	readonly hiddenRelations: ScopeRelation[] = [];
	/** The CTEs that the query that is being read sees, the innermost WITH clause first. */
	expressions: readonly ScopeRelation[] = [];

	constructor(source: string, placeholder: CstToken, path: ReadonlySet<CstElement>) {
		this.source = source;
		this.placeholder = placeholder;
		this.path = path;
	}

	nameOf(token: CstToken): string {
		return dequote(this.source.slice(token.start, token.end));
	}

	/** The name of a node such as `nm`, or undefined if it holds the placeholder or nothing. The last token is the name, after AS. */
	nameIn(element: CstElement | undefined): string | undefined {
		if (element === undefined) return undefined;
		const tokens = tokensOf(element);
		if (tokens.length === 0 || tokens.includes(this.placeholder)) return undefined;
		return this.nameOf(tokens[tokens.length - 1]);
	}

	/** The names of an `idlist` or an `eidlist`. */
	nameList(list: CstNode | undefined, itemKind: 'nm' | 'eidlist'): string[] {
		const names: string[] = [];
		if (itemKind === 'nm') {
			for (const item of listItems(list, 'nm')) {
				const name = this.nameIn(item);
				if (name !== undefined) names.push(name);
			}
			return names;
		}
		for (let current = list; current !== undefined; current = childOfKind(current, 'eidlist')) {
			const name = this.nameIn(childOfKind(current, 'nm'));
			if (name !== undefined) names.unshift(name);
		}
		return names;
	}

	resolved(relation: ScopeRelation): ScopeRelation {
		return resolvedRelation(relation, this.expressions, isSameName);
	}

	/** A table from `nm dbnm`, `fullname` or `xfullname`, with the alias after AS. `place` is the whole item. */
	table(place: TextRange, names: readonly CstNode[], alias: CstNode | undefined): ScopeRelation | undefined {
		const tokens = names.flatMap((node) => tokensOf(node)).filter((token) => token.kind !== 'DOT');
		if (tokens.length === 0 || tokens.includes(this.placeholder)) return undefined;
		const first = names.find((node) => tokensOf(node).length > 0) as CstNode;
		const last = names.filter((node) => tokensOf(node).length > 0).at(-1) as CstNode;
		const relation: MutableRelation = {
			kind: 'table',
			name: this.nameOf(tokens[tokens.length - 1]),
			start: place.start,
			end: place.end,
			nameRange: { start: first.start, end: last.end },
		};
		if (tokens.length >= 2) relation.schema = this.nameOf(tokens[0]);
		const aliasName = this.nameIn(alias);
		if (aliasName !== undefined) relation.alias = aliasName;
		return relation;
	}

	/** The target of INSERT, UPDATE or DELETE: `nm`, `nm DOT nm` and an alias after AS. */
	target(node: CstNode | undefined): ScopeRelation | undefined {
		if (node === undefined) return undefined;
		const names = childNodes(node, 'nm');
		const asIndex = node.children.findIndex((child) => child.type === 'token' && child.kind === 'AS');
		const nameNodes = asIndex < 0 ? names : names.filter((name) => node.children.indexOf(name) < asIndex);
		const aliasNode = asIndex < 0 ? undefined : names.find((name) => node.children.indexOf(name) > asIndex);
		return this.table(rangeOf(node), nameNodes, aliasNode);
	}

	/** One FROM item: a table, a table function, a subquery, or the items of a list in parentheses. */
	item(item: CstNode, into: ScopeRelation[]): void {
		const parts = ownParts(item);
		const tokens = parts.flatMap((part) => tokensOf(part));
		if (tokens.length === 0) return;
		const place = { start: tokens[0].start, end: tokens[tokens.length - 1].end };
		const alias = childOfKind(item, 'as');
		const select = childOfKind(item, 'select');
		const inner = childOfKind(item, 'seltablist');
		if (inner !== undefined) {
			this.fromItems(inner, into);
			return;
		}
		if (select !== undefined) {
			if (this.path.has(select)) return;
			const aliasName = this.nameIn(alias);
			into.push({
				kind: 'subquery',
				...place,
				...this.output(select),
				...(aliasName !== undefined ? { alias: aliasName } : {}),
			});
			return;
		}
		const names = [childOfKind(item, 'nm'), childOfKind(item, 'dbnm')].filter((node): node is CstNode =>
			node !== undefined
		);
		if (hasToken(item, 'LP')) {
			const relation = this.table(place, names, alias);
			if (relation !== undefined) into.push({ ...relation, kind: 'function' });
			return;
		}
		const relation = this.table(place, names, alias);
		if (relation !== undefined) into.push(relation);
	}

	/** The relations of all FROM items of a `seltablist`, also those in parentheses, and the USING joins between them. */
	fromItems(list: CstNode, into: ScopeRelation[]): void {
		for (const item of itemsOf(list)) {
			const start = into.length;
			this.item(item, into);
			const onUsing = childOfKind(item, 'on_using');
			if (onUsing !== undefined && hasToken(onUsing, 'USING') && into.length > start) {
				this.usingJoins.push({ ...rangeOf(item), columns: this.nameList(childOfKind(onUsing, 'idlist'), 'nm') });
			}
		}
	}

	/** The words of the join of an item in upper case, such as LEFT and OUTER. A comma and a plain JOIN give none. */
	joinWords(item: CstNode): string[] {
		const prefix = childOfKind(item, 'stl_prefix');
		const joinop = prefix !== undefined ? childOfKind(prefix, 'joinop') : undefined;
		return joinop === undefined
			? []
			: tokensOf(joinop).filter((token) => token.kind !== 'JOIN' && token.kind !== 'COMMA').map((token) =>
				this.nameOf(token).toUpperCase()
			);
	}

	/**
	 * The relations that the placeholder sees in the FROM list that holds it, by the rule of SQLite. ON sees the items up to its
	 * own, and also the items after it, unless its own join is an outer join or a join of the list is RIGHT or FULL. The arguments
	 * of a table function see every item of their list, and a list in parentheses sees only its own items. A subquery sees none
	 * of them, and the name of an item sees the items before it. Undefined when the placeholder is not in the list.
	 */
	visibleFrom(list: CstNode): { relations: ScopeRelation[]; joinSides?: JoinSides } | undefined {
		const items = itemsOf(list);
		const index = items.findIndex((item) =>
			ownParts(item).some((part) => this.path.has(part)) || this.path.has(childOfKind(item, 'on_using') as CstElement)
		);
		if (index < 0) return undefined;
		const item = items[index];
		const inner = childOfKind(item, 'seltablist');
		if (inner !== undefined && this.path.has(inner)) return this.visibleFrom(inner);
		const select = childOfKind(item, 'select');
		if (select !== undefined && this.path.has(select)) return { relations: [] };
		const onUsing = childOfKind(item, 'on_using');
		if (onUsing !== undefined && this.path.has(onUsing)) {
			const isOuter = this.joinWords(item).some((word) => word === 'LEFT' || word === 'RIGHT' || word === 'FULL');
			const hasRightJoin = items.some((other) =>
				this.joinWords(other).some((word) => word === 'RIGHT' || word === 'FULL')
			);
			const relations: ScopeRelation[] = [];
			const seesRight = !isOuter && !hasRightJoin;
			for (const visible of seesRight ? items : items.slice(0, index + 1)) this.item(visible, relations);
			if (!seesRight) { for (const hidden of items.slice(index + 1)) this.item(hidden, this.hiddenRelations); }
			const left: ScopeRelation[] = [];
			for (const before of items.slice(0, index)) this.item(before, left);
			const right: ScopeRelation[] = [];
			this.item(item, right);
			const expression = childOfKind(onUsing, 'expr');
			const isWholeCondition = expression !== undefined && tokensOf(expression).length === 1
				&& tokensOf(expression)[0] === this.placeholder;
			return {
				relations,
				...(isWholeCondition && left.length > 0 && right.length > 0
					? {
						joinSides: {
							left: left.map((relation) => this.resolved(relation)),
							right: right.map((relation) => this.resolved(relation)),
						},
					}
					: {}),
			};
		}
		const relations: ScopeRelation[] = [];
		if (hasToken(item, 'LP') && this.path.has(childOfKind(item, 'exprlist') as CstElement)) {
			this.fromItems(list, relations);
			return { relations };
		}
		for (const before of items.slice(0, index)) this.item(before, relations);
		return { relations };
	}

	/** The output columns of a query: the names of its select list, the names of VALUES, and the relations that a star stands for. */
	output(query: CstNode): Pick<ScopeRelation, 'columns' | 'starRelations'> {
		const around = this.expressions;
		const withList = childOfKind(query, 'wqlist');
		if (withList !== undefined) this.readExpressions(listItems(withList, 'wqitem'));
		let body: CstNode | undefined = childOfKind(query, 'selectnowith');
		while (body !== undefined && body.kind === 'selectnowith') {
			body = childOfKind(body, 'selectnowith') ?? childOfKind(body, 'oneselect');
		}
		const result = body !== undefined ? this.selectOutput(body) : {};
		this.expressions = around;
		return result;
	}

	/** The output columns of one `oneselect`. */
	selectOutput(select: CstNode): Pick<ScopeRelation, 'columns' | 'starRelations'> {
		const values = childOfKind(select, 'values') ?? childOfKind(select, 'mvalues');
		if (values !== undefined) {
			const first = findAll(values, 'values')[0];
			const count = first === undefined ? 0 : listItems(childOfKind(first, 'nexprlist'), 'expr').length;
			return { columns: Array.from({ length: count }, (_, index) => `column${index + 1}`) };
		}
		const list = childOfKind(select, 'selcollist');
		if (list === undefined) return {};
		const from = childOfKind(select, 'from');
		const found: ScopeRelation[] = [];
		const seltablist = from !== undefined ? childOfKind(from, 'seltablist') : undefined;
		if (seltablist !== undefined) this.fromItems(seltablist, found);
		const sources = found.map((relation) => this.resolved(relation));
		return this.selectList(list, sources);
	}

	/** The names and the stars of a `selcollist`. */
	selectList(list: CstNode, sources: readonly ScopeRelation[]): Pick<ScopeRelation, 'columns' | 'starRelations'> {
		const columns: string[] = [];
		const starRelations: ScopeRelation[] = [];
		for (const item of selectItems(list)) {
			const alias = childOfKind(item, 'as');
			const aliasName = this.nameIn(alias);
			if (aliasName !== undefined) {
				columns.push(aliasName);
				continue;
			}
			if (hasToken(item, 'STAR')) {
				const qualifier = this.nameIn(childOfKind(item, 'nm'));
				if (qualifier === undefined) starRelations.push(...sources);
				else {
					const source = sources.find((relation) => {
						const label = relation.alias ?? relation.name;
						return label !== undefined && isSameName(label, qualifier);
					});
					if (source !== undefined) starRelations.push(source);
				}
				continue;
			}
			const expression = childOfKind(item, 'expr');
			if (expression === undefined) continue;
			const tokens = tokensOf(expression);
			const last = tokens[tokens.length - 1];
			const isReference = expression.children.every((child) =>
				child.type === 'token' ? child.kind === 'DOT' || child.tokenClass !== 'punctuation' : child.kind === 'nm'
			);
			if (
				last === undefined || last === this.placeholder || !isReference
				|| tokens.some((token) => token.tokenClass === 'string' || token.tokenClass === 'number')
			) continue;
			columns.push(this.nameOf(last));
		}
		return { columns, ...(starRelations.length > 0 ? { starRelations } : {}) };
	}

	/** Reads the CTEs of a WITH clause. Each CTE of SQLite sees every CTE of its clause, so the list holds all of them first. */
	readExpressions(items: readonly CstNode[]): void {
		const outer = this.expressions;
		const own: ScopeRelation[] = [];
		for (const item of items) {
			const name = this.nameIn(childOfKind(item, 'withnm'));
			if (name !== undefined && !own.some((expression) => isSameName(expression.name as string, name))) {
				own.push({ kind: 'cte', name, ...rangeOf(item), nameRange: rangeOf(childOfKind(item, 'withnm') as CstNode) });
			}
		}
		const combined = (): ScopeRelation[] => [
			...own,
			...outer.filter((expression) =>
				!own.some((inner) => isSameName(inner.name as string, expression.name as string))
			),
		];
		this.expressions = combined();
		for (const item of items) {
			const name = this.nameIn(childOfKind(item, 'withnm'));
			const index = own.findIndex((expression) =>
				name !== undefined && expression.name === name && expression.start === item.start
			);
			if (index < 0) continue;
			const columns = this.nameList(childOfKind(childOfKind(item, 'eidlist_opt') ?? item, 'eidlist'), 'eidlist');
			const select = childOfKind(item, 'select');
			const output = childOfKind(childOfKind(item, 'eidlist_opt') ?? item, 'eidlist') !== undefined
				? { columns }
				: select !== undefined && !this.path.has(select)
				? this.output(select)
				: {};
			own[index] = { ...own[index], ...output };
			this.expressions = combined();
		}
	}

	/**
	 * The relations that a statement node itself names and that the placeholder sees: the FROM items of a query, the target of
	 * INSERT, UPDATE and DELETE with the FROM items of UPDATE, and the table of CREATE INDEX and CREATE TRIGGER.
	 */
	queryRelations(node: CstNode, into: ScopeRelation[]): JoinSides | undefined {
		if (node.kind === 'oneselect') return this.fromRelations(childOfKind(node, 'from'), into);
		if (node.kind === 'error') {
			// The parse stopped without a repair, so the children are the trees of the parse stack.
			let sides: JoinSides | undefined;
			for (const child of childNodes(node)) {
				if (child.kind === 'seltablist' || child.kind === 'from') sides = this.fromRelations(child, into) ?? sides;
				else if (child.kind === 'xfullname') this.pushTarget(child, into);
			}
			return sides;
		}
		if (node.kind !== 'cmd' && node.kind !== 'trigger_cmd') return undefined;
		const change = changeKindOf(node);
		if (change !== undefined) {
			const from = change === 'update' ? childOfKind(node, 'from') : undefined;
			const list = from !== undefined ? childOfKind(from, 'seltablist') : undefined;
			const visible = list !== undefined ? this.visibleFrom(list) : undefined;
			if (visible !== undefined) {
				into.push(...visible.relations);
				return visible.joinSides;
			}
			// RETURNING of UPDATE sees only the target.
			const returning = [
				childOfKind(node, 'where_opt_ret'),
				childOfKind(node, 'upsert'),
				childOfKind(node, 'returning'),
			].some((part) => part !== undefined && this.isInReturning(part));
			this.pushTarget(childOfKind(node, 'xfullname'), into);
			if (list !== undefined && !returning) this.fromItems(list, into);
			this.excluded(node, into);
			return undefined;
		}
		const written = this.writtenTable(node);
		if (written !== undefined) into.push(written);
		const index = descendantsOfIndex(node);
		if (index !== undefined) {
			const relation = this.table(rangeOf(index[0]), index, undefined);
			if (relation !== undefined) into.push(relation);
		}
		return undefined;
	}

	/**
	 * The table whose columns a column place of CREATE TABLE or ALTER TABLE names: the table after REFERENCES for the list
	 * after it, else the table that the statement creates or changes.
	 */
	writtenTable(node: CstNode): ScopeRelation | undefined {
		if (!this.path.has(node)) return undefined;
		for (const element of this.path) {
			if (
				element.type !== 'node' || (element.kind !== 'ccons' && element.kind !== 'tcons')
				|| !hasToken(element, 'REFERENCES')
			) continue;
			const name = childOfKind(element, 'nm');
			if (name !== undefined && this.path.has(childOfKind(element, 'eidlist_opt') as CstElement)) {
				return this.table(rangeOf(element), [name], undefined);
			}
		}
		const create = childOfKind(node, 'create_table');
		const args = childOfKind(node, 'create_table_args');
		if (create !== undefined && args !== undefined && !hasToken(args, 'AS') && this.path.has(args)) {
			return this.table(
				rangeOf(create),
				[childOfKind(create, 'nm'), childOfKind(create, 'dbnm')].filter((part): part is CstNode => part !== undefined),
				undefined,
			);
		}
		const altered = childOfKind(node, 'fullname');
		return hasToken(node, 'ALTER') && altered !== undefined
			? this.table(rangeOf(altered), [altered], undefined)
			: undefined;
	}

	/** The relations of a `from` or a `seltablist` that the placeholder sees, and the sides of its join for a whole ON condition. */
	fromRelations(node: CstNode | undefined, into: ScopeRelation[]): JoinSides | undefined {
		const list = node === undefined || node.kind === 'seltablist' ? node : childOfKind(node, 'seltablist');
		if (list === undefined) return undefined;
		const visible = this.visibleFrom(list);
		if (visible === undefined) this.fromItems(list, into);
		else into.push(...visible.relations);
		return visible?.joinSides;
	}

	pushTarget(node: CstNode | undefined, into: ScopeRelation[]): void {
		const relation = this.target(node);
		if (relation !== undefined) into.push(relation);
	}

	isInReturning(part: CstNode): boolean {
		const returning = part.children.findIndex((child) => child.type === 'token' && child.kind === 'RETURNING');
		return returning >= 0 && part.children.slice(returning + 1).some((child) => this.path.has(child));
	}

	/** EXCLUDED in DO UPDATE of an upsert: the row that the INSERT did not write, with the columns of the target. */
	excluded(node: CstNode, into: ScopeRelation[]): void {
		const target = this.target(childOfKind(node, 'xfullname'));
		for (const upsert of findAll(node, 'upsert')) {
			if (target === undefined || !hasToken(upsert, 'UPDATE')) continue;
			const update = upsert.children.findIndex((child) => child.type === 'token' && child.kind === 'UPDATE');
			const own = upsert.children.slice(update + 1).filter((child) =>
				child.type === 'token' || child.kind !== 'upsert'
			);
			if (own.some((child) => this.path.has(child))) into.push({ ...target, alias: 'excluded' });
		}
	}
}

/** The `nm` nodes of the table of CREATE INDEX: the names after ON. */
function descendantsOfIndex(node: CstNode): CstNode[] | undefined {
	if (!hasToken(node, 'INDEX')) return undefined;
	const on = node.children.findIndex((child) => child.type === 'token' && child.kind === 'ON');
	const name = node.children[on + 1];
	return on >= 0 && name?.type === 'node' && name.kind === 'nm' ? [name] : undefined;
}

/** The items of a `selcollist`, in source order. */
function selectItems(list: CstNode): CstNode[] {
	const items: CstNode[] = [];
	for (let current: CstNode | undefined = list; current !== undefined;) {
		items.unshift(current);
		const prefix = childOfKind(current, 'sclp');
		current = prefix !== undefined ? childOfKind(prefix, 'selcollist') : undefined;
	}
	return items;
}

/** The table of the trigger, as NEW and OLD for its WHEN clause and its steps. INSERT has no OLD row, and DELETE no NEW row. */
function triggerRows(reader: ScopeReader, statement: CstNode): ScopeRelation[] {
	const declaration = childOfKind(statement, 'trigger_decl');
	if (declaration === undefined) return [];
	const isInBody = reader.path.has(childOfKind(statement, 'trigger_cmd_list') as CstElement)
		|| reader.path.has(childOfKind(declaration, 'when_clause') as CstElement);
	const fullname = childOfKind(declaration, 'fullname');
	const table = fullname !== undefined ? reader.table(rangeOf(fullname), [fullname], undefined) : undefined;
	if (!isInBody || table === undefined) return [];
	const event = childOfKind(declaration, 'trigger_event');
	const eventKind = event !== undefined ? firstTokenKind(event) : undefined;
	const rows: ScopeRelation[] = [];
	if (eventKind !== 'DELETE') rows.push({ ...table, alias: 'new' });
	if (eventKind !== 'INSERT') rows.push({ ...table, alias: 'old' });
	return rows;
}

/** The WITH clause of a node: `select` and `with` hold their `wqlist` directly. */
function withListOf(node: CstNode): CstNode | undefined {
	if (node.kind === 'select' || node.kind === 'with') return childOfKind(node, 'wqlist');
	if (node.kind === 'cmd' || node.kind === 'trigger_cmd' || node.kind === 'error') {
		const clause = childOfKind(node, 'with');
		return clause !== undefined ? childOfKind(clause, 'wqlist') : childOfKind(node, 'wqlist');
	}
	return undefined;
}

/**
 * The query whose select-list aliases the placeholder can name. SQLite takes an output name in ON, WHERE, GROUP BY, HAVING and
 * ORDER BY, also inside an expression, but not in the select list itself.
 */
function aliasQueryOf(ancestors: readonly CstNode[]): CstNode | undefined {
	for (let index = 1; index < ancestors.length; index++) {
		const node = ancestors[index];
		if (node.kind === 'select') return undefined;
		if (node.kind !== 'oneselect') continue;
		const child = ancestors[index - 1];
		return child.kind === 'selcollist' ? undefined : node;
	}
	return undefined;
}

/**
 * Reads the relations and CTEs that are visible at the placeholder token. The walk goes from the token up through its
 * ancestors, so the innermost query comes first.
 */
export function scopeAt(source: string, root: CstNode, placeholder: CstToken): Scope {
	const path: CstElement[] = [];
	if (!pathTo(root, placeholder, path)) {
		return { relations: [], commonTableExpressions: [], selectAliases: [], usingJoins: [] };
	}
	const onPath = new Set<CstElement>(path);
	const reader = new ScopeReader(source, placeholder, onPath);
	const ancestors = path.slice(0, -1).reverse() as CstNode[];

	for (const ancestor of ancestors.slice().reverse()) {
		const list = withListOf(ancestor);
		if (list !== undefined) reader.readExpressions(listItems(list, 'wqitem'));
	}
	const commonTableExpressions = [...reader.expressions];

	const relations: ScopeRelation[] = [];
	let joinSides: JoinSides | undefined;
	for (const ancestor of ancestors) {
		const found: ScopeRelation[] = [];
		const sides = reader.queryRelations(ancestor, found);
		if (relations.length === 0 && sides !== undefined) joinSides = sides;
		if (ancestor.kind === 'cmd') found.push(...triggerRows(reader, ancestor));
		relations.push(...found.map((relation) => reader.resolved(relation)));
	}
	const usingJoins = reader.usingJoins.filter((join) =>
		relations.some((relation) => relation.start >= join.start && relation.end <= join.end)
	);
	const aliasQuery = aliasQueryOf(ancestors);
	const selectAliases: SelectAlias[] = [];
	const list = aliasQuery !== undefined ? childOfKind(aliasQuery, 'selcollist') : undefined;
	for (const item of list !== undefined ? selectItems(list) : []) {
		// An item after a comma that the recovery inserted is a guess, such as `frm users` in `select * frm users`.
		if (childOfKind(item, 'sclp')?.children.some((child) => child.type === 'token' && child.isMissing === true)) {
			continue;
		}
		const name = reader.nameIn(childOfKind(item, 'as'));
		const expression = childOfKind(item, 'expr');
		if (name !== undefined && expression !== undefined) selectAliases.push({ name, expression: rangeOf(expression) });
	}
	const hiddenRelations = reader.hiddenRelations.map((relation) => reader.resolved(relation));
	return {
		relations,
		commonTableExpressions,
		selectAliases,
		usingJoins,
		...(joinSides !== undefined ? { joinSides } : {}),
		...(hiddenRelations.length > 0 ? { hiddenRelations } : {}),
	};
}

/** The node kinds whose FROM items or target `ScopeReader.queryRelations` reads. */
const relationNodeKinds: ReadonlySet<string> = new Set(['oneselect', 'cmd', 'trigger_cmd', 'error']);

/** Reads the relations and the column references of a whole statement, without a cursor. */
export function readStatementNames(source: string, root: CstNode): StatementNames {
	// A token that is not in the tree, so that no name counts as the cursor.
	const absent: CstToken = {
		type: 'token',
		kind: 'ID',
		tokenClass: 'identifier',
		start: -1,
		end: -1,
		leading: [],
		isMissing: true,
	};
	const reader = new ScopeReader(source, absent, new Set());
	const found: ScopeRelation[] = [];
	const commonTableExpressionNames: string[] = [];
	const targets: { node: CstNode; relations: ScopeRelation[] }[] = [];
	const unqualified: { reference: CstNode; level: readonly ScopeRelation[] }[] = [];
	/** The output names and the column lists of CTEs. An unqualified column with one of these names can be one of them. */
	const outputNames: string[] = [];
	const pending: { element: CstElement; level: readonly ScopeRelation[] }[] = [{ element: root, level: [] }];
	while (pending.length > 0) {
		const { element, level } = pending.pop() as { element: CstElement; level: readonly ScopeRelation[] };
		if (element.type === 'token') continue;
		let own = level;
		if (relationNodeKinds.has(element.kind)) {
			const relations: ScopeRelation[] = [];
			reader.queryRelations(element, relations);
			found.push(...relations);
			if (element.kind !== 'oneselect') targets.push({ node: element, relations });
			own = element.kind === 'error' ? [] : relations.length > 0 || element.kind === 'oneselect' ? relations : level;
		}
		if (element.kind === 'wqitem') {
			const name = reader.nameIn(childOfKind(element, 'withnm'));
			if (name !== undefined) commonTableExpressionNames.push(name);
			outputNames.push(
				...reader.nameList(childOfKind(childOfKind(element, 'eidlist_opt') ?? element, 'eidlist'), 'eidlist'),
			);
		}
		if (element.kind === 'selcollist') {
			const alias = reader.nameIn(childOfKind(element, 'as'));
			if (alias !== undefined) outputNames.push(alias);
		}
		if (element.kind === 'expr' && element.children.length === 1 && element.children[0].type === 'token') {
			unqualified.push({ reference: element, level: own });
		}
		for (let index = element.children.length - 1; index >= 0; index--) {
			pending.push({ element: element.children[index], level: own });
		}
	}

	const isReal = (relation: ScopeRelation): boolean =>
		relation.kind === 'table'
		&& !(relation.schema === undefined
			&& commonTableExpressionNames.some((name) => isSameName(name, relation.name as string)));
	const relations = found.filter(isReal);
	const columns: { relation: ScopeRelation; name: string }[] = [];
	for (const { reference, level } of unqualified) {
		if (level.length !== 1 || !isReal(level[0]) || hasMissingToken(reference)) continue;
		const token = reference.children[0] as CstToken;
		if (token.tokenClass !== 'identifier' && token.tokenClass !== 'quoted_identifier') continue;
		const name = reader.nameOf(token);
		if (
			outputNames.some((output) => isSameName(output, name)) || nameRules.systemColumns.has(nameRules.nameKey(name))
		) continue;
		columns.push({ relation: level[0], name });
	}
	for (const reference of findAll(root, 'expr')) {
		const names = childNodes(reference, 'nm');
		if (
			names.length < 2 || names.length !== reference.children.length - (names.length - 1) || hasMissingToken(reference)
		) continue;
		const parts = names.map((name) => reader.nameIn(name));
		if (parts.some((part) => part === undefined)) continue;
		const [schema, qualifier, name] = parts.length === 3 ? (parts as string[]) : [undefined, ...(parts as string[])];
		const relation = relations.find((candidate) =>
			candidate.alias !== undefined
				? schema === undefined && isSameName(candidate.alias, qualifier as string)
				: isSameName(candidate.name as string, qualifier as string)
					&& (schema === undefined || (candidate.schema !== undefined && isSameName(candidate.schema, schema)))
		);
		if (relation !== undefined && !nameRules.systemColumns.has(nameRules.nameKey(name as string))) {
			columns.push({ relation, name: name as string });
		}
	}
	// The column list of INSERT and the SET targets of UPDATE belong to the target, the first relation of the statement.
	for (const { node, relations: own } of targets) {
		const target = own.find(isReal);
		const change = changeKindOf(node);
		if (target === undefined || change === undefined) continue;
		if (change === 'insert') {
			for (const name of reader.nameList(childOfKind(childOfKind(node, 'idlist_opt') ?? node, 'idlist'), 'nm')) {
				columns.push({ relation: target, name });
			}
		}
		const setlist = childOfKind(node, 'setlist');
		if (change === 'update' && setlist !== undefined) {
			for (const item of listItems(setlist, 'nm')) {
				const name = reader.nameIn(item);
				if (name !== undefined) columns.push({ relation: target, name });
			}
			for (const list of findAll(setlist, 'idlist')) {
				for (const name of reader.nameList(list, 'nm')) columns.push({ relation: target, name });
			}
		}
	}

	const create = findAll(root, 'create_table')[0];
	const createdName = create !== undefined
		? reader.table(
			rangeOf(create),
			[childOfKind(create, 'nm'), childOfKind(create, 'dbnm')].filter((node): node is CstNode => node !== undefined),
			undefined,
		)
		: undefined;
	if (create === undefined || createdName === undefined) return { relations, columns };
	const createdColumns: { name: string; type?: string }[] = [];
	const args = findAll(root, 'create_table_args')[0];
	for (const definition of args !== undefined ? findAll(args, 'columnname') : []) {
		const name = reader.nameIn(childOfKind(definition, 'nm'));
		if (name === undefined) continue;
		const typeNode = childOfKind(definition, 'typetoken');
		const typeTokens = typeNode !== undefined ? tokensOf(typeNode) : [];
		const type = typeTokens.length > 0
			? source.slice(typeTokens[0].start, typeTokens[typeTokens.length - 1].end).replace(/\s+/g, ' ')
			: undefined;
		createdColumns.push(type !== undefined ? { name, type } : { name });
	}
	return { relations, columns, created: { relation: createdName, columns: createdColumns } };
}
