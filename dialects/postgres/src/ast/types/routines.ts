import type { functionParameterMode, KindsOf, NodeOf, triggerEvent } from '../schema.ts';
import type { PostgresNodes } from './nodes.ts';

/**
 * The mode of a function parameter. `IN OUT` is `inOut`. A parameter without a written mode has the mode null,
 * because Postgres treats it apart from `IN` when it looks up a procedure. `table` is a column of `RETURNS TABLE`.
 */
export type FunctionParameterMode = (typeof functionParameterMode)[number];

/** A parameter in a function signature: `[mode] [name] type [DEFAULT value]`. `= value` is `DEFAULT value`. */
export interface FunctionParameter extends NodeOf<'functionParameter'> {}

/** A function, procedure or routine with optional argument types, as in `DROP FUNCTION f(int)`. */
export interface FunctionSignature extends NodeOf<'functionSignature'> {}

/**
 * An aggregate with its argument types, as in `DROP AGGREGATE a(int)`. `(*)` gives two empty lists.
 * The parameters after `ORDER BY` of an ordered-set aggregate are in `orderedParameters`.
 */
export interface AggregateSignature extends NodeOf<'aggregateSignature'> {}

/** An operator with its operand types, as in `DROP OPERATOR + (int, int)`. `NONE` is null. */
export interface OperatorSignature extends NodeOf<'operatorSignature'> {}

/** `AS 'definition'` or `AS 'object_file', 'link_symbol'`. The definition stays a string. */
export interface FunctionDefinition extends NodeOf<'functionDefinition'> {}

/** `RETURN expression` as the body of a function or as a statement in `BEGIN ATOMIC`. */
export interface FunctionReturn extends NodeOf<'functionReturn'> {}

/** `BEGIN ATOMIC statements END`. Empty statements are not in the list. */
export interface AtomicBlock extends NodeOf<'atomicBlock'> {}

/** `RETURNS TABLE (columns)`. The columns have the mode `table`. */
export interface ReturnsTable extends NodeOf<'returnsTable'> {}

/** `CREATE [OR REPLACE] FUNCTION` or `PROCEDURE`. */
export interface CreateFunction extends NodeOf<'createFunction'> {}

/** `ALTER FUNCTION | PROCEDURE | ROUTINE signature options [RESTRICT]`. */
export interface AlterFunction extends NodeOf<'alterFunction'> {}

/** `DROP FUNCTION | PROCEDURE | ROUTINE [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export interface DropFunction extends NodeOf<'dropFunction'> {}

export interface DropAggregate extends NodeOf<'dropAggregate'> {}

export interface DropOperator extends NodeOf<'dropOperator'> {}

/** `DROP OPERATOR CLASS` or `DROP OPERATOR FAMILY`. */
export interface DropOperatorClass extends NodeOf<'dropOperatorClass'> {}

export interface DropCast extends NodeOf<'dropCast'> {}

export interface DropTransform extends NodeOf<'dropTransform'> {}

/**
 * `CREATE [OR REPLACE] AGGREGATE name (arguments) (options)`. The old syntax without an argument list,
 * `CREATE AGGREGATE name (basetype = t, ...)`, has `isOldStyle` and the argument type stays in the options.
 */
export interface CreateAggregate extends NodeOf<'createAggregate'> {}

/** `CREATE OPERATOR name (options)`. */
export interface CreateOperator extends NodeOf<'createOperator'> {}

/** `CREATE TYPE name` without a definition. */
export interface CreateShellType extends NodeOf<'createShellType'> {}

/** `CREATE TYPE name (options)`. */
export interface CreateBaseType extends NodeOf<'createBaseType'> {}

/** `CREATE TYPE name AS (attributes)`. */
export interface CreateCompositeType extends NodeOf<'createCompositeType'> {}

/** `CREATE TYPE name AS ENUM (labels)`. */
export interface CreateEnumType extends NodeOf<'createEnumType'> {}

/** `CREATE TYPE name AS RANGE (options)`. */
export interface CreateRangeType extends NodeOf<'createRangeType'> {}

/** `CREATE TEXT SEARCH PARSER name (options)`. */
export interface CreateTextSearchParser extends NodeOf<'createTextSearchParser'> {}

/** `CREATE TEXT SEARCH DICTIONARY name (options)`. */
export interface CreateTextSearchDictionary extends NodeOf<'createTextSearchDictionary'> {}

/** `CREATE TEXT SEARCH TEMPLATE name (options)`. */
export interface CreateTextSearchTemplate extends NodeOf<'createTextSearchTemplate'> {}

/** `CREATE TEXT SEARCH CONFIGURATION name (options)`. */
export interface CreateTextSearchConfiguration extends NodeOf<'createTextSearchConfiguration'> {}

