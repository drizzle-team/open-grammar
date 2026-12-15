// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { choice, list, nothing, optional, rule, sequence } from '../../generator/rules.ts';
import { a_expr } from './expressions.ts';
import { ColId, ColLabel, Iconst, Sconst, func_name, name, qualified_name, role_list } from './names.ts';
import { handler_name } from './statements-create-objects.ts';
import { columnList } from './statements-create-table.ts';
import { opt_as } from './statements-define.ts';
import { any_name } from './statements-drop.ts';
import { opt_or_replace } from './statements-functions.ts';
import {
	ACCESS, AFTER, ALL, ALTER, ALWAYS, AND, AS, ASSERTION, BEFORE, CHECK, CONSTRAINT, CREATE, DECIMAL_LITERAL, DEFERRABLE,
	DEFERRED, DELETE, DISABLE, EACH, ENABLE, ENFORCED, EVENT, EXECUTE, FOR, FROM, FUNCTION, HANDLER, IDENTIFIER, IMMEDIATE,
	IN, INDEX, INHERIT, INITIALLY, INSERT, INSTEAD, METHOD, NEW, NO, NOT, OF, OLD, ON, OR, POLICY, PROCEDURE, REFERENCING,
	REPLICA, ROW, SELECT, STATEMENT, STRING_LITERAL, TABLE, TO, TRIGGER, TRUNCATE, TYPE, UPDATE, USING, VALID, WHEN, WITH,
} from './tokens.ts';

// gram.y line 5982
export const CreatePolicyStmt = rule(() => sequence(CREATE, POLICY, name, ON, qualified_name, RowSecurityDefaultPermissive, RowSecurityDefaultForCmd, RowSecurityDefaultToRole, RowSecurityOptionalExpr, RowSecurityOptionalWithCheck));

// gram.y line 6000
export const AlterPolicyStmt = rule(() => sequence(ALTER, POLICY, name, ON, qualified_name, RowSecurityOptionalToRole, RowSecurityOptionalExpr, RowSecurityOptionalWithCheck));

// gram.y line 6015
export const RowSecurityOptionalExpr = rule(() => optional(sequence(USING, '(', a_expr, ')')));

// gram.y line 6020
export const RowSecurityOptionalWithCheck = rule(() => optional(sequence(WITH, CHECK, '(', a_expr, ')')));

// gram.y line 6025
export const RowSecurityDefaultToRole = rule(() => optional(sequence(TO, role_list)));

// gram.y line 6030
export const RowSecurityOptionalToRole = rule(() => optional(sequence(TO, role_list)));

// gram.y line 6035
export const RowSecurityDefaultPermissive = rule(() => optional(sequence(AS, IDENTIFIER)));

// gram.y line 6053
export const RowSecurityDefaultForCmd = rule(() => optional(sequence(FOR, row_security_cmd)));

// gram.y line 6058
export const row_security_cmd = rule(() => choice(ALL, SELECT, INSERT, UPDATE, DELETE));

// gram.y line 6073
export const CreateAmStmt = rule(() => sequence(CREATE, ACCESS, METHOD, name, TYPE, am_type, HANDLER, handler_name));

// gram.y line 6084
export const am_type = rule(() => choice(INDEX, TABLE));

// gram.y line 6096
export const CreateTrigStmt = rule(() => choice(
	sequence(CREATE, opt_or_replace, TRIGGER, name, TriggerActionTime, TriggerEvents, ON, qualified_name, TriggerReferencing, TriggerForSpec, TriggerWhen, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', TriggerFuncArgs, ')'),
	sequence(CREATE, opt_or_replace, CONSTRAINT, TRIGGER, name, AFTER, TriggerEvents, ON, qualified_name, OptConstrFromTable, ConstraintAttributeSpec, FOR, EACH, ROW, TriggerWhen, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', TriggerFuncArgs, ')'),
));

// gram.y line 6172
export const TriggerActionTime = rule(() => choice(BEFORE, AFTER, sequence(INSTEAD, OF)));

