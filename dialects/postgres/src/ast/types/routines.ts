import type { Expression, IntegerLiteral, NumericLiteral, TypeName } from './expressions.ts';
import type { SharedCreateTrigger } from '../../../../../shared/ast/tables.ts';
import type { NodeBase, QualifiedName } from './node.ts';
import type { PostgresNodes } from './nodes.ts';
import type { DefinitionElement } from './options.ts';
import type { Delete, FunctionColumn, Insert, SelectStatement, Update } from './queries.ts';
import type { Statement } from './statement.ts';
import type { CheckConstraint, ColumnConstraintClause, ColumnNotNull, ConstraintDeferral } from './tables.ts';
import type { CastReference, Notify, ObjectReference, ObjectType, OperatorClassReference, SettingChange, SettingReset, TransformReference } from './utility.ts';

/**
 * The mode of a function parameter. `IN OUT` is `inOut`. A parameter without a written mode has the mode null,
 * because Postgres treats it apart from `IN` when it looks up a procedure. `table` is a column of `RETURNS TABLE`.
 */
export type FunctionParameterMode = 'in' | 'out' | 'inOut' | 'variadic' | 'table';

/** A parameter in a function signature: `[mode] [name] type [DEFAULT value]`. `= value` is `DEFAULT value`. */
export interface FunctionParameter extends NodeBase {
	readonly kind: 'functionParameter';
	readonly name: string | null;
	readonly mode: FunctionParameterMode | null;
	readonly type: TypeName;
	readonly defaultValue: Expression | null;
}

/** A function, procedure or routine with optional argument types, as in `DROP FUNCTION f(int)`. */
export interface FunctionSignature extends NodeBase {
	readonly kind: 'functionSignature';
	readonly name: QualifiedName;
	/** Null when the name has no parentheses, so any argument list matches. `f()` gives an empty list. */
	readonly parameters: readonly FunctionParameter[] | null;
}

/**
 * An aggregate with its argument types, as in `DROP AGGREGATE a(int)`. `(*)` gives two empty lists.
 * The parameters after `ORDER BY` of an ordered-set aggregate are in `orderedParameters`.
 */
export interface AggregateSignature extends NodeBase {
	readonly kind: 'aggregateSignature';
	readonly name: QualifiedName;
	readonly parameters: readonly FunctionParameter[];
	readonly orderedParameters: readonly FunctionParameter[];
}

/** An operator with its operand types, as in `DROP OPERATOR + (int, int)`. `NONE` is null. */
export interface OperatorSignature extends NodeBase {
	readonly kind: 'operatorSignature';
	readonly name: QualifiedName;
	readonly leftType: TypeName | null;
	readonly rightType: TypeName | null;
}

// Function options. The list keeps the written order and repeated options, because `SET` can repeat
// and Postgres rejects the other repeats only later.

/** `LANGUAGE name`. `LANGUAGE 'name'` gives the same node. */
export interface FunctionLanguage extends NodeBase {
	readonly kind: 'functionLanguage';
	readonly language: string;
}

/** `AS 'definition'` or `AS 'object_file', 'link_symbol'`. The definition stays a string. */
export interface FunctionDefinition extends NodeBase {
	readonly kind: 'functionDefinition';
	readonly definition: string;
	readonly linkSymbol: string | null;
}

/** `TRANSFORM FOR TYPE t, ...`. */
export interface FunctionTransforms extends NodeBase {
	readonly kind: 'functionTransforms';
	readonly types: readonly TypeName[];
}

/** `WINDOW`. */
export interface FunctionWindow extends NodeBase {
	readonly kind: 'functionWindow';
}

/** `STRICT` and `RETURNS NULL ON NULL INPUT` give `isStrict: true`, `CALLED ON NULL INPUT` gives false. */
export interface FunctionStrictness extends NodeBase {
	readonly kind: 'functionStrictness';
	readonly isStrict: boolean;
}

export interface FunctionVolatility extends NodeBase {
	readonly kind: 'functionVolatility';
	readonly volatility: 'immutable' | 'stable' | 'volatile';
}

/** `[EXTERNAL] SECURITY DEFINER` or `[EXTERNAL] SECURITY INVOKER`. */
export interface FunctionSecurity extends NodeBase {
	readonly kind: 'functionSecurity';
	readonly isDefiner: boolean;
}

