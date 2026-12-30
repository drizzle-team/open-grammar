import type { Grammar, KeywordDeclaration, Precedence, Production } from './grammar-reader.ts';
import {
	type BaseGrammar,
	type Change,
	type DerivedGrammar,
	type Element,
	type GrammarModule,
	isChange,
	isRule,
	isRulePart,
	isToken,
	type Location,
	type PrecedenceLevel,
	type Punctuation,
	punctuationWords,
	type Rule,
	type RulePart,
	type Token,
} from './rules.ts';
import { restrictGrammar, type SubsetOptions, type SubsetReport, type SubsetRules } from './subset.ts';

export interface CompiledGrammar {
	readonly grammar: Grammar;
	/** The rules of the base that a change set changes, with the place of the first change. */
	readonly changedRules: ReadonlyMap<string, Location>;
	/** The rules that the change sets add, helper rules included. */
	readonly addedRules: ReadonlySet<string>;
	/** The rules of the base that a change set removes, or that the start rule does not reach. */
	readonly removedRules: readonly string[];
	readonly subsetReport?: SubsetReport;
}

interface Alternative {
	readonly symbols: readonly string[];
	readonly precedenceSymbol: string | undefined;
}

function where(location: Location): string {
	return `${location.file} line ${location.line}`;
}

