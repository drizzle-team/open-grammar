import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import ts from 'typescript';
import * as definitions from '../../dialects/postgres/src/query/ast.ts';
import { defineAst, defineAstOfKind } from '../../dialects/postgres/src/query/definition.ts';
import type { NodeTable } from '../../shared/ast/node-table.ts';
import { nodeTable } from '../../dialects/postgres/src/generated/node-table.ts';
import { applyEdits, ast, buildAst, childrenOf, isSameAst, isSameNode, parseAst, readNames, tokenize, utils, walk, type SameAstOptions } from '../../dialects/postgres/src/query/index.ts';

test('parseAst parses one expression or one type name and nothing else', () => {
	assert.equal(parseAst("lower(email) <> 'x'", ast.expression).ast?.kind, 'binaryExpression');
	assert.equal(parseAst('default -1', ast.expression).ast?.kind, 'binaryExpression');
	assert.deepEqual(parseAst('timestamp (3) with time zone', ast.typeName).ast?.name, ['timestamptz']);
	assert.equal(parseAst('a +', ast.expression).errors[0].message, 'syntax error at end of input');
	assert.equal(parseAst('1; select 2', ast.expression).errors[0].message, 'syntax error at or near ";"');
	assert.equal(parseAst('select 1', ast.expression).ast, null);
	assert.equal(parseAst('a + 1', ast.typeName).ast, null);
	assert.equal(parseAst('', ast.expression).ast, null);
});

