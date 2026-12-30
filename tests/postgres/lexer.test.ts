import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { stringSourceOffset, tokenize, tokenValue } from '../../dialects/postgres/src/lexer.ts';
import { type FilteredToken, filterTokens } from '../../dialects/postgres/src/token-filter.ts';
import type { LexToken, ParseError } from '../../shared/parser/types.ts';

let db: PGlite;

before(async () => {
	db = await PGlite.create();
});

after(async () => {
	await db.close();
});

interface PostgresError {
	message: string;
	code: string;
	position?: number;
	hint?: string;
}

async function postgresError(sql: string): Promise<PostgresError | undefined> {
	try {
		await db.query(sql);
		return undefined;
	} catch (error) {
		const value = error as { message: string; code: string; position?: string; hint?: string };
		return {
			message: value.message,
			code: value.code,
			position: value.position === undefined ? undefined : Number(value.position),
			hint: value.hint,
		};
	}
}

/** Postgres reports positions in characters from 1. The lexer uses UTF-16 offsets from 0. */
function offsetOfPosition(sql: string, position: number): number {
	let offset = 0;
	for (let index = 1; index < position && offset < sql.length; index++) {
		offset += (sql.codePointAt(offset) as number) > 0xffff ? 2 : 1;
	}
	return offset;
}

function assertCoverage(sql: string, tokens: readonly LexToken[]): void {
	let offset = 0;
	for (const token of tokens) {
		assert.equal(token.start, offset, `a gap or an overlap at offset ${offset} in ${JSON.stringify(sql)}`);
		assert.ok(token.end > token.start, `an empty token at offset ${offset} in ${JSON.stringify(sql)}`);
		offset = token.end;
	}
	assert.equal(offset, sql.length, `the tokens do not reach the end of ${JSON.stringify(sql)}`);
}

function texts(sql: string): string[] {
	return tokenize(sql)
		.tokens.filter((token) => !token.isTrivia)
		.map((token) => sql.slice(token.start, token.end));
}

function kinds(sql: string): string[] {
	return tokenize(sql)
		.tokens.filter((token) => !token.isTrivia)
		.map((token) => token.kind);
}

const errorCases = [
	"select 'abc",
	"select E'abc\\'",
	"select 'a'\n'b",
	'select /* x',
	'select /* a /* b */ c',
	'select 1abc',
	'select 1.e',
	'select 1.e+',
	'select 1e',
	'select 1e+',
	'select 1.5e-x',
	'select 1.5e5$',
	'select .5a',
	'select 0x',
	'select 0x_',
	'select 0xg',
	'select 0x1g',
	'select 0x1_',
	'select 0b12',
	'select 0o8',
	'select 0b',
	'select 0o',
	'select 1_',
	'select 1__2',
	'select $1a',
	'select $1_0',
	'select $99999999999',
	'select ""',
	'select U&""',
	'select "abc',
	'select U&"abc',
	'select $$abc',
	'select $tag$abc$tag',
	"select b'01",
	"select x'ab",
	"select x'ab'\n'cd",
	"select U&'abc",
	"select E'\\xff'",
	"select E'\\0'",
	"select E'\\400'",
	"select E'\\xC3x'",
	"select E'\\xC3\\xA9\\xff\\x41'",
	"select E'\\xF0\\x9F'",
	"select E'\\u12'",
	"select E'\\u'",
	"select E'\\U0001F60'",
	"select E'\\uD800x'",
	"select E'\\uD800",
	"select E'\\uD800\\u0041'",
	"select E'\\uD800\\x41'",
	"select E'\\uDC00'",
	"select E'\\u0000'",
	"select E'\\U00110000'",
	'select 😀, 1abc',
	'select é, "x\n',
	`select 1 ${'~'.repeat(64)} 1`,
];

