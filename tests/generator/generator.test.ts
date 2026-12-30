import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { postgresGrammar } from '../../dialects/postgres/grammar/postgres.ts';
import { grammarPath } from '../../dialects/postgres/import/bison.ts';
import { bisonPath, readParserArrays, readReport, runBison, symbolNameOf } from '../../generator/bison/bison.ts';
import { compileGrammar } from '../../generator/compile.ts';
import { readGrammar } from '../../generator/grammar-reader.ts';
import { actionOf, type Automaton } from '../../generator/lalr.ts';
import { buildTables, findLookupMismatches } from '../../generator/main.ts';
import { productionHash } from '../../generator/writer.ts';
import { actionFor, defaultReductionOf, gotoFor, type Tables } from '../../shared/parser/tables.ts';

const skip = existsSync(bisonPath)
	? false
	: `Bison is not installed at ${bisonPath}. Set BISON to the path of Bison 3.8.2.`;

/** The kernel of each state in the Bison XML report, as sorted `rule.dot` keys with the rule numbers of the tables. */
function readReportKernels(xml: string): string[] {
	const automaton = xml.slice(xml.indexOf('<automaton>'));
	return automaton
		.split('<state number="')
		.slice(1)
		.map((chunk) => {
			const itemset = chunk.slice(chunk.indexOf('<itemset>'), chunk.indexOf('</itemset>'));
			const kernel: string[] = [];
			for (const match of itemset.matchAll(/<item rule-number="(\d+)" dot="(\d+)"/g)) {
				if (match[2] !== '0' || match[1] === '0') {
					kernel.push(`${Number(match[1]) + 1}.${match[2]}`);
				}
			}
			return kernel.sort().join(' ');
		});
}

function kernelOf(automaton: Automaton, state: number): string {
	return [...automaton.states[state].kernel]
		.map((item) => {
			const rule = automaton.itemRules[item];
			return `${rule}.${item - automaton.ruleItemStarts[rule]}`;
		})
		.sort()
		.join(' ');
}

interface Comparison {
	readonly mismatches: string[];
	/** For each state of the automaton, the Bison state with the same kernel. */
	readonly bisonStates: number[];
}

