import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CstElement, parse, tokenize } from '../../dialects/sqlite/src/index.ts';

function kinds(source: string): string[] {
	return tokenize(source).tokens.filter((token) => !token.isTrivia).map((token) =>
		`${token.kind}:${source.slice(token.start, token.end)}`
	);
}

function firstError(source: string): { message: string; text: string; kind: string; code?: string } | undefined {
	const error = parse(source).errors[0];
	return error === undefined
		? undefined
		: {
			message: error.message,
			text: source.slice(error.start, error.end),
			kind: error.kind,
			...(error.code === undefined ? {} : { code: error.code }),
		};
}

function shape(element: CstElement): string {
	if (element.type === 'token') return element.kind;
	return `${element.kind}(${element.children.map(shape).join(' ')})`;
}

test('the lexer gives the token kinds of SQLite', () => {
	assert.deepEqual(
		kinds(`SeLeCt x'0aFF', "a""b", [c d], \`e\`, 'it''s', 1_000, 0x1F, .5e3, ?1, :name, @x, $y::z(1) FROM t`),
		[
			'SELECT:SeLeCt',
			"BLOB:x'0aFF'",
			'COMMA:,',
			'ID:"a""b"',
			'COMMA:,',
			'ID:[c d]',
			'COMMA:,',
			'ID:`e`',
			'COMMA:,',
			"STRING:'it''s'",
			'COMMA:,',
			'QNUMBER:1_000',
			'COMMA:,',
			'INTEGER:0x1F',
			'COMMA:,',
			'FLOAT:.5e3',
			'COMMA:,',
			'VARIABLE:?1',
			'COMMA:,',
			'VARIABLE::name',
			'COMMA:,',
			'VARIABLE:@x',
			'COMMA:,',
			'VARIABLE:$y::z(1)',
			'FROM:FROM',
			'ID:t',
		],
	);
	assert.deepEqual(kinds('a->>b <> c != d == e || f << g >= h'), [
		'ID:a',
		'PTR:->>',
		'ID:b',
		'NE:<>',
		'ID:c',
		'NE:!=',
		'ID:d',
		'EQ:==',
		'ID:e',
		'CONCAT:||',
		'ID:f',
		'LSHIFT:<<',
		'ID:g',
		'GE:>=',
		'ID:h',
	]);
	assert.deepEqual(kinds('left join natural glob current_time autoincrement temporary column'), [
		'JOIN_KW:left',
		'JOIN:join',
		'JOIN_KW:natural',
		'LIKE_KW:glob',
		'CTIME_KW:current_time',
		'AUTOINCR:autoincrement',
		'TEMP:temporary',
		'COLUMNKW:column',
	]);
});

test('text that forms no token is a lexical error with the message of SQLite', () => {
	assert.deepEqual(firstError("select 'abc"), { message: `unrecognized token: "'abc"`, text: "'abc", kind: 'lexical' });
	assert.deepEqual(firstError('select 1 ! 2'), { message: 'unrecognized token: "!"', text: '!', kind: 'lexical' });
	assert.deepEqual(firstError('select 12abc'), {
		message: 'unrecognized token: "12abc"',
		text: '12abc',
		kind: 'lexical',
	});
	assert.deepEqual(firstError("select x'abc'"), {
		message: `unrecognized token: "x'abc'"`,
		text: "x'abc'",
		kind: 'lexical',
	});
});

test('a statement parses into a CST whose root is the start rule, without its terminator', () => {
	const result = parse('select 1; create table t (a integer primary key, b text) strict;');
	assert.deepEqual(result.errors, []);
	assert.equal(result.statements.length, 2);
	assert.equal(result.statements[0].cst.kind, 'input');
	assert.equal(result.statements[0].terminator?.kind, 'SEMI');
	assert.ok(shape(result.statements[1].cst).startsWith('input(cmdx(cmd(create_table('));
});

test('a keyword that the grammar does not expect is a name, as the %fallback of parse.y says', () => {
	const result = parse('select key, replace from abort where offset = 1');
	assert.deepEqual(result.errors, []);
	assert.ok(shape(result.statements[0].cst).includes('nm(ABORT)'));
});

test('the arguments of a virtual table take any token, through the wildcard', () => {
	assert.deepEqual(
		parse('create virtual table t using fts5(a, b, tokenize = "porter ascii", select from (1 + 2))').errors,
		[],
	);
	assert.equal(firstError('create virtual table t using fts5(a')?.message, 'incomplete input');
});

