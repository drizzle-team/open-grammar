import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	assertSameAst,
	call,
	column,
	expressionData,
	integer,
	sortItem,
	statementData,
	string,
	type,
} from './helpers.ts';

const a = column('a');
const b = column('b');

test('function calls with every option', () => {
	assert.deepStrictEqual(expressionData('f()'), call(['f'], []));
	assert.deepStrictEqual(expressionData('count(*)'), call(['count'], [], { hasStar: true }));
	assert.deepStrictEqual(
		expressionData('count(DISTINCT a ORDER BY b DESC NULLS FIRST)'),
		call(['count'], [a], { isDistinct: true, orderBy: [sortItem(b, { direction: 'desc', nulls: 'first' })] }),
	);
	assert.deepStrictEqual(expressionData('f(a, VARIADIC b)'), call(['f'], [a, b], { isVariadic: true }));
	assert.deepStrictEqual(expressionData('f(VARIADIC b)'), call(['f'], [b], { isVariadic: true }));
	assert.deepStrictEqual(
		expressionData('f(x => 1, y := 2)'),
		call(['f'], [
			{ kind: 'namedArgument', name: 'x', value: integer(1) },
			{ kind: 'namedArgument', name: 'y', value: integer(2) },
		]),
	);
	assert.deepStrictEqual(
		expressionData('percentile_cont(0.5) WITHIN GROUP (ORDER BY a)'),
		call(['percentile_cont'], [{ kind: 'numericLiteral', value: '0.5' }], { withinGroup: [sortItem(a)] }),
	);
	assert.deepStrictEqual(expressionData('sum(a) FILTER (WHERE b)'), call(['sum'], [a], { filter: b }));
	assert.deepStrictEqual(
		expressionData('lag(a) IGNORE NULLS OVER w'),
		call(['lag'], [a], { nullTreatment: 'ignoreNulls', over: { kind: 'windowReference', name: 'w' } }),
	);
	assert.deepStrictEqual(expressionData('s.f(ALL a)'), call(['s', 'f'], [a]));
});

test('window specifications and frames', () => {
	const frame = (startBound: unknown, endBound: unknown, fields: Record<string, unknown> = {}) => ({
		kind: 'windowFrame',
		unit: 'rows',
		startBound,
		endBound,
		exclusion: null,
		...fields,
	});
	const bound = (boundType: string, offset: unknown = null) => ({ kind: 'frameBound', boundType, offset });
	assert.deepStrictEqual(
		expressionData(
			'sum(a) OVER (w PARTITION BY b ORDER BY a ROWS BETWEEN 1 PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW)',
		),
		call(['sum'], [a], {
			over: {
				kind: 'windowSpecification',
				referenceName: 'w',
				partitionBy: [b],
				orderBy: [sortItem(a)],
				frame: frame(bound('preceding', integer(1)), bound('unboundedFollowing'), { exclusion: 'currentRow' }),
			},
		}),
	);
	assertSameAst([
		'sum(a) OVER (ROWS 2 PRECEDING)',
		'sum(a) OVER (ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)',
		'sum(a) OVER (ROWS 2 PRECEDING EXCLUDE NO OTHERS)',
	], expressionData);
	assert.deepStrictEqual(
		(expressionData('sum(a) OVER (GROUPS CURRENT ROW)') as { over: { frame: unknown } }).over.frame,
		frame(bound('currentRow'), bound('currentRow'), { unit: 'groups' }),
	);
});

test('SQL value functions', () => {
	const value = (fn: string, precision: number | null = null) => ({
		kind: 'sqlValueFunction',
		function: fn,
		precision,
	});
	assert.deepStrictEqual(expressionData('CURRENT_DATE'), value('currentDate'));
	assert.deepStrictEqual(expressionData('CURRENT_TIMESTAMP(3)'), value('currentTimestamp', 3));
	assert.deepStrictEqual(expressionData('LOCALTIME'), value('localTime'));
	assert.deepStrictEqual(expressionData('SESSION_USER'), value('sessionUser'));
	assert.deepStrictEqual(expressionData('CURRENT_SCHEMA'), value('currentSchema'));
	assert.deepStrictEqual(expressionData('CURRENT_USER'), value('currentUser'));
	assert.deepStrictEqual(expressionData('CURRENT_ROLE'), value('currentRole'));
	assert.deepStrictEqual(expressionData('USER'), value('user'));
});

test('EXTRACT, NORMALIZE and COLLATION FOR', () => {
	assert.deepStrictEqual(expressionData('EXTRACT(YEAR FROM a)'), { kind: 'extract', field: 'year', source: a });
	assertSameAst(["EXTRACT('EPOCH' FROM a)", 'EXTRACT(EPOCH FROM a)', 'EXTRACT("EPOCH" FROM a)'], expressionData);
	assert.deepStrictEqual(expressionData('NORMALIZE(a, NFD)'), { kind: 'normalize', expression: a, form: 'nfd' });
	assert.deepStrictEqual(expressionData('NORMALIZE(a)'), { kind: 'normalize', expression: a, form: 'nfc' });
	assert.deepStrictEqual(expressionData('COLLATION FOR (a)'), { kind: 'collationFor', expression: a });
});

