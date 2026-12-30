import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, postgresDialect, tokenize } from '../../dialects/postgres/src/dialect.ts';
import {
	type CstElement,
	type CstNode,
	cstText,
	type CstToken,
	type Dialect,
	type ParseResult,
	parseWith,
} from '../../shared/parser/index.ts';

function rebuild(result: ParseResult): string {
	let text = '';
	for (const statement of result.statements) {
		text += cstText(result.source, statement.cst);
		if (statement.terminator !== undefined) text += cstText(result.source, statement.terminator);
	}
	for (const trivia of result.trailing) text += result.source.slice(trivia.start, trivia.end);
	return text;
}

/** Parses the source and checks that the CST gives back the exact source text. */
function parseChecked(source: string): ParseResult {
	const result = parse(source);
	assert.equal(rebuild(result), source, `The CST does not give back the source: ${JSON.stringify(source)}`);
	return result;
}

function findAll(element: CstElement, kind: string, found: CstNode[] = []): CstNode[] {
	if (element.type === 'node') {
		if (element.kind === kind) found.push(element);
		for (const child of element.children) findAll(child, kind, found);
	}
	return found;
}

function firstToken(element: CstElement): CstToken | undefined {
	if (element.type === 'token') return element;
	for (const child of element.children) {
		const token = firstToken(child);
		if (token !== undefined) return token;
	}
	return undefined;
}

function firstError(source: string): { message: string; position: number } | undefined {
	const error = parseChecked(source).errors[0];
	return error === undefined ? undefined : { message: error.message, position: error.start };
}

test('a statement gives a CST with flat lists and empty nodes', () => {
	const result = parseChecked('SELECT a, b, c FROM t, u WHERE x');
	assert.equal(result.statements.length, 1);
	const [statement] = result.statements;
	assert.deepEqual(statement.errors, []);
	assert.equal(statement.cst.kind, 'parse_toplevel');
	assert.equal(statement.start, 0);
	assert.equal(statement.end, 32);
	const [targets] = findAll(statement.cst, 'target_list');
	assert.deepEqual(
		targets.children.map((child) => child.kind),
		['target_el', ',', 'target_el', ',', 'target_el'],
	);
	const [from] = findAll(statement.cst, 'from_list');
	assert.deepEqual(
		from.children.map((child) => child.kind),
		['table_ref', ',', 'table_ref'],
	);
	const [group] = findAll(statement.cst, 'group_clause');
	assert.deepEqual(group.children, []);
	assert.equal(group.start, 32);
	assert.equal(group.end, 32);
});

test('trivia goes to the next token, and trivia after the last token is trailing', () => {
	const source = '-- head\nSELECT /* c */ a ; -- tail\n';
	const result = parseChecked(source);
	assert.equal(result.statements.length, 1);
	const [statement] = result.statements;
	const select = firstToken(statement.cst) as CstToken;
	assert.equal(select.kind, 'SELECT');
	assert.deepEqual(
		select.leading.map((trivia) => trivia.kind),
		['line_comment', 'whitespace'],
	);
	const [identifier] = findAll(statement.cst, 'ColId');
	assert.deepEqual(
		(identifier.children[0] as CstToken).leading.map((trivia) => source.slice(trivia.start, trivia.end)),
		[' ', '/* c */', ' '],
	);
	assert.equal(statement.terminator?.kind, ';');
	assert.equal(statement.terminator?.leading.length, 1);
	assert.deepEqual(
		result.trailing.map((trivia) => source.slice(trivia.start, trivia.end)),
		[' ', '-- tail', '\n'],
	);
	assert.equal(statement.start, 8);
	assert.equal(statement.end, 24);
});

test('empty statements parse through the empty statement rule', () => {
	const result = parseChecked(';  ;');
	assert.equal(result.statements.length, 2);
	for (const statement of result.statements) {
		assert.deepEqual(statement.errors, []);
		assert.equal(statement.cst.kind, 'parse_toplevel');
		const [stmt] = findAll(statement.cst, 'stmt');
		assert.deepEqual(stmt.children, []);
	}
	assert.equal(result.statements[1].start, 3);
	assert.equal(parseChecked('').statements.length, 0);
});

