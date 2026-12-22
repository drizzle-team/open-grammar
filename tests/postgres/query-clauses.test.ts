import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { applyEdits, childrenOf, clauses, isSameClause, isSameNode, parseClause, readNames, tokenize, walk, type SameClauseOptions } from '../../dialects/postgres/src/query/index.ts';

test('parseClause parses one expression or one type name and nothing else', () => {
	assert.equal(parseClause(clauses.a_expr, "lower(email) <> 'x'").ast?.kind, 'binaryExpression');
	assert.deepEqual(parseClause(clauses.Typename, 'timestamp (3) with time zone').ast?.name, ['timestamptz']);
	assert.equal(parseClause(clauses.a_expr, 'a +').errors[0].message, 'syntax error at end of input');
	assert.equal(parseClause(clauses.a_expr, '1; select 2').errors[0].message, 'syntax error at or near ";"');
	assert.equal(parseClause(clauses.a_expr, 'select 1').ast, null);
	assert.equal(parseClause(clauses.Typename, 'a + 1').ast, null);
	assert.equal(parseClause(clauses.a_expr, '').ast, null);
});

/** One text for each clause, with the shape of its AST: the kind of a node, the shapes of the items of a list or of the fields of an object, or the value. */
const samples: { readonly [Name in keyof typeof clauses]: readonly [source: string, shape: unknown] } = {
	a_expr: ["lower(email) <> 'x'", 'binaryExpression'],
	b_expr: ['a + 1', 'binaryExpression'],
	c_expr: ['lower(email)', 'functionCall'],
	expr_list: ['lower(a), (a + b)', ['functionCall', 'binaryExpression']],
	Typename: ['numeric(10, 2)[]', 'typeName'],
	SimpleTypename: ['numeric(10, 2)', 'typeName'],
	func_type: ['users.id%TYPE', 'typeName'],
	opt_interval: ['DAY TO SECOND(3)', { fields: 'dayToSecond', modifiers: ['integerLiteral'] }],
	index_elem: ['lower(email) DESC NULLS LAST', 'indexElement'],
	TableConstraint: ['CHECK ((a > 0)) NOT VALID', 'checkConstraint'],
	name: ['users', ['users']],
	name_list: ['a, b', ['a', 'b']],
	opt_name_list: ['(a, b)', ['a', 'b']],
	any_name: ['app.email_ops', ['app', 'email_ops']],
	qualified_name: ['app.users', ['app', 'users']],
	columnList: ['id, email', ['id', 'email']],
	opt_column_list: ['(id, email)', ['id', 'email']],
	any_operator: ['pg_catalog.+', ['pg_catalog', '+']],
	qual_Op: ['OPERATOR(pg_catalog.+)', ['pg_catalog', '+']],
	subquery_Op: ['NOT LIKE', ['!~~']],
	Sconst: ["'a'", 'stringLiteral'],
	NumericOnly: ['-1.5', 'numericLiteral'],
	func_application: ['count(DISTINCT a)', 'functionCall'],
	func_expr_windowless: ['COALESCE(a, 0)', 'coalesce'],
	indirection: ['.address[1]', ['fieldSelection', 'subscript']],
	opt_indirection: ['[1:2]', ['slice']],
	window_specification: ['(PARTITION BY a ORDER BY b)', 'windowSpecification'],
	select_with_parens: ['(SELECT 1)', 'select'],
	PreparableStmt: ['DELETE FROM users', 'delete'],
	opt_with_clause: ['WITH c AS (SELECT 1)', 'with'],
	target_list: ['id, lower(email) AS email', ['target', 'target']],
	from_list: ['users u, posts', ['relation', 'relation']],
	table_ref: ['users u JOIN posts p ON p.user_id = u.id', 'join'],
	relation_expr: ['ONLY app.users', 'relation'],
	where_clause: ['WHERE a > 0', 'binaryExpression'],
	sort_clause: ['ORDER BY a DESC, b', ['sortItem', 'sortItem']],
	sortby_list: ['a DESC, b', ['sortItem', 'sortItem']],
	set_clause_list: ['a = 1, (b, c) = (2, 3)', ['assignment', 'multipleAssignment']],
	returning_clause: ['RETURNING id', 'returning'],
	def_arg: ['on', 'keywordArgument'],
	reloptions: ['(fillfactor = 70)', ['definitionElement']],
	opt_reloptions: ['WITH (security_barrier = true)', ['definitionElement']],
	OptTableSpace: ['TABLESPACE fast', 'fast'],
	table_access_method_clause: ['USING heap', 'heap'],
	json_value_expr: ['data FORMAT JSON', 'jsonInput'],
	json_format_clause_opt: ['FORMAT JSON ENCODING UTF8', 'jsonFormat'],
	json_returning_clause_opt: ['RETURNING jsonb', 'jsonReturning'],
	json_passing_clause_opt: ['PASSING a AS x', ['jsonArgument']],
	json_on_error_clause_opt: ['NULL ON ERROR', 'jsonBehavior'],
	json_behavior_clause_opt: ['NULL ON EMPTY ERROR ON ERROR', { onEmpty: 'jsonBehavior', onError: 'jsonBehavior' }],
	xmlexists_argument: ['PASSING BY REF data', 'columnReference'],
};