/** `LEAKPROOF` or `NOT LEAKPROOF`. */
export interface FunctionLeakproof extends NodeBase {
	readonly kind: 'functionLeakproof';
	readonly isLeakproof: boolean;
}

export interface FunctionCost extends NodeBase {
	readonly kind: 'functionCost';
	readonly cost: IntegerLiteral | NumericLiteral;
}

export interface FunctionRows extends NodeBase {
	readonly kind: 'functionRows';
	readonly rows: IntegerLiteral | NumericLiteral;
}

/** `SUPPORT function`. */
export interface FunctionSupport extends NodeBase {
	readonly kind: 'functionSupport';
	readonly function: QualifiedName;
}

/** `SET ...` or `RESET ...` for the run time of the function. */
export interface FunctionSetting extends NodeBase {
	readonly kind: 'functionSetting';
	readonly setting: SettingChange | SettingReset;
}

/** `PARALLEL mode`. Postgres checks the word later, so any identifier is kept. */
export interface FunctionParallel extends NodeBase {
	readonly kind: 'functionParallel';
	readonly mode: string;
}

/** The options of ALTER FUNCTION. CREATE FUNCTION allows these and `FunctionCreateOption`. */
export type FunctionOption =
	| FunctionStrictness
	| FunctionVolatility
	| FunctionSecurity
	| FunctionLeakproof
	| FunctionCost
	| FunctionRows
	| FunctionSupport
	| FunctionSetting
	| FunctionParallel;

export type FunctionCreateOption = FunctionOption | FunctionLanguage | FunctionDefinition | FunctionTransforms | FunctionWindow;

/** `RETURN expression` as the body of a function or as a statement in `BEGIN ATOMIC`. */
export interface FunctionReturn extends NodeBase {
	readonly kind: 'functionReturn';
	readonly value: Expression;
}

/** `BEGIN ATOMIC statements END`. Empty statements are not in the list. */
export interface AtomicBlock extends NodeBase {
	readonly kind: 'atomicBlock';
	readonly statements: readonly (Statement | FunctionReturn)[];
}

/** `RETURNS TABLE (columns)`. The columns have the mode `table`. */
export interface ReturnsTable extends NodeBase {
	readonly kind: 'returnsTable';
	readonly columns: readonly FunctionParameter[];
}

/** `CREATE [OR REPLACE] FUNCTION` or `PROCEDURE`. */
export interface CreateFunction extends NodeBase {
	readonly kind: 'createFunction';
	readonly isProcedure: boolean;
	readonly hasOrReplace: boolean;
	readonly name: QualifiedName;
	readonly parameters: readonly FunctionParameter[];
	/** Null when there is no `RETURNS` clause. */
	readonly returns: TypeName | ReturnsTable | null;
	readonly options: readonly FunctionCreateOption[];
	/** The SQL-standard body. Null when there is none, for example when the body is a string in `AS`. */
	readonly body: FunctionReturn | AtomicBlock | null;
}

/** `ALTER FUNCTION | PROCEDURE | ROUTINE signature options [RESTRICT]`. */
export interface AlterFunction extends NodeBase {
	readonly kind: 'alterFunction';
	readonly objectType: 'function' | 'procedure' | 'routine';
	readonly function: FunctionSignature;
	readonly options: readonly FunctionOption[];
}

/** `DROP FUNCTION | PROCEDURE | ROUTINE [IF EXISTS] signatures [CASCADE | RESTRICT]`. */
export interface DropFunction extends NodeBase {
	readonly kind: 'dropFunction';
	readonly objectType: 'function' | 'procedure' | 'routine';
	readonly hasIfExists: boolean;
	readonly functions: readonly FunctionSignature[];
	readonly behavior: 'cascade' | 'restrict';
}

export interface DropAggregate extends NodeBase {
	readonly kind: 'dropAggregate';
	readonly hasIfExists: boolean;
	readonly aggregates: readonly AggregateSignature[];
	readonly behavior: 'cascade' | 'restrict';
}

export interface DropOperator extends NodeBase {
	readonly kind: 'dropOperator';
	readonly hasIfExists: boolean;
	readonly operators: readonly OperatorSignature[];
	readonly behavior: 'cascade' | 'restrict';
}

