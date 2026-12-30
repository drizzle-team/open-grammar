import { findChild } from '../ast/cst.ts';
import type { TextRange } from '../ast/node.ts';
import { placeholder } from '../knowledge/index.ts';
import type { ScopeRelation } from '../names/index.ts';
import type { DialectParser } from '../parser/parse.ts';
import type { CstElement, CstNode, CstToken } from '../parser/types.ts';
import type { CompletionDialect } from './engine.ts';
import type { ScopeCompletion } from './types.ts';

/** The path from the root to the token, or false if the token is not in the tree. */
export function pathTo(root: CstElement, target: CstToken, path: CstElement[]): boolean {
	// The walk ignores the ranges, because a node can end before a zero-width missing token in it.
	const positions: number[] = [0];
	path.push(root);
	while (path.length > 0) {
		const element = path[path.length - 1];
		if (element === target) return true;
		if (element.type === 'node') {
			const position = positions[positions.length - 1];
			if (position < element.children.length) {
				positions[positions.length - 1] = position + 1;
				path.push(element.children[position]);
				positions.push(0);
				continue;
			}
		}
		path.pop();
		positions.pop();
	}
	return false;
}

/** Puts the children of the node on the stack, so that they come off it in source order. */
export function pushChildren(pending: CstElement[], node: CstNode): void {
	for (let index = node.children.length - 1; index >= 0; index--) pending.push(node.children[index]);
}

/** The first child node of the kind, or undefined. The scope readers test for undefined. */
export function childOfKind(node: CstNode, kind: string): CstNode | undefined {
	return findChild(node, kind) ?? undefined;
}

export function rangeOf(element: CstElement): TextRange {
	return { start: element.start, end: element.end };
}

/** The first node of the kind in the subtree, without a look into the subtrees of the stop kinds. */
export function findFirst(root: CstElement, kind: string, stopKinds: ReadonlySet<string>): CstNode | undefined {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) return element;
		for (let index = element.children.length - 1; index >= 0; index--) {
			const child = element.children[index];
			if (child.type === 'node' && !stopKinds.has(child.kind)) pending.push(child);
		}
	}
	return undefined;
}

export function hasMissingToken(root: CstElement): boolean {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'node') pushChildren(pending, element);
		else if (element.isMissing === true) return true;
	}
	return false;
}

/**
 * The relation as a reference to a CTE, when its name is one of a visible CTE. `isSameName` compares two names by the rule
 * of the dialect.
 */
export function resolvedRelation(
	relation: ScopeRelation,
	expressions: readonly ScopeRelation[],
	isSameName: (left: string, right: string) => boolean,
): ScopeRelation {
	if (relation.kind !== 'table' || relation.schema !== undefined || relation.name === undefined) return relation;
	const name = relation.name;
	const expression = expressions.find((candidate) => candidate.name !== undefined && isSameName(candidate.name, name));
	if (expression === undefined) return relation;
	const { columns, starRelations } = expression;
	if (relation.columns !== undefined || columns === undefined) return { ...relation, kind: 'cte' };
	return { ...relation, kind: 'cte', columns, ...(starRelations !== undefined ? { starRelations } : {}) };
}

function findPlaceholder(root: CstElement, start: number, identifierKind: string): CstToken | undefined {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') {
			if (element.kind === identifierKind && !element.isMissing && element.start === start) return element;
		} else {
			for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
		}
	}
	return undefined;
}

/**
 * Parses the statement at the cursor with the placeholder in place of the word at the cursor, and reads its scope.
 * The ranges of the relations are offsets of `source`.
 */
export function scopeOf(
	dialect: CompletionDialect,
	parser: DialectParser,
	source: string,
	replace: TextRange,
	statement: TextRange,
): Pick<
	ScopeCompletion,
	| 'relations'
	| 'commonTableExpressions'
	| 'selectAliases'
	| 'usingJoins'
	| 'joinSides'
	| 'usingSides'
	| 'hiddenRelations'
	| 'localNames'
> {
	// The spaces keep the placeholder apart from a number or a word next to it.
	const text = `${source.slice(statement.start, replace.start)} ${placeholder} ${
		source.slice(replace.end, statement.end)
	}`;
	const before = replace.start - statement.start;
	const after = before + placeholder.length + 2;
	// An offset inside the placeholder and its spaces stands for the word at the cursor.
	const toSource = (offset: number, isEnd: boolean): number => {
		if (offset <= before) return statement.start + offset;
		if (offset >= after) return replace.end + offset - after;
		return isEnd ? replace.end : replace.start;
	};
	const rangeToSource = (range: TextRange): TextRange => ({
		start: toSource(range.start, false),
		end: toSource(range.end, true),
	});
	const placed = (relation: ScopeRelation): ScopeRelation => {
		const range = relation.nameRange;
		const starRelations = relation.starRelations;
		return {
			...relation,
			...rangeToSource(relation),
			...(range !== undefined ? { nameRange: rangeToSource(range) } : {}),
			...(starRelations !== undefined ? { starRelations: starRelations.map(placed) } : {}),
		};
	};
	const result = parser.parse(text);
	for (const statement of result.statements) {
		const token = findPlaceholder(statement.cst, before + 1, dialect.completion.identifierKind);
		if (token === undefined) continue;
		const scope = dialect.scopeAt(text, statement.cst, token);
		const usingJoins = scope.usingJoins.map((join) => ({ ...join, ...rangeToSource(join) }));
		const selectAliases = scope.selectAliases.map((alias) => ({
			...alias,
			expression: rangeToSource(alias.expression),
		}));
		const { joinSides: sides, usingSides } = scope;
		return {
			relations: scope.relations.map(placed),
			commonTableExpressions: scope.commonTableExpressions.map(placed),
			selectAliases,
			usingJoins,
			...(sides !== undefined ? { joinSides: { left: sides.left.map(placed), right: sides.right.map(placed) } } : {}),
			...(usingSides !== undefined
				? { usingSides: { left: usingSides.left.map(placed), right: usingSides.right.map(placed) } }
				: {}),
			...(scope.hiddenRelations !== undefined ? { hiddenRelations: scope.hiddenRelations.map(placed) } : {}),
			...(scope.localNames !== undefined ? { localNames: scope.localNames } : {}),
		};
	}
	return { relations: [], commonTableExpressions: [], selectAliases: [], usingJoins: [] };
}
