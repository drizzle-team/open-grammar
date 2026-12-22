import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import ts from 'typescript';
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
	AexprConst: ["DATE '2020-01-01'", 'cast'],
	expr_list: ['lower(a), (a + b)', ['functionCall', 'binaryExpression']],
	Typename: ['numeric(10, 2)[]', 'typeName'],
	SimpleTypename: ['numeric(10, 2)', 'typeName'],
	func_type: ['users.id%TYPE', 'typeName'],
	opt_interval: ['DAY TO SECOND(3)', { fields: 'dayToSecond', modifiers: ['integerLiteral'] }],
	index_elem: ['lower(email) DESC NULLS LAST', 'indexElement'],
	TableConstraint: ['CHECK ((a > 0)) NOT VALID', 'checkConstraint'],
	ExclusionConstraintElem: ['room WITH =', 'exclusionElement'],
	name: ['users', ['users']],
	name_list: ['a, b', ['a', 'b']],
	opt_name_list: ['(a, b)', ['a', 'b']],
	any_name: ['app.email_ops', ['app', 'email_ops']],
	qualified_name: ['app.users', ['app', 'users']],
	qualified_name_list: ['app.users, posts', [['app', 'users'], ['posts']]],
	attrs: ['.users.id', ['users', 'id']],
	columnList: ['id, email', ['id', 'email']],
	opt_column_list: ['(id, email)', ['id', 'email']],
	any_operator: ['pg_catalog.+', ['pg_catalog', '+']],
	all_Op: ['@>', ['@>']],
	MathOp: ['<=', ['<=']],
	qual_Op: ['OPERATOR(pg_catalog.+)', ['pg_catalog', '+']],
	qual_all_Op: ['+', ['+']],
	subquery_Op: ['NOT LIKE', ['!~~']],
	Sconst: ["'a'", 'stringLiteral'],
	NumericOnly: ['-1.5', 'numericLiteral'],
	func_application: ['count(DISTINCT a)', 'functionCall'],
	func_expr: ['sum(a) FILTER (WHERE b) OVER w', 'functionCall'],
	func_expr_windowless: ['COALESCE(a, 0)', 'coalesce'],
	func_expr_common_subexpr: ['EXTRACT(YEAR FROM a)', 'extract'],
	json_aggregate_func: ['JSON_ARRAYAGG(a ORDER BY b)', 'jsonArrayAggregate'],
	func_arg_expr: ['a => 1', 'namedArgument'],
	labeled_expr_list: ['a AS x, b', ['labeledExpression', 'labeledExpression']],
	indirection_el: ['[1]', 'subscript'],
	indirection: ['.address[1]', ['fieldSelection', 'subscript']],
	opt_indirection: ['[1:2]', ['slice']],
	window_specification: ['(PARTITION BY a ORDER BY b)', 'windowSpecification'],
	window_definition: ['w AS (PARTITION BY a)', 'windowDefinition'],
	over_clause: ['OVER w', 'windowReference'],
	opt_frame_clause: ['ROWS BETWEEN 1 PRECEDING AND CURRENT ROW', 'windowFrame'],
	frame_bound: ['1 PRECEDING', 'frameBound'],
	select_with_parens: ['(SELECT 1)', 'select'],
	select_no_parens: ['SELECT 1 ORDER BY 1', 'select'],
	select_clause: ['(SELECT 1 LIMIT 1)', 'select'],
	simple_select: ['SELECT 1 UNION SELECT 2', 'setOperation'],
	SelectStmt: ['VALUES (1), (2)', 'values'],
	InsertStmt: ['INSERT INTO users (id) VALUES (1)', 'insert'],
	UpdateStmt: ['UPDATE users SET id = 1', 'update'],
	DeleteStmt: ['DELETE FROM users WHERE id = 1', 'delete'],
	MergeStmt: ['MERGE INTO a USING b ON a.id = b.id WHEN MATCHED THEN DELETE', 'merge'],
	PreparableStmt: ['DELETE FROM users', 'delete'],
	ViewStmt: ['CREATE VIEW v AS SELECT 1', 'createView'],
	CreateMatViewStmt: ['CREATE MATERIALIZED VIEW v AS SELECT 1', 'createMaterializedView'],
	with_clause: ['WITH c AS (SELECT 1)', 'with'],
	opt_with_clause: ['WITH c AS (SELECT 1)', 'with'],
	common_table_expr: ['c (id) AS (SELECT 1)', 'commonTableExpression'],
	opt_search_clause: ['SEARCH DEPTH FIRST BY id SET position', 'searchClause'],
	opt_cycle_clause: ['CYCLE id SET is_cycle USING path', 'cycleClause'],
	distinct_clause: ['DISTINCT ON (a)', 'distinct'],
	target_list: ['id, lower(email) AS email', ['target', 'target']],
	into_clause: ['INTO TEMPORARY copy', 'into'],
	from_list: ['users u, posts', ['relation', 'relation']],
	table_ref: ['users u JOIN posts p ON p.user_id = u.id', 'join'],
	relation_expr: ['ONLY app.users', 'relation'],
	relation_expr_opt_alias: ['ONLY users AS u', 'relation'],
	alias_clause: ['AS u (id, email)', 'alias'],
	tablesample_clause: ['TABLESAMPLE system (10) REPEATABLE (1)', 'tableSample'],
	TableFuncElementList: ['a integer, b text', ['functionColumn', 'functionColumn']],
	xmltable_column_el: ["id integer PATH '@id' NOT NULL", 'xmlTableColumn'],
	where_clause: ['WHERE a > 0', 'binaryExpression'],
	where_or_current_clause: ['WHERE CURRENT OF c', 'currentOf'],
	group_by_list: ['a, ROLLUP (b, c)', ['columnReference', 'rollup']],
	sort_clause: ['ORDER BY a DESC, b', ['sortItem', 'sortItem']],
	sortby_list: ['a DESC, b', ['sortItem', 'sortItem']],
	for_locking_clause: ['FOR UPDATE OF users NOWAIT', ['lockingClause']],
	set_clause_list: ['a = 1, (b, c) = (2, 3)', ['assignment', 'multipleAssignment']],
	set_target: ['address.city', 'assignmentTarget'],
	opt_on_conflict: ['ON CONFLICT (id) DO NOTHING', 'onConflict'],
	merge_when_clause: ['WHEN MATCHED THEN DELETE', 'mergeWhenClause'],
	returning_clause: ['RETURNING id', 'returning'],
	def_arg: ['on', 'keywordArgument'],
	reloption_elem: ['toast.autovacuum_enabled = false', 'definitionElement'],
	reloptions: ['(fillfactor = 70)', ['definitionElement']],
	opt_reloptions: ['WITH (security_barrier = true)', ['definitionElement']],
	OptTableSpace: ['TABLESPACE fast', 'fast'],
	table_access_method_clause: ['USING heap', 'heap'],
	json_value_expr: ['data FORMAT JSON', 'jsonInput'],
	json_name_and_value: ["'id' : id", 'jsonKeyValue'],
	json_format_clause: ['FORMAT JSON', 'jsonFormat'],
	json_format_clause_opt: ['FORMAT JSON ENCODING UTF8', 'jsonFormat'],
	json_returning_clause_opt: ['RETURNING jsonb', 'jsonReturning'],
	json_passing_clause_opt: ['PASSING a AS x', ['jsonArgument']],
	json_on_error_clause_opt: ['NULL ON ERROR', 'jsonBehavior'],
	json_behavior_clause_opt: ['NULL ON EMPTY ERROR ON ERROR', { onEmpty: 'jsonBehavior', onError: 'jsonBehavior' }],
	json_table_column_definition_list: ["id FOR ORDINALITY, name text PATH '$.name'", ['ordinalityColumn', 'jsonTableValueColumn']],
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