describe('lexical errors', () => {
	for (const sql of errorCases) {
		test(JSON.stringify(sql), async () => {
			const expected = await postgresError(sql);
			assert.ok(expected !== undefined, 'Postgres accepted the input');
			const { tokens, errors } = tokenize(sql);
			assertCoverage(sql, tokens);
			assert.ok(errors.length > 0, 'the lexer found no error');
			const actual = errors[0];
			assert.equal(actual.kind, 'lexical');
			assert.equal(actual.message, expected.message);
			assert.equal(actual.code, expected.code);
			assert.equal(actual.hint, expected.hint);
			assert.equal(actual.statement, 0);
			if (expected.position !== undefined) {
				assert.equal(actual.start, offsetOfPosition(sql, expected.position));
			}
			const invalid = tokens.find((token) => token.kind === 'invalid');
			assert.ok(
				invalid !== undefined && invalid.start <= actual.start && actual.start <= invalid.end,
				'no invalid token covers the error',
			);
		});
	}

	test('the lexer continues after an error', () => {
		const sql = 'select 1abc, 2, $1x from t';
		const { tokens, errors } = tokenize(sql);
		assertCoverage(sql, tokens);
		assert.deepEqual(
			errors.map((error) => error.message),
			['trailing junk after numeric literal at or near "1abc"', 'trailing junk after parameter at or near "$1x"'],
		);
		assert.deepEqual(kinds(sql), ['SELECT', 'invalid', ',', 'ICONST', ',', 'invalid', 'FROM', 'IDENT']);
	});
});

