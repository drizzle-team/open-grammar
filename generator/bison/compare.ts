import {
	acceptAction,
	actionFor,
	defaultReductionOf,
	errorAction,
	gotoFor,
	nonterminalsWithGoto,
	rightSideOfRule,
	type Tables,
} from '../../shared/parser/tables.ts';
import type { Grammar } from '../grammar-reader.ts';
import type { Automaton } from '../lalr.ts';
import { readReport, symbolNameOf } from './bison.ts';

/** The grammar as a Bison file without actions, so that Bison can build its parser for a comparison. */
export function renderBisonGrammar(grammar: Grammar): string {
	const levels = new Map<number, { associativity: string; symbols: string[] }>();
	for (const [symbol, precedence] of grammar.precedences) {
		const level = levels.get(precedence.level) ?? { associativity: precedence.associativity, symbols: [] };
		level.symbols.push(symbol);
		levels.set(precedence.level, level);
	}
	const rules: string[] = [];
	for (const name of grammar.nonterminals) {
		const alternatives = grammar.productions
			.filter((item) => item.ruleName === name)
			.map((item) =>
				[...item.symbols, ...(item.precedenceSymbol === undefined ? [] : ['%prec', item.precedenceSymbol])].join(' ')
				|| '%empty'
			);
		rules.push(`${name}: ${alternatives.join('\n\t| ')}\n\t;`);
	}
	return [
		`%token ${grammar.terminals.join(' ')}`,
		...[...levels].sort((left, right) => left[0] - right[0]).map(([, level]) =>
			`%${level.associativity} ${level.symbols.join(' ')}`
		),
		`%expect ${grammar.expectedConflicts ?? 0}`,
		`%start ${grammar.startSymbol}`,
		'%%',
		...rules,
		'',
	].join('\n');
}

function ruleText(tables: Tables, rule: number): string {
	return `${tables.symbolNames[tables.r1[rule]]}: ${
		Array.from(rightSideOfRule(tables, rule), (symbol) => tables.symbolNames[symbol]).join(' ')
	}`;
}

/**
 * Compares tables with the XML report of Bison for the same grammar, or for a grammar from which Bison removes useless rules.
 * It matches the states by their kernels and the rules by their text, so the numbers may differ. It returns the mismatches.
 */
