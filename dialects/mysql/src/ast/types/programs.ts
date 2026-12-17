import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { SharedCreateTrigger } from '../../../../../shared/ast/tables.ts';
import type { BitValueLiteral, Expression, HexadecimalLiteral, IntervalUnit, LocalVariable, StringLiteral, TypeName, UserVariable } from './expressions.ts';
import type { SelectStatement } from './queries.ts';
import type { AccountName } from './security.ts';
import type { Statement } from './statement.ts';

/** A parameter of a procedure or a function. The mode is null when not written, which is IN. */
export interface RoutineParameter extends NodeBase {
	readonly kind: 'routineParameter';
	readonly mode: 'in' | 'out' | 'inOut' | null;
	readonly name: string;
	readonly type: TypeName;
	/** The COLLATE of the type, or null. */
	readonly collation: string | null;
}

/** `COMMENT 'text'` of a routine. */
export interface RoutineComment extends NodeBase {
	readonly kind: 'routineComment';
	readonly comment: StringLiteral;
}

/** `LANGUAGE {SQL | name}`, such as JAVASCRIPT. The name keeps the spelling of the source. */
export interface RoutineLanguage extends NodeBase {
	readonly kind: 'routineLanguage';
	readonly language: string;
}

/** `DETERMINISTIC` and `NOT DETERMINISTIC`. */
export interface RoutineDeterminism extends NodeBase {
	readonly kind: 'routineDeterminism';
	readonly isDeterministic: boolean;
}

/** `CONTAINS SQL`, `NO SQL`, `READS SQL DATA` and `MODIFIES SQL DATA`. */
export interface RoutineDataAccess extends NodeBase {
	readonly kind: 'routineDataAccess';
	readonly access: 'containsSql' | 'noSql' | 'readsSqlData' | 'modifiesSqlData';
}

/** `SQL SECURITY {DEFINER | INVOKER}`. */
export interface RoutineSecurity extends NodeBase {
	readonly kind: 'routineSecurity';
	readonly security: 'definer' | 'invoker';
}

/** A library of a JavaScript routine with its alias. AS adds nothing. */
export interface LibraryReference extends NodeBase {
	readonly kind: 'libraryReference';
	readonly name: QualifiedName;
	readonly alias: string | null;
}

/** `USING (libraries)` of a JavaScript routine of 9.x. */
export interface RoutineLibraries extends NodeBase {
	readonly kind: 'routineLibraries';
	readonly libraries: readonly LibraryReference[];
}

/** A characteristic of a routine, in the written order. The list keeps a repeat, and the last one decides. */
export type RoutineCharacteristic = RoutineComment | RoutineLanguage | RoutineDeterminism | RoutineDataAccess | RoutineSecurity | RoutineLibraries;

/**
 * The text of a program in another language after AS, such as the JavaScript of `AS $$ ... $$`, or the bytes of a library of
 * WebAssembly. `$$ ... $$` is a string.
 */
export type ProgramText = StringLiteral | HexadecimalLiteral | BitValueLiteral;

/** `CREATE [DEFINER = account] PROCEDURE [IF NOT EXISTS] name (parameters) [characteristics] body`. */
export interface CreateProcedure extends NodeBase {
	readonly kind: 'createProcedure';
	readonly definer: AccountName | null;
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly parameters: readonly RoutineParameter[];
	readonly characteristics: readonly RoutineCharacteristic[];
	readonly body: ProgramStatement | ProgramText;
}

/** `CREATE [DEFINER = account] FUNCTION [IF NOT EXISTS] name (parameters) RETURNS type [characteristics] body`. */
export interface CreateFunction extends NodeBase {
	readonly kind: 'createStoredFunction';
	readonly definer: AccountName | null;
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly parameters: readonly RoutineParameter[];
	readonly returnType: TypeName;
	/** The COLLATE of the return type, or null. */
	readonly returnCollation: string | null;
	readonly characteristics: readonly RoutineCharacteristic[];
	readonly body: ProgramStatement | ProgramText;
}

