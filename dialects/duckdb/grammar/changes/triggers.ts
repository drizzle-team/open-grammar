import { addAlternatives, choice, list, optional, rule, sequence } from '../../../../generator/rules.ts';
import {
	AFTER,
	AS,
	BEFORE,
	ColId,
	CREATE,
	DELETE,
	DeleteStmt,
	EACH,
	EXISTS,
	ExplainableStmt,
	FOR,
	IF,
	INSERT,
	InsertStmt,
	INSTEAD,
	MergeIntoStmt,
	NEW,
	NOT,
	OF,
	OLD,
	ON,
	OptTemp,
	OR,
	qualified_name,
	REFERENCING,
	REPLACE,
	ROW,
	STATEMENT,
	stmt,
	TABLE,
	TRIGGER,
	UPDATE,
	UpdateStmt,
} from '../duckdb.ts';

/**
 * CREATE TRIGGER of DuckDB 2.0. SHA-256 hash of each file, after `normalizeSource` in generator/upstream-hash.ts. The path is
 * relative to `dialects/duckdb/upstream/`. create_table.gram has the start of each CREATE statement.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_trigger.gram':
		'e9ad3e22719d7e5e6a2f237af59d7e1b1cd8ad3f6472f6d1f6d6c3a5b03f68b1',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_table.gram':
		'49ff5a99e15c3c7296f0c2b9d497e723a566ef44a4892572f19e77225e67e573',
} as const;

export const TriggerTiming = rule(() => choice(BEFORE, AFTER, sequence(INSTEAD, OF)));
export const TriggerEvent = rule(() =>
	choice(INSERT, DELETE, UPDATE, sequence(UPDATE, OF, list(ColId, { separator: ',' })))
);
export const TriggerReferencingItem = rule(() =>
	choice(sequence(NEW, TABLE, AS, ColId), sequence(OLD, TABLE, AS, ColId))
);
export const TriggerReferencing = rule(() => sequence(REFERENCING, list(TriggerReferencingItem)));
export const TriggerForEach = rule(() => choice(sequence(FOR, EACH, ROW), sequence(FOR, EACH, STATEMENT)));
export const TriggerBody = rule(() => choice(InsertStmt, UpdateStmt, DeleteStmt, MergeIntoStmt));

/** The part after TRIGGER and IF NOT EXISTS. The PEG grammar takes at most two REFERENCING items, and the transformer checks them. */
export const TriggerDefinition = rule(() =>
	sequence(
		ColId,
		TriggerTiming,
		TriggerEvent,
		ON,
		qualified_name,
		optional(TriggerReferencing),
		optional(TriggerForEach),
		TriggerBody,
	)
);

/**
 * The start has the forms of the other CREATE statements of the legacy grammar, with OR REPLACE and IF NOT EXISTS in their own
 * alternatives, because optional parts there conflict with OptTemp and with a trigger named IF.
 */
export const CreateTriggerStmt = rule(() =>
	choice(
		sequence(CREATE, OptTemp, TRIGGER, TriggerDefinition),
		sequence(CREATE, OptTemp, TRIGGER, IF, NOT, EXISTS, TriggerDefinition),
		sequence(CREATE, OR, REPLACE, OptTemp, TRIGGER, TriggerDefinition),
		sequence(CREATE, OR, REPLACE, OptTemp, TRIGGER, IF, NOT, EXISTS, TriggerDefinition),
	)
);

export const triggerStatement = addAlternatives(stmt, CreateTriggerStmt);
export const explainTrigger = addAlternatives(ExplainableStmt, CreateTriggerStmt);