/** `DROP OPERATOR CLASS` or `DROP OPERATOR FAMILY`. */
export interface DropOperatorClass extends NodeBase {
	readonly kind: 'dropOperatorClass';
	readonly isFamily: boolean;
	readonly hasIfExists: boolean;
	readonly operatorClass: OperatorClassReference;
	readonly behavior: 'cascade' | 'restrict';
}

export interface DropCast extends NodeBase {
	readonly kind: 'dropCast';
	readonly hasIfExists: boolean;
	readonly cast: CastReference;
	readonly behavior: 'cascade' | 'restrict';
}

export interface DropTransform extends NodeBase {
	readonly kind: 'dropTransform';
	readonly hasIfExists: boolean;
	readonly transform: TransformReference;
	readonly behavior: 'cascade' | 'restrict';
}

/**
 * `CREATE [OR REPLACE] AGGREGATE name (arguments) (options)`. The old syntax without an argument list,
 * `CREATE AGGREGATE name (basetype = t, ...)`, has `isOldStyle` and the argument type stays in the options.
 */
export interface CreateAggregate extends NodeBase {
	readonly kind: 'createAggregate';
	readonly hasOrReplace: boolean;
	readonly isOldStyle: boolean;
	readonly name: QualifiedName;
	readonly parameters: readonly FunctionParameter[];
	readonly orderedParameters: readonly FunctionParameter[];
	readonly options: readonly DefinitionElement[];
}