test('several statements give one CST each', () => {
	const result = parseChecked('SELECT 1; INSERT INTO t VALUES (1), (2);\nCREATE TABLE t (a int)');
	assert.deepEqual(
		result.statements.map((statement) => statement.errors.length),
		[0, 0, 0],
	);
	assert.deepEqual(
		result.statements.map((statement) => findAll(statement.cst, 'stmt')[0].children[0].kind),
		['SelectStmt', 'InsertStmt', 'CreateStmt'],
	);
	assert.equal(result.statements[2].terminator, undefined);
});

test('without recovery, a syntax error gives an error root with the stack and the rest of the tokens', () => {
	const source = 'SELECT 1 + FROM t; SELECT 2';
	const result = parseWith({ ...postgresDialect, recovery: undefined }, source);
	const [broken, next] = result.statements;
	assert.equal(broken.cst.kind, 'error');
	assert.equal(broken.cst.production, -1);
	assert.equal(cstText(source, broken.cst), 'SELECT 1 + FROM t');
	assert.deepEqual(
		broken.cst.children.slice(-2).map((child) => child.kind),
		['FROM', 'IDENT'],
	);
	assert.deepEqual(broken.errors, [{
		kind: 'syntax',
		message: 'syntax error at or near "FROM"',
		code: '42601',
		start: 11,
		end: 15,
		statement: 0,
	}]);
	assert.deepEqual(next.errors, []);
	assert.deepEqual(result.errors, broken.errors);
});

// The expected messages and positions come from Postgres 19.0, through tests/postgres/conformance/oracle.ts.
test('syntax errors have the message and the position of Postgres', () => {
	assert.deepEqual(firstError('SELECT 1 +; SELECT 2'), { message: 'syntax error at or near ";"', position: 10 });
	assert.deepEqual(firstError('SELECT 1 + -- c\n'), { message: 'syntax error at end of input', position: 16 });
	assert.deepEqual(firstError('SELECT 1 + /* x */  '), { message: 'syntax error at end of input', position: 20 });
	assert.deepEqual(firstError("SELECT 1 1 'abc"), { message: 'syntax error at or near "1"', position: 9 });
	assert.deepEqual(firstError('SELECT 1 x NOT'), { message: 'syntax error at or near "NOT"', position: 11 });
	assert.deepEqual(firstError('SELECT 1 x NOT y'), { message: 'syntax error at or near "NOT"', position: 11 });
	assert.deepEqual(firstError('SELECT WITH TIME'), { message: 'syntax error at or near "WITH"', position: 7 });
	assert.deepEqual(firstError("SELECT 'a'\n'b' 1"), { message: 'syntax error at or near "1"', position: 15 });
	assert.deepEqual(firstError('SELECT 1 x U&"a" y'), { message: 'syntax error at or near "U&"a""', position: 11 });
	assert.deepEqual(firstError('SELECT 1 x U&"a"  UESCAPE  \'!\' , 2'), {
		message: 'syntax error at or near "U&"a"  UESCAPE  \'!\'"',
		position: 11,
	});
	assert.deepEqual(firstError('SELECT 1 FROM U&"a" UESCAPE \'!\'  x y'), {
		message: 'syntax error at or near "y"',
		position: 35,
	});
});

test('a lexical error comes first when Postgres reads it before the syntax error', () => {
	assert.deepEqual(firstError("SELECT 'abc 1 1"), {
		message: 'unterminated quoted string at or near "\'abc 1 1"',
		position: 7,
	});
	// The token filter reads the token after NOT before the parser sees NOT.
	assert.deepEqual(firstError("SELECT 1 NOT 'abc"), {
		message: 'unterminated quoted string at or near "\'abc"',
		position: 13,
	});
	assert.deepEqual(firstError('SELECT 1 1e'), {
		message: 'trailing junk after numeric literal at or near "1e"',
		position: 9,
	});
});

