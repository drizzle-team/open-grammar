import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tables } from '../../../dialects/postgres/src/generated/tables.ts';
import {
	type CstElement,
	type CstNode,
	cstText,
	type CstToken,
	grammarOf,
	lineColumnAt,
	Parser,
	terminalOf,
} from '../../../shared/parser/index.ts';

const grammar = grammarOf(tables);

interface HandInput {
	readonly source: string;
	readonly tokens: CstToken[];
	readonly terminals: number[];
}

/** Builds tokens by hand from pairs of terminal name and text. The texts are joined with one space, which becomes leading trivia. */
function handInput(pairs: readonly (readonly [string, string])[]): HandInput {
	let source = '';
	const tokens: CstToken[] = [];
	const terminals: number[] = [];
	for (const [kind, text] of pairs) {
		const leading = source.length === 0
			? []
			: [{ kind: 'whitespace' as const, start: source.length, end: source.length + 1 }];
		if (source.length > 0) source += ' ';
		tokens.push({
			type: 'token',
			kind,
			tokenClass: 'keyword',
			start: source.length,
			end: source.length + text.length,
			leading,
			isMissing: false,
		});
		terminals.push(terminalOf(grammar, kind));
		source += text;
	}
	return { source, tokens, terminals };
}

function feed(parser: Parser, input: HandInput, from = 0, to = input.tokens.length): number {
	for (let index = from; index < to; index++) {
		if (!parser.push(input.terminals[index], input.tokens[index])) return index;
	}
	return -1;
}

function parseHand(input: HandInput): CstNode {
	const parser = new Parser(grammar);
	assert.equal(feed(parser, input), -1);
	assert.ok(parser.pushEnd(input.source.length));
	assert.ok(parser.root !== null);
	return parser.root;
}

function findAll(element: CstElement, kind: string, found: CstNode[] = []): CstNode[] {
	if (element.type === 'node') {
		if (element.kind === kind) found.push(element);
		for (const child of element.children) findAll(child, kind, found);
	}
	return found;
}

function childKinds(node: CstNode): string[] {
	return node.children.map((child) => child.kind);
}

const selectList = handInput([
	['SELECT', 'SELECT'],
	['IDENT', 'a'],
	[',', ','],
	['IDENT', 'b'],
	[',', ','],
	['IDENT', 'c'],
	['FROM', 'FROM'],
	['IDENT', 't'],
]);

test('a list rule gives one flat node', () => {
	const root = parseHand(selectList);
	assert.equal(root.kind, 'parse_toplevel');
	const [list] = findAll(root, 'target_list');
	assert.deepEqual(childKinds(list), ['target_el', ',', 'target_el', ',', 'target_el']);
	assert.equal(list.start, 7);
	assert.equal(list.end, 16);
	assert.equal(tables.symbolNames[tables.r1[list.production]], 'target_list');
	assert.equal(findAll(root, 'target_list').length, 1);
});

test('an empty production gives a node without children at the start of the next token', () => {
	const root = parseHand(selectList);
	const [allClause] = findAll(root, 'opt_all_clause');
	assert.deepEqual(allClause.children, []);
	assert.equal(allClause.start, 7);
	assert.equal(allClause.end, 7);
	const [whereClause] = findAll(root, 'where_clause');
	assert.equal(whereClause.start, selectList.source.length);
	assert.equal(whereClause.end, selectList.source.length);
});

test('expressions keep their nesting', () => {
	const isNull = parseHand(
		handInput([
			['SELECT', 'SELECT'],
			['IDENT', 'a'],
			['+', '+'],
			['IDENT', 'b'],
			['IS', 'IS'],
			['NULL_P', 'NULL'],
		]),
	);
	const [outer] = findAll(isNull, 'a_expr');
	assert.deepEqual(childKinds(outer), ['a_expr', 'IS', 'NULL_P']);
	assert.deepEqual(childKinds(outer.children[0] as CstNode), ['a_expr', '+', 'a_expr']);

	const casts = parseHand(
		handInput([
			['SELECT', 'SELECT'],
			['IDENT', 'a'],
			['TYPECAST', '::'],
			['IDENT', 'int'],
			['TYPECAST', '::'],
			['IDENT', 'text'],
		]),
	);
	const [cast] = findAll(casts, 'a_expr');
	assert.deepEqual(childKinds(cast), ['a_expr', 'TYPECAST', 'Typename']);
	assert.deepEqual(childKinds(cast.children[0] as CstNode), ['a_expr', 'TYPECAST', 'Typename']);
});

