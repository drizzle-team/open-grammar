import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { tokenize } from '../../dialects/postgres/src/lexer.ts';
import { filterTokens, lookaheadKind } from '../../dialects/postgres/src/token-filter.ts';

let db: PGlite;

before(async () => {
	db = await PGlite.create();
});

after(async () => {
	await db.close();
});

function filter(sql: string) {
	const { tokens, errors } = tokenize(sql);
	const grammarTokens = tokens.filter((token) => !token.isTrivia);
	return { grammarTokens, lexErrors: errors, ...filterTokens(sql, grammarTokens) };
}

function offsetOfPosition(sql: string, position: number): number {
	let offset = 0;
	for (let index = 1; index < position && offset < sql.length; index++) {
		offset += (sql.codePointAt(offset) as number) > 0xffff ? 2 : 1;
	}
	return offset;
}

describe('lookahead tokens', () => {
	const cases: [string, string[]][] = [
		['a NOT IN (1)', ['IDENT', 'NOT_LA', 'IN_P', '(', 'ICONST', ')']],
		['a NOT BETWEEN 1 AND 2', ['IDENT', 'NOT_LA', 'BETWEEN', 'ICONST', 'AND', 'ICONST']],
		['a not like b', ['IDENT', 'NOT_LA', 'LIKE', 'IDENT']],
		['a NOT ILIKE b', ['IDENT', 'NOT_LA', 'ILIKE', 'IDENT']],
		['a NOT SIMILAR TO b', ['IDENT', 'NOT_LA', 'SIMILAR', 'TO', 'IDENT']],
		['NOT a', ['NOT', 'IDENT']],
		['NOT NOT IN', ['NOT', 'NOT_LA', 'IN_P']],
		['NOT /* c */ -- d\n IN', ['NOT_LA', 'IN_P']],
		['NULLS FIRST', ['NULLS_LA', 'FIRST_P']],
		['NULLS LAST', ['NULLS_LA', 'LAST_P']],
		['NULLS DISTINCT', ['NULLS_P', 'DISTINCT']],
		['WITH TIME ZONE', ['WITH_LA', 'TIME', 'ZONE']],
		['WITH ORDINALITY', ['WITH_LA', 'ORDINALITY']],
		['WITH x', ['WITH', 'IDENT']],
		['WITHOUT TIME ZONE', ['WITHOUT_LA', 'TIME', 'ZONE']],
		['WITHOUT OVERLAPS', ['WITHOUT', 'OVERLAPS']],
		['FORMAT JSON', ['FORMAT_LA', 'JSON']],
		['FORMAT x', ['FORMAT', 'IDENT']],
		['NOT', ['NOT']],
		['WITH', ['WITH']],
	];
	for (const [sql, expected] of cases) {
		test(sql, () => {
			const { tokens, errors } = filter(sql);
			assert.deepEqual(errors, []);
			assert.deepEqual(
				tokens.map((token) => token.kind),
				expected,
			);
			for (const [index, token] of tokens.entries()) {
				assert.equal(token.tokenIndex, index);
				assert.equal(token.tokenCount, 1);
			}
		});
	}

	test('lookaheadKind answers for one pending token', () => {
		assert.equal(lookaheadKind('NOT', 'IN_P'), 'NOT_LA');
		assert.equal(lookaheadKind('NOT', 'IDENT'), 'NOT');
		assert.equal(lookaheadKind('NOT', undefined), 'NOT');
		assert.equal(lookaheadKind('NULLS_P', 'FIRST_P'), 'NULLS_LA');
		assert.equal(lookaheadKind('WITH', 'TIME'), 'WITH_LA');
		assert.equal(lookaheadKind('WITHOUT', 'TIME'), 'WITHOUT_LA');
		assert.equal(lookaheadKind('FORMAT', 'JSON'), 'FORMAT_LA');
		assert.equal(lookaheadKind('UIDENT', undefined), 'IDENT');
		assert.equal(lookaheadKind('USCONST', 'UESCAPE'), 'SCONST');
		assert.equal(lookaheadKind('SELECT', 'NOT'), 'SELECT');
	});

	test('Postgres needs the lookahead tokens', async () => {
		const { rows } = await db.query<{ v: boolean; w: string }>(
			"select 1 not in (2) and 1 not between 2 and 3 as v, '2000-01-01'::timestamp with time zone::text as w",
		);
		assert.equal(rows[0].v, true);
		assert.match(rows[0].w, /^2000-01-01/);
	});
});