test('an error of the token filter comes when the parser reads its token', () => {
	assert.deepEqual(firstError("SELECT U&'x' UESCAPE ;"), {
		message: 'UESCAPE must be followed by a simple string literal at or near ";"',
		position: 21,
	});
	assert.deepEqual(firstError('SELECT 1 x U&"a" UESCAPE 1'), {
		message: 'UESCAPE must be followed by a simple string literal at or near "1"',
		position: 25,
	});
	assert.deepEqual(firstError('SELECT 1 x U&"a" UESCAPE'), {
		message: 'UESCAPE must be followed by a simple string literal at end of input',
		position: 24,
	});
	assert.deepEqual(firstError("SELECT U&'\\zzzz' x y"), { message: 'invalid Unicode escape', position: 10 });
	assert.deepEqual(firstError("SELECT 1 x U&'\\zzzz'"), { message: 'invalid Unicode escape', position: 14 });
	assert.deepEqual(firstError('SELECT 1 NOT ;'), undefined);
});

test('a check in a default reduction comes before a lexical error in the next token', () => {
	const failing = (node: CstNode) => ({
		kind: 'check' as const,
		message: `${node.kind} fails`,
		start: node.start,
		end: node.end,
	});
	const source = "SELECT 1 'abc";
	// Bison reduces ICONST to Iconst before it reads the next token, up to a_expr. It needs the next token to reduce target_el.
	const early = parseWith({ ...postgresDialect, checks: { Iconst: failing } }, source);
	assert.equal(rebuild(early), source);
	assert.deepEqual(early.errors.map((error) => error.message), ['Iconst fails']);
	const late = parseWith({ ...postgresDialect, checks: { target_el: failing } }, source);
	assert.deepEqual(late.errors.map((error) => error.message), ['unterminated quoted string at or near "\'abc"']);
});

test('the CST gives back the source text of broken input', () => {
	for (
		const source of [
			'SELECT (1 +',
			"SELECT 'abc",
			'SELECT "abc',
			'/* open comment',
			')))',
			'SELECT 1 FROM;;; SELECT',
			'CREATE TABLE t (a int,, b int); -- end',
			'SELECT U&"a" UESCAPE \'!\' x y',
			'SELECT U&"a" UESCAPE 1',
			'SELECT $1, $$body$$ FROM \t\r\n t WHERE $$open',
			"SELECT 1 x NOT 'abc",
		]
	) {
		const result = parseChecked(source);
		assert.ok(result.errors.length > 0, `Expected an error for ${JSON.stringify(source)}`);
	}
});

test('a grammar check runs when its node is built, and its error comes before a later syntax error', () => {
	// A check does not run after the first error of the statement.
	const seen: string[] = [];
	const dialect: Dialect = {
		...postgresDialect,
		recovery: undefined,
		checks: {
			opt_sort_clause: () => undefined,
			target_el(node, source) {
				seen.push(cstText(source, node).trim());
				if (cstText(source, node).trim() === 'b') {
					return { kind: 'check', message: 'b is not allowed', code: '42601', start: node.start, end: node.end };
				}
				return undefined;
			},
		},
	};
	const result = parseWith(dialect, 'SELECT a, b, c FROM )');
	assert.equal(rebuild(result), 'SELECT a, b, c FROM )');
	assert.deepEqual(seen, ['a', 'b']);
	assert.equal(result.statements[0].cst.kind, 'error');
	assert.deepEqual(result.errors, [{
		kind: 'check',
		message: 'b is not allowed',
		code: '42601',
		start: 10,
		end: 11,
		statement: 0,
	}]);
});

test('tokenize returns every token, including trivia', () => {
	const result = tokenize('SELECT 1 -- x');
	assert.deepEqual(
		result.tokens.map((token) => token.kind),
		['SELECT', 'whitespace', 'ICONST', 'whitespace', 'line_comment'],
	);
	assert.deepEqual(result.errors, []);
});