function shapeOf(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(shapeOf);
	if (typeof value !== 'object' || value === null) return value;
	return 'kind' in value ? value.kind : Object.fromEntries(Object.entries(value).map(([field, child]) => [field, shapeOf(child)]));
}

for (const [name, [source, shape]] of Object.entries(samples)) {
	test(`parseClause parses the clause ${name}`, () => {
		const { ast, errors } = parseClause<unknown>(clauses[name as keyof typeof clauses], source);
		assert.deepEqual(errors, []);
		assert.deepEqual(shapeOf(ast), shape);
	});
}

test('parseClause has a sample for each clause', () => {
	assert.deepEqual(Object.keys(samples).sort(), Object.keys(clauses).sort());
});

test('parseClause accepts an empty text for a clause that can have no text', () => {
	for (const clause of [clauses.where_clause, clauses.opt_with_clause, clauses.OptTableSpace]) {
		const { ast, errors } = parseClause<unknown>(clause, '');
		assert.deepEqual([ast, errors], [null, []]);
	}
	assert.deepEqual(parseClause(clauses.opt_column_list, '').ast, []);
	assert.equal(parseClause(clauses.columnList, '').errors[0].message, 'syntax error at end of input');
});

test('isSameClause compares lists of nodes and clauses without text', () => {
	assert.equal(isSameClause(clauses.expr_list, 'lower(a), (a + b)', 'LOWER(a), a + b'), true);
	assert.equal(isSameClause(clauses.expr_list, 'a, b', 'b, a'), false);
	assert.equal(isSameClause(clauses.expr_list, 'a, b', 'a'), false);
	assert.equal(isSameClause(clauses.where_clause, '', '  ', { type: 'text' }), true);
	assert.equal(isSameClause(clauses.where_clause, '', 'where a'), false);
	assert.equal(isSameClause(clauses.where_clause, '', 'where'), false);
});

test('the types reject a clause that is no value of clauses and a comparison of a clause that gives no nodes', () => {
	// @ts-expect-error A clause has a field that only the type has.
	assert.equal(parseClause({ mode: 'MODE_a_expr', build: () => 1 }, 'a').ast, 1);
	// @ts-expect-error The result of the clause is a list of strings.
	isSameClause(clauses.name, 'a', 'a');
	// @ts-expect-error The result of the clause is an object without a kind.
	isSameClause(clauses.opt_interval, 'DAY', 'DAY');
});

const columnTypes = { span: 'interval', spans: 'interval[]', price: 'numeric', data: 'jsonb', mood: 'mood', a: 'integer', b: 'integer', c: 'boolean', email: 'varchar(255)', Email: 'varchar', status: 'text', name: 'text', d: 'date', v: 'varchar(20)', list: 'integer[]', id: 'bigint' };