test('the CST holds every token and its leading trivia', () => {
	const root = parseHand(selectList);
	assert.equal(cstText(selectList.source, root), selectList.source);
});

test('a token without an action stops the parser and keeps the stacks', () => {
	const input = handInput([
		['SELECT', 'SELECT'],
		['IDENT', 'a'],
		[')', ')'],
	]);
	const parser = new Parser(grammar);
	assert.equal(feed(parser, input), 2);
	const stacked = parser.elements.slice(1, parser.depth);
	assert.equal(stacked.map((element) => cstText(input.source, element)).join(''), 'SELECT a');
	assert.equal(parser.states.length >= parser.depth, true);
});

test('wouldShift tests a terminal without a change of the parser', () => {
	const parser = new Parser(grammar);
	feed(parser, selectList, 0, 2);
	const depth = parser.depth;
	const states = parser.states.slice(0, depth);
	assert.equal(parser.wouldShift(terminalOf(grammar, ',')), true);
	assert.equal(parser.wouldShift(terminalOf(grammar, 'FROM')), true);
	assert.equal(parser.wouldShift(terminalOf(grammar, ')')), false);
	assert.equal(parser.depth, depth);
	assert.deepEqual(parser.states.slice(0, depth), states);
});

test('a restored snapshot parses on as before, also in the middle of a list', () => {
	const parser = new Parser(grammar);
	// The snapshot is taken after "SELECT a , b", inside the target list.
	assert.equal(feed(parser, selectList, 0, 4), -1);
	const snapshot = parser.snapshot();

	assert.equal(feed(parser, selectList, 4), -1);
	assert.ok(parser.pushEnd(selectList.source.length));
	const first = parser.root as CstNode;
	const firstText = cstText(selectList.source, first);
	const firstList = childKinds(findAll(first, 'target_list')[0]);

	parser.restore(snapshot);
	assert.equal(feed(parser, selectList, 4), -1);
	assert.ok(parser.pushEnd(selectList.source.length));
	const second = parser.root as CstNode;

	assert.equal(cstText(selectList.source, first), firstText);
	assert.deepEqual(childKinds(findAll(first, 'target_list')[0]), firstList);
	assert.equal(cstText(selectList.source, second), selectList.source);
	assert.deepEqual(childKinds(findAll(second, 'target_list')[0]), ['target_el', ',', 'target_el', ',', 'target_el']);

	// A snapshot can be restored more than once, and a different rest can follow.
	parser.restore(snapshot);
	assert.ok(parser.pushEnd(selectList.tokens[3].end));
	assert.deepEqual(childKinds(findAll(parser.root as CstNode, 'target_list')[0]), ['target_el', ',', 'target_el']);
	assert.deepEqual(childKinds(findAll(second, 'target_list')[0]), ['target_el', ',', 'target_el', ',', 'target_el']);
});

test('lineColumnAt counts lines and columns from 1', () => {
	const source = 'a\nbc\r\nd\re';
	assert.deepEqual(lineColumnAt(source, 0), { line: 1, column: 1 });
	assert.deepEqual(lineColumnAt(source, 3), { line: 2, column: 2 });
	assert.deepEqual(lineColumnAt(source, 6), { line: 3, column: 1 });
	assert.deepEqual(lineColumnAt(source, 8), { line: 4, column: 1 });
	assert.deepEqual(lineColumnAt(source, source.length), { line: 4, column: 2 });
});
