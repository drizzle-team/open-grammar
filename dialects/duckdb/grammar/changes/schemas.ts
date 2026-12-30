import { addAlternatives, choice, optional, rule, sequence } from '../../../../generator/rules.ts';
import {
	ALTER,
	ColId,
	ColIdOrString,
	CREATE,
	CreateSchemaStmt,
	EXISTS,
	ExplainableStmt,
	IF,
	indirection,
	name,
	NOT,
	OR,
	qualified_name,
	reloptions,
	RENAME,
	REPLACE,
	RESET,
	SCHEMA,
	SET,
	stmt,
	TEMP,
	TEMPORARY,
	TO,
	WITH,
} from '../duckdb.ts';

/**
 * The options and the temporary schemas of DuckDB 2.0. SHA-256 hash of each file, after `normalizeSource` in
 * generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_schema.gram':
		'8613daa9d551b55f5eb8b9c925f3485529fcc523bc62f049cd27219cbde0f88b',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/alter.gram':
		'f8ab395a068979badb3b1e37b9c6a662a063958094ae8bfacb283debb27715a4',
} as const;

/** TEMP or TEMPORARY before SCHEMA. OptTemp cannot stand there, because its empty form conflicts with CREATE SCHEMA. */
export const SchemaTemporary = rule(() => choice(TEMP, TEMPORARY));
export const SchemaOptions = rule(() => sequence(WITH, reloptions));

/** A schema with options or a temporary schema has no schema elements, as in the PEG grammar. */
export const schemaForms = addAlternatives(
	CreateSchemaStmt,
	sequence(CREATE, SCHEMA, qualified_name, SchemaOptions),
	sequence(CREATE, SCHEMA, IF, NOT, EXISTS, qualified_name, SchemaOptions),
	sequence(CREATE, OR, REPLACE, SCHEMA, qualified_name, SchemaOptions),
	sequence(CREATE, SchemaTemporary, SCHEMA, qualified_name, optional(SchemaOptions)),
	sequence(CREATE, SchemaTemporary, SCHEMA, IF, NOT, EXISTS, qualified_name, optional(SchemaOptions)),
	sequence(CREATE, OR, REPLACE, SchemaTemporary, SCHEMA, qualified_name, optional(SchemaOptions)),
);

/**
 * ALTER SCHEMA with SET and RESET of options, with IF EXISTS, and with a qualified name. The legacy rule RenameStmt has
 * `ALTER SCHEMA name RENAME TO name`, so a rename here needs IF EXISTS or a name with dots.
 */
export const AlterSchemaStmt = rule(() =>
	choice(
		sequence(ALTER, SCHEMA, qualified_name, choice(sequence(SET, reloptions), sequence(RESET, reloptions))),
		sequence(
			ALTER,
			SCHEMA,
			IF,
			EXISTS,
			qualified_name,
			choice(sequence(SET, reloptions), sequence(RESET, reloptions), sequence(RENAME, TO, name)),
		),
		sequence(ALTER, SCHEMA, ColId, indirection, RENAME, TO, ColIdOrString),
	)
);

export const alterSchemaStatement = addAlternatives(stmt, AlterSchemaStmt);
export const explainAlterSchema = addAlternatives(ExplainableStmt, AlterSchemaStmt);