/** Conditions of a check as a schema has them. */
const checks = [
	'a > 0 and b < 5',
	'(a > 0 and b < 5) and c',
	"email <> 'test@gmail.com'",
	'lower("Email") = \'x\'',
	"status in ('a', 'b')",
	'a not in (1, 2)',
	'a between 1 and 5',
	'a not between 1 and 5',
	"name like 'x%'",
	"name not ilike 'x%'",
	'a != 1',
	'cast(a as bigint) > id',
	'A + B > 0',
	'price * 100 > 5',
	'a::pg_catalog.int8 > id',
	'c is not true or d is null',
	"case when a > 0 then status = 'x' else c end",
	'coalesce(a, b, 0) >= 0 and char_length(name) < 10',
	'"t"."a" is null and t.b is null',
	"d > date '2020-01-01'",
	"mood = 'happy'",
	'id > 9007199254740993 and a > -5 and price < -1.5',
];

/** Conditions of a row level security policy as a schema has them. */
const policies = ['exists (select 1 from t) and a > 0', 'exists (select 1 from t where t.id > 0 and a > 0)', "(select current_setting('x.y', true)) = name", 'exists (select 1 from t as other where other.id = t.id)', 'name = current_user'];

/** Column defaults as a schema has them, by column. */
const defaults: readonly (readonly [keyof typeof columnTypes, string])[] = [
	['d', 'now()'],
	['status', "'x'"],
	['v', "'x'"],
	['d', "'2026-01-01'"],
	['list', "'{}'"],
	['list', 'array[1, 2]'],
	['a', '1 + 2'],
	['id', "nextval('s'::regclass)"],
	['c', 'TRUE'],
	['name', "upper('a') || 'b'"],
	['price', '100'],
	['data', '\'{"some":"test"}\''],
	['span', "'1 day 3 second'"],
	['span', "'2 hours 30 min'"],
	['span', "'1 year 2 mons -3 days'"],
	['spans', '\'{"1 day 3 second",2 hours}\''],
];

test('isSameClause sees through the form in which Postgres stores a check, a policy and a default', async () => {
	const database = new PGlite();
	const columns = Object.entries(columnTypes).map(([name, type]) => `"${name}" ${type}`);
	await database.exec(`create type mood as enum ('happy'); create sequence s; create table t (${columns.join(', ')})`);
	for (const check of checks) {
		await database.exec(`alter table t add constraint k check (${check})`);
		const stored = (await database.query<{ text: string }>("select pg_get_expr(conbin, conrelid) as text from pg_constraint where conname = 'k'")).rows[0].text;
		assert.equal(isSameClause(clauses.a_expr, check, stored, { columnTypes, table: 't' }), true, `${check} and ${stored}`);
		await database.exec('alter table t drop constraint k');
	}
	for (const policy of policies) {
		await database.exec(`create policy p on t using (${policy})`);
		const stored = (await database.query<{ text: string }>('select pg_get_expr(polqual, polrelid) as text from pg_policy')).rows[0].text;
		assert.equal(isSameClause(clauses.a_expr, policy, stored, { columnTypes, table: 't' }), true, `${policy} and ${stored}`);
		await database.exec('drop policy p on t');
	}
	for (const [column, value] of defaults) {
		await database.exec(`alter table t alter column "${column}" set default ${value}`);
		const stored = (await database.query<{ text: string }>('select pg_get_expr(adbin, adrelid) as text from pg_attrdef')).rows[0].text;
		assert.equal(isSameClause(clauses.a_expr, value, stored, { type: columnTypes[column] }), true, `${value} and ${stored}`);
		await database.exec(`alter table t alter column "${column}" drop default`);
	}
	await database.close();
});

const differentPairs: readonly (readonly [string, string, SameClauseOptions?])[] = [
	['a > 0', '(a >= 0)'],
	['a and b', '(a OR b)'],
	['"Email"', 'email'],
	['u.a', 'a', { table: 't' }],
	['(select f(1) as g)', '(select f(1))'],
	['a::integer', 'a'],
	['id::text', 'id', { columnTypes: { id: 'integer' } }],
	['id::text', 'id'],
	["'x'::text", "'y'::text"],
	['a + b', '(b + a)'],
	['now()', 'CURRENT_TIMESTAMP'],
	["'1 day'", "'2 days'", { type: 'interval' }],
	["'1 day'", "'24 hours'", { type: 'interval' }],
];