function compareText(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

function alternativeText(ruleName: string, alternative: Alternative): string {
	const right = [
		...alternative.symbols,
		...(alternative.precedenceSymbol === undefined ? [] : ['%prec', alternative.precedenceSymbol]),
	].join(' ');
	return `${ruleName}: ${right === '' ? '%empty' : right}`;
}

function isPunctuation(element: Element): element is Punctuation {
	return typeof element === 'string';
}

/** The names of the rules and tokens that the grammar modules export. */
class Names {
	readonly ruleNames = new Map<Rule, string>();
	readonly rulesByName = new Map<string, Rule>();
	readonly tokensByName = new Map<string, Token>();
	readonly tokensByLiteral = new Map<string, Token>();
	readonly parts: RulePart[] = [];
	/** The index of the first module in the grammar definition that exports a declaration. */
	readonly moduleIndexes = new Map<Rule | Token | RulePart, number>();

	addModule(module: GrammarModule, index: number): void {
		for (const [key, value] of Object.entries(module)) {
			if ((isRule(value) || isToken(value) || isRulePart(value)) && !this.moduleIndexes.has(value)) {
				this.moduleIndexes.set(value, index);
			}
			if (isRule(value)) this.addRule(value.name ?? key, value);
			else if (isToken(value)) this.addToken(value);
			else if (isRulePart(value)) this.parts.push(value);
		}
	}

	addRule(name: string, rule: Rule): void {
		const known = this.ruleNames.get(rule);
		if (known !== undefined && known !== name) {
			throw new Error(
				`The rule of ${where(rule.location)} is exported as ${known} and as ${name}. Export it under one name.`,
			);
		}
		const other = this.rulesByName.get(name);
		if (other !== undefined && other !== rule) {
			throw new Error(
				`Two rules are named ${name}: ${where(other.location)} and ${
					where(rule.location)
				}. Give one of them another name.`,
			);
		}
		this.ruleNames.set(rule, name);
		this.rulesByName.set(name, rule);
	}

	addToken(token: Token): void {
		const other = this.tokensByName.get(token.name);
		if (other !== undefined && other !== token && (other.keyword !== undefined || token.keyword !== undefined)) {
			throw new Error(
				`The keyword token ${token.name} is declared twice: ${where(other.location)} and ${where(token.location)}.`,
			);
		}
		if (other === undefined) this.tokensByName.set(token.name, token);
		if (token.literal !== undefined) {
			const owner = this.tokensByLiteral.get(token.literal);
			if (owner !== undefined && owner.name !== token.name) {
				throw new Error(`The tokens ${owner.name} and ${token.name} both have the text '${token.literal}'.`);
			}
			this.tokensByLiteral.set(token.literal, token);
		}
	}

	/** The token name of a literal: a character in quotes, or the token that declares the text. */
	literalName(literal: Punctuation): string {
		if (literal.length === 1) return `'${literal}'`;
		const owner = this.tokensByLiteral.get(literal);
		if (owner === undefined) {
			throw new Error(`No token declares the text '${literal}'. Declare it with token(name, '${literal}').`);
		}
		return owner.name;
	}

	ruleName(rule: Rule): string {
		const name = this.ruleNames.get(rule);
		if (name === undefined) {
			throw new Error(
				`The rule of ${
					where(rule.location)
				} has no name. Export it from its module, and add the module to the grammar or the change sets.`,
			);
		}
		return name;
	}
}

/** Turns rules into alternatives, and makes the helper rules of `optional` and `list` inside a sequence. */
class Expander {
	readonly helpers = new Map<
		string,
		{ readonly alternatives: readonly Alternative[]; readonly location: Location; readonly text: string }
	>();
	private readonly helperOrder: string[] = [];
	private readonly names: Names;
	private readonly usedTokens: Set<string>;

	constructor(names: Names, usedTokens: Set<string>) {
		this.names = names;
		this.usedTokens = usedTokens;
	}

	symbolOf(element: Rule | Token | Punctuation): string {
		if (isPunctuation(element)) {
			const name = this.names.literalName(element);
			this.usedTokens.add(name);
			return name;
		}
		if (element.kind === 'token') {
			this.usedTokens.add(element.name);
			this.names.addToken(element);
			return element.name;
		}
		return this.names.ruleName(element);
	}

	/** The alternatives of an element that is the whole body of the rule `ruleName`. */
	expandBody(ruleName: string, element: Element, location: Location): Alternative[] {
		if (!isPunctuation(element) && element.kind === 'optional') {
			return [...this.expand(ruleName, element.content, location), { symbols: [], precedenceSymbol: undefined }];
		}
		if (!isPunctuation(element) && element.kind === 'list') {
			const items = this.expand(ruleName, element.item, location);
			const separators = element.separator === undefined
				? [{ symbols: [], precedenceSymbol: undefined }]
				: this.expand(ruleName, element.separator, location);
			const repeated = separators.flatMap((separator) =>
				items.map((item) => ({
					symbols: [ruleName, ...separator.symbols, ...item.symbols],
					precedenceSymbol: item.precedenceSymbol,
				}))
			);
			return [...items, ...repeated];
		}
		return this.expand(ruleName, element, location);
	}

	expand(ruleName: string, element: Element, location: Location): Alternative[] {
		if (isPunctuation(element)) return [{ symbols: [this.symbolOf(element)], precedenceSymbol: undefined }];
		switch (element.kind) {
			case 'rule':
			case 'token':
				return [{ symbols: [this.symbolOf(element)], precedenceSymbol: undefined }];
			case 'nothing':
				return [{ symbols: [], precedenceSymbol: undefined }];
			case 'choice':
				return element.alternatives.flatMap((alternative) => this.expand(ruleName, alternative, location));
			case 'sequence': {
				let result: Alternative[] = [{ symbols: [], precedenceSymbol: undefined }];
				for (const item of element.items) {
					const parts = this.expand(ruleName, item, location);
					result = result.flatMap((head) =>
						parts.map((part) => {
							if (head.precedenceSymbol !== undefined && part.precedenceSymbol !== undefined) {
								throw new Error(`An alternative of ${ruleName} (${where(location)}) has two precedences.`);
							}
							return {
								symbols: [...head.symbols, ...part.symbols],
								precedenceSymbol: head.precedenceSymbol ?? part.precedenceSymbol,
							};
						})
					);
				}
				return result;
			}
			case 'bindsLike': {
				const precedenceSymbol = this.symbolOf(element.token);
				return this.expand(ruleName, element.content, location).map((alternative) => {
					if (alternative.precedenceSymbol !== undefined) {
						throw new Error(`An alternative of ${ruleName} (${where(location)}) has two precedences.`);
					}
					return { symbols: alternative.symbols, precedenceSymbol };
				});
			}
			case 'optional':
			case 'list': {
				const content = element.kind === 'optional' ? element.content : element.item;
				const name = element.kind === 'optional'
					? `${ruleName}_optional_${this.partName(content)}`
					: `${ruleName}_${this.partName(content)}_list`;
				const alternatives = this.expandBody(name, element, location);
				const text = alternatives.map((alternative) => alternativeText(name, alternative)).join('\n');
				const known = this.helpers.get(name);
				if (known !== undefined && known.text !== text) {
					throw new Error(
						`Two parts of ${ruleName} get the helper rule name ${name}: ${where(known.location)} and ${
							where(location)
						}. Make one of them a named rule.`,
					);
				}
				if (known === undefined) {
					this.helpers.set(name, { alternatives, location, text });
					this.helperOrder.push(name);
				}
				return [{ symbols: [name], precedenceSymbol: undefined }];
			}
		}
	}

	private partName(element: Element): string {
		if (isPunctuation(element)) return punctuationWords[element];
		switch (element.kind) {
			case 'rule':
				return this.names.ruleName(element);
			case 'token':
				return element.keyword?.text.toUpperCase() ?? element.name;
			case 'sequence':
				return element.items.map((item) => this.partName(item)).join('_');
			default:
				return element.kind;
		}
	}
}

function production(
	ruleName: string,
	alternative: Alternative,
	line: number,
	fileName: string | undefined,
): Production {
	return {
		ruleName,
		alternativeIndex: 0,
		symbols: alternative.symbols,
		precedenceSymbol: alternative.precedenceSymbol,
		actionText: '',
		line,
		text: alternativeText(ruleName, alternative),
		...(fileName === undefined ? {} : { fileName }),
	};
}

function numberAlternatives(productions: readonly Production[]): Production[] {
	const counts = new Map<string, number>();
	return productions.map((item) => {
		const alternativeIndex = counts.get(item.ruleName) ?? 0;
		counts.set(item.ruleName, alternativeIndex + 1);
		return alternativeIndex === item.alternativeIndex ? item : { ...item, alternativeIndex };
	});
}

function precedenceSymbols(level: PrecedenceLevel, expander: Expander): string[] {
	return level.tokens.map((item) => expander.symbolOf(item));
}

interface BaseResult {
	readonly definition: BaseGrammar;
	readonly grammar: Grammar;
	readonly names: Names;
	readonly alternativesOf: Map<string, Alternative[]>;
}

/**
 * Numbers the symbols as Bison does for gram.y: first the declared tokens in the order of their places,
 * then the symbols in the order of their first use, in the precedence levels and then in the rules.
 * A place is the index of its module in the grammar definition and then its line, so neither the order in which
 * modules load nor the path of a file can change a number.
 */
function compileBase(base: BaseGrammar): BaseResult {
	const names = new Names();
	base.modules.forEach((module, index) => names.addModule(module, index));
	const usedTokens = new Set<string>();
	const expander = new Expander(names, usedTokens);
	const comparePlaces = (left: Rule | Token | RulePart, right: Rule | Token | RulePart): number =>
		names.moduleIndexes.get(left)! - names.moduleIndexes.get(right)! || left.location.line - right.location.line;
	const declarations = [...names.rulesByName.values(), ...names.tokensByName.values(), ...names.parts].sort(
		comparePlaces,
	);
	declarations.forEach((item, index) => {
		const previous = declarations[index - 1];
		if (previous !== undefined && comparePlaces(previous, item) === 0) {
			throw new Error(
				`Two declarations of the grammar stand on ${
					where(item.location)
				}. Put each on its own line, because the line gives its number.`,
			);
		}
	});

	const terminals: string[] = [];
	const terminalSet = new Set<string>();
	const addTerminal = (name: string): void => {
		if (!terminalSet.has(name)) {
			terminalSet.add(name);
			terminals.push(name);
		}
	};
	for (const item of declarations) if (isToken(item) && !item.isPrecedenceName) addTerminal(item.name);
	const precedences = new Map<string, Precedence>();
	base.precedence.forEach((level, index) => {
		for (const symbol of precedenceSymbols(level, expander)) {
			precedences.set(symbol, { level: index + 1, associativity: level.associativity });
			addTerminal(symbol);
		}
	});

	const productions: Production[] = [];
	const alternativesOf = new Map<string, Alternative[]>();
	const nonterminals = declarations.filter(isRule).map((rule) => names.ruleName(rule));
	const isNonterminal = (symbol: string): boolean => names.rulesByName.has(symbol) || expander.helpers.has(symbol);
	for (const place of declarations) {
		if (isToken(place)) continue;
		const name = names.ruleName(isRule(place) ? place : place.rule);
		const alternatives = expander.expandBody(name, place.body(), place.location);
		alternativesOf.set(name, [...(alternativesOf.get(name) ?? []), ...alternatives]);
		for (const alternative of alternatives) {
			for (
				const symbol of [
					...alternative.symbols,
					...(alternative.precedenceSymbol === undefined ? [] : [alternative.precedenceSymbol]),
				]
			) {
				if (!isNonterminal(symbol)) addTerminal(symbol);
			}
			productions.push(
				production(
					name,
					alternative,
					place.location.line,
					place.location.file === base.start.location.file ? undefined : place.location.file,
				),
			);
		}
	}
	for (const [name, helper] of expander.helpers) {
		nonterminals.push(name);
		alternativesOf.set(name, [...helper.alternatives]);
		for (const alternative of helper.alternatives) {
			productions.push(production(name, alternative, helper.location.line, helper.location.file));
		}
	}

	const keywords: KeywordDeclaration[] = [...names.tokensByName.values()]
		.filter((item) => item.keyword !== undefined)
		.map((item) => ({
			name: item.keyword!.text,
			token: item.name,
			category: item.keyword!.category,
			isBareLabel: item.keyword!.isBareLabel,
		}))
		.sort((left, right) => compareText(left.name, right.name));
	const fallbacks = new Map<string, string>();
	for (const [from, to] of base.fallbacks ?? []) fallbacks.set(from.name, to.name);
	const wildcard = base.wildcard === undefined ? {} : { wildcard: expander.symbolOf(base.wildcard) };
	const conflictRules = base.conflictRules === undefined ? {} : { conflictRules: base.conflictRules };

	const grammar: Grammar = {
		terminals,
		nonterminals,
		precedences,
		startSymbol: names.ruleName(base.start),
		expectedConflicts: base.expectedConflicts,
		expectedReduceConflicts: undefined,
		usesDefaultPrecedence: true,
		productions: numberAlternatives(productions),
		fallbacks,
		...wildcard,
		...conflictRules,
		keywords,
		prologue: '',
		epilogue: '',
		epilogueLine: 0,
		sourceName: base.start.location.file,
	};
	return { definition: base, grammar, names, alternativesOf };
}

interface NamedChange {
	readonly change: Change;
	readonly exportName: string;
}

function describeChange(item: NamedChange): string {
	return `${item.change.operation} (${item.exportName}, ${where(item.change.location)})`;
}

function sameAlternatives(left: readonly Alternative[], right: readonly Alternative[], ruleName: string): boolean {
	return left.map((item) => alternativeText(ruleName, item)).join('\n')
		=== right.map((item) => alternativeText(ruleName, item)).join('\n');
}

function listAlternatives(ruleName: string, alternatives: readonly Alternative[]): string {
	return alternatives.map((item) => `\n  ${alternativeText(ruleName, item)}`).join('');
}

/**
 * Applies the change sets to the base. The result does not depend on the order of the change sets:
 * - the base keeps its tokens, rules and productions in their order; a replaced rule keeps its place;
 * - new tokens follow the base tokens, and new rules follow the base rules, both sorted by name;
 * - added alternatives of base rules follow the base productions, sorted by rule name and then by text,
 *   and the productions of new rules follow them, by rule name and in the order of each rule;
 * - one change may replace the precedence levels of the base, and the levels of `addPrecedence` come above all other levels.
 *   These changes are sorted by the text of their levels.
 * A keyword token stands where `keywordCategories` of the base puts its category and label.
 * An exported `fallback` map adds fallbacks for tokens that have none.
 */
function applyChanges(
	baseResult: BaseResult,
	changeModules: readonly GrammarModule[],
): Omit<CompiledGrammar, 'subsetReport'> {
	const { definition, grammar: base, names, alternativesOf } = baseResult;
	const baseRuleNames = new Set(base.nonterminals);
	const baseRules = new Map([...names.rulesByName].filter(([name]) => baseRuleNames.has(name)));
	const baseTokens = new Map(names.tokensByName);
	const usedTokens = new Set<string>();
	const expander = new Expander(names, usedTokens);
	// The quoted bodies of a change, which say what the change expects of the base, make no helper rules of their own.
	const quoted = new Expander(names, new Set<string>());

	const changes: NamedChange[] = [];
	const newKeywords: { readonly token: Token; readonly exportName: string }[] = [];
	const fallbacks = new Map(base.fallbacks);
	for (const module of changeModules) {
		for (const [key, value] of Object.entries(module)) {
			if (value instanceof Map) {
				for (const [from, to] of value as ReadonlyMap<Token, Token>) {
					if (fallbacks.has(from.name)) {
						throw new Error(`The change set export ${key} gives ${from.name} a fallback, but it already has one.`);
					}
					fallbacks.set(from.name, to.name);
					usedTokens.add(from.name);
					usedTokens.add(to.name);
					names.addToken(from);
				}
			} else if (isRule(value)) {
				const baseRule = baseRules.get(key);
				if (baseRule !== undefined && baseRule !== value) {
					throw new Error(
						`The change set exports the rule ${key} of ${
							where(value.location)
						}, but the base grammar has a rule ${key} (${where(baseRule.location)}). Use replaceRule to change it.`,
					);
				}
				names.addRule(key, value);
			} else if (isToken(value)) {
				if (value.keyword !== undefined && baseTokens.get(value.name) !== value) {
					newKeywords.push({ token: value, exportName: key });
				}
				names.addToken(value);
			} else if (isChange(value)) {
				changes.push({ change: value, exportName: key });
			}
		}
	}

	const keywords = [...base.keywords];
	const keywordPlaces = new Map<string, string>();
	for (const keyword of base.keywords) {
		keywordPlaces.set(`name ${keyword.name}`, 'the base grammar');
		keywordPlaces.set(`token ${keyword.token}`, 'the base grammar');
	}
	const additions: {
		readonly ruleName: string;
		readonly alternative: Alternative;
		readonly location: Location;
		readonly origin: string;
	}[] = [];
	const changedRules = new Map<string, Location>();
	const markChanged = (ruleName: string, location: Location): void => {
		const known = changedRules.get(ruleName);
		if (known === undefined || compareText(where(location), where(known)) < 0) changedRules.set(ruleName, location);
	};
	for (const { token } of newKeywords) {
		const keyword = token.keyword!;
		for (const key of [`name ${keyword.text}`, `token ${token.name}`]) {
			const owner = keywordPlaces.get(key);
			if (owner !== undefined) {
				throw new Error(`The keyword with the ${key} is declared in ${owner} and in ${where(token.location)}.`);
			}
			keywordPlaces.set(key, where(token.location));
		}
		keywords.push({
			name: keyword.text,
			token: token.name,
			category: keyword.category,
			isBareLabel: keyword.isBareLabel,
			line: token.location.line,
		});
		const places = definition.keywordCategories?.[keyword.category]?.[keyword.isBareLabel ? 'bare label' : 'as label'];
		if (places === undefined) {
			const categories = Object.keys(definition.keywordCategories ?? {});
			throw new Error(
				`The keyword ${keyword.text} of ${
					where(token.location)
				} has the category ${keyword.category}, which the base grammar does not have. ${
					categories.length === 0 ? 'The base grammar takes no new keywords.' : `Use one of ${categories.join(', ')}.`
				}`,
			);
		}
		for (const place of places) {
			if (isToken(place)) {
				if (fallbacks.has(token.name)) {
					throw new Error(
						`The keyword ${keyword.text} of ${
							where(token.location)
						} gets a fallback from its category, but it already has one.`,
					);
				}
				fallbacks.set(token.name, place.name);
				usedTokens.add(place.name);
				continue;
			}
			const ruleName = names.ruleName(place);
			additions.push({
				ruleName,
				alternative: { symbols: [token.name], precedenceSymbol: undefined },
				location: token.location,
				origin: where(token.location),
			});
			markChanged(ruleName, token.location);
		}
	}

	const changesOf = new Map<string, NamedChange[]>();
	const precedenceChanges: NamedChange[] = [];
	let precedenceReplacement: NamedChange | undefined;
	for (const item of changes) {
		const { change } = item;
		if (change.operation === 'addPrecedence') {
			precedenceChanges.push(item);
			continue;
		}
		if (change.operation === 'replacePrecedence') {
			if (precedenceReplacement !== undefined) {
				throw new Error(
					`The changes ${describeChange(precedenceReplacement)} and ${
						describeChange(item)
					} both replace the precedence levels.`,
				);
			}
			precedenceReplacement = item;
			continue;
		}
		const ruleName = names.ruleNames.get(change.rule);
		if (ruleName === undefined || !baseRuleNames.has(ruleName)) {
			throw new Error(
				`The change ${describeChange(item)} changes a rule that the base grammar does not have${
					ruleName === undefined ? '' : `: ${ruleName}`
				}. Change a rule of the base grammar, or write the new rule with its alternatives.`,
			);
		}
		const list = changesOf.get(ruleName) ?? [];
		list.push(item);
		changesOf.set(ruleName, list);
	}

	const removedAlternatives = new Map<string, Set<string>>();
	const replacements = new Map<string, { readonly alternatives: Alternative[]; readonly location: Location }>();
	const removedRules = new Set<string>();
	for (const [ruleName, list] of [...changesOf].sort((left, right) => compareText(left[0], right[0]))) {
		list.sort((left, right) => compareText(where(left.change.location), where(right.change.location)));
		const whole = list.find((item) =>
			item.change.operation === 'replaceRule' || item.change.operation === 'removeRule'
		);
		if (whole !== undefined && list.length > 1) {
			const other = list.find((item) => item !== whole)!;
			throw new Error(
				`The rule ${ruleName} has two changes that do not combine: ${describeChange(whole)} and ${
					describeChange(other)
				}. `
					+ 'A replaced or removed rule can have only one change. Merge them into one replaceRule.',
			);
		}
		const current = alternativesOf.get(ruleName)!;
		const texts = new Set(current.map((item) => alternativeText(ruleName, item)));
		const removers = new Map<string, NamedChange>();
		for (const item of list) {
			const { change } = item;
			markChanged(ruleName, change.location);
			switch (change.operation) {
				case 'replaceRule':
				case 'removeRule': {
					const expected = quoted.expandBody(ruleName, change.expected, change.location);
					if (!sameAlternatives(expected, current, ruleName)) {
						throw new Error(
							`The change ${describeChange(item)} expects other alternatives of ${ruleName} than the base grammar has. `
								+ `Check the change against the new grammar.\nExpected:${listAlternatives(ruleName, expected)}\nFound:${
									listAlternatives(ruleName, current)
								}`,
						);
					}
					if (change.operation === 'removeRule') removedRules.add(ruleName);
					else {replacements.set(ruleName, {
							alternatives: expander.expandBody(ruleName, change.replacement, change.location),
							location: change.location,
						});}
					break;
				}
				case 'removeAlternatives':
					for (
						const alternative of change.alternatives.flatMap((element) =>
							quoted.expand(ruleName, element, change.location)
						)
					) {
						const text = alternativeText(ruleName, alternative);
						if (!texts.has(text)) {
							throw new Error(
								`The change ${
									describeChange(item)
								} removes the alternative "${text}", but ${ruleName} has no such alternative. Its alternatives are:${
									listAlternatives(ruleName, current)
								}`,
							);
						}
						const other = removers.get(text);
						if (other !== undefined) {
							throw new Error(
								`The alternative "${text}" is removed twice: by ${describeChange(other)} and by ${
									describeChange(item)
								}.`,
							);
						}
						removers.set(text, item);
						const set = removedAlternatives.get(ruleName) ?? new Set<string>();
						set.add(text);
						removedAlternatives.set(ruleName, set);
					}
					break;
				case 'addAlternatives':
					for (
						const alternative of change.alternatives.flatMap((element) =>
							expander.expand(ruleName, element, change.location)
						)
					) {
						additions.push({ ruleName, alternative, location: change.location, origin: describeChange(item) });
					}
					break;
			}
		}
	}

	additions.sort((left, right) =>
		compareText(left.ruleName, right.ruleName)
		|| compareText(alternativeText(left.ruleName, left.alternative), alternativeText(right.ruleName, right.alternative))
	);
	for (let index = 0; index < additions.length; index++) {
		const { ruleName, alternative, origin } = additions[index];
		const text = alternativeText(ruleName, alternative);
		const kept = alternativesOf.get(ruleName)!.some((item) =>
			alternativeText(ruleName, item) === text && !removedAlternatives.get(ruleName)?.has(text)
		);
		if (kept) {
			throw new Error(`The change ${origin} adds the alternative "${text}", which the base grammar already has.`);
		}
		if (index > 0 && alternativeText(additions[index - 1].ruleName, additions[index - 1].alternative) === text) {
			throw new Error(`The alternative "${text}" is added twice: by ${additions[index - 1].origin} and by ${origin}.`);
		}
	}

	const newRules = [...names.rulesByName].filter(([name]) => !baseRuleNames.has(name)).sort((left, right) =>
		compareText(left[0], right[0])
	);
	const newProductions: Production[] = [];
	for (const [name, rule] of newRules) {
		for (const alternative of expander.expandBody(name, rule.body(), rule.location)) {
			newProductions.push(production(name, alternative, rule.location.line, rule.location.file));
		}
	}
	const helperNames: string[] = [];
	const supersededHelpers = new Set<string>();
	for (const [name, helper] of expander.helpers) {
		if (names.rulesByName.has(name)) {
			throw new Error(
				`The helper rule ${name} of ${where(helper.location)} has the name of a rule. Make the part a named rule.`,
			);
		}
		// An added alternative or a replaced rule can name a helper rule that the base already has. The helper of a replaced
		// rule takes the place of the helper of the base, and any other helper must be the same.
		if (baseRuleNames.has(name)) {
			const baseText = base.productions.filter((item) => item.ruleName === name).map((item) => item.text).join('\n');
			if (baseText === helper.text) continue;
			if (![...replacements.keys()].some((replaced) => name.startsWith(`${replaced}_`))) {
				throw new Error(
					`The helper rule ${name} of ${
						where(helper.location)
					} differs from the helper rule of the base with this name. Make the part a named rule.`,
				);
			}
			supersededHelpers.add(name);
			for (const alternative of helper.alternatives) {
				newProductions.push(production(name, alternative, helper.location.line, helper.location.file));
			}
			continue;
		}
		helperNames.push(name);
		for (const alternative of helper.alternatives) {
			newProductions.push(production(name, alternative, helper.location.line, helper.location.file));
		}
	}

	const productions: Production[] = [];
	for (const item of base.productions) {
		if (
			removedRules.has(item.ruleName) || supersededHelpers.has(item.ruleName)
			|| removedAlternatives.get(item.ruleName)?.has(item.text)
		) continue;
		const replacement = replacements.get(item.ruleName);
		if (replacement === undefined) {
			productions.push(item);
		} else if (item.alternativeIndex === 0) {
			for (const alternative of replacement.alternatives) {
				productions.push(production(item.ruleName, alternative, replacement.location.line, replacement.location.file));
			}
		}
	}
	for (const { ruleName, alternative, location } of additions) {
		productions.push(production(ruleName, alternative, location.line, location.file));
	}
	productions.push(...newProductions);

	for (const ruleName of removedRules) {
		const user = productions.find((item) => item.symbols.includes(ruleName) && item.ruleName !== ruleName);
		if (user !== undefined) {
			throw new Error(
				`The rule ${ruleName} is removed at ${
					where(changedRules.get(ruleName)!)
				}, but "${user.text}" still uses it. Remove or replace that alternative too.`,
			);
		}
	}

	let precedences = new Map(base.precedences);
	let level = Math.max(0, ...[...base.precedences.values()].map((item) => item.level));
	if (precedenceReplacement !== undefined) {
		const change = precedenceReplacement.change as Extract<Change, { operation: 'replacePrecedence' }>;
		const levelText = (
			levels: readonly { readonly associativity: string; readonly symbols: readonly string[] }[],
		): string => levels.map((entry) => `${entry.associativity} ${entry.symbols.join(' ')}`).join('\n');
		const baseLevels = Array.from({ length: level }, (_, index) => ({
			associativity: [...base.precedences.values()].find((item) => item.level === index + 1)?.associativity ?? '',
			symbols: [...base.precedences].filter(([, item]) => item.level === index + 1).map(([symbol]) => symbol),
		}));
		const expected = change.expected.map((entry) => ({
			associativity: entry.associativity,
			symbols: precedenceSymbols(entry, expander),
		}));
		if (levelText(expected) !== levelText(baseLevels)) {
			throw new Error(
				`The change ${describeChange(precedenceReplacement)} expects other precedence levels. The base grammar has:\n${
					levelText(baseLevels)
				}`,
			);
		}
		precedences = new Map();
		change.replacement.forEach((entry, index) => {
			for (const symbol of precedenceSymbols(entry, expander)) {
				if (precedences.has(symbol)) {
					throw new Error(
						`The change ${describeChange(precedenceReplacement!)} gives ${symbol} two precedence levels.`,
					);
				}
				precedences.set(symbol, { level: index + 1, associativity: entry.associativity });
			}
		});
		level = change.replacement.length;
	}
	const blocks = precedenceChanges
		.map((item) => {
			const change = item.change as Extract<Change, { operation: 'addPrecedence' }>;
			const levels = change.levels.map((entry) => ({
				associativity: entry.associativity,
				symbols: precedenceSymbols(entry, expander),
			}));
			return {
				item,
				levels,
				key: levels.map((entry) => `${entry.associativity} ${entry.symbols.join(' ')}`).join('\n'),
			};
		})
		.sort((left, right) => compareText(left.key, right.key));
	for (const block of blocks) {
		for (const entry of block.levels) {
			level++;
			for (const symbol of entry.symbols) {
				if (precedences.has(symbol)) {
					throw new Error(
						`The change ${describeChange(block.item)} gives ${symbol} a precedence, but it already has one.`,
					);
				}
				precedences.set(symbol, { level, associativity: entry.associativity });
			}
		}
	}
	for (const name of usedTokens) {
		const used = names.tokensByName.get(name);
		if (used?.keyword !== undefined && !baseTokens.has(name) && !newKeywords.some((item) => item.token === used)) {
			throw new Error(
				`The keyword ${used.keyword.text} of ${
					where(used.location)
				} is used by a change, but no change set exports it. Export it, so that it becomes a keyword.`,
			);
		}
	}
	const newTerminals = [...usedTokens, ...newKeywords.map((item) => item.token.name)].filter((name) =>
		!base.terminals.includes(name)
	);
	for (const name of newTerminals) {
		if (names.rulesByName.has(name)) throw new Error(`The name ${name} is a token and a rule.`);
	}

	const changed: Grammar = {
		...base,
		terminals: [...base.terminals, ...[...new Set(newTerminals)].sort(compareText)],
		nonterminals: [
			...base.nonterminals.filter((name) => !removedRules.has(name)),
			...[...newRules.map(([name]) => name), ...helperNames].sort(compareText),
		],
		precedences,
		productions: numberAlternatives(productions),
		fallbacks,
		keywords: keywords.sort((left, right) => compareText(left.name, right.name)),
	};
	const reachable = removeUnreachableRules(changed);
	const unreachable = changed.nonterminals.filter((name) =>
		!reachable.nonterminals.includes(name) && baseRuleNames.has(name)
	);
	return {
		grammar: reachable,
		changedRules,
		addedRules: new Set([...newRules.map(([name]) => name), ...helperNames]),
		removedRules: [...new Set([...removedRules, ...unreachable])].sort(compareText),
	};
}

/** Removes the rules that the start rule does not reach. The productions keep their order. */
export function removeUnreachableRules(grammar: Grammar): Grammar {
	const productionsOf = new Map<string, Production[]>();
	for (const item of grammar.productions) {
		const list = productionsOf.get(item.ruleName) ?? [];
		list.push(item);
		productionsOf.set(item.ruleName, list);
	}
	const reachable = new Set([grammar.startSymbol]);
	const pending = [grammar.startSymbol];
	while (pending.length > 0) {
		for (const item of productionsOf.get(pending.pop()!) ?? []) {
			for (const symbol of item.symbols) {
				if (productionsOf.has(symbol) && !reachable.has(symbol)) {
					reachable.add(symbol);
					pending.push(symbol);
				}
			}
		}
	}
	if (reachable.size === productionsOf.size) return grammar;
	return {
		...grammar,
		nonterminals: grammar.nonterminals.filter((name) => reachable.has(name)),
		productions: grammar.productions.filter((item) => reachable.has(item.ruleName)),
	};
}

/** A grammar without changes. Its rules that the start rule does not reach are removed, as Bison removes them. */
function unchanged(grammar: Grammar): Omit<CompiledGrammar, 'subsetReport'> {
	const reachable = removeUnreachableRules(grammar);
	const removedRules = grammar.nonterminals.filter((name) => !reachable.nonterminals.includes(name)).sort(compareText);
	return { grammar: reachable, changedRules: new Map<string, Location>(), addedRules: new Set<string>(), removedRules };
}

/**
 * Compiles a grammar definition into the grammar that the table builder reads.
 * `subset` keeps only some statement kinds, as `restrictGrammar` describes. It replaces the statements of the definition.
 */
export function compileGrammar(definition: BaseGrammar | DerivedGrammar, subset?: SubsetOptions): CompiledGrammar {
	const base = compileBase(definition.kind === 'base' ? definition : definition.base);
	const changed = definition.kind === 'derived' && definition.changes.length > 0
		? applyChanges(base, definition.changes)
		: unchanged(base.grammar);
	const statements = subset
		?? (definition.kind === 'derived' && definition.statements !== undefined
			? {
				statements: definition.statements.map((item) => base.names.ruleName(item)),
				modes: (definition.modes ?? []).map((item) => item.name),
			}
			: undefined);
	if (statements === undefined) return changed;
	const { definition: baseDefinition, names } = base;
	const rules: SubsetRules = {
		statementRules: (baseDefinition.statementRules ?? []).map((item) => names.ruleName(item)),
		modes: (baseDefinition.modes ?? []).map((item) => item.name),
		keywordRules: new Set(
			Object.values(baseDefinition.keywordCategories ?? {})
				.flatMap((places) => [...places['bare label'], ...places['as label']])
				.filter(isRule)
				.map((item) => names.ruleName(item)),
		),
	};
	const restricted = restrictGrammar(changed.grammar, rules, statements);
	return { ...changed, grammar: restricted.grammar, subsetReport: restricted.report };
}