describe('Unicode escapes', () => {
	const valueCases = [
		"U&'\\0041'",
		"U&'d\\0061t\\+000061'",
		"U&'d!0061t' UESCAPE '!'",
		"U&'d!!a' UESCAPE '!'",
		"U&'\\\\x'",
		"U&'\\D83D\\DE00'",
		"U&'it''s'",
		"U&'a'\n'\\0062'",
		"u&'\\00e9' uescape '\\'",
	];
	for (const literal of valueCases) {
		test(JSON.stringify(literal), async () => {
			const sql = `select ${literal} as v`;
			const { tokens, errors, lexErrors } = filter(sql);
			assert.deepEqual(lexErrors, []);
			assert.deepEqual(errors, []);
			const token = tokens[1];
			assert.equal(token.kind, 'SCONST');
			const { rows } = await db.query<{ v: string }>(sql);
			assert.equal(token.value, rows[0].v);
			assert.equal(sql.slice(token.start, token.end), literal);
		});
	}

	const identifierCases = ['U&"\\00e9X"', 'U&"d!0061t" UESCAPE \'!\'', `U&"${'\\00e9'.repeat(40)}"`];
	for (const identifier of identifierCases) {
		test(`identifier ${identifier}`, async () => {
			const sql = `select 1 as ${identifier}`;
			const { tokens, errors } = filter(sql);
			assert.deepEqual(errors, []);
			const token = tokens[3];
			assert.equal(token.kind, 'IDENT');
			const { fields } = await db.query(sql);
			assert.equal(token.value, fields[0].name);
		});
	}

	test('a UESCAPE clause joins three tokens', () => {
		const sql = "select U&'d!0061t' /* c */ UESCAPE '!', 1";
		const { tokens } = filter(sql);
		assert.deepEqual(
			tokens.map((token) => [token.kind, token.tokenIndex, token.tokenCount]),
			[
				['SELECT', 0, 1],
				['SCONST', 1, 3],
				[',', 4, 1],
				['ICONST', 5, 1],
			],
		);
		assert.equal(sql.slice(tokens[1].start, tokens[1].end), "U&'d!0061t' /* c */ UESCAPE '!'");
	});

	const errorCases = [
		"select U&'\\zz'",
		"select U&'a''b\\zz'",
		"select U&'a'\n'\\zz'",
		"select U&'é\\zz'",
		"select U&'😀\\zz'",
		"select U&'\\D800'",
		"select U&'\\D800x'",
		"select U&'\\D800\\0041'",
		"select U&'\\DC00'",
		"select U&'\\0000'",
		"select U&'\\+110000'",
		'select U&"\\0000"',
		"select U&'x' UESCAPE 'ab'",
		"select U&'x' UESCAPE 'é'",
		"select U&'x' UESCAPE '+'",
		"select U&'x' UESCAPE 'a'",
		"select U&'x' UESCAPE ' '",
		"select U&'x' UESCAPE ;",
		'select U&\'x\' UESCAPE "!"',
		"select U&'x' UESCAPE",
		"select U&'x' UESCAPE U&'!'",
	];
	for (const sql of errorCases) {
		test(JSON.stringify(sql), async () => {
			let expected: { message: string; code: string; position?: string; hint?: string } | undefined;
			try {
				await db.query(sql);
			} catch (error) {
				expected = error as typeof expected;
			}
			assert.ok(expected !== undefined, 'Postgres accepted the input');
			const { tokens, errors, lexErrors } = filter(sql);
			assert.deepEqual(lexErrors, []);
			assert.equal(errors.length, 1);
			const actual = errors[0];
			assert.equal(actual.message, expected.message);
			assert.equal(actual.code, expected.code);
			assert.equal(actual.hint, expected.hint);
			assert.equal(actual.start, offsetOfPosition(sql, Number(expected.position)));
			assert.ok(tokens.some((token) => token.error === actual));
		});
	}

	test('a lexical error in the lookahead token comes first', async () => {
		const sql = "select U&'\\zz' 'abc";
		await assert.rejects(db.query(sql), { message: `unterminated quoted string at or near "'abc"` });
		const { errors, lexErrors, tokens } = filter(sql);
		assert.deepEqual(errors, []);
		assert.equal(lexErrors[0].message, `unterminated quoted string at or near "'abc"`);
		assert.equal(tokens[1].kind, 'SCONST');
		assert.equal(tokens[2].kind, 'invalid');
	});
});
