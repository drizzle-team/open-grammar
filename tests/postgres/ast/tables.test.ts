import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AstBuildError, type CreateTable } from '../../../dialects/postgres/src/ast/index.ts';
import {
	assertSameAst,
	ast,
	binary,
	call,
	column,
	integer,
	sequenceOptions,
	statementData,
	string,
	type,
} from './helpers.ts';

const int4 = type(['int4']);

function columnDefinition(name: string, columnType: unknown, fields: Record<string, unknown> = {}) {
	return {
		kind: 'columnDefinition',
		name,
		type: columnType,
		storage: null,
		compression: null,
		options: [],
		collation: null,
		default: null,
		generated: null,
		identity: null,
		notNull: null,
		explicitNull: null,
		checks: [],
		primaryKey: null,
		unique: null,
		references: [],
		...fields,
	};
}

function createTable(fields: Record<string, unknown> = {}) {
	return {
		kind: 'createTable',
		name: ['t'],
		persistence: 'permanent',
		hasIfNotExists: false,
		ofType: null,
		partitionOf: null,
		partitionBound: null,
		columns: [],
		constraints: [],
		likes: [],
		inherits: [],
		partitionBy: null,
		accessMethod: null,
		options: [],
		onCommit: null,
		tablespace: null,
		...fields,
	};
}

const option = (name: string, value: unknown, namespace: string | null = null) => ({
	kind: 'definitionElement',
	namespace,
	name,
	value,
});

/** The constraints of `CREATE TABLE t (<text>)` that are items of the table. */
function tableConstraints(text: string): unknown {
	return (statementData(`CREATE TABLE t (${text})`) as { constraints: unknown }).constraints;
}

/** Asserts the fields of the column `a int <text>`. The other fields are empty. */
function assertColumn(text: string, fields: Record<string, unknown>): void {
	assert.deepStrictEqual(
		statementData(`CREATE TABLE t (a int ${text})`),
		createTable({ columns: [columnDefinition('a', int4, fields)] }),
	);
}

test('CREATE TABLE with every clause after the element list', () => {
	const sql =
		'CREATE TEMPORARY TABLE IF NOT EXISTS s.t (a int) INHERITS (p, s.q) PARTITION BY LIST (a) USING heap WITH (fillfactor = 70, toast.autovacuum_enabled) ON COMMIT DELETE ROWS TABLESPACE ts';
	assert.deepStrictEqual(
		statementData(sql),
		createTable({
			name: ['s', 't'],
			persistence: 'temporary',
			hasIfNotExists: true,
			columns: [columnDefinition('a', int4)],
			inherits: [['p'], ['s', 'q']],
			partitionBy: {
				kind: 'partitionSpecification',
				strategy: 'list',
				elements: [{ kind: 'partitionElement', column: 'a', expression: null, collation: null, operatorClass: null }],
			},
			accessMethod: 'heap',
			options: [option('fillfactor', integer(70)), option('autovacuum_enabled', null, 'toast')],
			onCommit: 'deleteRows',
			tablespace: 'ts',
		}),
	);
	assert.deepStrictEqual(statementData('CREATE TABLE t ()'), createTable());
	assert.equal((statementData('CREATE TEMP TABLE t () ON COMMIT DROP') as { onCommit: unknown }).onCommit, 'drop');
	assert.equal(
		(statementData('CREATE TEMP TABLE t () ON COMMIT PRESERVE ROWS') as { onCommit: unknown }).onCommit,
		'preserveRows',
	);
	assert.equal((statementData('CREATE UNLOGGED TABLE t ()') as { persistence: unknown }).persistence, 'unlogged');
});

test('TEMP, LOCAL and GLOBAL give temporary, and WITHOUT OIDS adds nothing', () => {
	assertSameAst([
		'CREATE TEMPORARY TABLE t (a int)',
		'CREATE TEMP TABLE t (a int)',
		'CREATE LOCAL TEMPORARY TABLE t (a int)',
		'CREATE LOCAL TEMP TABLE t (a int)',
		'CREATE GLOBAL TEMPORARY TABLE t (a int)',
		'CREATE GLOBAL TEMP TABLE t (a int)',
		'CREATE TEMP TABLE t (a int) WITHOUT OIDS',
	]);
});

