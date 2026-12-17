import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileGrammar } from '../../generator/compile.ts';
import { buildTables } from '../../generator/main.ts';
import { baseGrammar, bindsLike, choice, continueRule, left, nothing, rule, sequence, token, type BaseGrammar, type GrammarModule } from '../../generator/rules.ts';
import { grammarOf, Parser, terminalOf, type CstElement, type CstToken, type Tables } from '../../shared/parser/index.ts';

function parseKinds(tables: Tables, kinds: readonly string[]): string | null {
	const grammar = grammarOf(tables);
	const parser = new Parser(grammar);
	let offset = 0;
	for (const kind of kinds) {
		const token: CstToken = { type: 'token', kind, tokenClass: 'keyword', start: offset, end: offset + 1, leading: [], isMissing: false };
		offset += 2;
		if (!parser.push(terminalOf(grammar, kind), token)) return null;
	}
	return parser.pushEnd(offset) && parser.root !== null ? shape(parser.root) : null;
}

function shape(element: CstElement): string {
	if (element.type === 'token') return element.kind;
	return `${element.kind}(${element.children.map(shape).join(' ')})`;
}

const NUM = token('NUM');
const PLUS = token('PLUS');
const STAR = token('STAR');
const X = token('X');
const LOW = token('LOW');
const HIGH = token('HIGH');
const T = token('T');
const e = rule(() => choice(sequence(e, PLUS, e), sequence(e, STAR, e), sequence(e, STAR, PLUS, e), NUM));
const a = rule(() => bindsLike(HIGH, T));
const b = rule(() => bindsLike(LOW, T));
const reduceStart = rule(() => choice(sequence(a, X), sequence(b, X)));

function grammarOfRules(module: GrammarModule, start: BaseGrammar['start'], conflictRules: BaseGrammar['conflictRules'], extra: Partial<BaseGrammar> = {}): BaseGrammar {
	return baseGrammar({ modules: [module], start, precedence: [left(LOW), left(PLUS), left(STAR), left(HIGH)], expectedConflicts: 0, conflictRules, ...extra });
}

test('with the Lemon rules, a rule takes the precedence of its left-most terminal that has one', () => {
	const module = { e, NUM, PLUS, STAR, LOW, HIGH };
	const input = ['NUM', 'STAR', 'PLUS', 'NUM', 'STAR', 'NUM'];
	// The rule `e STAR PLUS e` binds like STAR with the Lemon rules and like PLUS with the Bison rules.
	const lemon = buildTables(compileGrammar(grammarOfRules(module, e, 'lemon')).grammar).tables;
	assert.equal(parseKinds(lemon, input), 'e(e(e(NUM) STAR PLUS e(NUM)) STAR e(NUM))');
	const bison = buildTables(compileGrammar(grammarOfRules(module, e, 'bison')).grammar).tables;
	assert.equal(parseKinds(bison, input), 'e(e(NUM) STAR PLUS e(e(NUM) STAR e(NUM)))');
});

test('with the Lemon rules, a reduce/reduce conflict goes to the rule with the higher precedence', () => {
	const module = { reduceStart, a, b, T, X, LOW, HIGH, PLUS, STAR };
	const tables = buildTables(compileGrammar(grammarOfRules(module, reduceStart, 'lemon')).grammar).tables;
	assert.equal(parseKinds(tables, ['T', 'X']), 'reduceStart(a(T) X)');
	assert.throws(() => buildTables(compileGrammar(grammarOfRules(module, reduceStart, 'bison')).grammar), /reduce\/reduce/);
});

const CALL = token('CALL');
const LP = token('LP');
const RP = token('RP');
const ANY = token('ANY');
const Y = token('Y');
const call = rule(() => sequence(CALL, LP, args, RP));
const args = rule(() => choice(nothing, sequence(args, ANY), sequence(args, LP, args, RP)));

test('the wildcard matches a token that has no action, but not the end of the input', () => {
	const module = { call, args, CALL, LP, RP, ANY, Y, LOW, HIGH, PLUS, STAR };
	const tables = buildTables(compileGrammar(grammarOfRules(module, call, 'lemon', { wildcard: ANY })).grammar).tables;
	assert.equal(tables.symbolNames[tables.wildcard!], 'ANY');
	assert.equal(parseKinds(tables, ['CALL', 'LP', 'Y', 'LP', 'CALL', 'RP', 'RP']), 'call(CALL LP args(args(args() Y) LP args(args() CALL) RP) RP)');
	assert.equal(parseKinds(tables, ['CALL', 'Y']), null);
	assert.equal(parseKinds(tables, ['CALL', 'LP', 'Y']), null);
});

const first = token('FIRST');
const second = token('SECOND');
const statement = rule(() => choice(sequence(first, NUM), nothing));
const moreStatements = continueRule(statement, () => sequence(second, NUM));

test('a rule part adds alternatives after the alternatives of the places above it', () => {
	const module = { statement, moreStatements, first, second, NUM, LOW, HIGH, PLUS, STAR };
	const { grammar } = compileGrammar(grammarOfRules(module, statement, 'lemon'));
	assert.deepEqual(
		grammar.productions.map((production) => production.text),
		['statement: FIRST NUM', 'statement: %empty', 'statement: SECOND NUM'],
	);
	assert.equal(parseKinds(buildTables(grammar).tables, ['SECOND', 'NUM']), 'statement(SECOND NUM)');
});