/** One text for each definition, with the shape of its result: the kind of a node, the shapes of the items of a list or of the fields of an object, or the value. */
const samples: { readonly [Name in keyof typeof ast]: readonly [source: string, shape: unknown] } = {
	expression: ["lower(email) <> 'x'", 'binaryExpression'],
	expressionList: ['lower(a), (a + b)', ['functionCall', 'binaryExpression']],
	indirection: ['.address[1]', ['fieldSelection', 'subscript']],
	indirectionStep: ['[1]', 'subscript'],
	whenClause: ["WHEN a > 0 THEN 'positive'", 'whenClause'],
	stringLiteral: ["'a'", 'stringLiteral'],
	numericLiteral: ['-1.5', 'numericLiteral'],
	typeName: ['numeric(10, 2)[]', 'typeName'],
	intervalFields: ['DAY TO SECOND(3)', { fields: 'dayToSecond', modifiers: ['integerLiteral'] }],
	qualifiedName: ['app.users', ['app', 'users']],
	qualifiedNameList: ['app.users, posts', [['app', 'users'], ['posts']]],
	nameList: ['a, b', ['a', 'b']],
	operator: ['NOT LIKE', ['!~~']],
	qualifiedOperator: ['pg_catalog.+', ['pg_catalog', '+']],
	functionExpression: ['sum(a) FILTER (WHERE b) OVER w', 'functionCall'],
	functionArgument: ['a => 1', 'namedArgument'],
	labeledExpressionList: ['a AS x, b', ['labeledExpression', 'labeledExpression']],
	windowSpecification: ['(PARTITION BY a ORDER BY b)', 'windowSpecification'],
	windowDefinition: ['w AS (PARTITION BY a)', 'windowDefinition'],
	over: ['OVER w', 'windowReference'],
	windowFrame: ['ROWS BETWEEN 1 PRECEDING AND CURRENT ROW', 'windowFrame'],
	frameBound: ['1 PRECEDING', 'frameBound'],
	select: ['VALUES (1), (2)', 'values'],
	insert: ['INSERT INTO users (id) VALUES (1)', 'insert'],
	update: ['UPDATE users SET id = 1', 'update'],
	delete: ['DELETE FROM users WHERE id = 1', 'delete'],
	merge: ['MERGE INTO a USING b ON a.id = b.id WHEN MATCHED THEN DELETE', 'merge'],
	preparableStatement: ['DELETE FROM users', 'delete'],
	createView: ['CREATE VIEW v AS SELECT 1', 'createView'],
	createMaterializedView: ['CREATE MATERIALIZED VIEW v AS SELECT 1', 'createMaterializedView'],
	with: ['WITH c AS (SELECT 1)', 'with'],
	commonTableExpression: ['c (id) AS (SELECT 1)', 'commonTableExpression'],
	searchClause: ['SEARCH DEPTH FIRST BY id SET position', 'searchClause'],
	cycleClause: ['CYCLE id SET is_cycle USING path', 'cycleClause'],
	distinct: ['DISTINCT ON (a)', 'distinct'],
	targetList: ['id, lower(email) AS email', ['target', 'target']],
	into: ['INTO TEMPORARY copy', 'into'],
	currentOf: ['CURRENT OF c', 'currentOf'],
	groupByList: ['a, ROLLUP (b, c)', ['columnReference', 'rollup']],
	orderBy: ['ORDER BY a DESC, b', ['sortItem', 'sortItem']],
	locking: ['FOR UPDATE OF users NOWAIT', ['lockingClause']],
	fromList: ['users u, posts', ['relation', 'relation']],
	fromItem: ['users u JOIN posts p ON p.user_id = u.id', 'join'],
	relation: ['ONLY users AS u', 'relation'],
	alias: ['AS u (id, email)', 'alias'],
	tableSample: ['TABLESAMPLE system (10) REPEATABLE (1)', 'tableSample'],
	functionColumnList: ['a integer, b text', ['functionColumn', 'functionColumn']],
	rowsFromItem: ['f(1) AS (a integer)', 'rowsFromItem'],
	xmlTableColumn: ["id integer PATH '@id' NOT NULL", 'xmlTableColumn'],
	xmlNamespace: ["'http://example.com' AS x", 'xmlNamespace'],
	jsonTableColumnList: ["id FOR ORDINALITY, name text PATH '$.name'", ['ordinalityColumn', 'jsonTableValueColumn']],
	insertTarget: ['app.users', 'insertTarget'],
	assignmentList: ['a = 1, (b, c) = (2, 3)', ['assignment', 'multipleAssignment']],
	assignmentTarget: ['address.city', 'assignmentTarget'],
	onConflict: ['ON CONFLICT (id) DO NOTHING', 'onConflict'],
	conflictTarget: ['(id) WHERE a > 0', 'conflictTarget'],
	mergeWhenClause: ['WHEN MATCHED THEN DELETE', 'mergeWhenClause'],
	mergeUpdate: ['UPDATE SET a = 1', 'mergeUpdate'],
	mergeDelete: ['DELETE', 'mergeDelete'],
	mergeInsert: ['INSERT (a) VALUES (1)', 'mergeInsert'],
	returning: ['RETURNING id', 'returning'],
	returningAlias: ['OLD AS o', 'returningAlias'],
	indexElement: ['lower(email) DESC NULLS LAST', 'indexElement'],
	tableConstraint: ['CHECK ((a > 0)) NOT VALID', 'checkConstraint'],
	exclusionElement: ['room WITH =', 'exclusionElement'],
	definitionArgument: ['on', 'keywordArgument'],
	definitionElement: ['toast.autovacuum_enabled = false', 'definitionElement'],
	relationOptions: ['WITH (security_barrier = true)', ['definitionElement']],
	tablespace: ['TABLESPACE fast', 'fast'],
	accessMethod: ['USING heap', 'heap'],
	jsonInput: ['data FORMAT JSON', 'jsonInput'],
	jsonKeyValue: ["'id' : id", 'jsonKeyValue'],
	jsonFormat: ['FORMAT JSON ENCODING UTF8', 'jsonFormat'],
	jsonReturning: ['RETURNING jsonb', 'jsonReturning'],
	jsonPassing: ['PASSING a AS x', ['jsonArgument']],
	jsonOnError: ['NULL ON ERROR', 'jsonBehavior'],
	jsonBehaviorClause: ['NULL ON EMPTY ERROR ON ERROR', { onEmpty: 'jsonBehavior', onError: 'jsonBehavior' }],
	indexElementList: ['lower(email) DESC, id', ['indexElement', 'indexElement']],
	checkConstraint: ['CONSTRAINT positive CHECK (a > 0)', 'checkConstraint'],
	uniqueConstraint: ['UNIQUE (a, b)', 'uniqueConstraint'],
	primaryKeyConstraint: ['PRIMARY KEY (id)', 'primaryKeyConstraint'],
	foreignKeyConstraint: ['FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE', 'foreignKeyConstraint'],
	exclusionConstraint: ['EXCLUDE USING gist (room WITH =)', 'exclusionConstraint'],
	notNullConstraint: ['NOT NULL email', 'notNullConstraint'],
	columnDefinition: ['id integer DEFAULT 1 NOT NULL', 'columnDefinition'],
	columnDefault: ['DEFAULT now()', 'columnDefault'],
	columnGenerated: ['GENERATED ALWAYS AS (a + b) STORED', 'columnGenerated'],
	columnIdentity: ['GENERATED ALWAYS AS IDENTITY (START WITH 10)', 'columnIdentity'],
	columnCheck: ['CHECK (a > 0)', 'columnCheck'],
	columnCheckList: ['CHECK (a > 0) CONSTRAINT small CHECK (a < 9)', ['columnCheck', 'columnCheck']],
	columnForeignKey: ['REFERENCES users (id) ON DELETE CASCADE INITIALLY DEFERRED', 'columnForeignKey'],
	columnForeignKeyList: ['REFERENCES users REFERENCES people NOT ENFORCED', ['columnForeignKey', 'columnForeignKey']],
	columnUnique: ['UNIQUE NULLS NOT DISTINCT DEFERRABLE', 'columnUnique'],
	columnPrimaryKey: ['PRIMARY KEY', 'columnPrimaryKey'],
	columnNotNull: ['CONSTRAINT required NOT NULL', 'columnNotNull'],
	columnNull: ['NULL', 'columnNull'],
	sequenceOptions: ['START WITH 10 INCREMENT BY 2', 'sequenceOptions'],
	createIndex: ['CREATE INDEX i ON users (lower(email)) WHERE id > 0', 'createIndex'],
	createPolicy: ['CREATE POLICY p ON users USING (id > 0)', 'createPolicy'],
	roleList: ['admin, CURRENT_USER', ['roleSpecification', 'roleSpecification']],
};

function shapeOf(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(shapeOf);
	if (typeof value !== 'object' || value === null) return value;
	return 'kind' in value ? value.kind : Object.fromEntries(Object.entries(value).map(([field, child]) => [field, shapeOf(child)]));
}