test('typed tables and partitions', () => {
	assert.deepStrictEqual(
		statementData('CREATE TABLE t OF s.ty (a WITH OPTIONS NOT NULL, b DEFAULT 1, PRIMARY KEY (a))'),
		createTable({
			ofType: ['s', 'ty'],
			columns: [
				columnDefinition('a', null, { notNull: { kind: 'columnNotNull', name: null, isInheritable: true } }),
				columnDefinition('b', null, { default: { kind: 'columnDefault', name: null, expression: integer(1) } }),
			],
			constraints: [
				{
					kind: 'primaryKeyConstraint',
					name: null,
					columns: ['a'],
					isWithoutOverlaps: false,
					include: [],
					options: [],
					indexTablespace: null,
					existingIndex: null,
					deferral: 'notDeferrable',
				},
			],
		}),
	);
	assertSameAst(['CREATE TABLE t OF ty (a WITH OPTIONS NOT NULL)', 'CREATE TABLE t OF ty (a NOT NULL)']);
	assert.deepStrictEqual(
		statementData(
			'CREATE TABLE IF NOT EXISTS t PARTITION OF p (a COLLATE "C") FOR VALUES FROM (MINVALUE, 1) TO (10, MAXVALUE) PARTITION BY HASH (a)',
		),
		createTable({
			hasIfNotExists: true,
			partitionOf: ['p'],
			partitionBound: {
				kind: 'rangePartitionBound',
				from: [column('minvalue'), integer(1)],
				to: [integer(10), column('maxvalue')],
			},
			columns: [columnDefinition('a', null, { collation: ['C'] })],
			partitionBy: {
				kind: 'partitionSpecification',
				strategy: 'hash',
				elements: [{ kind: 'partitionElement', column: 'a', expression: null, collation: null, operatorClass: null }],
			},
		}),
	);
});

test('partition bounds', () => {
	const bound = (text: string): unknown =>
		(statementData(`CREATE TABLE t PARTITION OF p ${text}`) as { partitionBound: unknown }).partitionBound;
	assert.deepStrictEqual(bound("FOR VALUES IN (1, 'x')"), {
		kind: 'listPartitionBound',
		values: [integer(1), string('x')],
	});
	assert.deepStrictEqual(bound('FOR VALUES WITH (MODULUS 4, REMAINDER 1)'), {
		kind: 'hashPartitionBound',
		modulus: 4,
		remainder: 1,
	});
	assert.deepStrictEqual(bound('DEFAULT'), { kind: 'defaultPartitionBound' });
	assertSameAst([
		'CREATE TABLE t PARTITION OF p FOR VALUES WITH (MODULUS 4, REMAINDER 1)',
		'CREATE TABLE t PARTITION OF p FOR VALUES WITH (remainder 1, modulus 4)',
	]);
});

test('partition keys', () => {
	const partitionBy = (text: string): unknown =>
		(statementData(`CREATE TABLE t (a int) PARTITION BY ${text}`) as { partitionBy: unknown }).partitionBy;
	const element = (fields: Record<string, unknown>) => ({
		kind: 'partitionElement',
		column: null,
		expression: null,
		collation: null,
		operatorClass: null,
		...fields,
	});
	assert.deepStrictEqual(partitionBy('RANGE ((a + 1) COLLATE "C" s.opc, lower(b), a text_ops)'), {
		kind: 'partitionSpecification',
		strategy: 'range',
		elements: [
			element({ expression: binary('+', column('a'), integer(1)), collation: ['C'], operatorClass: ['s', 'opc'] }),
			element({ expression: call(['lower'], [column('b')]) }),
			element({ column: 'a', operatorClass: ['text_ops'] }),
		],
	});
	assertSameAst([
		'CREATE TABLE t (a int) PARTITION BY RANGE ((a))',
		'CREATE TABLE t (a int) PARTITION BY RANGE (a)',
		'CREATE TABLE t (a int) PARTITION BY "RANGE" (a)',
	]);
});

