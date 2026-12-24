import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ColumnDefinition, CreateTable } from '../../../dialects/mysql/src/index.ts';
import { ast, assertSameAst, binary, column, data, integer, statementData, string } from './helpers.ts';

function type(name: string, fields: Record<string, unknown> = {}) {
	return { kind: 'typeName', name, length: null, scale: null, isUnsigned: false, isZerofill: false, characterSet: null, isBinary: false, values: [], isArray: false, ...fields };
}

const key = (name: string, fields: Record<string, unknown> = {}) => ({ kind: 'indexElement', column: name, expression: null, direction: null, length: null, ...fields });
const option = (name: string, value: unknown) => ({ kind: 'definitionOption', name, value });
const word = (text: string) => ({ kind: 'optionWord', word: text });

function columns(sql: string, options = {}): ColumnDefinition[] {
	return [...(ast(sql, options) as CreateTable).columns];
}

function columnDefinition(name: string, columnType: unknown, fields: Record<string, unknown> = {}) {
	return {
		kind: 'columnDefinition',
		name,
		type: columnType,
		collation: null,
		default: null,
		generated: null,
		notNull: null,
		explicitNull: null,
		checks: [],
		primaryKey: null,
		unique: null,
		references: [],
		isAutoIncrement: false,
		comment: null,
		format: null,
		storage: null,
		engineAttribute: null,
		secondaryEngineAttribute: null,
		isVisible: null,
		onUpdate: null,
		srid: null,
		maskingPolicy: null,
		isInSecondaryEngine: true,
		...fields,
	};
}

test('a column has its type with its attributes, and a field for each other attribute', () => {
	const [id, name, total, changed] = columns(
		"create table t (id int(11) unsigned zerofill not null auto_increment primary key comment 'key', name varchar(10) character set utf8mb4 binary collate utf8mb4_bin default 'a' invisible, total decimal(10, 2) as (id + 1) stored, changed timestamp(3) default current_timestamp(3) on update now(3))",
	);
	assert.deepEqual(
		data(id),
		columnDefinition('id', type('int', { length: 11, isUnsigned: true, isZerofill: true }), {
			notNull: { kind: 'columnNotNull' },
			isAutoIncrement: true,
			primaryKey: { kind: 'columnPrimaryKey' },
			comment: string('key'),
		}),
	);
	assert.deepEqual(
		data(name),
		columnDefinition('name', type('varchar', { length: 10, characterSet: 'utf8mb4', isBinary: true }), {
			collation: ['utf8mb4_bin'],
			default: { kind: 'columnDefault', expression: string('a'), isExpression: false },
			isVisible: false,
		}),
	);
	assert.deepEqual(data(total), columnDefinition('total', type('decimal', { length: 10, scale: 2 }), { generated: { kind: 'columnGenerated', expression: binary('+', column('id'), integer(1)), storage: 'stored' } }));
	const now = (name: string) => ({ kind: 'functionCall', name: [name], arguments: [integer(3)], hasStar: false, isDistinct: false, orderBy: [], over: null, separator: null, characterSet: null, nullTreatment: null, isAbsentOnNull: false, isFromLast: false });
	assert.deepEqual(
		data(changed),
		columnDefinition('changed', type('timestamp', { length: 3 }), { default: { kind: 'columnDefault', expression: now('current_timestamp'), isExpression: false }, onUpdate: now('now') }),
	);
});

test('the synonyms of a type give its MySQL name, and REAL follows REAL_AS_FLOAT', () => {
	const types = (sql: string, options = {}) => columns(sql, options).map((item) => data(item.type));
	assert.deepEqual(types('create table t (a integer, b int4, c bool, d numeric(5), e double precision, f national char(2), g long varchar, h real, i char byte)'), [
		type('int'),
		type('int'),
		type('tinyint', { length: 1 }),
		type('decimal', { length: 5 }),
		type('double'),
		type('char', { length: 2, characterSet: 'utf8mb3' }),
		type('mediumtext'),
		type('double'),
		type('binary'),
	]);
	assert.deepEqual(types('create table t (h real)', { sqlMode: 'REAL_AS_FLOAT' }), [type('float')]);
	assert.deepEqual(types("create table t (e enum('a', x'62') ascii)"), [
		type('enum', { characterSet: 'latin1', values: [string('a'), { kind: 'hexadecimalLiteral', value: '62', characterSet: null }] }),
	]);
});

test('ENFORCED belongs to the CHECK before it, and SERIAL DEFAULT VALUE is NOT NULL AUTO_INCREMENT UNIQUE', () => {
	const [a, b] = columns('create table t (a int constraint c check (a > 0) not enforced, b bigint serial default value)');
	assert.deepEqual(data(a), columnDefinition('a', type('int'), { checks: [{ kind: 'columnCheck', name: 'c', expression: binary('>', column('a'), integer(0)), isEnforced: false }] }));
	assert.deepEqual(data(b), columnDefinition('b', type('bigint'), { notNull: { kind: 'columnNotNull' }, isAutoIncrement: true, unique: { kind: 'columnUnique' } }));
});

test('the other attributes of a column', () => {
	const [a, b] = columns("create table t (a point not null srid 4326 column_format fixed storage disk engine_attribute '{}' secondary_engine_attribute = 'x' not secondary visible, b int null references p (x) match full on delete cascade)");
	assert.deepEqual(
		data(a),
		columnDefinition('a', type('point'), {
			notNull: { kind: 'columnNotNull' },
			srid: integer(4326),
			format: 'fixed',
			storage: 'disk',
			engineAttribute: string('{}'),
			secondaryEngineAttribute: string('x'),
			isVisible: true,
			isInSecondaryEngine: false,
		}),
	);
	assert.deepEqual(
		data(b),
		columnDefinition('b', type('int'), {
			explicitNull: { kind: 'columnNull' },
			references: [{ kind: 'columnForeignKey', table: ['p'], columns: [key('x')], match: 'full', onUpdate: 'noAction', onDelete: 'cascade' }],
		}),
	);
});