describe('token boundaries', () => {
	const cases: { sql: string; texts: string[]; kinds: string[] }[] = [
		{ sql: 'a+-b', texts: ['a', '+', '-', 'b'], kinds: ['IDENT', '+', '-', 'IDENT'] },
		{ sql: 'a @- b', texts: ['a', '@-', 'b'], kinds: ['IDENT', 'Op', 'IDENT'] },
		{ sql: 'a <>- b', texts: ['a', '<>', '-', 'b'], kinds: ['IDENT', 'NOT_EQUALS', '-', 'IDENT'] },
		{ sql: 'a !=- b', texts: ['a', '!=-', 'b'], kinds: ['IDENT', 'Op', 'IDENT'] },
		{ sql: 'a =>+ b', texts: ['a', '=>', '+', 'b'], kinds: ['IDENT', 'EQUALS_GREATER', '+', 'IDENT'] },
		{
			sql: 'a<=b>=c<>d!=e=>f',
			texts: ['a', '<=', 'b', '>=', 'c', '<>', 'd', '!=', 'e', '=>', 'f'],
			kinds: [
				'IDENT',
				'LESS_EQUALS',
				'IDENT',
				'GREATER_EQUALS',
				'IDENT',
				'NOT_EQUALS',
				'IDENT',
				'NOT_EQUALS',
				'IDENT',
				'EQUALS_GREATER',
				'IDENT',
			],
		},
		{ sql: 'a*/*c*/b', texts: ['a', '*', 'b'], kinds: ['IDENT', '*', 'IDENT'] },
		{ sql: 'a+--c\nb', texts: ['a', '+', 'b'], kinds: ['IDENT', '+', 'IDENT'] },
		{ sql: 'a ->> b -> c', texts: ['a', '->>', 'b', '->', 'c'], kinds: ['IDENT', 'Op', 'IDENT', 'Op', 'IDENT'] },
		{ sql: 'x::int', texts: ['x', '::', 'int'], kinds: ['IDENT', 'TYPECAST', 'INT_P'] },
		{ sql: 'x := 1', texts: ['x', ':=', '1'], kinds: ['IDENT', 'COLON_EQUALS', 'ICONST'] },
		{ sql: 'a[1:2]', texts: ['a', '[', '1', ':', '2', ']'], kinds: ['IDENT', '[', 'ICONST', ':', 'ICONST', ']'] },
		{ sql: '1..2', texts: ['1', '..', '2'], kinds: ['ICONST', 'DOT_DOT', 'ICONST'] },
		{ sql: '1...2', texts: ['1', '..', '.2'], kinds: ['ICONST', 'DOT_DOT', 'FCONST'] },
		{ sql: '1.5.5', texts: ['1.5', '.5'], kinds: ['FCONST', 'FCONST'] },
		{ sql: 't.c', texts: ['t', '.', 'c'], kinds: ['IDENT', '.', 'IDENT'] },
		{ sql: '$1.x', texts: ['$1', '.', 'x'], kinds: ['PARAM', '.', 'IDENT'] },
		{ sql: '$abc', texts: ['$', 'abc'], kinds: ['$', 'IDENT'] },
		{ sql: 'a$b', texts: ['a$b'], kinds: ['IDENT'] },
		{ sql: "N'x'", texts: ['N', "'x'"], kinds: ['NCHAR', 'SCONST'] },
		{ sql: 'u&x', texts: ['u', '&', 'x'], kinds: ['IDENT', 'Op', 'IDENT'] },
		{ sql: "U&'x' UESCAPE '!'", texts: ["U&'x'", 'UESCAPE', "'!'"], kinds: ['USCONST', 'UESCAPE', 'SCONST'] },
		{ sql: 'U&"x"', texts: ['U&"x"'], kinds: ['UIDENT'] },
		{ sql: "B'01' X'ff'", texts: ["B'01'", "X'ff'"], kinds: ['BCONST', 'XCONST'] },
		{ sql: "B'01''10'", texts: ["B'01'", "'10'"], kinds: ['BCONST', 'SCONST'] },
		{ sql: "'a' 'b'", texts: ["'a'", "'b'"], kinds: ['SCONST', 'SCONST'] },
		{ sql: "'a'\n'b'", texts: ["'a'\n'b'"], kinds: ['SCONST'] },
		{ sql: "'a' -- c\n 'b'", texts: ["'a' -- c\n 'b'"], kinds: ['SCONST'] },
		{ sql: "'a' /* c */\n'b'", texts: ["'a'", "'b'"], kinds: ['SCONST', 'SCONST'] },
		{ sql: "E'a'\n'\\n'", texts: ["E'a'\n'\\n'"], kinds: ['SCONST'] },
		{ sql: "'a'\nE'b'", texts: ["'a'", "E'b'"], kinds: ['SCONST', 'SCONST'] },
		{ sql: 'SeLeCt "SeLeCt" Ab', texts: ['SeLeCt', '"SeLeCt"', 'Ab'], kinds: ['SELECT', 'IDENT', 'IDENT'] },
		{ sql: 'select x', texts: ['select x'], kinds: ['IDENT'] },
		{ sql: 'a \\ { } b', texts: ['a', '\\', '{', '}', 'b'], kinds: ['IDENT', '\\', '{', '}', 'IDENT'] },
		{ sql: '/**/a/*/**/*/b', texts: ['a', 'b'], kinds: ['IDENT', 'IDENT'] },
	];
	for (const { sql, texts: expectedTexts, kinds: expectedKinds } of cases) {
		test(JSON.stringify(sql), () => {
			const { tokens, errors } = tokenize(sql);
			assertCoverage(sql, tokens);
			assert.deepEqual(errors, []);
			assert.deepEqual(texts(sql), expectedTexts);
			assert.deepEqual(kinds(sql), expectedKinds);
		});
	}

	test('Postgres sees the same operators', async () => {
		assert.equal((await db.query<{ v: number }>('select 1+-2 as v')).rows[0].v, -1);
		assert.equal((await db.query<{ v: boolean }>('select 1<-2 as v')).rows[0].v, false);
		assert.equal((await postgresError('select 1 @- 2'))?.message, 'operator does not exist: integer @- integer');
		assert.equal((await postgresError('select 1 !=- 2'))?.message, 'operator does not exist: integer !=- integer');
		assert.equal((await postgresError('select 1 -> 2'))?.message, 'operator does not exist: integer -> integer');
		assert.equal((await postgresError('select <>-'))?.message, 'syntax error at or near "<>"');
		assert.equal((await postgresError('select =>+'))?.message, 'syntax error at or near "=>"');
		assert.equal((await postgresError('select 1..2'))?.message, 'syntax error at or near ".."');
		assert.equal((await postgresError('select $abc'))?.message, 'syntax error at or near "$"');
		assert.equal((await postgresError("select 'a' /* c */\n 'b'"))?.message, `syntax error at or near "'b'"`);
	});
});