test('column definitions with storage, compression, options and collation', () => {
	assert.deepStrictEqual(
		statementData(
			'CREATE TABLE t (a text STORAGE external COMPRESSION lz4 OPTIONS (column_name \'x\') COLLATE "C" NOT NULL, b int[] STORAGE DEFAULT COMPRESSION DEFAULT)',
		),
		createTable({
			columns: [
				columnDefinition('a', type(['text']), {
					storage: 'external',
					compression: 'lz4',
					options: [option('column_name', string('x'))],
					collation: ['C'],
					notNull: { kind: 'columnNotNull', name: null, isInheritable: true },
				}),
				columnDefinition('b', type(['int4'], { arrayBounds: [null] }), { storage: 'default', compression: 'default' }),
			],
		}),
	);
});

test('each clause of a column has its field', () => {
	const references = (fields: Record<string, unknown>) => ({
		kind: 'columnForeignKey',
		name: null,
		table: ['u'],
		columns: [],
		match: 'simple',
		onUpdate: 'noAction',
		onDelete: 'noAction',
		onDeleteColumns: [],
		deferral: 'notDeferrable',
		isEnforced: true,
		...fields,
	});
	assertColumn(
		"CONSTRAINT nn NOT NULL NO INHERIT CONSTRAINT u UNIQUE NULLS NOT DISTINCT WITH (fillfactor = 90) USING INDEX TABLESPACE ts PRIMARY KEY DEFERRABLE CHECK (a > 0) NO INHERIT CONSTRAINT d DEFAULT 'x' || 'y' REFERENCES s.u (b) MATCH FULL ON DELETE SET NULL (a) ON UPDATE CASCADE",
		{
			notNull: { kind: 'columnNotNull', name: 'nn', isInheritable: false },
			unique: {
				kind: 'columnUnique',
				name: 'u',
				areNullsDistinct: false,
				options: [option('fillfactor', integer(90))],
				indexTablespace: 'ts',
				deferral: 'notDeferrable',
			},
			primaryKey: { kind: 'columnPrimaryKey', name: null, options: [], indexTablespace: null, deferral: 'deferrable' },
			checks: [{
				kind: 'columnCheck',
				name: null,
				expression: binary('>', column('a'), integer(0)),
				isInheritable: false,
				isEnforced: true,
			}],
			default: { kind: 'columnDefault', name: 'd', expression: binary('||', string('x'), string('y')) },
			references: [
				references({
					table: ['s', 'u'],
					columns: ['b'],
					match: 'full',
					onUpdate: 'cascade',
					onDelete: 'setNull',
					onDeleteColumns: ['a'],
				}),
			],
		},
	);
	assertColumn('CONSTRAINT n NULL', { explicitNull: { kind: 'columnNull', name: 'n' } });
	assertColumn('REFERENCES u ON DELETE SET DEFAULT ON UPDATE RESTRICT CONSTRAINT f REFERENCES v', {
		references: [references({ onDelete: 'setDefault', onUpdate: 'restrict' }), references({ name: 'f', table: ['v'] })],
	});
	assertSameAst([
		'CREATE TABLE t (a int REFERENCES u MATCH SIMPLE ON UPDATE NO ACTION ON DELETE NO ACTION)',
		'CREATE TABLE t (a int REFERENCES u)',
	]);
	assertSameAst(['CREATE TABLE t (a int UNIQUE NULLS DISTINCT)', 'CREATE TABLE t (a int UNIQUE)']);
});

test('identity and generated columns', () => {
	assertColumn('GENERATED BY DEFAULT AS IDENTITY (START WITH 10 INCREMENT BY -2 NO MAXVALUE SEQUENCE NAME s.q)', {
		identity: {
			kind: 'columnIdentity',
			name: null,
			generation: 'byDefault',
			options: sequenceOptions({
				startValue: integer(10),
				increment: integer(-2),
				maxValue: 'none',
				sequenceName: ['s', 'q'],
			}),
		},
	});
	assertColumn('CONSTRAINT g GENERATED ALWAYS AS IDENTITY', {
		identity: { kind: 'columnIdentity', name: 'g', generation: 'always', options: null },
	});
	assertColumn('GENERATED ALWAYS AS (a * 2) STORED', {
		generated: {
			kind: 'columnGenerated',
			name: null,
			expression: binary('*', column('a'), integer(2)),
			storage: 'stored',
		},
	});
	assertSameAst([
		'CREATE TABLE t (a int GENERATED ALWAYS AS (1) VIRTUAL)',
		'CREATE TABLE t (a int GENERATED ALWAYS AS (1))',
	]);
});