for (const [name, [source, shape]] of Object.entries(samples)) {
	test(`parseAst parses the sample of ast.${name}`, () => {
		const result = parseAst<unknown>(source, ast[name as keyof typeof ast]);
		assert.deepEqual(result.errors, []);
		assert.deepEqual(shapeOf(result.ast), shape);
	});
}

test('each definition has a sample, and the definitions are the exports of one file', () => {
	assert.deepEqual(Object.keys(samples).sort(), Object.keys(ast).sort());
	assert.deepEqual({ ...ast }, { ...definitions });
});

/** More texts for the test of the node kinds. One text holds many kinds, because an item of a list is a root too. */
const kindSources: readonly (readonly [name: keyof typeof ast, source: string])[] = [
	['expressionList', "1, 1.5, B'1', true, NULL, 'a', a, t.*, $1, (a).b, -a, a AND b, a OR b, NOT a, a IS NULL, a IS TRUE, a IS DISTINCT FROM b, a IS DOCUMENT, a IS NORMALIZED, a IS JSON"],
	['expressionList', "a LIKE b, a SIMILAR TO b, a BETWEEN 1 AND 2, a IN (1), a IN (SELECT 1), a = ANY (SELECT 1), a = ANY (b), EXISTS (SELECT 1), (SELECT 1), ARRAY(SELECT 1), ARRAY[1]"],
	['expressionList', '(a, b), (a, b) OVERLAPS (c, d), GROUPING(a), CASE WHEN a THEN b END, a COLLATE "C", a AT TIME ZONE b, a AT LOCAL, DEFAULT, a::text, TREAT(a AS b), COLLATION FOR (a), CURRENT_DATE'],
	['expressionList', "NORMALIZE(a), OVERLAY(a PLACING b FROM 1), POSITION(a IN b), SUBSTRING(a FROM 1), SUBSTRING(a SIMILAR b ESCAPE c), TRIM(a), NULLIF(a, b), GREATEST(a), LEAST(a), MERGE_ACTION()"],
	['expressionList', 'XMLCONCAT(a), XMLELEMENT(NAME a), XMLEXISTS(a PASSING b), XMLFOREST(a), XMLPARSE(CONTENT a), XMLPI(NAME a), XMLROOT(a, VERSION b), XMLSERIALIZE(CONTENT a AS text)'],
	['expressionList', "JSON_OBJECT(a : b), JSON_ARRAY(a), JSON_ARRAY(SELECT 1), JSON(a), JSON_SCALAR(a), JSON_SERIALIZE(a), JSON_QUERY(a, b), JSON_VALUE(a, b), JSON_EXISTS(a, b), JSON_OBJECTAGG(a : b)"],
	['indirection', '.*'],
	['indirection', '[1:2]'],
	['definitionArgument', '='],
	['fromList', "(SELECT 1) a, f(1), ROWS FROM (f(1)), XMLTABLE(a PASSING b COLUMNS c text), JSON_TABLE(a, '$' COLUMNS (c text))"],
	['groupByList', '(), CUBE (a), GROUPING SETS (a)'],
	['jsonTableColumnList', "a text EXISTS, NESTED '$' COLUMNS (b text)"],
	['tableConstraint', 'UNIQUE (a)'],
	['tableConstraint', 'PRIMARY KEY (a)'],
	['tableConstraint', 'NOT NULL a'],
	['tableConstraint', 'FOREIGN KEY (a) REFERENCES b'],
	['tableConstraint', 'EXCLUDE (a WITH =)'],
	['expressionList', 'EXTRACT(YEAR FROM a), COALESCE(a, 0), JSON_ARRAYAGG(a)'],
	['select', 'SELECT 1'],
	['select', 'SELECT 1 UNION SELECT 2'],
	['conflictTarget', 'ON CONSTRAINT a'],
];

/** The node kinds that no definition gives, with the reason. */
const kindsWithoutDefinition: Readonly<Record<string, string>> = {
	mergeDoNothing: 'It has no rule of its own. The words DO NOTHING are tokens of the rule of mergeWhenClause.',
};

/** The types of the query entry point: the type of each definition, by name, and the type of a statement of `parse`. */
function readTypes(): { readonly checker: ts.TypeChecker; readonly results: ReadonlyMap<string, ts.Type>; readonly statement: ts.Type } {
	const path = fileURLToPath(new URL('../../dialects/postgres/src/query/index.ts', import.meta.url));
	const program = ts.createProgram([path], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, strict: true, allowImportingTsExtensions: true, noEmit: true });
	const checker = program.getTypeChecker();
	const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(path)!)!);
	const symbolOf = (name: string): ts.Symbol => {
		const symbol = exported.find((item) => item.name === name)!;
		return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
	};
	const definitionSymbols = checker.getExportsOfModule(symbolOf('ast'));
	assert.equal(definitionSymbols.length, Object.keys(ast).length);
	const resultOf = (definition: ts.Symbol): ts.Type => checker.getTypeOfSymbol(checker.getTypeOfSymbol(definition).getProperty('build')!).getCallSignatures()[0].getReturnType();
	return {
		checker,
		results: new Map(definitionSymbols.map((definition) => [definition.name, resultOf(definition)])),
		statement: checker.getDeclaredTypeOfSymbol(symbolOf('QueryStatement')),
	};
}

const types = readTypes();