/** `CREATE [AGGREGATE] FUNCTION [IF NOT EXISTS] name RETURNS {STRING | INTEGER | REAL | DECIMAL} SONAME 'library'`. */
export interface CreateLoadableFunction extends NodeBase {
	readonly kind: 'createLoadableFunction';
	readonly isAggregate: boolean;
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly returnType: 'string' | 'integer' | 'real' | 'decimal';
	readonly library: StringLiteral;
}

/** `{FOLLOWS | PRECEDES} trigger` of CREATE TRIGGER. */
export interface TriggerOrder extends NodeBase {
	readonly kind: 'triggerOrder';
	readonly order: 'follows' | 'precedes';
	readonly trigger: string;
}

/** `CREATE [DEFINER = account] TRIGGER [IF NOT EXISTS] name timing event ON table FOR EACH ROW [order] body`. */
export interface CreateTrigger extends SharedCreateTrigger {
	readonly definer: AccountName | null;
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly timing: 'before' | 'after';
	readonly event: 'insert' | 'update' | 'delete';
	readonly order: TriggerOrder | null;
	readonly body: ProgramStatement;
}

/** `AT time` of an event. */
export interface EventAt extends NodeBase {
	readonly kind: 'eventAt';
	readonly time: Expression;
}

/** `EVERY n unit [STARTS time] [ENDS time]` of an event. */
export interface EventEvery extends NodeBase {
	readonly kind: 'eventEvery';
	readonly interval: Expression;
	readonly unit: IntervalUnit;
	readonly starts: Expression | null;
	readonly ends: Expression | null;
}

export type EventSchedule = EventAt | EventEvery;

/** The state of an event. DISABLE ON SLAVE is DISABLE ON REPLICA. */
export type EventStatus = 'enable' | 'disable' | 'disableOnReplica';

/**
 * `CREATE [DEFINER = account] EVENT [IF NOT EXISTS] name ON SCHEDULE schedule [ON COMPLETION [NOT] PRESERVE] [status]
 * [COMMENT 'text'] DO body`. NOT PRESERVE and ENABLE are the defaults, as the manual page "CREATE EVENT Statement" says.
 */
export interface CreateEvent extends NodeBase {
	readonly kind: 'createEvent';
	readonly definer: AccountName | null;
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	readonly schedule: EventSchedule;
	/** True for ON COMPLETION PRESERVE. */
	readonly isPreserved: boolean;
	readonly status: EventStatus;
	readonly comment: StringLiteral | null;
	readonly body: ProgramStatement;
}

/**
 * `ALTER [DEFINER = account] EVENT name [ON SCHEDULE ...] [ON COMPLETION ...] [RENAME TO name] [status] [COMMENT ...] [DO body]`.
 * A null field is a part that the statement does not change.
 */
export interface AlterEvent extends NodeBase {
	readonly kind: 'alterEvent';
	readonly definer: AccountName | null;
	readonly name: QualifiedName;
	readonly schedule: EventSchedule | null;
	readonly isPreserved: boolean | null;
	readonly newName: QualifiedName | null;
	readonly status: EventStatus | null;
	readonly comment: StringLiteral | null;
	readonly body: ProgramStatement | null;
}

/** `CREATE LIBRARY [IF NOT EXISTS] name {LANGUAGE name | COMMENT 'text'} ... AS text` of 9.x. */
export interface CreateLibrary extends NodeBase {
	readonly kind: 'createLibrary';
	readonly hasIfNotExists: boolean;
	readonly name: QualifiedName;
	/** LANGUAGE and COMMENT in the written order. */
	readonly options: readonly (RoutineLanguage | RoutineComment)[];
	readonly body: ProgramText;
}

