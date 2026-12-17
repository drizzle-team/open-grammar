import type { DialectParser } from '../../core/parse.ts';
import type { CstElement, CstToken } from '../../core/types.ts';
import type { DocumentDialect } from '../dialect.ts';
import type { SyntaxAnalysis } from './engine.ts';
import { placeholder } from './document.ts';
import type { ScopeCompletion, ScopeRelation, SyntaxCompletion, TextRange } from './types.ts';

export function syntaxOf(analysis: SyntaxAnalysis): SyntaxCompletion {
	return { replace: analysis.replace, prefix: analysis.prefix, qualifier: analysis.qualifier, keywords: analysis.keywords, positions: analysis.positions };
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
export function scopeOf(dialect: DocumentDialect, parser: DialectParser, source: string, replace: TextRange, statement: TextRange): Pick<ScopeCompletion, 'relations' | 'commonTableExpressions' | 'selectAliases' | 'usingJoins' | 'joinSides' | 'usingSides' | 'hiddenRelations' | 'localNames'> {
	// The spaces keep the placeholder apart from a number or a word next to it.
	const text = `${source.slice(statement.start, replace.start)} ${placeholder} ${source.slice(replace.end, statement.end)}`;
	const before = replace.start - statement.start;
	const after = before + placeholder.length + 2;
	// An offset inside the placeholder and its spaces stands for the word at the cursor.
	const toSource = (offset: number, isEnd: boolean): number => {
		if (offset <= before) return statement.start + offset;
		if (offset >= after) return replace.end + offset - after;
		return isEnd ? replace.end : replace.start;
	};
	const rangeToSource = (range: TextRange): TextRange => ({ start: toSource(range.start, false), end: toSource(range.end, true) });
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
		const selectAliases = scope.selectAliases.map((alias) => ({ ...alias, expression: rangeToSource(alias.expression) }));
		const { joinSides: sides, usingSides } = scope;
		return {
			relations: scope.relations.map(placed),
			commonTableExpressions: scope.commonTableExpressions.map(placed),
			selectAliases,
			usingJoins,
			...(sides !== undefined ? { joinSides: { left: sides.left.map(placed), right: sides.right.map(placed) } } : {}),
			...(usingSides !== undefined ? { usingSides: { left: usingSides.left.map(placed), right: usingSides.right.map(placed) } } : {}),
			...(scope.hiddenRelations !== undefined ? { hiddenRelations: scope.hiddenRelations.map(placed) } : {}),
			...(scope.localNames !== undefined ? { localNames: scope.localNames } : {}),
		};
	}
	return { relations: [], commonTableExpressions: [], selectAliases: [], usingJoins: [] };
}