export function compareWithBisonReport(automaton: Automaton, tables: Tables, xml: string): string[] {
	const report = readReport(xml);
	const mismatches: string[] = [];
	const addMismatch = (text: string): void => {
		if (mismatches.length < 20) mismatches.push(text);
	};

	// Bison lists the rules that are useless in the grammar after the others. Only the others have a counterpart. A rule that
	// is useless in the parser because precedence removed every way to reduce it keeps its number.
	const usefulRules = new Set(
		[...xml.matchAll(/<rule number="(\d+)" usefulness="(?:useful|useless-in-parser)"/g)].map((match) =>
			Number(match[1]) + 1
		),
	);
	const bisonSymbolOf = new Map<string, number>();
	report.symbolNames.forEach((name, symbol) => bisonSymbolOf.set(symbolNameOf(name), symbol));
	const symbolMap = tables.symbolNames.map((name, symbol) => (symbol === 2 ? 2 : (bisonSymbolOf.get(name) ?? -1)));
	symbolMap.forEach((bisonSymbol, symbol) => {
		if (bisonSymbol < 0) addMismatch(`the symbol ${tables.symbolNames[symbol]} is missing in the Bison report`);
	});
	const bisonRuleText = (rule: number): string => {
		const { leftSide, rightSide } = report.rules[rule];
		return `${symbolNameOf(report.symbolNames[leftSide])}: ${
			rightSide.map((symbol) => symbolNameOf(report.symbolNames[symbol])).join(' ')
		}`;
	};
	const bisonRuleOf = new Map<string, number>();
	for (const rule of usefulRules) bisonRuleOf.set(rule === 1 ? 'accept' : bisonRuleText(rule), rule);
	const ruleMap = [0, 1];
	for (let rule = 2; rule <= tables.ruleCount; rule++) ruleMap.push(bisonRuleOf.get(ruleText(tables, rule)) ?? -1);
	if (usefulRules.size !== tables.ruleCount) {
		addMismatch(`Bison keeps ${usefulRules.size} rules, and the tables have ${tables.ruleCount}.`);
	}
	if (new Set(ruleMap.slice(1)).size !== tables.ruleCount || ruleMap.includes(-1)) {
		addMismatch('Every rule must have its own Bison rule with the same text.');
	}

	const kernelOf = (state: number): string =>
		[...automaton.states[state].kernel]
			.map((item) => {
				const rule = automaton.itemRules[item];
				return `${ruleMap[rule]}.${item - automaton.ruleItemStarts[rule]}`;
			})
			.sort()
			.join(' ');
	const bisonKernels = xml
		.slice(xml.indexOf('<automaton>'))
		.split('<state number="')
		.slice(1)
		.map((chunk) => {
			const itemset = chunk.slice(chunk.indexOf('<itemset>'), chunk.indexOf('</itemset>'));
			return [...itemset.matchAll(/<item rule-number="(\d+)" dot="(\d+)"/g)]
				.filter((match) => match[2] !== '0' || match[1] === '0')
				.map((match) => `${Number(match[1]) + 1}.${match[2]}`)
				.sort()
				.join(' ');
		});
	const bisonStateOf = new Map(bisonKernels.map((kernel, state) => [kernel, state]));
	if (report.states.length !== tables.stateCount) {
		addMismatch(`Bison builds ${report.states.length} states, and the tables have ${tables.stateCount}.`);
	}
	const stateMap = automaton.states.map((_, state) => bisonStateOf.get(kernelOf(state)) ?? -1);
	if (stateMap.includes(-1)) addMismatch('Every state must have a Bison state with the same kernel.');
	if (mismatches.length > 0) return mismatches;

	for (let state = 0; state < tables.stateCount; state++) {
		const expected = report.states[stateMap[state]];
		if (state === tables.finalState) {
			if (!expected.isAccepting) addMismatch('The final state must accept in the Bison report.');
			continue;
		}
		const actions = new Map<number, string>();
		for (const [terminal, target] of expected.shifts) actions.set(terminal, `shift ${target}`);
		for (const terminal of expected.errors) actions.set(terminal, 'error');
		for (const [terminal, rule] of expected.reductions) actions.set(terminal, `reduce ${rule}`);
		const defaultAction = expected.defaultReduction === 0 ? 'error' : `reduce ${expected.defaultReduction}`;
		for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
			const action = actionFor(tables, state, terminal);
			const text = action === acceptAction
				? `shift ${stateMap[tables.finalState]}`
				: action === errorAction
				? 'error'
				: action > 0
				? `shift ${stateMap[action]}`
				: `reduce ${ruleMap[-action]}`;
			const expectedText = actions.get(symbolMap[terminal]) ?? defaultAction;
			if (text !== expectedText) {
				addMismatch(`state ${state}, terminal ${tables.symbolNames[terminal]}: ${text} against ${expectedText}`);
			}
		}
		const defaultReduction = defaultReductionOf(tables, state);
		if ((defaultReduction === 0 ? 0 : ruleMap[defaultReduction]) !== expected.defaultReduction) {
			addMismatch(`state ${state}: the default reduction differs`);
		}
		const gotos = Array.from(
			nonterminalsWithGoto(tables, state),
			(nonterminal) => `${symbolMap[nonterminal]}:${stateMap[gotoFor(tables, state, nonterminal)]}`,
		).sort();
		const expectedGotos = expected.gotos.map(([nonterminal, target]) => `${nonterminal}:${target}`).sort();
		if (gotos.join() !== expectedGotos.join()) addMismatch(`state ${state}: gotos ${gotos} against ${expectedGotos}`);
	}
	return mismatches;
}

/** The production texts of each rule in a Bison report, in the order of the report. */
export function reportProductions(xml: string): Map<string, string[]> {
	const report = readReport(xml);
	const result = new Map<string, string[]>();
	for (let rule = 2; rule < report.rules.length; rule++) {
		const { leftSide, rightSide } = report.rules[rule];
		const name = symbolNameOf(report.symbolNames[leftSide]);
		const right = rightSide.map((symbol) => symbolNameOf(report.symbolNames[symbol])).join(' ');
		const list = result.get(name) ?? [];
		list.push(`${name}: ${right}`);
		result.set(name, list);
	}
	return result;
}

/**
 * The rules of a changed grammar that must still equal the rules that Bison reads from gram.y: every rule that no change touches.
 * It returns the rules whose productions differ in text or in order. `%prec` is not part of the text.
 */
export function findChangedProductions(
	grammar: Grammar,
	bisonProductions: ReadonlyMap<string, readonly string[]>,
	changedRules: ReadonlySet<string>,
): string[] {
	const ours = new Map<string, string[]>();
	for (const item of grammar.productions) {
		const list = ours.get(item.ruleName) ?? [];
		list.push(`${item.ruleName}: ${item.symbols.map(symbolNameOf).join(' ')}`);
		ours.set(item.ruleName, list);
	}
	return [...bisonProductions].filter(([name, texts]) =>
		!changedRules.has(name) && ours.get(name)?.join('\n') !== texts.join('\n')
	).map(([name]) => name);
}