/** The kinds of all nodes that the result of a definition or a statement of the query entry point can hold, read from the types. */
function nodeKindsOfTypes(): Set<string> {
	const { checker, results, statement } = types;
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
	visit(statement);
	for (const result of results.values()) visit(result);
	return kinds;
}

test('each node kind of the query entry point is the root of the AST of a definition, apart from the listed kinds', () => {
	const roots = new Set<unknown>();
	for (const [name, source] of [...Object.entries(samples).map(([name, [text]]) => [name as keyof typeof ast, text] as const), ...kindSources]) {
		const result = parseAst<unknown>(source, ast[name]);
		assert.deepEqual(result.errors, [], source);
		for (const shape of [shapeOf(result.ast)].flat()) roots.add(shape);
	}
	const kinds = nodeKindsOfTypes();
	assert.ok(kinds.size > 100, `The types give only ${kinds.size} node kinds.`);
	assert.deepEqual([...kinds].filter((kind) => !roots.has(kind)).sort(), Object.keys(kindsWithoutDefinition).sort());
});

/** The fields that hold nodes and for which `parts` has no entry. */
const partsWithoutDefinition: Readonly<Record<string, readonly string[]>> = {
	select: ['windows'],
	returning: ['aliases'],
	insert: ['columns'],
	merge: ['whenClauses'],
	createView: ['options'],
	createMaterializedView: ['options'],
	createIndex: ['options'],
	mergeWhenClause: ['action'],
	mergeInsert: ['columns'],
	indexElement: ['operatorClassOptions'],
	uniqueConstraint: ['options'],
	primaryKeyConstraint: ['options'],
	exclusionConstraint: ['elements', 'options'],
	columnDefinition: ['options'],
	columnUnique: ['options'],
	columnPrimaryKey: ['options'],
	with: ['queries'],
};

test('a definition of one node kind has a definition for each field that holds nodes, apart from the listed fields', () => {
	const { checker, results } = types;
	const actual: Record<string, readonly string[]> = {};
	for (const [name, result] of results) {
		const nodes = (result.isUnion() ? result.types : [result]).filter((type) => type.getProperty('kind') !== undefined);
		const kindOf = (type: ts.Type): string => (checker.getTypeOfSymbol(type.getProperty('kind')!) as ts.StringLiteralType).value;
		// A definition with the name of a kind, such as `select`, has the fields of that kind, also if it gives more kinds.
		const node = nodes.length === 1 ? nodes[0] : nodes.find((type) => kindOf(type) === name);
		const fields = Object.keys(ast[name as keyof typeof ast].parts);
		if (node === undefined) {
			assert.deepEqual(fields, [], name);
			continue;
		}
		const missing = Object.entries((nodeTable as NodeTable)[kindOf(node)])
			.filter(([field, { kinds }]) => kinds !== undefined && !fields.includes(field))
			.map(([field]) => field);
		if (missing.length > 0) actual[name] = missing.sort();
	}
	assert.deepEqual(actual, partsWithoutDefinition);
});

