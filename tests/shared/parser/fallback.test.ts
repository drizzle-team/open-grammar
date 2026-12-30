import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGrammar } from '../../../generator/grammar-reader.ts';
import { buildTables } from '../../../generator/main.ts';
import {
	advanceStates,
	type CstNode,
	type CstToken,
	expectedTerminals,
	grammarOf,
	Parser,
	terminalOf,
} from '../../../shared/parser/index.ts';

// KEY falls back to ID. After SHOW, the optional name has a default reduction to empty, so a keyword that
// tried its fallback only after an error would already have taken that reduction.
const { tables } = buildTables(readGrammar(`
%token ID KEY SHOW
%fallback ID KEY
%%
stmt: SHOW opt_name ';'
    | KEY ID ';'
    | ID '=' ID ';'
    ;
opt_name: ID | %empty ;
`));
const grammar = grammarOf(tables);

function parseKinds(kinds: readonly string[]): CstNode | null {
	const parser = new Parser(grammar);
	let offset = 0;
	for (const kind of kinds) {
		const token: CstToken = {
			type: 'token',
			kind,
			tokenClass: 'keyword',
			start: offset,
			end: offset + 1,
			leading: [],
			isMissing: false,
		};
		offset += 2;
		if (!parser.push(terminalOf(grammar, kind), token)) return null;
	}
	return parser.pushEnd(offset) ? parser.root : null;
}

function shape(element: CstNode | CstToken): string {
	if (element.type === 'token') return element.kind;
	return `${element.kind}(${element.children.map((child) => shape(child)).join(' ')})`;
}

test('a keyword with an action is parsed as the keyword', () => {
	const root = parseKinds(['KEY', 'ID', ';']);
	assert.ok(root !== null);
	assert.equal(shape(root), 'stmt(KEY ID ;)');
});

test('a keyword without an action falls back to the identifier and keeps its kind', () => {
	assert.equal(shape(parseKinds(['ID', '=', 'KEY', ';'])!), 'stmt(ID = KEY ;)');
	assert.equal(shape(parseKinds(['KEY', 'KEY', ';'])!), 'stmt(KEY KEY ;)');
	assert.equal(shape(parseKinds(['SHOW', 'KEY', ';'])!), 'stmt(SHOW opt_name(KEY) ;)');
	assert.equal(shape(parseKinds(['SHOW', ';'])!), 'stmt(SHOW opt_name() ;)');
});

test('a token without a fallback still fails', () => {
	assert.equal(parseKinds(['SHOW', 'SHOW', ';']), null);
	assert.equal(parseKinds(['KEY', ';']), null);
});

test('the expected set and the trial functions know the fallback', () => {
	const parser = new Parser(grammar);
	const show: CstToken = {
		type: 'token',
		kind: 'SHOW',
		tokenClass: 'keyword',
		start: 0,
		end: 4,
		leading: [],
		isMissing: false,
	};
	assert.ok(parser.push(terminalOf(grammar, 'SHOW'), show));
	const names = expectedTerminals(tables, parser.states, parser.depth).map((terminal) => tables.symbolNames[terminal]);
	assert.deepEqual(names.sort(), [';', 'ID', 'KEY']);
	assert.ok(parser.wouldShift(terminalOf(grammar, 'KEY')));
	assert.ok(advanceStates(tables, parser.states.slice(0, parser.depth), parser.depth, terminalOf(grammar, 'KEY')) > 0);
});