// gram.y line 6178
export const TriggerEvents = rule(() => list(TriggerOneEvent, { separator: OR }));

// gram.y line 6202
export const TriggerOneEvent = rule(() => choice(INSERT, DELETE, UPDATE, sequence(UPDATE, OF, columnList), TRUNCATE));

// gram.y line 6215
export const TriggerReferencing = rule(() => optional(sequence(REFERENCING, TriggerTransitions)));

// gram.y line 6220
export const TriggerTransitions = rule(() => list(TriggerTransition));

// gram.y line 6225
export const TriggerTransition = rule(() => sequence(TransitionOldOrNew, TransitionRowOrTable, opt_as, TransitionRelName));

// gram.y line 6237
export const TransitionOldOrNew = rule(() => choice(NEW, OLD));

// gram.y line 6242
export const TransitionRowOrTable = rule(() => choice(TABLE, ROW));

// gram.y line 6255
export const TransitionRelName = rule(() => ColId);

// gram.y line 6259
export const TriggerForSpec = rule(() => optional(sequence(FOR, TriggerForOptEach, TriggerForType)));

// gram.y line 6274
export const TriggerForOptEach = rule(() => optional(EACH));

// gram.y line 6279
export const TriggerForType = rule(() => choice(ROW, STATEMENT));

// gram.y line 6284
export const TriggerWhen = rule(() => optional(sequence(WHEN, '(', a_expr, ')')));

// gram.y line 6289
export const FUNCTION_or_PROCEDURE = rule(() => choice(FUNCTION, PROCEDURE));

// gram.y line 6294
export const TriggerFuncArgs = rule(() => optional(choice(
	TriggerFuncArg,
	sequence(TriggerFuncArgs, ',', TriggerFuncArg),
)));

// gram.y line 6300
export const TriggerFuncArg = rule(() => choice(Iconst, DECIMAL_LITERAL, Sconst, ColLabel));

// gram.y line 6310
export const OptConstrFromTable = rule(() => optional(sequence(FROM, qualified_name)));

// gram.y line 6315
export const ConstraintAttributeSpec = rule(() => choice(
	nothing,
	sequence(ConstraintAttributeSpec, ConstraintAttributeElem),
));

// gram.y line 6345
export const ConstraintAttributeElem = rule(() => choice(
	sequence(NOT, DEFERRABLE),
	DEFERRABLE,
	sequence(INITIALLY, IMMEDIATE),
	sequence(INITIALLY, DEFERRED),
	sequence(NOT, VALID),
	sequence(NO, INHERIT),
	sequence(NOT, ENFORCED),
	ENFORCED,
));

// gram.y line 6365
export const CreateEventTrigStmt = rule(() => choice(
	sequence(CREATE, EVENT, TRIGGER, name, ON, ColLabel, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', ')'),
	sequence(CREATE, EVENT, TRIGGER, name, ON, ColLabel, WHEN, event_trigger_when_list, EXECUTE, FUNCTION_or_PROCEDURE, func_name, '(', ')'),
));

// gram.y line 6391
export const event_trigger_when_list = rule(() => list(event_trigger_when_item, { separator: AND }));

// gram.y line 6398
export const event_trigger_when_item = rule(() => sequence(ColId, IN, '(', event_trigger_value_list, ')'));

// gram.y line 6403
export const event_trigger_value_list = rule(() => list(STRING_LITERAL, { separator: ',' }));

// gram.y line 6410
export const AlterEventTrigStmt = rule(() => sequence(ALTER, EVENT, TRIGGER, name, enable_trigger));

// gram.y line 6421
export const enable_trigger = rule(() => choice(ENABLE, sequence(ENABLE, REPLICA), sequence(ENABLE, ALWAYS), DISABLE));

// gram.y line 6435
export const CreateAssertionStmt = rule(() => sequence(CREATE, ASSERTION, any_name, CHECK, '(', a_expr, ')', ConstraintAttributeSpec));