/** Texts for each definition with parts, which together give a value for each of its fields. */
const partSources: Readonly<Record<string, readonly string[]>> = {
	whenClause: ['WHEN a > 0 THEN f(b)'],
	typeName: ['numeric(10, 2)'],
	windowSpecification: ['(PARTITION BY a, b ORDER BY c DESC ROWS UNBOUNDED PRECEDING)'],
	windowDefinition: ['w AS (PARTITION BY a)'],
	windowFrame: ['ROWS BETWEEN 1 PRECEDING AND 2 FOLLOWING'],
	frameBound: ['a + 1 PRECEDING'],
	select: ['WITH c AS (SELECT 1) SELECT DISTINCT ON (a) a, b AS x INTO TEMP t FROM c, d WHERE a > 0 GROUP BY a, ROLLUP (b) HAVING count(*) > 1 ORDER BY a DESC, b LIMIT 1 + 1 OFFSET 2 FOR UPDATE OF c NOWAIT'],
	insert: ['WITH c AS (SELECT 1) INSERT INTO app.users (id) SELECT * FROM c ON CONFLICT (id) DO NOTHING RETURNING id'],
	update: ['WITH c AS (SELECT 1) UPDATE ONLY users u SET a = 1, (b, d) = (2, 3) FROM c, e WHERE a > 0 RETURNING id'],
	delete: ['WITH c AS (SELECT 1) DELETE FROM users AS u USING c, e WHERE a > 0 RETURNING id'],
	merge: ['WITH c AS (SELECT 1) MERGE INTO a AS t USING c JOIN b ON c.id = b.id ON t.id = b.id WHEN MATCHED THEN DELETE RETURNING a'],
	createView: ['CREATE VIEW app.v (a, b) WITH (security_barrier = true) AS SELECT 1, 2'],
	createMaterializedView: ['CREATE MATERIALIZED VIEW app.v (a, b) USING heap WITH (fillfactor = 70) TABLESPACE fast AS SELECT 1, 2'],
	createIndex: ['CREATE INDEX i ON app.users USING gin (lower(email) DESC, id) INCLUDE (a, b) WITH (fillfactor = 70) TABLESPACE fast WHERE a > 0'],
	createPolicy: ['CREATE POLICY p ON app.users TO admin, CURRENT_USER USING (a > 0) WITH CHECK (b IN (1, 2))'],
	commonTableExpression: ['c (a, b) AS (DELETE FROM t RETURNING a, b) SEARCH DEPTH FIRST BY a SET o CYCLE a SET m USING p'],
	searchClause: ['SEARCH DEPTH FIRST BY a, b SET o'],
	cycleClause: ["CYCLE a, b SET m TO 'y' DEFAULT 'n' USING p"],
	distinct: ['DISTINCT ON (a, lower(b))'],
	into: ['INTO TEMPORARY app.copy'],
	relation: ['app.users AS u TABLESAMPLE system (10)'],
	alias: ['AS u (a, b)'],
	tableSample: ['TABLESAMPLE app.system (10, a) REPEATABLE (1 + 1)'],
	rowsFromItem: ['f(1) AS (a integer, b text)'],
	xmlTableColumn: ["a integer PATH '@id' DEFAULT 1 + 1"],
	xmlNamespace: ["'http://example.com' AS x"],
	insertTarget: ['app.users'],
	assignmentTarget: ['a.b[1]'],
	onConflict: ['ON CONFLICT (id) WHERE b DO UPDATE SET a = 1, b = 2 WHERE c > 0'],
	conflictTarget: ['(lower(a), b) WHERE c > 0'],
	mergeWhenClause: ['WHEN MATCHED AND a > 0 THEN DELETE'],
	mergeUpdate: ['UPDATE SET a = 1, b = 2'],
	mergeInsert: ['INSERT (a, b) VALUES (1, f(2))'],
	returning: ['RETURNING a, lower(b) AS c'],
	indexElement: ['lower(email) COLLATE app.c app.text_ops DESC'],
	checkConstraint: ['CHECK (a > 0)'],
	uniqueConstraint: ['UNIQUE (a, b) INCLUDE (c, d) WITH (fillfactor = 70)'],
	primaryKeyConstraint: ['PRIMARY KEY (a, b) INCLUDE (c, d) WITH (fillfactor = 70)'],
	foreignKeyConstraint: ['FOREIGN KEY (a, b) REFERENCES app.users (c, d) ON DELETE SET NULL (a, b)'],
	exclusionConstraint: ['EXCLUDE USING gist (a WITH =) INCLUDE (c, d) WITH (fillfactor = 70) WHERE (a > 0)'],
	exclusionElement: ['lower(a) DESC WITH OPERATOR(pg_catalog.=)'],
	columnDefinition: [
		'a numeric(10, 2) COLLATE app.c DEFAULT 1 CONSTRAINT required NOT NULL CHECK (a > 0) CHECK (a < 9) PRIMARY KEY UNIQUE DEFERRABLE REFERENCES b INITIALLY DEFERRED REFERENCES c',
		'a int NULL GENERATED ALWAYS AS (b) STORED',
		'a int GENERATED ALWAYS AS IDENTITY (START WITH 10)',
	],
	columnDefault: ["DEFAULT 'a' || b"],
	columnGenerated: ['GENERATED ALWAYS AS (a + b) STORED'],
	columnIdentity: ['GENERATED ALWAYS AS IDENTITY (START WITH 10 CACHE 5)'],
	sequenceOptions: ['AS bigint START WITH 10 RESTART WITH 5 INCREMENT BY -2 MINVALUE 1 MAXVALUE 9.5 CACHE 5'],
	columnCheck: ['CHECK (a > 0)'],
	columnForeignKey: ['REFERENCES app.users (a, b) ON DELETE SET DEFAULT (c, d)'],
	definitionElement: ['fillfactor = 70'],
	jsonInput: ['a || b FORMAT JSON'],
	jsonKeyValue: ["'id' : a FORMAT JSON"],
	jsonReturning: ['RETURNING jsonb FORMAT JSON'],
	jsonOnError: ['DEFAULT 1 + 1 ON ERROR'],
};

/** The texts of the values that are no node, and of the lists whose clause has more words than the items. */
const textOfValue = new Map<unknown, (items: string, value: string | readonly string[]) => string>([
	[ast.nameList, (_items, value) => (value as readonly string[]).join(', ')],
	[ast.qualifiedName, (_items, value) => (value as readonly string[]).join('.')],
	[ast.qualifiedOperator, (_items, value) => (value as readonly string[]).join('.')],
	[ast.orderBy, (items) => `ORDER BY ${items}`],
]);

function withoutOffsets(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(withoutOffsets);
	if (typeof value !== 'object' || value === null) return value;
	return Object.fromEntries(Object.entries(value).filter(([field]) => !['start', 'end', 'cst'].includes(field)).map(([field, child]) => [field, withoutOffsets(child)]));
}