/** `ALTER LIBRARY name COMMENT 'text'`. */
export interface AlterLibrary extends NodeBase {
	readonly kind: 'alterLibrary';
	readonly name: QualifiedName;
	readonly comment: StringLiteral;
}

/** `ALTER {PROCEDURE | FUNCTION} name [characteristics]`. */
export interface AlterRoutine extends NodeBase {
	readonly kind: 'alterRoutine';
	readonly routineType: 'procedure' | 'function';
	readonly name: QualifiedName;
	readonly characteristics: readonly RoutineCharacteristic[];
}

/** An error number of a condition, such as `1051`. */
export interface ErrorCondition extends NodeBase {
	readonly kind: 'errorCondition';
	readonly code: number;
}

/** `SQLSTATE [VALUE] 'value'`. VALUE adds nothing. */
export interface SqlStateCondition extends NodeBase {
	readonly kind: 'sqlStateCondition';
	readonly sqlState: string;
}

/** The name of a condition of DECLARE ... CONDITION. */
export interface NamedCondition extends NodeBase {
	readonly kind: 'namedCondition';
	readonly name: string;
}

/** `SQLWARNING`, `NOT FOUND` and `SQLEXCEPTION` of a handler. */
export interface ConditionClass extends NodeBase {
	readonly kind: 'conditionClass';
	readonly conditionClass: 'sqlWarning' | 'notFound' | 'sqlException';
}

export type HandlerCondition = ErrorCondition | SqlStateCondition | NamedCondition | ConditionClass;

/** `DECLARE names type [DEFAULT value]`. */
export interface DeclareVariables extends NodeBase {
	readonly kind: 'declareVariables';
	readonly names: readonly string[];
	readonly type: TypeName;
	readonly collation: string | null;
	readonly default: Expression | null;
}

/** `DECLARE name CONDITION FOR {error number | SQLSTATE 'value'}`. */
export interface DeclareCondition extends NodeBase {
	readonly kind: 'declareCondition';
	readonly name: string;
	readonly condition: ErrorCondition | SqlStateCondition;
}

/** `DECLARE name CURSOR FOR query`. */
export interface DeclareCursor extends NodeBase {
	readonly kind: 'declareCursor';
	readonly name: string;
	readonly query: SelectStatement;
}

/** `DECLARE {CONTINUE | EXIT} HANDLER FOR conditions statement`. */
export interface DeclareHandler extends NodeBase {
	readonly kind: 'declareHandler';
	readonly action: 'continue' | 'exit';
	readonly conditions: readonly HandlerCondition[];
	readonly statement: ProgramStatement;
}

export type Declaration = DeclareVariables | DeclareCondition | DeclareCursor | DeclareHandler;

/** `[label:] BEGIN [declarations] [statements] END [label]`. The label after END repeats the label before BEGIN. */
export interface Block extends NodeBase {
	readonly kind: 'block';
	readonly label: string | null;
	readonly declarations: readonly Declaration[];
	readonly statements: readonly ProgramStatement[];
}

/** `condition THEN statements` of IF and of CASE. */
export interface ConditionalBranch extends NodeBase {
	readonly kind: 'conditionalBranch';
	readonly condition: Expression;
	readonly statements: readonly ProgramStatement[];
}

/** `IF condition THEN statements [ELSEIF ...] [ELSE statements] END IF`. */
export interface IfStatement extends NodeBase {
	readonly kind: 'ifStatement';
	/** The IF branch and the ELSEIF branches, in the written order. */
	readonly branches: readonly ConditionalBranch[];
	/** The statements of ELSE, or an empty list. */
	readonly otherwise: readonly ProgramStatement[];
}

/** `CASE [value] WHEN ... THEN statements ... [ELSE statements] END CASE`. A WHEN is a value to compare, or a condition without a value. */
export interface CaseStatement extends NodeBase {
	readonly kind: 'caseStatement';
	readonly value: Expression | null;
	readonly branches: readonly ConditionalBranch[];
	readonly otherwise: readonly ProgramStatement[];
}