/** `CREATE COLLATION [IF NOT EXISTS] name (options)` or `... name FROM collation`. */
export interface CreateCollation extends NodeOf<'createCollation'> {}

/** `ALTER COLLATION name REFRESH VERSION`. */
export interface AlterCollationRefreshVersion extends NodeOf<'alterCollationRefreshVersion'> {}

/** `ADD ATTRIBUTE name type [COLLATE c] [CASCADE | RESTRICT]`. */
export interface AddAttribute extends NodeOf<'addAttribute'> {}

/** `DROP ATTRIBUTE [IF EXISTS] name [CASCADE | RESTRICT]`. */
export interface DropAttribute extends NodeOf<'dropAttribute'> {}

/** `ALTER ATTRIBUTE name [SET DATA] TYPE type [COLLATE c] [CASCADE | RESTRICT]`. */
export interface AlterAttributeType extends NodeOf<'alterAttributeType'> {}

export type CompositeTypeAction = PostgresNodes[KindsOf<'compositeTypeAction'>];

/** `ALTER TYPE name action, ...` on the attributes of a composite type. */
export interface AlterCompositeType extends NodeOf<'alterCompositeType'> {}

/** `ALTER TYPE name SET (options)`. `option = NONE` is an option without a value. */
export interface AlterTypeOptions extends NodeOf<'alterTypeOptions'> {}

/** `ALTER TYPE name ADD VALUE [IF NOT EXISTS] 'label' [BEFORE | AFTER 'neighbor']`. */
export interface AlterEnumAddValue extends NodeOf<'alterEnumAddValue'> {}

/** `ALTER TYPE name RENAME VALUE 'old' TO 'new'`. */
export interface AlterEnumRenameValue extends NodeOf<'alterEnumRenameValue'> {}

/** `CREATE DOMAIN name [AS] type [COLLATE collation] clauses`. The clauses are those of a column that Postgres accepts for a domain. */
export interface CreateDomain extends NodeOf<'createDomain'> {}

/** `SET DEFAULT expression` of ALTER DOMAIN. */
export interface DomainSetDefault extends NodeOf<'domainSetDefault'> {}

export interface DomainDropDefault extends NodeOf<'domainDropDefault'> {}

export interface DomainSetNotNull extends NodeOf<'domainSetNotNull'> {}

export interface DomainDropNotNull extends NodeOf<'domainDropNotNull'> {}

/** `ADD [CONSTRAINT name] CHECK (expression) [NOT VALID] [NO INHERIT]` or `ADD [CONSTRAINT name] NOT NULL`. */
export interface DomainAddConstraint extends NodeOf<'domainAddConstraint'> {}

/** `DROP CONSTRAINT [IF EXISTS] name [CASCADE | RESTRICT]`. */
export interface DomainDropConstraint extends NodeOf<'domainDropConstraint'> {}

/** `VALIDATE CONSTRAINT name`. */
export interface DomainValidateConstraint extends NodeOf<'domainValidateConstraint'> {}

export type DomainAction = PostgresNodes[KindsOf<'domainAction'>];

/** `ALTER DOMAIN name action`. */
export interface AlterDomain extends NodeOf<'alterDomain'> {}

/** `ALTER OPERATOR signature SET (options)`. `option = NONE` is an option without a value. */
export interface AlterOperator extends NodeOf<'alterOperator'> {}

/** `CREATE CAST (source AS target) WITH FUNCTION f | WITHOUT FUNCTION | WITH INOUT [AS IMPLICIT | AS ASSIGNMENT]`. */
export interface CreateCast extends NodeOf<'createCast'> {}

/** `CREATE [OR REPLACE] TRANSFORM FOR type LANGUAGE name (FROM SQL WITH FUNCTION f, TO SQL WITH FUNCTION g)`, in either order. */
export interface CreateTransform extends NodeOf<'createTransform'> {}

/** `OPERATOR number operator [(left, right)] [FOR SEARCH | FOR ORDER BY family]` in an operator class or family. */
export interface OperatorClassOperator extends NodeOf<'operatorClassOperator'> {}

/** `FUNCTION number [(types)] function` in an operator class or family. */
export interface OperatorClassFunction extends NodeOf<'operatorClassFunction'> {}

/** `STORAGE type` in an operator class. */
export interface OperatorClassStorage extends NodeOf<'operatorClassStorage'> {}

export type OperatorClassItem = PostgresNodes[KindsOf<'operatorClassItem'>];

/** `OPERATOR number (types)` or `FUNCTION number (types)` in `ALTER OPERATOR FAMILY ... DROP`. */
export interface OperatorFamilyDropItem extends NodeOf<'operatorFamilyDropItem'> {}

