import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { grammarPath } from '../../dialects/postgres/import/bison.ts';
import { tables } from '../../dialects/postgres/src/generated/tables.ts';
import { bisonPath, readReport, runBison, symbolNameOf } from '../../generator/bison/bison.ts';
import {
	compareWithBisonReport,
	findChangedProductions,
	renderBisonGrammar,
	reportProductions,
} from '../../generator/bison/compare.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables, loadDefinition } from '../../generator/main.ts';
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

const skip = existsSync(bisonPath)
	? false
	: `Bison is not installed at ${bisonPath}. Set BISON to the path of Bison 3.8.2.`;
const compiled = compileGrammar(await loadDefinition('dialects/postgres/grammar/index.ts'));
/** The rules that a change set of the Postgres dialect touches. Only the other rules must equal gram.y. */
const changedRules = new Set([...compiled.changedRules.keys(), ...compiled.addedRules, ...compiled.removedRules]);
let postgresReport: string | undefined;
const bisonReport = (): string => (postgresReport ??= runBison(grammarPath).report);

test('the tables give the same actions and gotos as the Bison report', {
	skip: skip
		|| (changedRules.size > 0 && 'The grammar has changes. The tests below compare the rules that no change touches.'),
}, () => {
	const report = readReport(bisonReport());
	const mismatches: string[] = [];
	const addMismatch = (text: string): void => {
		if (mismatches.length < 20) {
			mismatches.push(text);
		}
	};

	assert.equal(report.states.length, tables.stateCount);
	assert.equal(report.rules.length, tables.ruleCount + 1);
	for (let symbol = 0; symbol < tables.symbolNames.length; symbol++) {
		if (symbol !== 2 && tables.symbolNames[symbol] !== symbolNameOf(report.symbolNames[symbol])) {
			addMismatch(`symbol ${symbol}: ${tables.symbolNames[symbol]} against ${report.symbolNames[symbol]}`);
		}
	}
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		const expected = report.rules[rule];
		const rightSide = [...rightSideOfRule(tables, rule)];
		if (
			tables.r1[rule] !== expected.leftSide || tables.r2[rule] !== expected.rightSide.length
			|| rightSide.join() !== expected.rightSide.join()
		) {
			addMismatch(`rule ${rule}: the left side, the length or the right side differ`);
		}
	}

	let shiftCount = 0;
	let gotoCount = 0;
	let errorCount = 0;
	for (let state = 0; state < tables.stateCount; state++) {
		const expected = report.states[state];
		if (state === tables.finalState) {
			assert.ok(expected.isAccepting, 'The final state of the tables must accept in the Bison report.');
			continue;
		}
		assert.ok(!expected.isAccepting, `State ${state} accepts in the Bison report, but it is not the final state.`);

		const actions = new Map<number, number>();
		for (const [terminal, target] of expected.shifts) {
			actions.set(terminal, target === tables.finalState ? acceptAction : target);
		}
		for (const terminal of expected.errors) {
			actions.set(terminal, errorAction);
		}
		for (const [terminal, rule] of expected.reductions) {
			actions.set(terminal, -rule);
		}
		const defaultAction = expected.defaultReduction === 0 ? errorAction : -expected.defaultReduction;
		for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
			const action = actionFor(tables, state, terminal);
			const expectedAction = actions.get(terminal) ?? defaultAction;
			if (action !== expectedAction) {
				addMismatch(`state ${state}, terminal ${tables.symbolNames[terminal]}: ${action} against ${expectedAction}`);
			}
		}
		if (defaultReductionOf(tables, state) !== expected.defaultReduction) {
			addMismatch(
				`state ${state}: default reduction ${defaultReductionOf(tables, state)} against ${expected.defaultReduction}`,
			);
		}

		const expectedGotos = expected.gotos.map(([nonterminal]) => nonterminal).sort((a, b) => a - b);
		if ([...nonterminalsWithGoto(tables, state)].join() !== expectedGotos.join()) {
			addMismatch(`state ${state}: the goto list differs`);
		}
		for (const [nonterminal, target] of expected.gotos) {
			const actual = gotoFor(tables, state, nonterminal);
			if (actual !== target) {
				addMismatch(`state ${state}, goto ${tables.symbolNames[nonterminal]}: ${actual} against ${target}`);
			}
		}
		shiftCount += expected.shifts.length;
		gotoCount += expected.gotos.length;
		errorCount += expected.errors.length;
	}

	assert.deepEqual(mismatches, []);
	// The counts of Bison 3.8.2 for REL_19_0. They prove that the report reader found the actions.
	assert.deepEqual({ shiftCount, gotoCount, errorCount }, { shiftCount: 481518, gotoCount: 16675, errorCount: 181 });
});

test(
	'every rule that no change touches has the productions that Bison reads from gram.y, and every token keeps its number',
	{ skip },
	() => {
		const report = readReport(bisonReport());
		assert.deepEqual(findChangedProductions(compiled.grammar, reportProductions(bisonReport()), changedRules), []);
		const postgresTokens = report.symbolNames.slice(3, report.symbolNames.indexOf('$accept')).map(symbolNameOf);
		assert.deepEqual(tables.symbolNames.slice(3, 3 + postgresTokens.length), postgresTokens);
	},
);

test('the tables equal the parser that Bison builds from the rules of the dialect, changes included', { skip }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-dialect-bison-'));
	try {
		const path = join(dir, 'grammar.y');
		writeFileSync(path, renderBisonGrammar(compiled.grammar));
		assert.deepEqual(
			compareWithBisonReport(buildTables(compiled.grammar).automaton, tables, runBison(path).report),
			[],
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function recognize(grammar: Tables, tokens: readonly number[]): { isAccepted: boolean; errorIndex: number } {
	const stack = [0];
	let index = 0;
	for (;;) {
		const action = actionFor(grammar, stack[stack.length - 1], tokens[index]);
		if (action === acceptAction) {
			return { isAccepted: true, errorIndex: -1 };
		}
		if (action === errorAction) {
			return { isAccepted: false, errorIndex: index };
		}
		if (action > 0) {
			stack.push(action);
			index++;
		} else {
			const rule = -action;
			stack.length -= grammar.r2[rule];
			stack.push(gotoFor(grammar, stack[stack.length - 1], grammar.r1[rule]));
		}
	}
}

function tokenize(text: string): number[] {
	const names = text.split(/\s+/).filter(Boolean).map((word) => (/^\d+$/.test(word) ? 'ICONST' : word));
	return [...names, '$end'].map((name) => {
		const symbol = tables.symbolNames.indexOf(name);
		assert.ok(symbol >= 0 && symbol < tables.terminalCount, `${name} is no terminal of the tables.`);
		return symbol;
	});
}

test('a recognizer on the tables accepts and rejects statements', () => {
	assert.deepEqual(recognize(tables, tokenize('SELECT 1')), { isAccepted: true, errorIndex: -1 });
	assert.deepEqual(recognize(tables, tokenize('SELECT 1 ;')), { isAccepted: true, errorIndex: -1 });
	assert.deepEqual(recognize(tables, tokenize('SELECT FROM WHERE')), { isAccepted: false, errorIndex: 2 });
});