/** `[label:] LOOP statements END LOOP [label]`. */
export interface LoopStatement extends NodeBase {
	readonly kind: 'loopStatement';
	readonly label: string | null;
	readonly statements: readonly ProgramStatement[];
}

/** `[label:] WHILE condition DO statements END WHILE [label]`. */
export interface WhileStatement extends NodeBase {
	readonly kind: 'whileStatement';
	readonly label: string | null;
	readonly condition: Expression;
	readonly statements: readonly ProgramStatement[];
}

/** `[label:] REPEAT statements UNTIL condition END REPEAT [label]`. */
export interface RepeatStatement extends NodeBase {
	readonly kind: 'repeatStatement';
	readonly label: string | null;
	readonly statements: readonly ProgramStatement[];
	readonly condition: Expression;
}

/** `LEAVE label` and `ITERATE label`. */
export interface LabelJump extends NodeBase {
	readonly kind: 'labelJump';
	readonly jump: 'leave' | 'iterate';
	readonly label: string;
}

/** `RETURN value`. */
export interface Return extends NodeBase {
	readonly kind: 'return';
	readonly value: Expression;
}

/** `OPEN cursor` and `CLOSE cursor`. */
export interface CursorStatement extends NodeBase {
	readonly kind: 'cursorStatement';
	readonly action: 'open' | 'close';
	readonly cursor: string;
}

/** `FETCH [[NEXT] FROM] cursor INTO variables`. NEXT and FROM add nothing. */
export interface FetchCursor extends NodeBase {
	readonly kind: 'fetchCursor';
	readonly cursor: string;
	readonly variables: readonly LocalVariable[];
}

/** A statement of a program body. */
export type ProgramStatement =
	| Statement
	| Block
	| IfStatement
	| CaseStatement
	| LoopStatement
	| WhileStatement
	| RepeatStatement
	| LabelJump
	| Return
	| CursorStatement
	| FetchCursor;

/** A condition item of SIGNAL and RESIGNAL, such as `MESSAGE_TEXT = 'text'`. The name is in camelCase, such as `messageText`. */
export interface SignalItem extends NodeBase {
	readonly kind: 'signalItem';
	readonly name: string;
	readonly value: Expression;
}

/** `SIGNAL condition [SET items]`. */
export interface Signal extends NodeBase {
	readonly kind: 'signal';
	readonly condition: SqlStateCondition | NamedCondition;
	readonly items: readonly SignalItem[];
}

/** `RESIGNAL [condition] [SET items]`. */
export interface Resignal extends NodeBase {
	readonly kind: 'resignal';
	readonly condition: SqlStateCondition | NamedCondition | null;
	readonly items: readonly SignalItem[];
}

/**
 * `target = item` of GET DIAGNOSTICS. The item is in camelCase, such as `number`, `rowCount`, `messageText` and
 * `returnedSqlstate`.
 */
export interface DiagnosticsItem extends NodeBase {
	readonly kind: 'diagnosticsItem';
	readonly target: LocalVariable | UserVariable;
	readonly item: string;
}

/**
 * `GET [CURRENT | STACKED] DIAGNOSTICS items` and `GET ... DIAGNOSTICS CONDITION n items`. CURRENT is the default, so it
 * is `current` when not written.
 */
export interface GetDiagnostics extends NodeBase {
	readonly kind: 'getDiagnostics';
	readonly area: 'current' | 'stacked';
	/** The number of the condition, or null for the items of the statement. */
	readonly condition: Expression | null;
	readonly items: readonly DiagnosticsItem[];
}

export type ProgramDefinitionStatement =
	| CreateProcedure
	| CreateFunction
	| CreateLoadableFunction
	| CreateTrigger
	| CreateEvent
	| AlterEvent
	| CreateLibrary
	| AlterLibrary
	| AlterRoutine
	| Signal
	| Resignal
	| GetDiagnostics;
