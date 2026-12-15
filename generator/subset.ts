import type { Grammar, Production } from './grammar-reader.ts';
import { bareLabelRule, keywordCategoryRules } from './keywords.ts';

export interface SubsetOptions {
	/** The statement kinds to keep: alternatives `stmt: X` of the grammar, or `TransactionStmtLegacy`. */
	readonly statements: readonly string[];
	/** The start tokens of the `parse_toplevel` alternatives to keep, for example `MODE_TYPE_NAME`. */
	readonly modes: readonly string[];
}

export interface SubsetReport {
	readonly removedRuleCount: number;
	readonly removedProductionCount: number;
	/**
	 * The terminals that a rule of the grammar uses, but that no rule of the subset uses apart from the rules
	 * that list the keywords of a category. The subset keeps them declared.
	 */
	readonly unusedTerminals: readonly string[];
}

const legacyTransaction = 'TransactionStmtLegacy';

function isKeptAlternative(production: Production, options: SubsetOptions): boolean {
	const [first] = production.symbols;
	switch (production.ruleName) {
		case 'stmt':
			return production.symbols.length === 0 || (production.symbols.length === 1 && options.statements.includes(first));
		case 'toplevel_stmt':
			return first !== legacyTransaction || options.statements.includes(legacyTransaction);
		case 'parse_toplevel':
			return !first.startsWith('MODE_') || options.modes.includes(first);
		default:
			return true;
	}
}

/**
 * Keeps only the chosen statement kinds and start modes, then removes every rule that the start rule no longer reaches.
 * The productions keep their order and their alternative indexes. All terminals stay declared, because the keyword lists name them.
 */
export function restrictGrammar(grammar: Grammar, options: SubsetOptions): { grammar: Grammar; report: SubsetReport } {
	const statementKinds = new Set(grammar.productions.filter((production) => production.ruleName === 'stmt' && production.symbols.length === 1).map((production) => production.symbols[0]));
	statementKinds.add(legacyTransaction);
	const unknownKinds = options.statements.filter((kind) => !statementKinds.has(kind));
	if (unknownKinds.length > 0) throw new Error(`The statement kinds ${unknownKinds.join(', ')} are not alternatives of stmt.`);
	const modes = new Set(grammar.productions.filter((production) => production.ruleName === 'parse_toplevel').map((production) => production.symbols[0]));
	const unknownModes = options.modes.filter((mode) => !mode.startsWith('MODE_') || !modes.has(mode));
	if (unknownModes.length > 0) throw new Error(`The modes ${unknownModes.join(', ')} do not start an alternative of parse_toplevel.`);

	const kept = grammar.productions.filter((production) => isKeptAlternative(production, options));
	const productionsOf = new Map<string, Production[]>();
	for (const production of kept) {
		const list = productionsOf.get(production.ruleName) ?? [];
		list.push(production);
		productionsOf.set(production.ruleName, list);
	}
	const reachable = new Set([grammar.startSymbol]);
	const pending = [grammar.startSymbol];
	while (pending.length > 0) {
		for (const production of productionsOf.get(pending.pop()!) ?? []) {
			for (const symbol of production.symbols) {
				if (productionsOf.has(symbol) && !reachable.has(symbol)) {
					reachable.add(symbol);
					pending.push(symbol);
				}
			}
		}
	}
	const productions = kept.filter((production) => reachable.has(production.ruleName));
	const nonterminals = grammar.nonterminals.filter((name) => reachable.has(name));

	const keywordRules = new Set([...Object.values(keywordCategoryRules), bareLabelRule]);
	const usedSymbols = (list: readonly Production[]): Set<string> => {
		const used = new Set<string>();
		for (const production of list) {
			if (keywordRules.has(production.ruleName)) continue;
			for (const symbol of production.symbols) used.add(symbol);
		}
		return used;
	};
	const usedBefore = usedSymbols(grammar.productions);
	const used = usedSymbols(productions);
	return {
		grammar: { ...grammar, nonterminals, productions },
		report: {
			removedRuleCount: grammar.nonterminals.length - nonterminals.length,
			removedProductionCount: grammar.productions.length - productions.length,
			unusedTerminals: grammar.terminals.filter((terminal) => usedBefore.has(terminal) && !used.has(terminal)),
		},
	};
}