/** More texts for the test of the node kinds. One text holds many kinds, because an item of a list is a root too. */
const kindSources: readonly (readonly [clause: keyof typeof clauses, source: string])[] = [
	['expr_list', "1, 1.5, B'1', true, NULL, 'a', a, t.*, $1, (a).b, -a, a AND b, a OR b, NOT a, a IS NULL, a IS TRUE, a IS DISTINCT FROM b, a IS DOCUMENT, a IS NORMALIZED, a IS JSON"],
	['expr_list', "a LIKE b, a SIMILAR TO b, a BETWEEN 1 AND 2, a IN (1), a IN (SELECT 1), a = ANY (SELECT 1), a = ANY (b), EXISTS (SELECT 1), (SELECT 1), ARRAY(SELECT 1), ARRAY[1]"],
	['expr_list', '(a, b), (a, b) OVERLAPS (c, d), GROUPING(a), CASE WHEN a THEN b END, a COLLATE "C", a AT TIME ZONE b, a AT LOCAL, DEFAULT, a::text, TREAT(a AS b), COLLATION FOR (a), CURRENT_DATE'],
	['expr_list', "NORMALIZE(a), OVERLAY(a PLACING b FROM 1), POSITION(a IN b), SUBSTRING(a FROM 1), SUBSTRING(a SIMILAR b ESCAPE c), TRIM(a), NULLIF(a, b), GREATEST(a), LEAST(a), MERGE_ACTION()"],
	['expr_list', 'XMLCONCAT(a), XMLELEMENT(NAME a), XMLEXISTS(a PASSING b), XMLFOREST(a), XMLPARSE(CONTENT a), XMLPI(NAME a), XMLROOT(a, VERSION b), XMLSERIALIZE(CONTENT a AS text)'],
	['expr_list', "JSON_OBJECT(a : b), JSON_ARRAY(a), JSON_ARRAY(SELECT 1), JSON(a), JSON_SCALAR(a), JSON_SERIALIZE(a), JSON_QUERY(a, b), JSON_VALUE(a, b), JSON_EXISTS(a, b), JSON_OBJECTAGG(a : b)"],
	['indirection', '.*'],
	['def_arg', '='],
	['from_list', "(SELECT 1) a, f(1), ROWS FROM (f(1)), XMLTABLE(a PASSING b COLUMNS c text), JSON_TABLE(a, '$' COLUMNS (c text))"],
	['group_by_list', '(), CUBE (a), GROUPING SETS (a)'],
	['json_table_column_definition_list', "a text EXISTS, NESTED '$' COLUMNS (b text)"],
	['TableConstraint', 'UNIQUE (a)'],
	['TableConstraint', 'PRIMARY KEY (a)'],
	['TableConstraint', 'NOT NULL a'],
	['TableConstraint', 'FOREIGN KEY (a) REFERENCES b'],
	['TableConstraint', 'EXCLUDE (a WITH =)'],
];