test('isSameClause keeps expressions with another meaning apart', () => {
	for (const [left, right, options] of differentPairs) assert.equal(isSameClause(clauses.a_expr, left, right, options), false, `${left} and ${right}`);
});

test('isSameClause compares type names by their canonical name', () => {
	assert.equal(isSameClause(clauses.Typename, 'int', 'integer'), true);
	assert.equal(isSameClause(clauses.Typename, 'decimal(10, 2)', 'numeric(10,2)'), true);
	assert.equal(isSameClause(clauses.Typename, 'timestamptz(3)', 'timestamp(3) with time zone'), true);
	assert.equal(isSameClause(clauses.Typename, 'character varying(20)[]', 'varchar(20)[]'), true);
	assert.equal(isSameClause(clauses.Typename, 'varchar(20)', 'varchar(21)'), false);
	assert.equal(isSameClause(clauses.Typename, 'int', 'bigint'), false);
});

test('isSameClause compares a column of an index with the defaults of its options', () => {
	assert.equal(isSameClause(clauses.index_elem, 'name desc', '"name" DESC NULLS FIRST'), true);
	assert.equal(isSameClause(clauses.index_elem, 'name', '(name) ASC NULLS LAST'), true);
	assert.equal(isSameClause(clauses.index_elem, 'lower(email)', 'lower((email)::text)', { columnTypes: { email: 'varchar' } }), true);
	assert.equal(isSameClause(clauses.index_elem, 'name desc', 'name DESC NULLS LAST'), false);
	assert.equal(isSameClause(clauses.index_elem, 'lower(email)', 'email'), false);
});

test('isSameClause follows a renamed column', () => {
	assert.equal(isSameClause(clauses.a_expr, 'a is null and b is null', '"t"."a" is null and "t"."c" is null', { table: 't', renamedColumns: { b: 'c' } }), true);
	assert.equal(isSameClause(clauses.index_elem, 'b', 'c', { renamedColumns: { b: 'c' } }), true);
	assert.equal(isSameClause(clauses.a_expr, 'a is null and b is null', 'a is null and c is null'), false);
});

test('parseClause parses a constraint as pg_get_constraintdef gives it', () => {
	const check = parseClause(clauses.TableConstraint, "CHECK ((length(name) > 0)) NOT VALID");
	assert.equal(check.ast?.kind, 'checkConstraint');
	assert.equal(check.ast?.kind === 'checkConstraint' && check.ast.isValidated, false);
	assert.equal(parseClause(clauses.TableConstraint, 'CHECK (f(a))').ast?.kind, 'checkConstraint');
	assert.equal(parseClause(clauses.TableConstraint, 'FOREIGN KEY (a) REFERENCES t(id) ON DELETE CASCADE').ast?.kind, 'foreignKeyConstraint');
});

test('isSameClause compares texts that do not parse as texts', () => {
	assert.equal(isSameClause(clauses.a_expr, 'a +', ' a + '), true);
	assert.equal(isSameClause(clauses.a_expr, 'a +', 'a'), false);
});

test('isSameClause compares a default by its value for the types that Postgres stores as a value', () => {
	const same = (type: string, left: string, right: string) => isSameClause(clauses.a_expr, left, right, { type });
	assert.equal(same('jsonb', `'{"a": 1, "b": 2}'`, `'{"b":2,"a":1}'`), true);
	assert.equal(same('jsonb', `'{"a": 9007199254740993}'`, `'{"a": 9007199254740992}'`), false);
	assert.equal(same('json', `'{"a": 1}'`, `'{"a":1}'`), true);
	assert.equal(same('jsonb[]', String.raw`'{"{\"a\": 1, \"b\": 2}"}'`, String.raw`'{"{\"b\":2,\"a\":1}"}'`), true);
	assert.equal(same('timestamp(4) with time zone', "'2025-05-23 09:53:53.115+00'", "'2025-05-23 12:53:53.115+03:00'"), true);
	assert.equal(same('timestamptz', "'2026-12-21 14:19:34.46+00'", "'2026-12-21 14:19:34.460+00'"), true);
	assert.equal(same('timestamptz', "'2026-12-21 14:19:34.123456+00'", "'2026-12-21 14:19:34.123457+00'"), false);
	assert.equal(same('timestamptz[]', `'{"2025-05-23 09:53:53.115+00"}'`, `'{"2025-05-23 12:53:53.115+03:00"}'`), true);
	assert.equal(same('time with time zone', "'12:00+00'", "'12:00:00+00'"), true);
	assert.equal(same('time with time zone', "'12:00+00'", "'12:01+00'"), false);
	assert.equal(isSameClause(clauses.Typename, 'numeric(6)', 'numeric(6,0)'), true);
	assert.equal(isSameClause(clauses.Typename, 'numeric(6)', 'numeric(6,1)'), false);
});

