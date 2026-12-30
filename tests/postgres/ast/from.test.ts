import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	alias,
	assertSameAst,
	binary,
	call,
	column,
	integer,
	relation,
	select,
	statementData,
	string,
	target,
	type,
} from './helpers.ts';

function fromData(text: string): unknown[] {
	return (statementData(`SELECT 1 FROM ${text}`) as { from: unknown[] }).from;
}

test('relations with ONLY, *, aliases and TABLESAMPLE', () => {
	assert.deepStrictEqual(fromData('ONLY s.t AS x (a, b)'), [
		relation(['s', 't'], { isOnly: true, alias: alias('x', ['a', 'b']) }),
	]);
	assertSameAst(['ONLY t', 'ONLY (t)'], fromData);
	assertSameAst(['t *', 't'], fromData);
	assertSameAst(['t AS x', 't x'], fromData);
	assert.deepStrictEqual(fromData('t TABLESAMPLE system (10)'), [
		relation(['t'], {
			tableSample: { kind: 'tableSample', method: ['system'], arguments: [integer(10)], repeatable: null },
		}),
	]);
});

test('joins of every type', () => {
	const join = (joinType: string, fields: Record<string, unknown> = {}) => ({
		kind: 'join',
		joinType,
		isNatural: false,
		left: relation(['a']),
		right: relation(['b']),
		on: null,
		using: [],
		usingAlias: null,
		alias: null,
		...fields,
	});
	const condition = binary('=', column('a', 'id'), column('b', 'id'));
	assert.deepStrictEqual(fromData('a JOIN b ON a.id = b.id'), [join('inner', { on: condition })]);
	assertSameAst(['a JOIN b ON true', 'a INNER JOIN b ON true'], fromData);
	assertSameAst(['a LEFT JOIN b ON true', 'a LEFT OUTER JOIN b ON true'], fromData);
	assert.deepStrictEqual(fromData('a RIGHT JOIN b USING (id) AS j'), [
		join('right', { using: ['id'], usingAlias: 'j' }),
	]);
	assert.deepStrictEqual(fromData('a FULL JOIN b USING (id)'), [join('full', { using: ['id'] })]);
	assert.deepStrictEqual(fromData('a CROSS JOIN b'), [join('cross')]);
	assert.deepStrictEqual(fromData('a NATURAL JOIN b'), [join('inner', { isNatural: true })]);
	assert.deepStrictEqual(fromData('(a NATURAL LEFT JOIN b) AS j (x)'), [
		join('left', { isNatural: true, alias: alias('j', ['x']) }),
	]);
	assertSameAst(['((a CROSS JOIN b))', 'a CROSS JOIN b'], fromData);
});

test('subqueries with LATERAL and without an alias', () => {
	assert.deepStrictEqual(fromData('LATERAL (SELECT 1) AS s'), [{
		kind: 'subquerySource',
		query: select({ targets: [target(integer(1))] }),
		isLateral: true,
		alias: alias('s'),
	}]);
	assert.deepStrictEqual(fromData('(SELECT 1)'), [{
		kind: 'subquerySource',
		query: select({ targets: [target(integer(1))] }),
		isLateral: false,
		alias: null,
	}]);
});

test('functions with WITH ORDINALITY and column definitions', () => {
	const functionCall = call(['f'], [integer(1)]);
	const columnDefinition = (name: string, typeName: string, collation: string[] | null = null) => ({
		kind: 'functionColumn',
		name,
		type: type([typeName]),
		collation,
	});
	assert.deepStrictEqual(fromData('LATERAL f(1) WITH ORDINALITY AS x (a, n)'), [
		{
			kind: 'functionSource',
			function: functionCall,
			hasOrdinality: true,
			isLateral: true,
			alias: alias('x', ['a', 'n']),
			columnDefinitions: [],
		},
	]);
	assert.deepStrictEqual(fromData('f(1) AS x (a int, b text COLLATE "C")'), [
		{
			kind: 'functionSource',
			function: functionCall,
			hasOrdinality: false,
			isLateral: false,
			alias: alias('x'),
			columnDefinitions: [columnDefinition('a', 'int4'), columnDefinition('b', 'text', ['C'])],
		},
	]);
	assert.deepStrictEqual(fromData('f(1) AS (a int)'), [
		{
			kind: 'functionSource',
			function: functionCall,
			hasOrdinality: false,
			isLateral: false,
			alias: null,
			columnDefinitions: [columnDefinition('a', 'int4')],
		},
	]);
	assertSameAst(['f(1) x (a int)', 'f(1) AS x (a int)'], fromData);
	assert.deepStrictEqual(fromData('CURRENT_DATE'), [
		{
			kind: 'functionSource',
			function: { kind: 'sqlValueFunction', function: 'currentDate', precision: null },
			hasOrdinality: false,
			isLateral: false,
			alias: null,
			columnDefinitions: [],
		},
	]);
});

test('ROWS FROM', () => {
	assert.deepStrictEqual(fromData('ROWS FROM (f(1) AS (a int), g()) WITH ORDINALITY AS r'), [{
		kind: 'rowsFrom',
		functions: [
			{
				kind: 'rowsFromItem',
				function: call(['f'], [integer(1)]),
				columnDefinitions: [{ kind: 'functionColumn', name: 'a', type: type(['int4']), collation: null }],
			},
			{ kind: 'rowsFromItem', function: call(['g'], []), columnDefinitions: [] },
		],
		hasOrdinality: true,
		isLateral: false,
		alias: alias('r'),
		columnDefinitions: [],
	}]);
	const withColumns = fromData('ROWS FROM (f(1)) AS r (a int)') as { columnDefinitions: unknown }[];
	assert.deepStrictEqual(withColumns[0].columnDefinitions, [{
		kind: 'functionColumn',
		name: 'a',
		type: type(['int4']),
		collation: null,
	}]);
});

test('XMLTABLE', () => {
	const sql =
		"XMLTABLE(XMLNAMESPACES ('http://x' AS x, DEFAULT 'http://d'), '/r' PASSING BY VALUE d COLUMNS n FOR ORDINALITY, v int PATH 'v' DEFAULT 0 NOT NULL, w text) AS t";
	assert.deepStrictEqual(fromData(sql), [{
		kind: 'xmlTable',
		namespaces: [
			{ kind: 'xmlNamespace', name: 'x', uri: string('http://x') },
			{ kind: 'xmlNamespace', name: null, uri: string('http://d') },
		],
		rowExpression: string('/r'),
		document: column('d'),
		columns: [
			{ kind: 'ordinalityColumn', name: 'n' },
			{
				kind: 'xmlTableColumn',
				name: 'v',
				type: type(['int4']),
				path: string('v'),
				defaultValue: integer(0),
				isNotNull: true,
			},
			{ kind: 'xmlTableColumn', name: 'w', type: type(['text']), path: null, defaultValue: null, isNotNull: false },
		],
		isLateral: false,
		alias: alias('t'),
	}]);
});