test('a constraint attribute belongs to the constraint before it', () => {
	const reference = {
		kind: 'columnForeignKey',
		name: null,
		table: ['u'],
		columns: [],
		match: 'simple',
		onUpdate: 'noAction',
		onDelete: 'noAction',
		onDeleteColumns: [],
		deferral: 'initiallyDeferred',
		isEnforced: false,
	};
	const check = (value: boolean, isEnforced: boolean) => ({
		kind: 'columnCheck',
		name: null,
		expression: { kind: 'booleanLiteral', value },
		isInheritable: true,
		isEnforced,
	});
	assertColumn(
		'REFERENCES u DEFERRABLE INITIALLY DEFERRED NOT ENFORCED CHECK (true) ENFORCED CHECK (false) NOT ENFORCED',
		{ references: [reference], checks: [check(true, true), check(false, false)] },
	);
	assertSameAst(['CREATE TABLE t (a int UNIQUE NOT DEFERRABLE INITIALLY IMMEDIATE)', 'CREATE TABLE t (a int UNIQUE)']);
	assertSameAst([
		'CREATE TABLE t (a int UNIQUE INITIALLY DEFERRED)',
		'CREATE TABLE t (a int UNIQUE DEFERRABLE INITIALLY DEFERRED)',
	]);
	for (
		const text of [
			'NOT NULL DEFERRABLE',
			'DEFERRABLE',
			'UNIQUE NOT ENFORCED',
			'CHECK (true) DEFERRABLE',
			'UNIQUE DEFERRABLE NOT DEFERRABLE',
			'UNIQUE INITIALLY DEFERRED INITIALLY IMMEDIATE',
			'CHECK (true) ENFORCED NOT ENFORCED',
		]
	) {
		assert.throws(() => ast(`CREATE TABLE t (a int ${text})`), AstBuildError, text);
	}
});

test('the order of the clauses of a column is not in the AST', () => {
	assertSameAst([
		'CREATE TABLE t (a int NOT NULL DEFAULT 1 CHECK (a > 0))',
		'CREATE TABLE t (a int CHECK (a > 0) DEFAULT 1 NOT NULL)',
	]);
});

test('a clause that Postgres accepts several times', () => {
	assertSameAst(['CREATE TABLE t (a int NOT NULL)', 'CREATE TABLE t (a int NOT NULL NOT NULL)']);
	assertSameAst(['CREATE TABLE t (a int NULL)', 'CREATE TABLE t (a int NULL NULL)']);
	assertSameAst(['CREATE TABLE t (a int UNIQUE)', 'CREATE TABLE t (a int UNIQUE UNIQUE)']);
	assertSameAst([
		'CREATE TABLE t (a int CONSTRAINT n UNIQUE)',
		'CREATE TABLE t (a int UNIQUE CONSTRAINT n UNIQUE)',
		'CREATE TABLE t (a int CONSTRAINT n UNIQUE CONSTRAINT m UNIQUE)',
	]);
	assertSameAst([
		'CREATE TABLE t (a int CONSTRAINT n NOT NULL)',
		'CREATE TABLE t (a int NOT NULL CONSTRAINT n NOT NULL)',
		'CREATE TABLE t (a int CONSTRAINT n NOT NULL CONSTRAINT m NOT NULL)',
	]);
	assertSameAst(['CREATE TABLE t (a int UNIQUE)', 'CREATE TABLE t (a int UNIQUE UNIQUE DEFERRABLE)']);
});