test('readNames gives the relations, the columns and the sequences of a text', () => {
	assert.deepEqual(readNames('query', 'with c as (select 1) select u.id, (r).f from app.users u join c using (k) where x::kind is null'), {
		relations: [['app', 'users'], ['kind']],
		columns: [['u', 'id'], ['r'], ['x'], ['f'], ['k']],
		sequences: [],
	});
	assert.deepEqual(readNames('expression', "nextval('s') + setval('t'::regclass, price)"), { relations: [['regclass']], columns: [['price']], sequences: ['s', 't'] });
	assert.deepEqual(readNames('expression', "nextval('users_id_seq'::regclass)")?.sequences, ['users_id_seq']);
	assert.deepEqual(readNames('expression', 'email desc')?.columns, [['email']]);
	assert.equal(readNames('query', 'select from from'), null);
	assert.equal(readNames('expression', 'a +'), null);
});

test('walk finds the column references of an expression, and childrenOf gives the children in source order', () => {
	const expression = parseClause(clauses.a_expr, 'a + t.b * f(c)').ast!;
	const names: string[][] = [];
	walk(expression, { columnReference: (node) => void names.push([...node.name]) });
	assert.deepEqual(names, [['a'], ['t', 'b'], ['c']]);
	assert.deepEqual(childrenOf(expression).map((node) => [node.kind, node.start]), [['columnReference', 0], ['binaryExpression', 4]]);
});

test('tokenize gives tokens with offsets, so that a caller can collapse the whitespace outside of string literals', () => {
	const source = "select  'two  spaces'  ,  1";
	const { tokens } = tokenize(source);
	assert.deepEqual(tokens.filter((token) => !token.isTrivia).map((token) => source.slice(token.start, token.end)), ['select', "'two  spaces'", ',', '1']);
	const edits = tokens.filter((token) => token.kind === 'whitespace').map((token) => ({ start: token.start, end: token.end, text: ' ' }));
	assert.equal(applyEdits(source, edits), "select 'two  spaces' , 1");
});

test('isSameNode compares the expressions of two columns of an index with the types of the columns', () => {
	const left = parseClause(clauses.index_elem, 'lower(email)').ast!.expression!;
	const right = parseClause(clauses.index_elem, 'lower((email)::text) desc').ast!.expression!;
	assert.equal(isSameNode(left, right), false);
	assert.equal(isSameNode(left, right, { columnTypes: { email: 'varchar' } }), true);
	assert.equal(isSameNode(left, parseClause(clauses.index_elem, 'upper(email)').ast!.expression!, { columnTypes: { email: 'varchar' } }), false);
});

test('applyEdits replaces the ranges of edits in any order and rejects edits that overlap', () => {
	const source = 'select a from t';
	assert.equal(applyEdits(source, [{ start: 14, end: 15, text: 'users' }, { start: 7, end: 8, text: 'id' }]), 'select id from users');
	assert.equal(applyEdits(source, [{ start: 6, end: 6, text: ' x,' }, { start: 6, end: 6, text: ' y,' }, { start: 6, end: 8, text: ' a' }]), 'select x, y, a from t');
	assert.equal(applyEdits(source, []), source);
	assert.throws(() => applyEdits(source, [{ start: 0, end: 8, text: '' }, { start: 7, end: 8, text: 'b' }]), { message: 'The edit from 7 to 8 overlaps an edit that ends at 8. Merge the two edits into one edit.' });
	assert.throws(() => applyEdits(source, [{ start: 10, end: 20, text: '' }]), /outside of the text of length 15/);
});