describe('token values', () => {
	const stringCases = [
		"'it''s'",
		"''",
		"E'\\x41\\101\\u00e9'",
		"E'\\uD83D\\uDE00'",
		"E'\\U0001F600'",
		"E'a\\nb\\tc\\\\d\\'e\\qf'",
		"E'\\x4'",
		"E'\\xC3\\xA9'",
		"E'\\303\\251'",
		"e'\\b\\f\\r\\v'",
		"E'\\x'",
		'$$a$b$$',
		'$a$x$b$y$a$',
		'$ä$ok$ä$',
		"'a'\n'b'",
		"'a' -- c\n -- d\n\t'b'",
		"E'a'\n'\\x41'",
		"'é😀'",
	];
	for (const literal of stringCases) {
		test(JSON.stringify(literal), async () => {
			const sql = `select ${literal} as v`;
			const { tokens, errors } = tokenize(sql);
			assertCoverage(sql, tokens);
			assert.deepEqual(errors, []);
			const token = tokens.find((candidate) => candidate.kind === 'SCONST') as LexToken;
			const { rows } = await db.query<{ v: string }>(sql);
			assert.equal(tokenValue(sql, token), rows[0].v);
		});
	}

	const identifierCases = [
		'FooBar',
		'"FooBar"',
		'"a""b"',
		'ÀB',
		`a${'B'.repeat(70)}`,
		'é'.repeat(40),
		`"${'A'.repeat(70)}"`,
		`"${'😀'.repeat(20)}"`,
		'"select"',
		'x$1',
	];
	for (const identifier of identifierCases) {
		test(`identifier ${identifier}`, async () => {
			const sql = `select 1 as ${identifier}`;
			const token = tokenize(sql).tokens.at(-1) as LexToken;
			assert.equal(token.kind, 'IDENT');
			const { fields } = await db.query(sql);
			assert.equal(tokenValue(sql, token), fields[0].name);
		});
	}

	const numberCases = [
		'1',
		'0',
		'2147483647',
		'2147483648',
		'0x7FFFFFFF',
		'0x80000000',
		'0o17',
		'0B101',
		'1_000_000',
		'000000000000000000001',
		'1.5',
		'.5',
		'1.',
		'1e5',
		'1E-5',
		'1_0.0_1e1_0',
		'99999999999999999999',
	];
	for (const number of numberCases) {
		test(`number ${number}`, async () => {
			const sql = `select pg_typeof(${number})::text as v`;
			const token = tokenize(sql).tokens.find((candidate) => candidate.tokenClass === 'number') as LexToken;
			const { rows } = await db.query<{ v: string }>(sql);
			assert.equal(token.kind, rows[0].v === 'integer' ? 'ICONST' : 'FCONST');
			assert.equal(tokenValue(sql, token), number);
		});
	}

	test('other values', () => {
		const sql = "select SeLeCt, $12, B'0101', X'ff', 0x1F, U&'\\0041', U&\"a\"\"b\", N'x'";
		const values = tokenize(sql)
			.tokens.filter((token) => !token.isTrivia && token.kind !== ',')
			.map((token) => tokenValue(sql, token));
		assert.deepEqual(values, ['select', 'select', '12', '0101', 'ff', '0x1F', '\\0041', 'a"b', 'nchar', 'x']);
	});

	test('offsets in string content map back to the source', () => {
		const sql = "select E'a\\nb''c\\u00e9'\n  'xy', $q$dollar$q$";
		const tokens = tokenize(sql).tokens.filter((token) => token.kind === 'SCONST');
		const extended = tokens[0];
		assert.equal(tokenValue(sql, extended), "a\nb'céxy");
		const offsets = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((index) => stringSourceOffset(sql, extended, index));
		assert.deepEqual(offsets, [9, 10, 12, 13, 15, 16, 27, 28, 29]);
		assert.equal(sql.slice(offsets[5], offsets[5] + 6), '\\u00e9');
		assert.equal(sql[offsets[6]], 'x');
		const dollar = tokens[1];
		assert.equal(sql[stringSourceOffset(sql, dollar, 0)], 'd');
		assert.equal(sql.slice(stringSourceOffset(sql, dollar, 6)), '$q$');
	});
});

/**
 * Orders errors as Postgres meets them. A lexical error comes when the lexer reads its token.
 * A filter error comes after the lexer has read the lookahead tokens of the U& token.
 */
