import type { KindsOf, NodeOf, eventStatus } from '../schema.ts';
import type { MysqlNodes } from './nodes.ts';

/** A parameter of a procedure or a function. The mode is null when not written, which is IN. */
export interface RoutineParameter extends NodeOf<'routineParameter'> {}

/** A library of a JavaScript routine with its alias. AS adds nothing. */
export interface LibraryReference extends NodeOf<'libraryReference'> {}

/**
 * The text of a program in another language after AS, such as the JavaScript of `AS $$ ... $$`, or the bytes of a library of
 * WebAssembly. `$$ ... $$` is a string.
 */
export type ProgramText = MysqlNodes[KindsOf<'programText'>];

/** `CREATE [DEFINER = account] PROCEDURE [IF NOT EXISTS] name (parameters) [characteristics] body`. */
export interface CreateProcedure extends NodeOf<'createProcedure'> {}

/** `CREATE [DEFINER = account] FUNCTION [IF NOT EXISTS] name (parameters) RETURNS type [characteristics] body`. */
export interface CreateFunction extends NodeOf<'createStoredFunction'> {}

/** `CREATE [AGGREGATE] FUNCTION [IF NOT EXISTS] name RETURNS {STRING | INTEGER | REAL | DECIMAL} SONAME 'library'`. */
export interface CreateLoadableFunction extends NodeOf<'createLoadableFunction'> {}

/** `{FOLLOWS | PRECEDES} trigger` of CREATE TRIGGER. */
export interface TriggerOrder extends NodeOf<'triggerOrder'> {}

/** `CREATE [DEFINER = account] TRIGGER [IF NOT EXISTS] name timing event ON table FOR EACH ROW [order] body`. */
export interface CreateTrigger extends NodeOf<'createTrigger'> {}

/** `AT time` of an event. */
export interface EventAt extends NodeOf<'eventAt'> {}

/** `EVERY n unit [STARTS time] [ENDS time]` of an event. */
export interface EventEvery extends NodeOf<'eventEvery'> {}

export type EventSchedule = MysqlNodes[KindsOf<'eventSchedule'>];

/** The state of an event. DISABLE ON SLAVE is DISABLE ON REPLICA. */
export type EventStatus = (typeof eventStatus)[number];

/**
 * `CREATE [DEFINER = account] EVENT [IF NOT EXISTS] name ON SCHEDULE schedule [ON COMPLETION [NOT] PRESERVE] [status]
 * [COMMENT 'text'] DO body`. NOT PRESERVE and ENABLE are the defaults, as the manual page "CREATE EVENT Statement" says.
 */
export interface CreateEvent extends NodeOf<'createEvent'> {}

/**
 * `ALTER [DEFINER = account] EVENT name [ON SCHEDULE ...] [ON COMPLETION ...] [RENAME TO name] [status] [COMMENT ...] [DO body]`.
 * A null field is a part that the statement does not change.
 */
export interface AlterEvent extends NodeOf<'alterEvent'> {}

/** `CREATE LIBRARY [IF NOT EXISTS] name {LANGUAGE name | COMMENT 'text'} ... AS text` of 9.x. */
export interface CreateLibrary extends NodeOf<'createLibrary'> {}

/** `ALTER LIBRARY name COMMENT 'text'`. */
export interface AlterLibrary extends NodeOf<'alterLibrary'> {}

/** `ALTER {PROCEDURE | FUNCTION} name [characteristics]`. */
export interface AlterRoutine extends NodeOf<'alterRoutine'> {}

/** An error number of a condition, such as `1051`. */
export interface ErrorCondition extends NodeOf<'errorCondition'> {}

/** `SQLSTATE [VALUE] 'value'`. VALUE adds nothing. */
export interface SqlStateCondition extends NodeOf<'sqlStateCondition'> {}

/** The name of a condition of DECLARE ... CONDITION. */
export interface NamedCondition extends NodeOf<'namedCondition'> {}

/** `SQLWARNING`, `NOT FOUND` and `SQLEXCEPTION` of a handler. */
export interface ConditionClass extends NodeOf<'conditionClass'> {}

export type HandlerCondition = MysqlNodes[KindsOf<'handlerCondition'>];

/** `DECLARE names type [DEFAULT value]`. */
export interface DeclareVariables extends NodeOf<'declareVariables'> {}

/** `DECLARE name CONDITION FOR {error number | SQLSTATE 'value'}`. */
export interface DeclareCondition extends NodeOf<'declareCondition'> {}

/** `DECLARE name CURSOR FOR query`. */
export interface DeclareCursor extends NodeOf<'declareCursor'> {}

/** `DECLARE {CONTINUE | EXIT} HANDLER FOR conditions statement`. */
export interface DeclareHandler extends NodeOf<'declareHandler'> {}

export type Declaration = MysqlNodes[KindsOf<'declaration'>];

/** `[label:] BEGIN [declarations] [statements] END [label]`. The label after END repeats the label before BEGIN. */
export interface Block extends NodeOf<'block'> {}

/** `condition THEN statements` of IF and of CASE. */
export interface ConditionalBranch extends NodeOf<'conditionalBranch'> {}

/** `IF condition THEN statements [ELSEIF ...] [ELSE statements] END IF`. */
export interface IfStatement extends NodeOf<'ifStatement'> {}

/** `CASE [value] WHEN ... THEN statements ... [ELSE statements] END CASE`. A WHEN is a value to compare, or a condition without a value. */
export interface CaseStatement extends NodeOf<'caseStatement'> {}

/** `[label:] LOOP statements END LOOP [label]`. */
export interface LoopStatement extends NodeOf<'loopStatement'> {}

/** `[label:] WHILE condition DO statements END WHILE [label]`. */
export interface WhileStatement extends NodeOf<'whileStatement'> {}

/** `[label:] REPEAT statements UNTIL condition END REPEAT [label]`. */
export interface RepeatStatement extends NodeOf<'repeatStatement'> {}

/** `LEAVE label` and `ITERATE label`. */
export interface LabelJump extends NodeOf<'labelJump'> {}

/** `RETURN value`. */
export interface Return extends NodeOf<'return'> {}

/** `OPEN cursor` and `CLOSE cursor`. */
export interface CursorStatement extends NodeOf<'cursorStatement'> {}

/** `FETCH [[NEXT] FROM] cursor INTO variables`. NEXT and FROM add nothing. */
export interface FetchCursor extends NodeOf<'fetchCursor'> {}

/** A statement of a program body. */
export type ProgramStatement = MysqlNodes[KindsOf<'programStatement'>];

/** A condition item of SIGNAL and RESIGNAL, such as `MESSAGE_TEXT = 'text'`. The name is in camelCase, such as `messageText`. */
export interface SignalItem extends NodeOf<'signalItem'> {}

/** `SIGNAL condition [SET items]`. */
export interface Signal extends NodeOf<'signal'> {}

/** `RESIGNAL [condition] [SET items]`. */
export interface Resignal extends NodeOf<'resignal'> {}

/**
 * `target = item` of GET DIAGNOSTICS. The item is in camelCase, such as `number`, `rowCount`, `messageText` and
 * `returnedSqlstate`.
 */
export interface DiagnosticsItem extends NodeOf<'diagnosticsItem'> {}

/**
 * `GET [CURRENT | STACKED] DIAGNOSTICS items` and `GET ... DIAGNOSTICS CONDITION n items`. CURRENT is the default, so it
 * is `current` when not written.
 */
export interface GetDiagnostics extends NodeOf<'getDiagnostics'> {}

export type ProgramDefinitionStatement = MysqlNodes[KindsOf<'programDefinitionStatement'>];