/** The node kinds that no clause gives, because the build function of a larger rule builds them. */
const kindsWithoutClause: Readonly<Record<string, string>> = {
	conflictConstraint: 'The build function of opt_on_conflict builds it.',
	conflictTarget: 'The build function of opt_on_conflict builds it.',
	insertTarget: 'The build function of InsertStmt builds it.',
	mergeDelete: 'The build function of merge_when_clause builds it.',
	mergeDoNothing: 'It has no rule of its own. The words DO NOTHING are tokens of merge_when_clause.',
	mergeInsert: 'The build function of merge_when_clause builds it.',
	mergeUpdate: 'The build function of merge_when_clause builds it.',
	returningAlias: 'The build function of returning_clause builds it.',
	rowsFromItem: 'The build function of table_ref builds it.',
	whenClause: 'The build function of c_expr builds it.',
	xmlNamespace: 'The build function of table_ref builds it.',
};

/** The kinds of all nodes that the result of a clause or a statement of the query entry point can hold, read from the types. */
function nodeKindsOfTypes(): Set<string> {
	const path = fileURLToPath(new URL('../../dialects/postgres/src/query/index.ts', import.meta.url));
	const program = ts.createProgram([path], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, strict: true, allowImportingTsExtensions: true, noEmit: true });
	const checker = program.getTypeChecker();
	const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(path)!)!);
	const symbolOf = (name: string): ts.Symbol => {
		const symbol = exported.find((item) => item.name === name)!;
		return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
	};
	const kinds = new Set<string>();
	const seen = new Set<ts.Type>();
	const visit = (type: ts.Type): void => {
		if (seen.has(type)) return;
		seen.add(type);
		if (type.isUnion()) type.types.forEach(visit);
		else if (checker.isArrayType(type)) checker.getTypeArguments(type as ts.TypeReference).forEach(visit);
		else if (type.flags & ts.TypeFlags.Object) {
			for (const property of type.getProperties()) {
				const propertyType = checker.getTypeOfSymbol(property);
				if (property.name === 'kind') for (const kind of propertyType.isUnion() ? propertyType.types : [propertyType]) kinds.add((kind as ts.StringLiteralType).value);
				else if (property.name !== 'cst') visit(propertyType);
			}
		}
	};
	visit(checker.getDeclaredTypeOfSymbol(symbolOf('QueryStatement')));
	for (const clause of checker.getTypeOfSymbol(symbolOf('clauses')).getProperties()) {
		const build = checker.getTypeOfSymbol(checker.getTypeOfSymbol(clause).getProperty('build')!);
		visit(build.getCallSignatures()[0].getReturnType());
	}
	return kinds;
}

test('each node kind of the query entry point is the root of the AST of a clause, apart from the listed kinds', () => {
	const roots = new Set<unknown>();
	for (const [name, source] of [...Object.entries(samples).map(([clause, [text]]) => [clause as keyof typeof clauses, text] as const), ...kindSources]) {
		const { ast, errors } = parseClause<unknown>(clauses[name], source);
		assert.deepEqual(errors, [], source);
		for (const shape of [shapeOf(ast)].flat()) roots.add(shape);
	}
	const kinds = nodeKindsOfTypes();
	assert.ok(kinds.size > 100, `The types give only ${kinds.size} node kinds.`);
	assert.deepEqual([...kinds].filter((kind) => !roots.has(kind)).sort(), Object.keys(kindsWithoutClause).sort());
});

test('parseClause accepts an empty text for a clause that can have no text', () => {
	for (const clause of [
		clauses.where_clause,
		clauses.opt_with_clause,
		clauses.OptTableSpace,
		clauses.where_or_current_clause,
		clauses.over_clause,
		clauses.opt_frame_clause,
		clauses.opt_search_clause,
		clauses.opt_cycle_clause,
		clauses.into_clause,
		clauses.opt_on_conflict,
	]) {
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