/** `CREATE OPERATOR name (options)`. */
export interface CreateOperator extends NodeBase {
	readonly kind: 'createOperator';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE TYPE name` without a definition. */
export interface CreateShellType extends NodeBase {
	readonly kind: 'createShellType';
	readonly name: QualifiedName;
}

/** `CREATE TYPE name (options)`. */
export interface CreateBaseType extends NodeBase {
	readonly kind: 'createBaseType';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE TYPE name AS (attributes)`. */
export interface CreateCompositeType extends NodeBase {
	readonly kind: 'createCompositeType';
	readonly name: QualifiedName;
	readonly attributes: readonly FunctionColumn[];
}

/** `CREATE TYPE name AS ENUM (labels)`. */
export interface CreateEnumType extends NodeBase {
	readonly kind: 'createEnumType';
	readonly name: QualifiedName;
	readonly labels: readonly string[];
}

/** `CREATE TYPE name AS RANGE (options)`. */
export interface CreateRangeType extends NodeBase {
	readonly kind: 'createRangeType';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE TEXT SEARCH PARSER name (options)`. */
export interface CreateTextSearchParser extends NodeBase {
	readonly kind: 'createTextSearchParser';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE TEXT SEARCH DICTIONARY name (options)`. */
export interface CreateTextSearchDictionary extends NodeBase {
	readonly kind: 'createTextSearchDictionary';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE TEXT SEARCH TEMPLATE name (options)`. */
export interface CreateTextSearchTemplate extends NodeBase {
	readonly kind: 'createTextSearchTemplate';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE TEXT SEARCH CONFIGURATION name (options)`. */
export interface CreateTextSearchConfiguration extends NodeBase {
	readonly kind: 'createTextSearchConfiguration';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE COLLATION [IF NOT EXISTS] name (options)` or `... name FROM collation`. */
export interface CreateCollation extends NodeBase {
	readonly kind: 'createCollation';
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
	/** The collation of `FROM collation`, or null. */
	readonly copiedFrom: QualifiedName | null;
}

/** `ALTER COLLATION name REFRESH VERSION`. */
export interface AlterCollationRefreshVersion extends NodeBase {
	readonly kind: 'alterCollationRefreshVersion';
	readonly name: QualifiedName;
}

/** `ADD ATTRIBUTE name type [COLLATE c] [CASCADE | RESTRICT]`. */
export interface AddAttribute extends NodeBase {
	readonly kind: 'addAttribute';
	readonly attribute: FunctionColumn;
	readonly behavior: 'cascade' | 'restrict';
}

/** `DROP ATTRIBUTE [IF EXISTS] name [CASCADE | RESTRICT]`. */
export interface DropAttribute extends NodeBase {
	readonly kind: 'dropAttribute';
	readonly hasIfExists: boolean;
	readonly name: string;
	readonly behavior: 'cascade' | 'restrict';
}

/** `ALTER ATTRIBUTE name [SET DATA] TYPE type [COLLATE c] [CASCADE | RESTRICT]`. */
export interface AlterAttributeType extends NodeBase {
	readonly kind: 'alterAttributeType';
	readonly name: string;
	readonly type: TypeName;
	readonly collation: QualifiedName | null;
	readonly behavior: 'cascade' | 'restrict';
}

export type CompositeTypeAction = AddAttribute | DropAttribute | AlterAttributeType;

/** `ALTER TYPE name action, ...` on the attributes of a composite type. */
export interface AlterCompositeType extends NodeBase {
	readonly kind: 'alterCompositeType';
	readonly name: QualifiedName;
	readonly actions: readonly CompositeTypeAction[];
}

/** `ALTER TYPE name SET (options)`. `option = NONE` is an option without a value. */
export interface AlterTypeOptions extends NodeBase {
	readonly kind: 'alterTypeOptions';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/** `ALTER TYPE name ADD VALUE [IF NOT EXISTS] 'label' [BEFORE | AFTER 'neighbor']`. */
export interface AlterEnumAddValue extends NodeBase {
	readonly kind: 'alterEnumAddValue';
	readonly name: QualifiedName;
	readonly hasIfNotExists: boolean;
	readonly label: string;
	/** Null when the label goes to the end. */
	readonly position: 'before' | 'after' | null;
	readonly neighbor: string | null;
}

/** `ALTER TYPE name RENAME VALUE 'old' TO 'new'`. */
export interface AlterEnumRenameValue extends NodeBase {
	readonly kind: 'alterEnumRenameValue';
	readonly name: QualifiedName;
	readonly oldLabel: string;
	readonly newLabel: string;
}

/** `CREATE DOMAIN name [AS] type [COLLATE collation] constraints`. */
export interface CreateDomain extends NodeBase {
	readonly kind: 'createDomain';
	readonly name: QualifiedName;
	readonly type: TypeName;
	readonly collation: QualifiedName | null;
	readonly constraints: readonly ColumnConstraintClause[];
}

/** `SET DEFAULT expression` of ALTER DOMAIN. */
export interface DomainSetDefault extends NodeBase {
	readonly kind: 'domainSetDefault';
	readonly value: Expression;
}

export interface DomainDropDefault extends NodeBase {
	readonly kind: 'domainDropDefault';
}

export interface DomainSetNotNull extends NodeBase {
	readonly kind: 'domainSetNotNull';
}

export interface DomainDropNotNull extends NodeBase {
	readonly kind: 'domainDropNotNull';
}

/** `ADD [CONSTRAINT name] CHECK (expression) [NOT VALID] [NO INHERIT]` or `ADD [CONSTRAINT name] NOT NULL`. */
export interface DomainAddConstraint extends NodeBase {
	readonly kind: 'domainAddConstraint';
	readonly constraint: CheckConstraint | ColumnNotNull;
}

/** `DROP CONSTRAINT [IF EXISTS] name [CASCADE | RESTRICT]`. */
export interface DomainDropConstraint extends NodeBase {
	readonly kind: 'domainDropConstraint';
	readonly hasIfExists: boolean;
	readonly name: string;
	readonly behavior: 'cascade' | 'restrict';
}

/** `VALIDATE CONSTRAINT name`. */
export interface DomainValidateConstraint extends NodeBase {
	readonly kind: 'domainValidateConstraint';
	readonly name: string;
}

export type DomainAction =
	| DomainSetDefault
	| DomainDropDefault
	| DomainSetNotNull
	| DomainDropNotNull
	| DomainAddConstraint
	| DomainDropConstraint
	| DomainValidateConstraint;

/** `ALTER DOMAIN name action`. */
export interface AlterDomain extends NodeBase {
	readonly kind: 'alterDomain';
	readonly name: QualifiedName;
	readonly action: DomainAction;
}

/** `ALTER OPERATOR signature SET (options)`. `option = NONE` is an option without a value. */
export interface AlterOperator extends NodeBase {
	readonly kind: 'alterOperator';
	readonly operator: OperatorSignature;
	readonly options: readonly DefinitionElement[];
}

/** `CREATE CAST (source AS target) WITH FUNCTION f | WITHOUT FUNCTION | WITH INOUT [AS IMPLICIT | AS ASSIGNMENT]`. */
export interface CreateCast extends NodeBase {
	readonly kind: 'createCast';
	readonly cast: CastReference;
	/** `binary` for `WITHOUT FUNCTION`. */
	readonly method: 'function' | 'binary' | 'inOut';
	readonly function: FunctionSignature | null;
	/** `explicit` when no `AS` clause is written. */
	readonly context: 'implicit' | 'assignment' | 'explicit';
}

/** `CREATE [OR REPLACE] TRANSFORM FOR type LANGUAGE name (FROM SQL WITH FUNCTION f, TO SQL WITH FUNCTION g)`, in either order. */
export interface CreateTransform extends NodeBase {
	readonly kind: 'createTransform';
	readonly hasOrReplace: boolean;
	readonly transform: TransformReference;
	readonly fromSql: FunctionSignature | null;
	readonly toSql: FunctionSignature | null;
}

/** `OPERATOR number operator [(left, right)] [FOR SEARCH | FOR ORDER BY family]` in an operator class or family. */
export interface OperatorClassOperator extends NodeBase {
	readonly kind: 'operatorClassOperator';
	/** The strategy number. */
	readonly number: number;
	readonly operator: QualifiedName;
	/** The operand types, with null for `NONE`. Null when no types are written. */
	readonly operandTypes: readonly (TypeName | null)[] | null;
	/** The operator family of `FOR ORDER BY family`. `FOR SEARCH` and no clause give null. */
	readonly orderFamily: QualifiedName | null;
}

/** `FUNCTION number [(types)] function` in an operator class or family. */
export interface OperatorClassFunction extends NodeBase {
	readonly kind: 'operatorClassFunction';
	/** The support function number. */
	readonly number: number;
	/** The types in parentheses before the function. */
	readonly operandTypes: readonly TypeName[];
	readonly function: FunctionSignature;
}

/** `STORAGE type` in an operator class. */
export interface OperatorClassStorage extends NodeBase {
	readonly kind: 'operatorClassStorage';
	readonly type: TypeName;
}

export type OperatorClassItem = OperatorClassOperator | OperatorClassFunction | OperatorClassStorage;

/** `OPERATOR number (types)` or `FUNCTION number (types)` in `ALTER OPERATOR FAMILY ... DROP`. */
export interface OperatorFamilyDropItem extends NodeBase {
	readonly kind: 'operatorFamilyDropItem';
	readonly itemType: 'operator' | 'function';
	readonly number: number;
	readonly operandTypes: readonly TypeName[];
}

/** `CREATE OPERATOR CLASS name [DEFAULT] FOR TYPE type USING method [FAMILY family] AS items`. */
export interface CreateOperatorClass extends NodeBase {
	readonly kind: 'createOperatorClass';
	readonly name: QualifiedName;
	readonly isDefault: boolean;
	readonly type: TypeName;
	readonly accessMethod: string;
	readonly family: QualifiedName | null;
	readonly items: readonly OperatorClassItem[];
}

/** `CREATE OPERATOR FAMILY name USING method`. */
export interface CreateOperatorFamily extends NodeBase {
	readonly kind: 'createOperatorFamily';
	readonly operatorFamily: OperatorClassReference;
}

/** `ALTER OPERATOR FAMILY name USING method ADD items`. */
export interface AlterOperatorFamilyAdd extends NodeBase {
	readonly kind: 'alterOperatorFamilyAdd';
	readonly operatorFamily: OperatorClassReference;
	readonly items: readonly OperatorClassItem[];
}

/** `ALTER OPERATOR FAMILY name USING method DROP items`. */
export interface AlterOperatorFamilyDrop extends NodeBase {
	readonly kind: 'alterOperatorFamilyDrop';
	readonly operatorFamily: OperatorClassReference;
	readonly items: readonly OperatorFamilyDropItem[];
}

/** `ALTER TEXT SEARCH DICTIONARY name (options)`. */
export interface AlterTextSearchDictionary extends NodeBase {
	readonly kind: 'alterTextSearchDictionary';
	readonly name: QualifiedName;
	readonly options: readonly DefinitionElement[];
}

/**
 * `ALTER TEXT SEARCH CONFIGURATION name` with one of these actions:
 * `ADD MAPPING FOR tokens WITH dictionaries` (`addMapping`), `ALTER MAPPING FOR tokens WITH dictionaries` (`alterMapping`),
 * `ALTER MAPPING [FOR tokens] REPLACE old WITH new` (`replaceDictionary`) and `DROP MAPPING [IF EXISTS] FOR tokens` (`dropMapping`).
 */
export interface AlterTextSearchConfiguration extends NodeBase {
	readonly kind: 'alterTextSearchConfiguration';
	readonly name: QualifiedName;
	readonly action: 'addMapping' | 'alterMapping' | 'replaceDictionary' | 'dropMapping';
	/** The token types after `FOR`. `replaceDictionary` without `FOR` has an empty list. */
	readonly tokenTypes: readonly string[];
	/** The dictionaries after `WITH`. For `replaceDictionary` it is the one new dictionary. */
	readonly dictionaries: readonly QualifiedName[];
	/** The old dictionary of `replaceDictionary`, or null. */
	readonly replacedDictionary: QualifiedName | null;
	readonly hasIfExists: boolean;
}

/** `CREATE [DEFAULT] CONVERSION name FOR 'source' TO 'target' FROM function`. */
export interface CreateConversion extends NodeBase {
	readonly kind: 'createConversion';
	readonly isDefault: boolean;
	readonly name: QualifiedName;
	readonly sourceEncoding: string;
	readonly targetEncoding: string;
	readonly function: QualifiedName;
}

/** `CREATE ACCESS METHOD name TYPE INDEX | TABLE HANDLER function`. */
export interface CreateAccessMethod extends NodeBase {
	readonly kind: 'createAccessMethod';
	readonly name: string;
	readonly accessMethodType: 'index' | 'table';
	readonly handler: QualifiedName;
}

/**
 * `CREATE [OR REPLACE] [TRUSTED] [PROCEDURAL] LANGUAGE name HANDLER h [INLINE i] [VALIDATOR v | NO VALIDATOR]`.
 * The form without `HANDLER` is `createExtension`, as in Postgres. `NO VALIDATOR` gives a null validator.
 */
export interface CreateLanguage extends NodeBase {
	readonly kind: 'createLanguage';
	readonly hasOrReplace: boolean;
	readonly isTrusted: boolean;
	readonly name: string;
	readonly handler: QualifiedName;
	readonly inlineHandler: QualifiedName | null;
	readonly validator: QualifiedName | null;
}

/** `SCHEMA name` of CREATE EXTENSION. */
export interface ExtensionSchema extends NodeBase {
	readonly kind: 'extensionSchema';
	readonly schema: string;
}

/** `VERSION version` of CREATE EXTENSION and `TO version` of ALTER EXTENSION UPDATE. */
export interface ExtensionVersion extends NodeBase {
	readonly kind: 'extensionVersion';
	readonly version: string;
}

/** `CASCADE` of CREATE EXTENSION. */
export interface ExtensionCascade extends NodeBase {
	readonly kind: 'extensionCascade';
}

/**
 * `CREATE EXTENSION [IF NOT EXISTS] name [WITH] options`. A `CREATE LANGUAGE name` without `HANDLER` gives this node,
 * and its `OR REPLACE` is `IF NOT EXISTS`. The options keep repeats, which Postgres rejects later.
 */
export interface CreateExtension extends NodeBase {
	readonly kind: 'createExtension';
	readonly hasIfNotExists: boolean;
	readonly name: string;
	readonly options: readonly (ExtensionSchema | ExtensionVersion | ExtensionCascade)[];
}

/** `ALTER EXTENSION name UPDATE [TO version]`. */
export interface AlterExtensionUpdate extends NodeBase {
	readonly kind: 'alterExtensionUpdate';
	readonly name: string;
	readonly options: readonly ExtensionVersion[];
}

/** `ALTER EXTENSION name ADD | DROP object_type object`. */
export interface AlterExtensionMembers extends NodeBase {
	readonly kind: 'alterExtensionMembers';
	readonly name: string;
	readonly action: 'add' | 'drop';
	readonly objectType: ObjectType;
	readonly member: ObjectReference;
}

export type TriggerEvent = 'insert' | 'update' | 'delete' | 'truncate';

/** `OLD | NEW TABLE | ROW [AS] name` in `REFERENCING`. */
export interface TriggerTransition extends NodeBase {
	readonly kind: 'triggerTransition';
	readonly row: 'old' | 'new';
	readonly isTable: boolean;
	readonly name: string;
}

/**
 * `CREATE [OR REPLACE] [CONSTRAINT] TRIGGER`. `EXECUTE FUNCTION` and `EXECUTE PROCEDURE` are one form.
 * A constraint trigger is `after` and `isForEachRow`.
 */
export interface CreateTrigger extends SharedCreateTrigger {
	readonly timing: 'before' | 'after' | 'insteadOf';
	/** The columns of `UPDATE OF columns`. */
	readonly updateColumns: readonly string[];
	readonly when: Expression | null;
	readonly hasOrReplace: boolean;
	readonly isConstraint: boolean;
	readonly name: string;
	/** The events in the order insert, update, delete, truncate, whatever the written order. */
	readonly events: readonly TriggerEvent[];
	readonly transitions: readonly TriggerTransition[];
	/** False for `FOR EACH STATEMENT` and for no `FOR` clause. */
	readonly isForEachRow: boolean;
	readonly function: QualifiedName;
	/** The arguments as strings, as Postgres passes them: `f(0x10)` gives `'16'`. */
	readonly arguments: readonly string[];
	/** The table of `FROM table` of a constraint trigger. */
	readonly referencedTable: QualifiedName | null;
	/** The deferral of a constraint trigger. A plain trigger is `notDeferrable`. */
	readonly deferral: ConstraintDeferral;
}

/** `variable IN ('value', ...)` in the `WHEN` of an event trigger. */
export interface EventTriggerCondition extends NodeBase {
	readonly kind: 'eventTriggerCondition';
	readonly variable: string;
	readonly values: readonly string[];
}

/** `CREATE EVENT TRIGGER name ON event [WHEN conditions] EXECUTE FUNCTION | PROCEDURE f()`. */
export interface CreateEventTrigger extends NodeBase {
	readonly kind: 'createEventTrigger';
	readonly name: string;
	readonly event: string;
	readonly conditions: readonly EventTriggerCondition[];
	readonly function: QualifiedName;
}

/** `ALTER EVENT TRIGGER name ENABLE [REPLICA | ALWAYS] | DISABLE`. `ENABLE` alone is `origin`. */
export interface AlterEventTrigger extends NodeBase {
	readonly kind: 'alterEventTrigger';
	readonly name: string;
	readonly firing: 'origin' | 'replica' | 'always' | 'disabled';
}

/** A statement that a rule runs: SELECT, INSERT, UPDATE, DELETE or NOTIFY. */
export type RuleAction = SelectStatement | Insert | Update | Delete | Notify;

/** `CREATE [OR REPLACE] RULE name AS ON event TO table [WHERE condition] DO [ALSO | INSTEAD] actions`. */
export interface CreateRule extends NodeBase {
	readonly kind: 'createRule';
	readonly hasOrReplace: boolean;
	readonly name: string;
	readonly event: 'select' | 'insert' | 'update' | 'delete';
	readonly table: QualifiedName;
	readonly where: Expression | null;
	/** False for `ALSO` and for no keyword. */
	readonly isInstead: boolean;
	/** The statements. `NOTHING` and `()` give an empty list, and empty statements are not in the list. */
	readonly actions: readonly RuleAction[];
}

/** The statements of functions, procedures, aggregates, operators, types, domains, casts, triggers, rules and similar objects. */
export type RoutineStatement =
	| CreateFunction
	| AlterFunction
	| DropFunction
	| DropAggregate
	| DropOperator
	| DropOperatorClass
	| DropCast
	| DropTransform
	| CreateAggregate
	| CreateOperator
	| CreateShellType
	| CreateBaseType
	| CreateCompositeType
	| CreateEnumType
	| CreateRangeType
	| CreateTextSearchParser
	| CreateTextSearchDictionary
	| CreateTextSearchTemplate
	| CreateTextSearchConfiguration
	| CreateCollation
	| AlterCollationRefreshVersion
	| CreateDomain
	| AlterDomain
	| AlterCompositeType
	| AlterTypeOptions
	| AlterEnumAddValue
	| AlterEnumRenameValue
	| AlterOperator
	| CreateCast
	| CreateTransform
	| CreateOperatorClass
	| CreateOperatorFamily
	| AlterOperatorFamilyAdd
	| AlterOperatorFamilyDrop
	| AlterTextSearchDictionary
	| AlterTextSearchConfiguration
	| CreateConversion
	| CreateAccessMethod
	| CreateLanguage
	| CreateExtension
	| AlterExtensionUpdate
	| AlterExtensionMembers
	| CreateTrigger
	| CreateEventTrigger
	| AlterEventTrigger
	| CreateRule;