test('each entry of parts parses the text of the part and gives the value that the node has', () => {
	const members = new Set<unknown>(Object.values(ast));
	assert.deepEqual(Object.keys(partSources).sort(), Object.entries(ast).filter(([, { parts }]) => Object.keys(parts).length > 0).map(([name]) => name).sort());
	for (const [name, sources] of Object.entries(partSources)) {
		const definition = ast[name as keyof typeof ast];
		const unseen = new Set(Object.keys(definition.parts));
		for (const source of sources) {
			// The rule of `relation` is that of UPDATE, which has no TABLESAMPLE. A FROM clause gives the same node with the clause.
			const parent = parseAst<unknown>(source, name === 'relation' ? ast.fromItem : definition);
			assert.deepEqual(parent.errors, [], source);
			for (const [field, entry] of Object.entries(definition.parts)) {
				assert.ok(members.has(entry), `${name}.parts.${field} is no member of ast.`);
				const value = (parent.ast as Record<string, unknown>)[field];
				if (value === null || (Array.isArray(value) && value.length === 0)) continue;
				unseen.delete(field);
				const items = [value].flat() as { readonly start: number; readonly end: number }[];
				const slice = source.slice(items[0].start, items[items.length - 1].end);
				const text = textOfValue.get(entry)?.(slice, value as string | readonly string[]) ?? slice;
				const result = parseAst<unknown>(text, entry);
				assert.deepEqual(result.errors, [], `${name}.parts.${field}: ${text}`);
				assert.deepEqual(withoutOffsets(result.ast), withoutOffsets(value), `${name}.parts.${field}: ${text}`);
			}
		}
		assert.deepEqual([...unseen], [], `The texts of ${name} give no value for these fields.`);
	}
});

test('a definition of one node kind rejects a node of another kind of its rule', () => {
	const { ast: node, errors } = parseAst(' UNIQUE (a) ', ast.checkConstraint);
	assert.equal(node, null);
	assert.deepEqual(errors, [{ kind: 'check', message: 'expected checkConstraint but found uniqueConstraint', start: 1, end: 11, statement: 0 }]);
	assert.equal(parseAst('COLLATE "C"', ast.columnDefault).errors[0].message, 'expected columnDefault but found no node');
	assert.equal(parseAst('CHECK (a >)', ast.checkConstraint).errors[0].message, 'syntax error at or near ")"');
	assert.equal(isSameAst('CHECK (a > 0)', 'check ((a > 0))', ast.checkConstraint), true);
	assert.equal(parseAst('DEFAULT 1 NOT NULL', ast.columnDefault).errors[0].message, 'expected columnDefault but found no node');
	assert.equal(parseAst('CHECK (a > 0) NULL', ast.columnCheckList).errors[0].message, 'expected columnCheck but found columnNull');
});

test('a column definition that Postgres rejects has no AST', () => {
	const source = 'a int DEFAULT 1 DEFAULT 2';
	const parsed = parseAst(source, ast.columnDefinition);
	assert.equal(parsed.ast, null);
	assert.equal(parsed.errors[0].message, 'The statement repeats DEFAULT, which the server rejects, so it has no AST.');
	assert.equal(isSameAst(source, 'a int DEFAULT 1', ast.columnDefinition), false);
	assert.equal(parseAst('a int COLLATE "C" COLLATE "D"', ast.columnDefinition).errors[0].message, 'multiple COLLATE clauses not allowed');
});

test('isSameAst ignores the order of the clauses of a column', () => {
	const isSame = (left: string, right: string) => isSameAst(left, right, ast.columnDefinition);
	assert.equal(isSame('a int NOT NULL DEFAULT 1 CHECK (a > 0) CHECK (a < 9)', 'a int CHECK (a < 9) DEFAULT 1 CHECK (a > 0) NOT NULL'), true);
	assert.equal(isSame('a int REFERENCES b REFERENCES c', 'a int REFERENCES c REFERENCES b'), true);
	assert.equal(isSame('a int CHECK (a > 0) CHECK (a > 0)', 'a int CHECK (a > 0)'), false);
	assert.equal(isSame('a int NOT NULL', 'a int CONSTRAINT n NOT NULL'), false);
	assert.equal(isSame('a int UNIQUE', 'a int UNIQUE DEFERRABLE'), false);
});

test('the parts of a definition are the definitions of the texts that a schema has', () => {
	assert.equal(ast.select.parts.where, ast.expression);
	assert.equal(ast.select.parts.orderBy, ast.orderBy);
	assert.equal(ast.select.parts.targets, ast.targetList);
	const column = parseAst('total numeric(10, 2) GENERATED ALWAYS AS (price * 2) STORED', ast.columnDefinition).ast!;
	assert.equal(column.generated?.kind, 'columnGenerated');
	assert.equal(column.default, null);
	assert.equal(parseAst('DEFAULT 0', ast.columnDefinition.parts.default).ast?.kind, 'columnDefault');
	assert.equal(parseAst('0', ast.columnDefinition.parts.default.parts.expression).ast?.kind, 'integerLiteral');
	assert.equal(parseAst('now()', ast.columnDefault.parts.expression).ast?.kind, 'functionCall');
	assert.equal(parseAst('price * 2', ast.columnGenerated.parts.expression).ast?.kind, 'binaryExpression');
	assert.equal(parseAst('a > 0', ast.checkConstraint.parts.expression).ast?.kind, 'binaryExpression');
	assert.equal(parseAst('a > 0', ast.createIndex.parts.where).ast?.kind, 'binaryExpression');
	assert.equal(parseAst('a > 0', ast.createPolicy.parts.using).ast?.kind, 'binaryExpression');
	assert.equal(parseAst('a > 0', ast.createPolicy.parts.withCheck).ast?.kind, 'binaryExpression');
	assert.equal(parseAst('CREATE POLICY p ON t AS other', ast.createPolicy).errors[0].message, 'unrecognized row security option "other"');
	assert.equal(parseAst('a int GENERATED BY DEFAULT AS (b)', ast.columnDefinition).errors[0].message, 'for a generated column, GENERATED ALWAYS must be specified');
});