/** `CREATE OPERATOR CLASS name [DEFAULT] FOR TYPE type USING method [FAMILY family] AS items`. */
export interface CreateOperatorClass extends NodeOf<'createOperatorClass'> {}

/** `CREATE OPERATOR FAMILY name USING method`. */
export interface CreateOperatorFamily extends NodeOf<'createOperatorFamily'> {}

/** `ALTER OPERATOR FAMILY name USING method ADD items`. */
export interface AlterOperatorFamilyAdd extends NodeOf<'alterOperatorFamilyAdd'> {}

/** `ALTER OPERATOR FAMILY name USING method DROP items`. */
export interface AlterOperatorFamilyDrop extends NodeOf<'alterOperatorFamilyDrop'> {}

/** `ALTER TEXT SEARCH DICTIONARY name (options)`. */
export interface AlterTextSearchDictionary extends NodeOf<'alterTextSearchDictionary'> {}

/**
 * `ALTER TEXT SEARCH CONFIGURATION name` with one of these actions:
 * `ADD MAPPING FOR tokens WITH dictionaries` (`addMapping`), `ALTER MAPPING FOR tokens WITH dictionaries` (`alterMapping`),
 * `ALTER MAPPING [FOR tokens] REPLACE old WITH new` (`replaceDictionary`) and `DROP MAPPING [IF EXISTS] FOR tokens` (`dropMapping`).
 */
export interface AlterTextSearchConfiguration extends NodeOf<'alterTextSearchConfiguration'> {}

/** `CREATE [DEFAULT] CONVERSION name FOR 'source' TO 'target' FROM function`. */
export interface CreateConversion extends NodeOf<'createConversion'> {}

/** `CREATE ACCESS METHOD name TYPE INDEX | TABLE HANDLER function`. */
export interface CreateAccessMethod extends NodeOf<'createAccessMethod'> {}

/**
 * `CREATE [OR REPLACE] [TRUSTED] [PROCEDURAL] LANGUAGE name HANDLER h [INLINE i] [VALIDATOR v | NO VALIDATOR]`.
 * The form without `HANDLER` is `createExtension`, as in Postgres. `NO VALIDATOR` gives a null validator.
 */
export interface CreateLanguage extends NodeOf<'createLanguage'> {}

/**
 * `CREATE EXTENSION [IF NOT EXISTS] name [WITH] options`. A `CREATE LANGUAGE name` without `HANDLER` gives this node,
 * and its `OR REPLACE` is `IF NOT EXISTS`.
 */
export interface CreateExtension extends NodeOf<'createExtension'> {}

/** `ALTER EXTENSION name UPDATE [TO version]`. */
export interface AlterExtensionUpdate extends NodeOf<'alterExtensionUpdate'> {}

/** `ALTER EXTENSION name ADD | DROP object_type object`. */
export interface AlterExtensionMembers extends NodeOf<'alterExtensionMembers'> {}

export type TriggerEvent = (typeof triggerEvent)[number];

/** `OLD | NEW TABLE | ROW [AS] name` in `REFERENCING`. */
export interface TriggerTransition extends NodeOf<'triggerTransition'> {}

/**
 * `CREATE [OR REPLACE] [CONSTRAINT] TRIGGER`. `EXECUTE FUNCTION` and `EXECUTE PROCEDURE` are one form.
 * A constraint trigger is `after` and `isForEachRow`.
 */
export interface CreateTrigger extends NodeOf<'createTrigger'> {}

/** `variable IN ('value', ...)` in the `WHEN` of an event trigger. */
export interface EventTriggerCondition extends NodeOf<'eventTriggerCondition'> {}

/** `CREATE EVENT TRIGGER name ON event [WHEN conditions] EXECUTE FUNCTION | PROCEDURE f()`. */
export interface CreateEventTrigger extends NodeOf<'createEventTrigger'> {}

/** `ALTER EVENT TRIGGER name ENABLE [REPLICA | ALWAYS] | DISABLE`. `ENABLE` alone is `origin`. */
export interface AlterEventTrigger extends NodeOf<'alterEventTrigger'> {}

/** A statement that a rule runs: SELECT, INSERT, UPDATE, DELETE or NOTIFY. */
export type RuleAction = PostgresNodes[KindsOf<'ruleAction'>];

/** `CREATE [OR REPLACE] RULE name AS ON event TO table [WHERE condition] DO [ALSO | INSTEAD] actions`. */
export interface CreateRule extends NodeOf<'createRule'> {}

/** The statements of functions, procedures, aggregates, operators, types, domains, casts, triggers, rules and similar objects. */
export type RoutineStatement = PostgresNodes[KindsOf<'routineStatement'>];