/** Compares the automaton with Bison's XML report. States are matched by their kernel item sets. */
function compareWithReport(automaton: Automaton, xml: string): Comparison {
	const report = readReport(xml);
	const { grammar } = automaton;
	const mismatches: string[] = [];
	const addMismatch = (text: string): void => {
		if (mismatches.length < 20) {
			mismatches.push(text);
		}
	};

	for (let symbol = 0; symbol < grammar.symbolNames.length; symbol++) {
		if (symbol !== 2 && grammar.symbolNames[symbol] !== report.symbolNames[symbol]) {
			addMismatch(`symbol ${symbol}: ${grammar.symbolNames[symbol]} against ${report.symbolNames[symbol]}`);
		}
	}
	if (report.rules.length !== grammar.ruleCount + 1) {
		addMismatch(`${grammar.ruleCount} rules against ${report.rules.length - 1}`);
	}
	for (let rule = 1; rule < report.rules.length; rule++) {
		const expected = report.rules[rule];
		if (
			grammar.ruleLeftSides[rule] !== expected.leftSide
			|| grammar.ruleRightSides[rule]?.join() !== expected.rightSide.join()
		) {
			addMismatch(`rule ${rule}: the left side or the right side differ`);
		}
	}

	const bisonStateByKernel = new Map(readReportKernels(xml).map((kernel, state) => [kernel, state]));
	if (bisonStateByKernel.size !== report.states.length || automaton.states.length !== report.states.length) {
		addMismatch(`${automaton.states.length} states against ${report.states.length} states in the Bison report`);
	}
	const bisonStates = automaton.states.map((_, state) => bisonStateByKernel.get(kernelOf(automaton, state)) ?? -1);
	bisonStates.forEach((bisonState, state) => {
		if (bisonState < 0) {
			addMismatch(`state ${state} has a kernel that no Bison state has: ${kernelOf(automaton, state)}`);
		}
	});
	if (mismatches.length > 0) {
		return { mismatches, bisonStates };
	}

	const describe = (
		action: number,
		isShift: boolean,
	): string => (isShift ? `shift ${action}` : action < 0 ? `reduce ${-action}` : 'error');
	for (let state = 0; state < automaton.states.length; state++) {
		const mine = automaton.states[state];
		const expected = report.states[bisonStates[state]];
		if (state === automaton.finalState) {
			if (!expected.isAccepting) {
				addMismatch(`state ${state} is the final state, but Bison state ${bisonStates[state]} does not accept`);
			}
			continue;
		}
		if (expected.isAccepting) {
			addMismatch(`Bison state ${bisonStates[state]} accepts, but state ${state} is not the final state`);
		}
		if (mine.defaultReduction !== expected.defaultReduction) {
			addMismatch(`state ${state}: default reduction ${mine.defaultReduction} against ${expected.defaultReduction}`);
		}
		if ([...mine.errors].sort().join() !== [...expected.errors].sort().join()) {
			addMismatch(`state ${state}: the %nonassoc errors ${[...mine.errors]} against ${expected.errors}`);
		}

		const expectedActions = new Map<number, string>();
		for (const [terminal, target] of expected.shifts) {
			expectedActions.set(terminal, `shift ${target}`);
		}
		for (const terminal of expected.errors) {
			expectedActions.set(terminal, 'error');
		}
		for (const [terminal, rule] of expected.reductions) {
			expectedActions.set(terminal, `reduce ${rule}`);
		}
		const expectedDefault = expected.defaultReduction === 0 ? 'error' : `reduce ${expected.defaultReduction}`;
		for (let terminal = 0; terminal < grammar.terminalCount; terminal++) {
			const action = mine.actionRow[terminal];
			const text = action > 0
				? describe(bisonStates[action], true)
				: describe(actionOf(automaton, state, terminal), false);
			const expectedText = expectedActions.get(terminal) ?? expectedDefault;
			if (text !== expectedText) {
				addMismatch(`state ${state}, terminal ${grammar.symbolNames[terminal]}: ${text} against ${expectedText}`);
			}
		}

		const gotos: string[] = [];
		mine.transitionSymbols.forEach((symbol, index) => {
			if (symbol >= grammar.terminalCount) {
				gotos.push(`${symbol}:${bisonStates[mine.transitionTargets[index]]}`);
			}
		});
		const expectedGotos = expected.gotos.map(([symbol, target]) => `${symbol}:${target}`);
		if (gotos.sort().join() !== expectedGotos.sort().join()) {
			addMismatch(`state ${state}: gotos ${gotos} against ${expectedGotos}`);
		}
	}
	return { mismatches, bisonStates };
}

/** Bison's packed arrays, in the shape that `actionFor` and `gotoFor` read. */
function bisonTables(parserSource: string): Tables {
	const arrays = readParserArrays(parserSource);
	return arrays as unknown as Tables;
}

const postgres = (): ReturnType<typeof buildTables> => buildTables(compileGrammar(postgresGrammar).grammar);

test('the automaton of the imported rules equals the automaton that Bison builds from gram.y', { skip }, () => {
	const { automaton } = postgres();
	const { mismatches, bisonStates } = compareWithReport(automaton, runBison(grammarPath).report);
	assert.deepEqual(mismatches, []);
	assert.equal(automaton.states.length, 6574);
	const renumbered = bisonStates.filter((bisonState, state) => bisonState !== state).length;
	assert.equal(renumbered, 0, 'Every state must have the number of the Bison state with the same kernel.');
});

test('the packed tables of the imported rules give the same lookups as the automaton', () => {
	const { automaton, tables } = postgres();
	assert.deepEqual(findLookupMismatches(automaton, tables), []);
	for (let state = 0; state < tables.stateCount; state++) {
		assert.equal(defaultReductionOf(tables, state), automaton.states[state].defaultReduction);
	}
});