test('a clause that Postgres rejects has no AST, and the error names it', () => {
	const repeats: [string, string][] = [
		['DEFAULT 1 DEFAULT 2', 'repeats DEFAULT'],
		['PRIMARY KEY PRIMARY KEY', 'repeats PRIMARY KEY'],
		['GENERATED ALWAYS AS (1) STORED GENERATED ALWAYS AS (2) STORED', 'repeats GENERATED'],
		['GENERATED ALWAYS AS IDENTITY GENERATED BY DEFAULT AS IDENTITY', 'repeats GENERATED AS IDENTITY'],
		['NOT NULL NO INHERIT NOT NULL', 'repeats NOT NULL with and without NO INHERIT'],
		['NOT NULL NULL', 'has both NULL and NOT NULL'],
		['NULL NOT NULL', 'has both NULL and NOT NULL'],
	];
	for (const [text, words] of repeats) {
		assert.throws(
			() => ast(`CREATE TABLE t (a int ${text})`),
			new AstBuildError(`The statement ${words}, which the server rejects, so it has no AST.`),
			text,
		);
	}
});

test('LIKE folds INCLUDING and EXCLUDING into the set of included options', () => {
	const likes = (text: string): unknown => (statementData(`CREATE TABLE t (${text})`) as { likes: unknown }).likes;
	assert.deepStrictEqual(likes('LIKE s.u INCLUDING ALL EXCLUDING INDEXES EXCLUDING IDENTITY'), [
		{
			kind: 'tableLike',
			table: ['s', 'u'],
			including: ['comments', 'compression', 'constraints', 'defaults', 'generated', 'statistics', 'storage'],
		},
	]);
	assert.deepStrictEqual(likes('LIKE u'), [{ kind: 'tableLike', table: ['u'], including: [] }]);
	assertSameAst([
		'CREATE TABLE t (LIKE u INCLUDING DEFAULTS INCLUDING COMMENTS)',
		'CREATE TABLE t (LIKE u INCLUDING COMMENTS EXCLUDING STORAGE INCLUDING DEFAULTS)',
	]);
});

test('table constraints of every kind', () => {
	const key = {
		columns: ['a', 'p'],
		isWithoutOverlaps: true,
		include: ['c'],
		options: [option('fillfactor', integer(80))],
		indexTablespace: 'ts',
		existingIndex: null,
	};
	assert.deepStrictEqual(
		tableConstraints(
			'CONSTRAINT c CHECK (a > 0) NO INHERIT NOT VALID, NOT NULL a NO INHERIT NOT VALID, UNIQUE NULLS NOT DISTINCT (a, p WITHOUT OVERLAPS) INCLUDE (c) WITH (fillfactor = 80) USING INDEX TABLESPACE ts DEFERRABLE, PRIMARY KEY (a, p WITHOUT OVERLAPS) INCLUDE (c) WITH (fillfactor = 80) USING INDEX TABLESPACE ts INITIALLY DEFERRED',
		),
		[
			{
				kind: 'checkConstraint',
				name: 'c',
				expression: binary('>', column('a'), integer(0)),
				isInheritable: false,
				isEnforced: true,
				isValidated: false,
			},
			{ kind: 'notNullConstraint', name: null, column: 'a', isInheritable: false, isValidated: false },
			{ kind: 'uniqueConstraint', name: null, areNullsDistinct: false, ...key, deferral: 'deferrable' },
			{ kind: 'primaryKeyConstraint', name: null, ...key, deferral: 'initiallyDeferred' },
		],
	);
	const existing = {
		columns: [],
		isWithoutOverlaps: false,
		include: [],
		options: [],
		indexTablespace: null,
		existingIndex: 'i',
		deferral: 'notDeferrable',
	};
	assert.deepStrictEqual(tableConstraints('UNIQUE USING INDEX i, CONSTRAINT k PRIMARY KEY USING INDEX i'), [
		{ kind: 'uniqueConstraint', name: null, areNullsDistinct: true, ...existing },
		{ kind: 'primaryKeyConstraint', name: 'k', ...existing },
	]);
	const element = (name: string) => ({
		kind: 'indexElement',
		column: name,
		expression: null,
		collation: null,
		operatorClass: null,
		operatorClassOptions: [],
		direction: null,
		nulls: null,
	});
	assert.deepStrictEqual(
		tableConstraints(
			'EXCLUDE USING gist (a WITH =, b WITH &&) INCLUDE (c) WITH (fillfactor = 80) USING INDEX TABLESPACE ts WHERE (a > 0) DEFERRABLE INITIALLY IMMEDIATE',
		),
		[
			{
				kind: 'exclusionConstraint',
				name: null,
				accessMethod: 'gist',
				elements: [
					{ kind: 'exclusionElement', element: element('a'), operator: ['='] },
					{ kind: 'exclusionElement', element: element('b'), operator: ['&&'] },
				],
				include: ['c'],
				options: [option('fillfactor', integer(80))],
				indexTablespace: 'ts',
				where: binary('>', column('a'), integer(0)),
				deferral: 'deferrable',
			},
		],
	);
	assertSameAst([
		'CREATE TABLE t (EXCLUDE USING btree (a WITH OPERATOR(pg_catalog.=)))',
		'CREATE TABLE t (EXCLUDE (a WITH pg_catalog.=))',
	]);
});

