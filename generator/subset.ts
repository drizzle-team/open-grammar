import type { Grammar, Production } from './grammar-reader.ts';

export interface SubsetOptions {
	/** The statement kinds to keep: alternatives of one symbol of the statement rules, such as `SelectStmt`. */
	readonly statements: readonly string[];
	/** The mode tokens to keep: tokens that start an alternative of the start rule, such as `MODE_TYPE_NAME`. */
	readonly modes: readonly string[];
}

/** The facts of a grammar that a subset reads. */
export interface SubsetRules {
	/** The rules whose alternatives are the statement kinds. */
	readonly statementRules: readonly string[];
	/** The tokens that start an alternative of the start rule for a mode. */
	readonly modes: readonly string[];
	/** The rules that list the keywords of a category. */
	readonly keywordRules: ReadonlySet<string>;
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

/**
 * Keeps only the chosen statement kinds and start modes, then removes every rule that the start rule no longer reaches.
 * A statement rule keeps its empty alternative and its alternatives that are another statement rule.
 * The productions keep their order and their alternative indexes. All terminals stay declared, because the keyword lists name them.
 */
export function restrictGrammar(
	grammar: Grammar,
	rules: SubsetRules,
	options: SubsetOptions,
): { grammar: Grammar; report: SubsetReport } {
	if (rules.statementRules.length === 0) {
		throw new Error('The grammar names no statement rules, so it cannot keep only some statements.');
	}
	const statementRules = new Set(rules.statementRules);
	const isKind = (production: Production): boolean =>
		statementRules.has(production.ruleName) && production.symbols.length === 1
		&& !statementRules.has(production.symbols[0]);
	const statementKinds = new Set(grammar.productions.filter(isKind).map((production) => production.symbols[0]));
	const unknownKinds = options.statements.filter((kind) => !statementKinds.has(kind));
	if (unknownKinds.length > 0) {
		throw new Error(
			`The statement kinds ${unknownKinds.join(', ')} are not alternatives of ${rules.statementRules.join(' or ')}.`,
		);
	}
	const modes = new Set(rules.modes);
	const unknownModes = options.modes.filter((mode) => !modes.has(mode));
	if (unknownModes.length > 0) {
		throw new Error(
			`The modes ${unknownModes.join(', ')} are not modes of the grammar${
				modes.size === 0 ? ', which has none' : `: ${rules.modes.join(', ')}`
			}.`,
		);
	}

	const isKept = (production: Production): boolean => {
		const [first] = production.symbols;
		if (production.ruleName === grammar.startSymbol && modes.has(first)) return options.modes.includes(first);
		if (!statementRules.has(production.ruleName)) return true;
		return production.symbols.length === 0
			|| (production.symbols.length === 1 && (statementRules.has(first) || options.statements.includes(first)));
	};
	const kept = grammar.productions.filter(isKept);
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

	const usedSymbols = (list: readonly Production[]): Set<string> => {
		const used = new Set<string>();
		for (const production of list) {
			if (rules.keywordRules.has(production.ruleName)) continue;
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
