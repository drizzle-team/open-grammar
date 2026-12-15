import { readGrammar, type Grammar, type KeywordDeclaration, type Precedence, type Production } from './grammar-reader.ts';
import { bareLabelRule, keywordCategoryRules } from './keywords.ts';

export interface FragmentSource {
	/** The name that messages use for the fragment, for example its file name. */
	readonly name: string;
	readonly source: string;
}

function compareText(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

function sortedNames(names: Iterable<string>): string[] {
	return [...names].sort(compareText);
}

/**
 * Adds grammar fragments to a base grammar. The result does not depend on the order of the fragments:
 * - the base keeps its terminals, nonterminals and productions, in its own order and with its own numbers;
 * - the new terminals follow the base terminals, and the new nonterminals follow the base nonterminals, both sorted by name;
 * - the new productions follow the base productions, sorted by rule name and then by production text;
 * - the precedence levels of a fragment come above all base levels, and keep their order inside the fragment.
 *   The fragments with precedence lines are sorted by the text of those lines.
 * A `%keyword` line also adds its token to the rule of its category, and to `bare_label_keyword` for a bare label.
 */
export function mergeFragments(base: Grammar, fragmentSources: readonly FragmentSource[]): Grammar {
	const fragments = fragmentSources.map((fragment) => ({ name: fragment.name, grammar: readFragment(fragment) }));
	const baseTerminals = new Set(['$end', 'error', '$undefined', ...base.terminals]);
	const baseNonterminals = new Set(base.nonterminals);
	const newTerminals = new Set<string>();
	const newNonterminals = new Set<string>();
	const fallbacks = new Map(base.fallbacks);
	const keywords: KeywordDeclaration[] = [];
	const keywordOwners = new Map<string, string>();
	const additions: Production[] = [];

	for (const { name, grammar } of fragments) {
		for (const terminal of grammar.terminals) {
			if (baseNonterminals.has(terminal)) {
				throw new Error(`The fragment ${name} declares ${terminal} as a token, but the base grammar has a rule ${terminal}.`);
			}
			if (!baseTerminals.has(terminal)) newTerminals.add(terminal);
		}
		for (const nonterminal of grammar.nonterminals) {
			if (baseTerminals.has(nonterminal)) {
				throw new Error(`The fragment ${name} has a rule ${nonterminal}, but ${nonterminal} is a token of the base grammar.`);
			}
			if (!baseNonterminals.has(nonterminal)) newNonterminals.add(nonterminal);
		}
		for (const [terminal, target] of grammar.fallbacks) {
			const previous = fallbacks.get(terminal);
			if (previous !== undefined && previous !== target) {
				throw new Error(`The fragment ${name} gives ${terminal} the fallback ${target}, but it already falls back to ${previous}.`);
			}
			fallbacks.set(terminal, target);
		}
		for (const keyword of grammar.keywords) {
			for (const key of [`name ${keyword.name}`, `token ${keyword.token}`]) {
				const owner = keywordOwners.get(key);
				if (owner !== undefined) throw new Error(`The keyword ${key} is declared in the fragments ${owner} and ${name}.`);
				keywordOwners.set(key, name);
			}
			keywords.push(keyword);
			const line = keyword.line ?? 0;
			const rules = [keywordCategoryRules[keyword.category], ...(keyword.isBareLabel ? [bareLabelRule] : [])];
			for (const ruleName of rules) {
				if (!baseNonterminals.has(ruleName)) {
					throw new Error(`The keyword ${keyword.name} of the fragment ${name} needs the rule ${ruleName}, but the base grammar has no such rule.`);
				}
				additions.push(fragmentProduction(name, ruleName, [keyword.token], line));
			}
		}
		for (const production of grammar.productions) {
			additions.push({ ...production, fileName: name });
		}
	}

	additions.sort((left, right) => compareText(left.ruleName, right.ruleName) || compareText(left.text, right.text));
	const baseTexts = new Set(base.productions.map((production) => production.text));
	const alternativeCounts = new Map<string, number>();
	for (const production of base.productions) {
		alternativeCounts.set(production.ruleName, production.alternativeIndex + 1);
	}
	const productions = [...base.productions];
	for (let index = 0; index < additions.length; index++) {
		const production = additions[index];
		if (baseTexts.has(production.text)) {
			throw new Error(`The fragment ${production.fileName} adds the production ${production.text}, which the base grammar already has.`);
		}
		if (index > 0 && additions[index - 1].text === production.text) {
			throw new Error(`The production ${production.text} is in the fragments ${additions[index - 1].fileName} and ${production.fileName}.`);
		}
		const alternativeIndex = alternativeCounts.get(production.ruleName) ?? 0;
		alternativeCounts.set(production.ruleName, alternativeIndex + 1);
		productions.push({ ...production, alternativeIndex });
	}

	return {
		...base,
		terminals: [...base.terminals, ...sortedNames(newTerminals)],
		nonterminals: [...base.nonterminals, ...sortedNames(newNonterminals)],
		precedences: mergePrecedences(base, fragments),
		productions,
		fallbacks,
		keywords: [...base.keywords, ...keywords].sort((left, right) => compareText(left.name, right.name)),
	};
}

function readFragment(fragment: FragmentSource): Grammar {
	let grammar: Grammar;
	try {
		grammar = readGrammar(fragment.source);
	} catch (error) {
		throw new Error(`The fragment ${fragment.name}: ${(error as Error).message}`);
	}
	if (grammar.expectedConflicts !== undefined || grammar.expectedReduceConflicts !== undefined) {
		throw new Error(`The fragment ${fragment.name} declares %expect or %expect-rr. A fragment must add no conflicts.`);
	}
	return grammar;
}

function fragmentProduction(fileName: string, ruleName: string, symbols: readonly string[], line: number): Production {
	return { ruleName, alternativeIndex: 0, symbols, precedenceSymbol: undefined, actionText: '', line, text: `${ruleName}: ${symbols.join(' ')}`, fileName };
}

function mergePrecedences(base: Grammar, fragments: readonly { readonly name: string; readonly grammar: Grammar }[]): Map<string, Precedence> {
	const precedences = new Map(base.precedences);
	let level = Math.max(0, ...[...base.precedences.values()].map((precedence) => precedence.level));
	const blocks = fragments
		.filter((fragment) => fragment.grammar.precedences.size > 0)
		.map((fragment) => {
			const entries = [...fragment.grammar.precedences].sort((left, right) => left[1].level - right[1].level || compareText(left[0], right[0]));
			return { name: fragment.name, entries, key: entries.map(([symbol, precedence]) => `${precedence.level} ${precedence.associativity} ${symbol}`).join('\n') };
		})
		.sort((left, right) => compareText(left.key, right.key));
	for (const block of blocks) {
		const firstLevel = level;
		for (const [symbol, precedence] of block.entries) {
			if (precedences.has(symbol)) {
				throw new Error(`The fragment ${block.name} declares the precedence of ${symbol}, which already has one.`);
			}
			precedences.set(symbol, { level: firstLevel + precedence.level, associativity: precedence.associativity });
			level = Math.max(level, firstLevel + precedence.level);
		}
	}
	return precedences;
}