test('OVERLAY, POSITION, SUBSTRING and TRIM', () => {
	assert.deepStrictEqual(expressionData("OVERLAY(a PLACING 'x' FROM 2 FOR 3)"), {
		kind: 'overlay',
		expression: a,
		placing: string('x'),
		from: integer(2),
		for: integer(3),
	});
	assert.deepStrictEqual(expressionData('OVERLAY(a, b, 1)'), call(['pg_catalog', 'overlay'], [a, b, integer(1)]));
	assert.deepStrictEqual(expressionData("POSITION('x' IN a)"), { kind: 'position', substring: string('x'), string: a });
	assertSameAst(['SUBSTRING(a FROM 1 FOR 2)', 'SUBSTRING(a FOR 2 FROM 1)'], expressionData);
	assert.deepStrictEqual(expressionData('SUBSTRING(a FROM 1)'), {
		kind: 'substring',
		expression: a,
		from: integer(1),
		for: null,
	});
	assert.deepStrictEqual(expressionData("SUBSTRING(a SIMILAR 'x' ESCAPE '!')"), {
		kind: 'substringSimilar',
		expression: a,
		pattern: string('x'),
		escape: string('!'),
	});
	assert.deepStrictEqual(expressionData('SUBSTRING(a, 1)'), call(['pg_catalog', 'substring'], [a, integer(1)]));
	assert.deepStrictEqual(expressionData("TRIM(LEADING 'x' FROM a)"), {
		kind: 'trim',
		side: 'leading',
		characters: string('x'),
		arguments: [a],
	});
	assertSameAst(['TRIM(a)', 'TRIM(BOTH a)', 'TRIM(BOTH FROM a)'], expressionData);
});

test('COALESCE, GREATEST, LEAST, NULLIF and MERGE_ACTION', () => {
	assert.deepStrictEqual(expressionData('COALESCE(a, b)'), { kind: 'coalesce', arguments: [a, b] });
	assert.deepStrictEqual(expressionData('GREATEST(a, b)'), { kind: 'greatest', arguments: [a, b] });
	assert.deepStrictEqual(expressionData('LEAST(a, b)'), { kind: 'least', arguments: [a, b] });
	assert.deepStrictEqual(expressionData('NULLIF(a, b)'), { kind: 'nullIf', left: a, right: b });
	assert.deepStrictEqual(expressionData('MERGE_ACTION()'), { kind: 'mergeAction' });
});

test('XML functions', () => {
	assert.deepStrictEqual(expressionData('XMLCONCAT(a, b)'), { kind: 'xmlConcat', arguments: [a, b] });
	assert.deepStrictEqual(expressionData("XMLELEMENT(NAME foo, XMLATTRIBUTES(a AS x, b), 'c')"), {
		kind: 'xmlElement',
		name: 'foo',
		attributes: [
			{ kind: 'labeledExpression', value: a, name: 'x' },
			{ kind: 'labeledExpression', value: b, name: null },
		],
		content: [string('c')],
	});
	assert.deepStrictEqual(expressionData("XMLEXISTS('//x' PASSING BY REF a)"), {
		kind: 'xmlExists',
		query: string('//x'),
		document: a,
	});
	assert.deepStrictEqual(expressionData('XMLFOREST(a AS x)'), {
		kind: 'xmlForest',
		elements: [{ kind: 'labeledExpression', value: a, name: 'x' }],
	});
	assert.deepStrictEqual(expressionData('XMLPARSE(DOCUMENT a PRESERVE WHITESPACE)'), {
		kind: 'xmlParse',
		isDocument: true,
		expression: a,
		isWhitespacePreserved: true,
	});
	assert.deepStrictEqual(expressionData('XMLPI(NAME php, a)'), {
		kind: 'xmlProcessingInstruction',
		name: 'php',
		content: a,
	});
	assert.deepStrictEqual(expressionData("XMLROOT(a, VERSION '1.0', STANDALONE YES)"), {
		kind: 'xmlRoot',
		expression: a,
		version: string('1.0'),
		standalone: 'yes',
	});
	assert.deepStrictEqual(expressionData('XMLROOT(a, VERSION NO VALUE)'), {
		kind: 'xmlRoot',
		expression: a,
		version: null,
		standalone: null,
	});
	assert.deepStrictEqual(expressionData('XMLSERIALIZE(CONTENT a AS text INDENT)'), {
		kind: 'xmlSerialize',
		isDocument: false,
		expression: a,
		type: type(['text']),
		isIndented: true,
	});
});

test('the function of a table function in FROM', () => {
	const statement = statementData('SELECT * FROM generate_series(1, 2)') as { from: { function: unknown }[] };
	assert.deepStrictEqual(statement.from[0].function, call(['generate_series'], [integer(1), integer(2)]));
});