const smallGrammars: Record<string, string> = {
	'dangling else with %nonassoc': `
%token IF THEN ELSE EXPR OTHER
%nonassoc THEN
%nonassoc ELSE
%%
stmt: IF EXPR THEN stmt
    | IF EXPR THEN stmt ELSE stmt
    | OTHER
    ;
`,
	'expressions with %left and %right': `
%token NUM
%left '+' '-'
%left '*' '/'
%right '^'
%%
exp: exp '+' exp | exp '-' exp | exp '*' exp | exp '/' exp | exp '^' exp
   | '(' exp ')' | NUM ;
`,
	'a %nonassoc comparison chain': `
%token NUM EQ
%nonassoc '<' '>' EQ
%left '+'
%%
exp: exp '<' exp | exp '>' exp | exp EQ exp | exp '+' exp | NUM ;
`,
	'unary minus with %prec': `
%token NUM
%left '-' '+'
%left '*'
%precedence NEG
%%
exp: exp '-' exp | exp '+' exp | exp '*' exp | '-' exp %prec NEG | NUM ;
`,
	'an expected conflict, %empty and the error token': `
%token IF THEN ELSE OTHER
%expect 1
%%
program: %empty { const char *text = "}"; char brace = '}'; /* } */ }
       | program stmt ';'
       | program error ';'
       ;
stmt: IF OTHER THEN stmt | IF OTHER THEN stmt ELSE stmt | OTHER ;
%%
int helper(void) { return 0; }
`,
};

for (const [name, source] of Object.entries(smallGrammars)) {
	test(`the tables of a small grammar equal Bison's: ${name}`, { skip }, () => {
		const dir = mkdtempSync(join(tmpdir(), 'open-grammar-generator-'));
		try {
			const path = join(dir, 'grammar.y');
			writeFileSync(path, source);
			const { automaton, tables } = buildTables(readGrammar(source));
			const output = runBison(path);
			assert.deepEqual(compareWithReport(automaton, output.report).mismatches, []);
			assert.deepEqual(findLookupMismatches(automaton, tables), []);

			const expected = bisonTables(output.parserSource);
			assert.equal(tables.stateCount, expected.stateCount);
			assert.equal(tables.finalState, expected.finalState);
			assert.deepEqual(
				tables.symbolNames.slice(3),
				readParserArrays(output.parserSource).names.slice(3).map(symbolNameOf),
			);
			for (let state = 0; state < tables.stateCount; state++) {
				assert.equal(
					defaultReductionOf(tables, state),
					defaultReductionOf(expected, state),
					`default reduction of state ${state}`,
				);
				for (let terminal = 0; terminal < tables.terminalCount; terminal++) {
					assert.equal(
						actionFor(tables, state, terminal),
						actionFor(expected, state, terminal),
						`state ${state}, terminal ${terminal}`,
					);
				}
				for (
					const nonterminal of automaton.states[state].transitionSymbols.filter((symbol) =>
						symbol >= tables.terminalCount
					)
				) {
					assert.equal(
						gotoFor(tables, state, nonterminal),
						gotoFor(expected, state, nonterminal),
						`state ${state}, goto ${nonterminal}`,
					);
				}
			}
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
}

test('an unresolved conflict stops the build and names the rules', () => {
	const source = `
%token IF THEN ELSE OTHER
%%
stmt: IF OTHER THEN stmt | IF OTHER THEN stmt ELSE stmt | OTHER ;
`;
	assert.throws(
		() => buildTables(readGrammar(source)),
		/1 shift\/reduce and 0 reduce\/reduce conflicts[\s\S]*shift\/reduce on ELSE: stmt: IF OTHER THEN stmt \(line 4\)/,
	);
});

test('a production hash ignores whitespace and comments, but not code or string text', () => {
	const hashOf = (rules: string): string => productionHash(readGrammar(`%token A B\n%%\n${rules}\n`).productions[0]);
	const original = hashOf('s: A B { $$ = f($1, "a  b"); } ;');
	assert.equal(hashOf('s:\n\tA\n\tB\n\t{\n\t\t/* comment */\n\t\t$$ = f( $1 , "a  b" ); // more\n\t}\n;'), original);
	assert.notEqual(hashOf('s: A B { $$ = f($1, "a b"); } ;'), original);
	assert.notEqual(hashOf('s: A B { $$ = g($1, "a  b"); } ;'), original);
	assert.notEqual(hashOf('s: B A { $$ = f($1, "a  b"); } ;'), original);
});
