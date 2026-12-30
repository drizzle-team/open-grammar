import { addAlternatives, choice, removeAlternatives, rule, sequence } from '../../../../generator/rules.ts';
import {
	a_expr,
	ALTER,
	alter_column_default,
	alter_table_cmd,
	alter_using,
	AlterTableStmt,
	AS,
	ATTACH,
	AttachStmt,
	ColConstraint,
	ColId,
	ColQualList,
	columnDef,
	common_table_expr,
	CREATE,
	CreateStmt,
	DATABASE,
	DEFAULT,
	DROP,
	DropStmt,
	EXISTS,
	func_expr,
	IF,
	INCREMENT,
	indirection,
	insert_column_list,
	insert_rest,
	MAXVALUE,
	MINVALUE,
	name,
	NOT,
	NULL,
	NumericOnly,
	OnCommitOption,
	opt_attach_options,
	opt_by,
	opt_collate_clause,
	opt_column,
	opt_database,
	opt_database_alias,
	opt_materialized,
	opt_name_list,
	opt_on_key,
	opt_set_data,
	opt_Typename,
	opt_with,
	OptPartitionSortedOptions,
	OptTableElementList,
	OptTemp,
	OptWith,
	OR,
	override_kind,
	OVERRIDING,
	PERSISTENT,
	qualified_name,
	REPLACE,
	Sconst,
	SeqOptElem,
	SET,
	START,
	TABLE,
	TYPE,
	VALUE,
	VALUES,
} from '../duckdb.ts';

/**
 * The statements of DuckDB 2.0 that extend statements of the legacy grammar. SHA-256 hash of each file, after
 * `normalizeSource` in generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/attach.gram':
		'89abe555860ef5b95a6340b5826ea0c2d44e6d5e52cf1e7402791d23968af7a6',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/insert.gram':
		'7d601aa7faf6c54de71670d61626c58d06d6b0299a4a70a64ced2f4c49e78b7a',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_sequence.gram':
		'47365ce4040278661d85ccaa4ee45168c1a3513352c1b30a0022e8a7f2daaeb8',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/delete.gram':
		'5ac70d5aeedeb1ece4fa370ac427532071b08517a8b011d2426ed703aca3a61d',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/alter.gram':
		'f8ab395a068979badb3b1e37b9c6a662a063958094ae8bfacb283debb27715a4',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_table.gram':
		'49ff5a99e15c3c7296f0c2b9d497e723a566ef44a4892572f19e77225e67e573',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/select.gram':
		'8dcdf332489cea8c400a782fb642a7fbf4cd5c4adc327fb6de6eb542e9aab366',
} as const;

/**
 * ATTACH takes an expression as the path, and OR REPLACE with IF NOT EXISTS, which the transformer rejects. A path in
 * parentheses cannot follow DATABASE, because `DATABASE (...)` is also a call of a function named database.
 */
export const attachForms = addAlternatives(
	AttachStmt,
	sequence(ATTACH, OR, REPLACE, IF, NOT, EXISTS, opt_database, Sconst, opt_database_alias, opt_attach_options),
	sequence(ATTACH, func_expr, opt_database_alias, opt_attach_options),
	sequence(ATTACH, DATABASE, func_expr, opt_database_alias, opt_attach_options),
	sequence(ATTACH, '(', a_expr, ')', opt_database_alias, opt_attach_options),
);

/** DEFAULT VALUES after a column list or OVERRIDING, which the transformer rejects. */
export const defaultValues = addAlternatives(
	insert_rest,
	sequence('(', insert_column_list, ')', DEFAULT, VALUES),
	sequence(OVERRIDING, override_kind, VALUE, DEFAULT, VALUES),
);

/** A CTE body can be any statement in the PEG grammar, and the transformer rejects CREATE, DROP and ALTER there. */
export const CteStatement = rule(() => choice(CreateStmt, DropStmt, AlterTableStmt));
export const statementBodies = addAlternatives(
	common_table_expr,
	sequence(name, opt_name_list, opt_on_key, AS, opt_materialized, '(', CteStatement, ')'),
);

/** The values of START, INCREMENT, MINVALUE and MAXVALUE are expressions, which the transformer checks. */
export const withoutNumericOptions = removeAlternatives(
	SeqOptElem,
	sequence(INCREMENT, opt_by, NumericOnly),
	sequence(MAXVALUE, NumericOnly),
	sequence(MINVALUE, NumericOnly),
	sequence(START, opt_with, NumericOnly),
);
export const expressionOptions = addAlternatives(
	SeqOptElem,
	sequence(INCREMENT, opt_by, a_expr),
	sequence(MAXVALUE, a_expr),
	sequence(MINVALUE, a_expr),
	sequence(START, opt_with, a_expr),
);

/** ALTER COLUMN of a field of a struct column, such as `ALTER s.a SET NOT NULL`. */
export const nestedColumns = addAlternatives(
	alter_table_cmd,
	sequence(ALTER, opt_column, ColId, indirection, alter_column_default),
	sequence(ALTER, opt_column, ColId, indirection, DROP, NOT, NULL),
	sequence(ALTER, opt_column, ColId, indirection, SET, NOT, NULL),
	sequence(ALTER, opt_column, ColId, indirection, opt_set_data, TYPE, opt_Typename, opt_collate_clause, alter_using),
);

/** PERSISTENT before TABLE or MACRO, which the transformer rejects, as in the PEG grammar. */
export const persistent = addAlternatives(OptTemp, PERSISTENT);

/**
 * A column without a type and with a constraint, which the transformer rejects unless the column is generated. A column
 * with neither would conflict with the column names of CREATE TABLE AS.
 */
export const columnWithoutType = addAlternatives(columnDef, sequence(ColId, ColConstraint, ColQualList));

/** CREATE OR REPLACE TABLE with IF NOT EXISTS, which the transformer rejects. */
export const replaceIfNotExists = addAlternatives(
	CreateStmt,
	sequence(
		CREATE,
		OR,
		REPLACE,
		OptTemp,
		TABLE,
		IF,
		NOT,
		EXISTS,
		qualified_name,
		'(',
		OptTableElementList,
		')',
		OptPartitionSortedOptions,
		OptWith,
		OnCommitOption,
	),
);