test('the first one of a repeated column attribute counts', () => {
	assertSameAst(['create table t (a int unique unique auto_increment auto_increment)', 'create table t (a int unique auto_increment)']);
	assertSameAst(["create table t (a int comment 'x' comment 'y' visible invisible default 1 default 2)", "create table t (a int comment 'x' visible default 1)"]);
	assertSameAst(['create table t (a int null null)', 'create table t (a int null)']);
});

test('the constraints of a table have their keys and their index options', () => {
	const statement = ast(
		'create table t (a int, b int, constraint pk primary key ignored using btree (a), unique key u (b(5) desc) comment "x", fulltext (b), foreign key fk (b) references p (x) match full on delete cascade, check (a < b))',
	) as CreateTable;
	const [primary, unique, fulltext, foreign, check] = data(statement.constraints) as unknown[];
	assert.deepEqual(primary, { kind: 'primaryKeyConstraint', method: 'btree', options: [], parser: null, isVisible: true, name: 'pk', columns: [key('a')] });
	assert.deepEqual(unique, { kind: 'uniqueConstraint', method: null, options: [option('comment', string('x'))], parser: null, isVisible: true, name: null, indexName: 'u', columns: [key('b', { length: 5, direction: 'desc' })] });
	assert.deepEqual(fulltext, { kind: 'indexConstraint', method: null, options: [], parser: null, isVisible: true, indexType: 'fulltext', name: null, columns: [key('b')] });
	assert.deepEqual(foreign, {
		kind: 'foreignKeyConstraint',
		name: null,
		indexName: 'fk',
		columns: [key('b')],
		referencedTable: ['p'],
		referencedColumns: [key('x')],
		match: 'full',
		onUpdate: 'noAction',
		onDelete: 'cascade',
	});
	assert.deepEqual(check, { kind: 'checkConstraint', name: null, expression: binary('<', column('a'), column('b')), isEnforced: true });
});

test('the partitions keep their order and values', () => {
	const statement = ast(
		"create table t (a int) partition by range (a) partitions 2 (partition p0 values less than (10) engine innodb, partition p1 values less than maxvalue)",
	) as CreateTable;
	const maxValue = { kind: 'maxValue' };
	assert.deepEqual(data(statement.partitionBy), {
		kind: 'partitionBy',
		method: { kind: 'partitionMethod', method: 'range', isLinear: false, expression: column('a'), columns: [], algorithm: null },
		partitionCount: 2,
		subpartitionMethod: null,
		subpartitionCount: null,
		partitions: [
			{ kind: 'partitionDefinition', name: 'p0', values: { kind: 'partitionValues', operator: 'lessThan', values: [integer(10)] }, options: [option('engine', word('innodb'))], subpartitions: [] },
			{ kind: 'partitionDefinition', name: 'p1', values: { kind: 'partitionValues', operator: 'lessThan', values: [maxValue] }, options: [], subpartitions: [] },
		],
	});
});

test('the common options of a table are its fields, and the others are a list', () => {
	const optionsOf = (sql: string) => {
		const { engine, characterSet, collation, comment, autoIncrement, options } = data(ast(sql)) as Record<string, unknown>;
		return { engine, characterSet, collation, comment, autoIncrement, options };
	};
	assert.deepEqual(optionsOf("create table t (a int) engine = InnoDB, default charset utf8mb4 row_format = dynamic collate utf8mb4_bin auto_increment 10 comment 'c' max_rows 5"), {
		engine: 'InnoDB',
		characterSet: 'utf8mb4',
		collation: 'utf8mb4_bin',
		comment: string('c'),
		autoIncrement: integer(10),
		options: [option('rowFormat', word('dynamic')), option('maxRows', integer(5))],
	});
	const none = { engine: null, characterSet: null, collation: null, comment: null, autoIncrement: null, options: [] };
	assert.deepEqual(optionsOf('create table t select 1'), none);
	assert.deepEqual(optionsOf("create table t (a int) comment 'a' engine = MyISAM comment 'b' engine = InnoDB"), { ...none, engine: 'MyISAM', comment: string('a') });
	assertSameAst(['create table t (a int) charset = latin1', 'create table t (a int) default character set latin1', 'create table t (a int) char set latin1']);
	assertSameAst(['create table t (a int) engine = InnoDB', "create table t (a int) engine 'InnoDB'"]);
	assertSameAst(["create table t (a int) engine = InnoDB comment 'c'", "create table t (a int) comment 'c' engine = InnoDB"]);
});

test('CREATE TABLE ... SELECT and LIKE have their own nodes', () => {
	const query = statementData('create temporary table if not exists t (a int) ignore as select 1') as Record<string, unknown>;
	assert.deepEqual([query.kind, query.isTemporary, query.hasIfNotExists, query.duplicates, (query.columns as unknown[]).length], ['createTableAs', true, true, 'ignore', 1]);
	assertSameAst(['create table t like db.u', 'create table t (like db.u)']);
	assert.deepEqual(statementData('create table t like db.u'), { kind: 'createTableLike', name: ['t'], isTemporary: false, hasIfNotExists: false, table: ['db', 'u'] });
});
