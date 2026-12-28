
/**
 * `name [type] clauses` in CREATE TABLE and ALTER TABLE ADD COLUMN. Each clause has its own field, so the order of the clauses is not
 * in the AST. A clause that a column can have several times is a list. A dialect adds the fields of its other clauses.
 */
export const sharedColumnDefinition = {
	name: 'string',
	/** Null for a column without a type. In Postgres, only a column of a typed table or a partition has no type. */
	type: 'dataType?',
	/** The `COLLATE` clause. */
	collation: 'qualifiedName?',
	default: 'columnDefault?',
	notNull: 'columnNotNull?',
	/** A written `NULL`. It is null for a column without the word, which can hold nulls too. */
	explicitNull: 'columnNull?',
	primaryKey: 'columnPrimaryKey?',
} as const;

/** `[CONSTRAINT name] CHECK (expression)` on a column. */
export const sharedColumnCheck = {
	name: 'string?',
	expression: 'expression',
} as const;

/** `DEFAULT expression` on a column. */
export const sharedColumnDefault = {
	expression: 'expression',
} as const;

/** `GENERATED ALWAYS AS (expression) [STORED | VIRTUAL]`. A missing kind is `virtual`. */
export const sharedColumnGenerated = {
	expression: 'expression',
	storage: ['stored', 'virtual'],
} as const;

export const referentialAction = ['noAction', 'restrict', 'cascade', 'setNull', 'setDefault'] as const;
/** A missing action is `noAction`. */
export type ReferentialAction = (typeof referentialAction)[number];

/** `REFERENCES table [(columns)] [ON UPDATE ...] [ON DELETE ...]` on a column. The columns are a field of the dialect. */
export const sharedColumnForeignKey = {
	table: 'qualifiedName',
	onUpdate: referentialAction,
	onDelete: referentialAction,
} as const;

/** `[CONSTRAINT name] CHECK (expression)` in a table element list. */
export const sharedCheckConstraint = {
	name: 'string?',
	expression: 'expression',
} as const;

/** `CREATE TABLE [IF NOT EXISTS] name (columns and constraints)`. */
export const sharedCreateTable = {
	name: 'qualifiedName',
	hasIfNotExists: 'boolean',
	columns: 'columnDefinition[]',
	/** The constraints that are items of the table. The constraints of a column are fields of the column. */
	constraints: 'tableConstraint[]',
} as const;

/** `CREATE TABLE [IF NOT EXISTS] name AS query`. */
export const sharedCreateTableAs = {
	name: 'qualifiedName',
	hasIfNotExists: 'boolean',
	query: 'selectStatement',
} as const;

/** `CREATE VIEW name [(columns)] AS query`. */
export const sharedCreateView = {
	name: 'qualifiedName',
	columns: 'string[]',
	query: 'selectStatement',
} as const;

/** The options of a sequence or of an identity column. A field is null if the statement does not give the option. */
export const sharedSequenceOptions = {
	/** The type of `AS type`. */
	dataType: 'dataType?',
	/** The number of `START [WITH]`. The name is not `start`, because each node has its offset in `start`. */
	startValue: 'numberValue?',
	/** `RESTART` without a number is `start`, because the sequence restarts at its start value. */
	restart: { words: ['start', null], or: 'numberValue' },
	increment: 'numberValue?',
	/** `NO MINVALUE` is `none`. */
	minValue: { words: ['none', null], or: 'numberValue' },
	/** `NO MAXVALUE` is `none`. */
	maxValue: { words: ['none', null], or: 'numberValue' },
	cache: 'numberValue?',
	/** `CYCLE` is true and `NO CYCLE` is false. */
	isCyclic: 'boolean?',
	/** The column of `OWNED BY table.column`. `OWNED BY NONE` is `['none']`, as in Postgres. */
	ownedBy: 'qualifiedName?',
	/** The name of `SEQUENCE NAME name`, which names the sequence of an identity column. */
	sequenceName: 'qualifiedName?',
} as const;

/** `CREATE [UNIQUE] INDEX name ON table (elements)`. IF NOT EXISTS and WHERE are fields of the dialect. */
export const sharedCreateIndex = {
	isUnique: 'boolean',
	table: 'qualifiedName',
	elements: 'indexElement[]',
} as const;

/** `CREATE TRIGGER name timing event ON table ...`. The timing, `UPDATE OF` and WHEN are fields of the dialect. */
export const sharedCreateTrigger = {
	table: 'qualifiedName',
} as const;