test('the types reject an entry of parts that does not fit the node', () => {
	const { build } = ast.checkConstraint;
	const { build: buildView } = ast.createView;
	defineAst('MODE_TableConstraint', build, { expression: ast.expression });
	// @ts-expect-error The node has no field with this name.
	defineAst('MODE_TableConstraint', build, { condition: ast.expression });
	// @ts-expect-error The field holds an expression, and the definition gives a type name.
	defineAst('MODE_TableConstraint', build, { expression: ast.typeName });
	// @ts-expect-error The field holds one expression, and the definition gives a list.
	defineAst('MODE_TableConstraint', build, { expression: ast.expressionList });
	// @ts-expect-error The field holds a list, and the definition gives one option.
	defineAst('MODE_ViewStmt', buildView, { options: ast.definitionElement });
	// @ts-expect-error The field is never null, and the definition gives null for an empty text.
	defineAst('MODE_IndexStmt', ast.createIndex.build, { accessMethod: ast.accessMethod });
	// @ts-expect-error Another node kind of the rule has the field.
	defineAstOfKind('MODE_TableConstraint', ast.tableConstraint.build, 'checkConstraint', { columns: ast.nameList });
	// @ts-expect-error A definition of many node kinds has no parts.
	assert.equal(ast.expression.parts.left, undefined);
});

test('parseAst accepts an empty text for a definition that can have no text', () => {
	for (const definition of [ast.with, ast.tablespace, ast.accessMethod, ast.over, ast.windowFrame, ast.searchClause, ast.cycleClause, ast.into, ast.onConflict, ast.conflictTarget, ast.returning, ast.jsonFormat, ast.jsonReturning, ast.jsonOnError]) {
		const result = parseAst<unknown>('', definition);
		assert.deepEqual([result.ast, result.errors], [null, []]);
	}
	for (const definition of [ast.indirection, ast.relationOptions, ast.jsonPassing, ast.columnCheckList, ast.columnForeignKeyList]) assert.deepEqual(parseAst<unknown>('', definition).ast, []);
	assert.equal(parseAst('', ast.nameList).errors[0].message, 'syntax error at end of input');
	assert.equal(parseAst('', ast.orderBy).errors[0].message, 'syntax error at end of input');
});

test('the node of an insert target covers the name without the alias', () => {
	const { ast: target } = parseAst('app.users AS u', ast.insertTarget);
	assert.deepEqual([target?.name, target?.start, target?.end], [['app', 'users'], 0, 9]);
});

test('isSameAst compares lists of nodes and texts without SQL', () => {
	assert.equal(isSameAst('lower(a), (a + b)', 'LOWER(a), a + b', ast.expressionList), true);
	assert.equal(isSameAst('a, b', 'b, a', ast.expressionList), false);
	assert.equal(isSameAst('a, b', 'a', ast.expressionList), false);
	assert.equal(isSameAst('', '  ', ast.with, { type: 'text' }), true);
	assert.equal(isSameAst('', 'with a as (select 1)', ast.with), false);
	assert.equal(isSameAst('', 'with', ast.with), false);
});