function firstError(
	grammarTokens: readonly LexToken[],
	lexErrors: readonly ParseError[],
	filtered: readonly FilteredToken[],
): ParseError | undefined {
	let best: ParseError | undefined;
	let bestKey = Number.POSITIVE_INFINITY;
	for (const error of lexErrors) {
		const key = grammarTokens.findIndex((token) =>
			token.kind === 'invalid' && token.start <= error.start && error.start <= token.end
		);
		if (key < bestKey) {
			best = error;
			bestKey = key;
		}
	}
	for (const token of filtered) {
		if (token.error === undefined) {
			continue;
		}
		const hasUescape = grammarTokens[token.tokenIndex + 1]?.kind === 'UESCAPE';
		const key = token.tokenIndex + (hasUescape ? 2 : 1) + 0.5;
		if (key < bestKey) {
			best = token.error;
			bestKey = key;
		}
	}
	return best;
}

describe('random input compared with Postgres', () => {
	const fragments = [
		'1',
		'1.',
		'.5',
		'1e',
		'1e+',
		'1e5',
		'0x',
		'0x1',
		'0b2',
		'_',
		'a',
		'A',
		'é',
		'😀',
		'$',
		'$1',
		'$a$',
		"'",
		"''",
		"E'",
		'\\',
		'U&',
		'"',
		'--',
		'/*',
		'*/',
		'\n',
		' ',
		'+',
		'-',
		'<',
		'>',
		'=',
		'!',
		'@',
		'.',
		'..',
		':',
		'::',
		'(',
		')',
		',',
		"x'",
		"b'",
		"n'",
		"u&'",
		'\\u',
		'\\x',
		'D800',
		'not',
		'uescape',
		'ff',
		'$$',
		'""',
		"'\n'",
		"E'\\",
		'\\uD800',
		'\\xff',
		" uescape '!'",
		'~~',
	];
	const lexicalMessages = [
		'unterminated',
		'zero-length delimited identifier',
		'trailing junk',
		'invalid hexadecimal integer',
		'invalid octal integer',
		'invalid binary integer',
		'parameter number too large',
		'operator too long',
		'invalid Unicode',
		'invalid byte sequence',
		'UESCAPE',
	];
	let seed = 20261215;
	const random = (): number => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return seed / 0x80000000;
	};

	test('1000 random inputs', async () => {
		for (let round = 0; round < 1000; round++) {
			let sql = 'select ';
			const count = 1 + Math.floor(random() * 8);
			for (let index = 0; index < count; index++) {
				sql += fragments[Math.floor(random() * fragments.length)];
			}
			const { tokens, errors: lexErrors } = tokenize(sql);
			assertCoverage(sql, tokens);
			const grammarTokens = tokens.filter((token) => !token.isTrivia);
			const filtered = filterTokens(sql, grammarTokens);
			const filterErrors = filtered.errors;
			const expected = await postgresError(sql);
			const context = JSON.stringify(sql);
			if (
				expected === undefined || expected.code !== '42601' && expected.code !== '22025' && expected.code !== '22021'
			) {
				assert.deepEqual([...lexErrors, ...filterErrors], [], `Postgres found no lexical error in ${context}`);
				continue;
			}
			if (lexicalMessages.some((message) => expected.message.startsWith(message))) {
				const actual = firstError(grammarTokens, lexErrors, filtered.tokens);
				assert.ok(actual !== undefined, `no error for ${context}`);
				assert.equal(actual.message, expected.message, context);
				if (expected.position !== undefined) {
					assert.equal(actual.start, offsetOfPosition(sql, expected.position), context);
				}
				continue;
			}
			const syntax = /^syntax error at or near "([\s\S]*)"$/.exec(expected.message);
			const offset = offsetOfPosition(sql, expected.position as number);
			assert.ok(
				lexErrors.every((error) => error.start >= offset),
				`a lexical error before the syntax error in ${context}`,
			);
			if (syntax !== null) {
				const token = grammarTokens.find((candidate) => candidate.start === offset);
				assert.ok(token !== undefined, `no token at the syntax error in ${context}`);
				assert.equal(sql.slice(token.start, token.end), syntax[1], context);
			}
		}
	});
});