test('foreign keys with periods, actions and attributes', () => {
	assert.deepStrictEqual(
		tableConstraints(
			'CONSTRAINT f FOREIGN KEY (a, PERIOD b) REFERENCES s.u (c, PERIOD d) MATCH FULL ON DELETE SET DEFAULT (a) ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED NOT ENFORCED',
		),
		[
			{
				kind: 'foreignKeyConstraint',
				name: 'f',
				columns: ['a'],
				periodColumn: 'b',
				referencedTable: ['s', 'u'],
				referencedColumns: ['c'],
				referencedPeriodColumn: 'd',
				match: 'full',
				onUpdate: 'cascade',
				onDelete: 'setDefault',
				onDeleteColumns: ['a'],
				deferral: 'initiallyDeferred',
				isEnforced: false,
				isValidated: false,
			},
		],
	);
	assert.deepStrictEqual(tableConstraints('FOREIGN KEY (a) REFERENCES u'), [
		{
			kind: 'foreignKeyConstraint',
			name: null,
			columns: ['a'],
			periodColumn: null,
			referencedTable: ['u'],
			referencedColumns: [],
			referencedPeriodColumn: null,
			match: 'simple',
			onUpdate: 'noAction',
			onDelete: 'noAction',
			onDeleteColumns: [],
			deferral: 'notDeferrable',
			isEnforced: true,
			isValidated: true,
		},
	]);
});

test('constraint attribute lists fold into one form', () => {
	const sameElements = (texts: string[]) => assertSameAst(texts.map((text) => `CREATE TABLE t (${text})`));
	sameElements([
		'FOREIGN KEY (a) REFERENCES u INITIALLY DEFERRED',
		'FOREIGN KEY (a) REFERENCES u DEFERRABLE INITIALLY DEFERRED',
	]);
	sameElements([
		'FOREIGN KEY (a) REFERENCES u DEFERRABLE INITIALLY IMMEDIATE',
		'FOREIGN KEY (a) REFERENCES u DEFERRABLE',
	]);
	sameElements([
		'FOREIGN KEY (a) REFERENCES u NOT DEFERRABLE INITIALLY IMMEDIATE ENFORCED',
		'FOREIGN KEY (a) REFERENCES u',
	]);
	sameElements(['CHECK (a > 0) NOT ENFORCED', 'CHECK (a > 0) NOT ENFORCED NOT VALID']);
	sameElements(['UNIQUE (a) NOT DEFERRABLE', 'UNIQUE NULLS DISTINCT (a)']);
});

test('offsets of a column and its named constraint', () => {
	const sql = 'CREATE TABLE t (a int CONSTRAINT c NOT NULL, CHECK (a > 0))';
	const statement = ast(sql) as CreateTable;
	const [definition] = statement.columns;
	const { notNull } = definition;
	assert.equal(sql.slice(definition.start, definition.end), 'a int CONSTRAINT c NOT NULL');
	assert.equal(sql.slice(notNull?.start, notNull?.end), 'CONSTRAINT c NOT NULL');
	const [check] = statement.constraints;
	assert.equal(sql.slice(check.start, check.end), 'CHECK (a > 0)');
	assert.equal(sql.slice(statement.start, statement.end), sql);
});