test('the types reject a definition that is no member of ast and a comparison of a definition that gives no nodes', () => {
	// @ts-expect-error A definition has a field that only the type has.
	assert.equal(parseAst('a', { mode: 'MODE_a_expr', build: () => 1 }).ast, 1);
	// @ts-expect-error The result of the definition is a list of strings.
	isSameAst('a', 'a', ast.qualifiedName);
	// @ts-expect-error The result of the definition is an object without a kind.
	isSameAst('DAY', 'DAY', ast.intervalFields);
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

test('isSameAst sees through the form in which Postgres stores a check, a policy and a default', async () => {
	const database = new PGlite();
	const columns = Object.entries(columnTypes).map(([name, type]) => `"${name}" ${type}`);
	await database.exec(`create type mood as enum ('happy'); create sequence s; create table t (${columns.join(', ')})`);
	for (const check of checks) {
		await database.exec(`alter table t add constraint k check (${check})`);
		const stored = (await database.query<{ text: string }>("select pg_get_expr(conbin, conrelid) as text from pg_constraint where conname = 'k'")).rows[0].text;
		assert.equal(isSameAst(check, stored, ast.expression, { columnTypes, table: 't' }), true, `${check} and ${stored}`);
		await database.exec('alter table t drop constraint k');
	}
	for (const policy of policies) {
		await database.exec(`create policy p on t using (${policy})`);
		const stored = (await database.query<{ text: string }>('select pg_get_expr(polqual, polrelid) as text from pg_policy')).rows[0].text;
		assert.equal(isSameAst(policy, stored, ast.expression, { columnTypes, table: 't' }), true, `${policy} and ${stored}`);
		await database.exec('drop policy p on t');
	}
	for (const [column, value] of defaults) {
		await database.exec(`alter table t alter column "${column}" set default ${value}`);
		const stored = (await database.query<{ text: string }>('select pg_get_expr(adbin, adrelid) as text from pg_attrdef')).rows[0].text;
		assert.equal(isSameAst(value, stored, ast.expression, { type: columnTypes[column] }), true, `${value} and ${stored}`);
		await database.exec(`alter table t alter column "${column}" drop default`);
	}
	await database.close();
});

const differentPairs: readonly (readonly [string, string, SameAstOptions?])[] = [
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

test('isSameAst keeps expressions with another meaning apart', () => {
	for (const [left, right, options] of differentPairs) assert.equal(isSameAst(left, right, ast.expression, options), false, `${left} and ${right}`);
});

test('isSameAst compares type names by their canonical name', () => {
	assert.equal(isSameAst('int', 'integer', ast.typeName), true);
	assert.equal(isSameAst('decimal(10, 2)', 'numeric(10,2)', ast.typeName), true);
	assert.equal(isSameAst('timestamptz(3)', 'timestamp(3) with time zone', ast.typeName), true);
	assert.equal(isSameAst('character varying(20)[]', 'varchar(20)[]', ast.typeName), true);
	assert.equal(isSameAst('varchar(20)', 'varchar(21)', ast.typeName), false);
	assert.equal(isSameAst('int', 'bigint', ast.typeName), false);
});

test('isSameAst compares a column of an index with the defaults of its options', () => {
	assert.equal(isSameAst('name desc', '"name" DESC NULLS FIRST', ast.indexElement), true);
	assert.equal(isSameAst('name', '(name) ASC NULLS LAST', ast.indexElement), true);
	assert.equal(isSameAst('lower(email)', 'lower((email)::text)', ast.indexElement, { columnTypes: { email: 'varchar' } }), true);
	assert.equal(isSameAst('name desc', 'name DESC NULLS LAST', ast.indexElement), false);
	assert.equal(isSameAst('lower(email)', 'email', ast.indexElement), false);
});

test('isSameAst follows a renamed column', () => {
	assert.equal(isSameAst('a is null and b is null', '"t"."a" is null and "t"."c" is null', ast.expression, { table: 't', renamedColumns: { b: 'c' } }), true);
	assert.equal(isSameAst('b', 'c', ast.indexElement, { renamedColumns: { b: 'c' } }), true);
	assert.equal(isSameAst('a is null and b is null', 'a is null and c is null', ast.expression), false);
});

test('parseAst parses a constraint as pg_get_constraintdef gives it', () => {
	const check = parseAst("CHECK ((length(name) > 0)) NOT VALID", ast.tableConstraint);
	assert.equal(check.ast?.kind, 'checkConstraint');
	assert.equal(check.ast?.kind === 'checkConstraint' && check.ast.isValidated, false);
	assert.equal(parseAst('CHECK (f(a))', ast.tableConstraint).ast?.kind, 'checkConstraint');
	assert.equal(parseAst('FOREIGN KEY (a) REFERENCES t(id) ON DELETE CASCADE', ast.tableConstraint).ast?.kind, 'foreignKeyConstraint');
});

test('isSameAst compares texts that do not parse as texts', () => {
	assert.equal(isSameAst('a +', ' a + ', ast.expression), true);
	assert.equal(isSameAst('a +', 'a', ast.expression), false);
});

test('isSameAst compares a default by its value for the types that Postgres stores as a value', () => {
	const same = (type: string, left: string, right: string) => isSameAst(left, right, ast.expression, { type });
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
	assert.equal(isSameAst('numeric(6)', 'numeric(6,0)', ast.typeName), true);
	assert.equal(isSameAst('numeric(6)', 'numeric(6,1)', ast.typeName), false);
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
	const expression = parseAst('a + t.b * f(c)', ast.expression).ast!;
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
	const left = parseAst('lower(email)', ast.indexElement).ast!.expression!;
	const right = parseAst('lower((email)::text) desc', ast.indexElement).ast!.expression!;
	assert.equal(isSameNode(left, right), false);
	assert.equal(isSameNode(left, right, { columnTypes: { email: 'varchar' } }), true);
	assert.equal(isSameNode(left, parseAst('upper(email)', ast.indexElement).ast!.expression!, { columnTypes: { email: 'varchar' } }), false);
});

test('applyEdits replaces the ranges of edits in any order and rejects edits that overlap', () => {
	const source = 'select a from t';
	assert.equal(applyEdits(source, [{ start: 14, end: 15, text: 'users' }, { start: 7, end: 8, text: 'id' }]), 'select id from users');
	assert.equal(applyEdits(source, [{ start: 6, end: 6, text: ' x,' }, { start: 6, end: 6, text: ' y,' }, { start: 6, end: 8, text: ' a' }]), 'select x, y, a from t');
	assert.equal(applyEdits(source, []), source);
	assert.throws(() => applyEdits(source, [{ start: 0, end: 8, text: '' }, { start: 7, end: 8, text: 'b' }]), { message: 'The edit from 7 to 8 overlaps an edit that ends at 8. Merge the two edits into one edit.' });
	assert.throws(() => applyEdits(source, [{ start: 10, end: 20, text: '' }]), /outside of the text of length 15/);
});

test('a caller builds the expression of each CHECK clause of a column from the CST', () => {
	const source = 'a int CHECK (a > 0) CHECK (a < 9)';
	const { cst } = parseAst(source, ast.columnDefinition);
	const expressions = utils.cst.findAll(cst, 'ColConstraintElem').map((clause) => buildAst(ast.expression, utils.cst.find(clause, 'a_expr')!, source));
	assert.deepEqual(expressions.map((expression) => source.slice(expression.start, expression.end)), ['a > 0', 'a < 9']);
	assert.deepEqual(expressions.map((expression) => expression.kind), ['binaryExpression', 'binaryExpression']);
});