test('a trigger body stays in its statement, and the splitter ends the statement at "; END ;"', () => {
	const result = parse('create trigger x after insert on t begin select 1; update t set a = 2; end; select 3');
	assert.deepEqual(result.errors, []);
	assert.equal(result.statements.length, 2);
});

test('WINDOW, OVER and FILTER are keywords only where tokenize.c makes them keywords', () => {
	assert.deepEqual(
		parse('select sum(a) filter (where a > 1) over (partition by b) as over from window window window as (order by a)')
			.errors,
		[],
	);
	assert.deepEqual(parse('select over, filter, window from t').errors, []);
});

test('a syntax error has the message of SQLite and the range of the token', () => {
	assert.deepEqual(firstError('selec 1'), { message: 'near "selec": syntax error', text: 'selec', kind: 'syntax' });
	assert.deepEqual(firstError('select 1 +'), { message: 'incomplete input', text: '', kind: 'syntax' });
	assert.deepEqual(firstError('select 1 +;'), { message: 'near ";": syntax error', text: ';', kind: 'syntax' });
	assert.deepEqual(firstError('select a b c from t'), { message: 'near "c": syntax error', text: 'c', kind: 'syntax' });
});

test('the checks of the C code of parse.y reject what SQLite rejects in the parser, with the message of SQLite and no code', () => {
	const cases: [string, string][] = [
		['create table x (a) without rowids', 'unknown table option: rowids'],
		['create table x (a) wat', 'unknown table option: wat'],
		['select 1 order by 1 union all select 2', 'ORDER BY clause should come after UNION ALL not before'],
		['select 1 limit 1 intersect select 2 order by 1', 'LIMIT clause should come after INTERSECT not before'],
		['select * from t left inner join t', 'unknown join type: left inner'],
		['select * from t natural outer join t', 'unknown join type: natural outer'],
		['select #12', 'near "#12": syntax error'],
		['select 1_000_', 'unrecognized token: "10000_"'],
		['select 1__2', 'unrecognized token: "1__2"'],
		['select 1._5', 'unrecognized token: "1._5"'],
		['with c(a collate nocase) as (select 1) select * from c', 'syntax error after column name "a"'],
		[
			'create trigger tg after insert on t begin delete from t indexed by i; end',
			'the INDEXED BY clause is not allowed on UPDATE or DELETE statements within triggers',
		],
		[
			'create trigger tg after insert on t begin update t not indexed set a = 1; end',
			'the NOT INDEXED clause is not allowed on UPDATE or DELETE statements within triggers',
		],
		[
			'create trigger tg after insert on main.t begin insert into main.t values (1, 2); end',
			'qualified table names are not allowed on INSERT, UPDATE, and DELETE statements within triggers',
		],
		[
			'create trigger main.tg after insert on t begin delete from aux.t; end',
			'qualified table names are not allowed on INSERT, UPDATE, and DELETE statements within triggers',
		],
		['select * from t on 1', 'a JOIN clause is required before ON'],
		['select * from t using (a)', 'a JOIN clause is required before USING'],
		['create table x (a, b, "A")', 'duplicate column name: A'],
		['create table main.x (a primary key, b, primary key (b))', 'table "x" has more than one primary key'],
	];
	for (const [sql, message] of cases) {
		assert.deepEqual(firstError(sql) === undefined ? undefined : { ...firstError(sql), text: '' }, {
			message,
			text: '',
			kind: 'check',
		}, sql);
	}
	assert.deepEqual(
		parse(
			'select 0x1_F; create temp trigger tg after insert on t begin insert into main.t values (1, 2); end; create table y (a) strict, without rowid',
		).errors,
		[],
	);
	// The table of the trigger can be a temporary table, which only the schema can tell, and then the steps can name a schema.
	assert.deepEqual(parse('create trigger tg after insert on t begin insert into main.t values (1, 2); end').errors, []);
	assert.deepEqual(parse('create trigger "TEMP".tg after insert on t begin update main.t set a = 1; end').errors, []);
	assert.deepEqual(parse('create trigger tg after insert on [temp].t begin delete from aux.t; end').errors, []);
});

test('the recovery repairs a statement and uses a keyword as a name after the repair', () => {
	const result = parse('select a, from t where key = 1');
	assert.equal(result.errors[0]?.message, 'near "from": syntax error');
	assert.equal(result.statements[0].hasRepair, true);
	assert.ok(shape(result.statements[0].cst).includes('expr(KEY)'));
});
