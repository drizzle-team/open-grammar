import {
	childOf,
	createNode,
	findChild,
	hasToken,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { ProductionText } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, nodeAt, wordOf } from '../cst.ts';
import type { NullLiteral, StringLiteral } from '../types/expressions.ts';
import type { QualifiedName } from '../types/node.ts';
import type {
	IsolationLevel,
	ResetAllSettings,
	ResetSetting,
	SetDefault,
	SetFromCurrent,
	SettingChange,
	SettingReset,
	SettingValue,
	SetTransaction,
	SetTransactionSnapshot,
	SetValue,
} from '../types/utility.ts';
import { buildConstant, buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildNumericOnly } from './options.ts';

/** Builds a set_rest, set_rest_more or generic_set. */
export function buildSetRest(
	ctx: BuildContext,
	node: CstNodes['set_rest' | 'set_rest_more' | 'generic_set'],
): SettingChange {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'set_rest_more':
		case 'generic_set':
			return buildSetRest(ctx, nodeAt(matched, 0));
		case 'TRANSACTION transaction_mode_list':
		case 'SESSION CHARACTERISTICS AS TRANSACTION transaction_mode_list':
			return createNode<SetTransaction>(node, {
				kind: 'setTransaction',
				isSessionDefault: hasToken(matched, 'SESSION'),
				...buildTransactionModes(ctx, childOf(matched, 'transaction_mode_list')),
			});
		case 'var_name FROM CURRENT_P':
			return createNode<SetFromCurrent>(node, {
				kind: 'setFromCurrent',
				name: buildQualifiedName(ctx, childOf(matched, 'var_name')),
			});
		case 'TIME ZONE zone_value':
			return buildTimeZone(ctx, matched, childOf(matched, 'zone_value'));
		case 'SCHEMA Sconst':
			return setValue(matched, ['search_path'], [buildStringLiteral(ctx, childOf(matched, 'Sconst'))]);
		case 'NAMES opt_encoding': {
			const encoding = findChild(childOf(matched, 'opt_encoding'), 'Sconst');
			return encoding === null
				? setDefault(matched, ['client_encoding'])
				: setValue(matched, ['client_encoding'], [buildStringLiteral(ctx, encoding)]);
		}
		case 'ROLE NonReservedWord_or_Sconst':
			return setValue(matched, ['role'], [buildBooleanOrString(ctx, childOf(matched, 'NonReservedWord_or_Sconst'))]);
		case 'SESSION AUTHORIZATION NonReservedWord_or_Sconst':
			return setValue(matched, ['session_authorization'], [
				buildBooleanOrString(ctx, childOf(matched, 'NonReservedWord_or_Sconst')),
			]);
		case 'SESSION AUTHORIZATION DEFAULT':
			return setDefault(matched, ['session_authorization']);
		case 'XML_P OPTION document_or_content': {
			const value = childOf(matched, 'document_or_content');
			const text = hasToken(value, 'DOCUMENT_P') ? 'DOCUMENT' : 'CONTENT';
			return setValue(matched, ['xmloption'], [
				createNode<StringLiteral>(value, { kind: 'stringLiteral', value: text }),
			]);
		}
		case 'TRANSACTION SNAPSHOT Sconst':
			return createNode<SetTransactionSnapshot>(node, {
				kind: 'setTransactionSnapshot',
				snapshot: wordOf(ctx.source, childOf(matched, 'Sconst')),
			});
	}
	if (node.kind === 'generic_set') return buildGenericSet(ctx, node);
	throw unexpectedNode(node);
}

/** Builds a generic_set: `name TO value`, `name = value`, also with `NULL` or `DEFAULT`. */
function buildGenericSet(ctx: BuildContext, node: CstNodes['generic_set']): SettingChange {
	const name = buildQualifiedName(ctx, childOf(node, 'var_name'));
	if (hasToken(node, 'DEFAULT')) return setDefault(node, name);
	const list = findChild(node, 'var_list');
	if (list === null) {
		const token = node.children[2];
		if (token.type !== 'token' || token.kind !== 'NULL_P') throw unexpectedNode(node);
		return setValue(node, name, [createNode<NullLiteral>(token, { kind: 'nullLiteral' })]);
	}
	return setValue(node, name, childrenOfKind(list, 'var_value').map((item) => buildSettingValue(ctx, item)));
}

/** Builds a var_value: a word, string or boolean as a string literal, or a number. */
export function buildSettingValue(ctx: BuildContext, node: CstNodes['var_value']): SettingValue {
	const child = nodeAt(node, 0);
	return child.kind === 'NumericOnly' ? buildNumericOnly(ctx, child) : buildBooleanOrString(ctx, child);
}

/**
 * Builds an opt_boolean_or_string or NonReservedWord_or_Sconst as a string literal.
 * `TRUE`, `FALSE`, `ON` and a word give their names in lower case.
 */
export function buildBooleanOrString(
	ctx: BuildContext,
	node: CstNodes['opt_boolean_or_string' | 'NonReservedWord_or_Sconst'],
): StringLiteral {
	return createNode<StringLiteral>(node, { kind: 'stringLiteral', value: wordOf(ctx.source, node) });
}

/** `TIME ZONE value`. `DEFAULT` and `LOCAL` set the default. */
function buildTimeZone(
	ctx: BuildContext,
	node: CstNodes['set_rest_more'],
	value: CstNodes['zone_value'],
): SettingChange {
	const name = ['timezone'];
	const { text, matched } = matchProduction(ctx, value);
	switch (text) {
		case 'DEFAULT':
		case 'LOCAL':
			return setDefault(node, name);
		case 'Sconst':
		case 'IDENT':
			return setValue(node, name, [
				createNode<StringLiteral>(value, { kind: 'stringLiteral', value: wordOf(ctx.source, value) }),
			]);
		case 'NumericOnly':
			return setValue(node, name, [buildNumericOnly(ctx, childOf(matched, 'NumericOnly'))]);
		case 'ConstInterval Sconst opt_interval':
		case 'ConstInterval ( Iconst ) Sconst':
			// These productions are the same as the interval literals of AexprConst.
			return setValue(node, name, [buildConstant(ctx, value) as SettingValue]);
	}
	throw unexpectedNode(value);
}

function setValue(
	node: CstNodes['generic_set' | 'set_rest_more'],
	name: QualifiedName,
	values: SettingValue[],
): SetValue {
	return createNode<SetValue>(node, { kind: 'setValue', name, values });
}

function setDefault(node: CstNodes['generic_set' | 'set_rest_more'], name: QualifiedName): SetDefault {
	return createNode<SetDefault>(node, { kind: 'setDefault', name });
}

/** Builds a reset_rest or generic_reset. */
export function buildResetRest(ctx: BuildContext, node: CstNodes['reset_rest' | 'generic_reset']): SettingReset {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'generic_reset':
			return buildResetRest(ctx, nodeAt(matched, 0));
		case 'ALL':
			return createNode<ResetAllSettings>(node, { kind: 'resetAllSettings' });
		case 'var_name':
			return resetSetting(node, buildQualifiedName(ctx, childOf(matched, 'var_name')));
		case 'TIME ZONE':
			return resetSetting(node, ['timezone']);
		case 'TRANSACTION ISOLATION LEVEL':
			return resetSetting(node, ['transaction_isolation']);
		case 'SESSION AUTHORIZATION':
			return resetSetting(node, ['session_authorization']);
	}
	throw unexpectedNode(node);
}

function resetSetting(node: CstNodes['generic_reset' | 'reset_rest'], name: QualifiedName): ResetSetting {
	return createNode<ResetSetting>(node, { kind: 'resetSetting', name });
}

/** Builds a SetResetClause or FunctionSetResetClause: `SET ...` or `RESET ...`. */
export function buildSetResetClause(
	ctx: BuildContext,
	node: CstNodes['FunctionSetResetClause' | 'SetResetClause'],
): SettingChange | SettingReset {
	const reset = findChild(node, 'VariableResetStmt');
	if (reset !== null) return buildResetRest(ctx, childOf(reset, 'reset_rest'));
	return buildSetRest(ctx, findChild(node, 'set_rest') ?? childOf(node, 'set_rest_more'));
}

const isolationLevels: Partial<Record<ProductionText<CstNodes['iso_level']>, IsolationLevel>> = {
	'READ UNCOMMITTED': 'readUncommitted',
	'READ COMMITTED': 'readCommitted',
	'REPEATABLE READ': 'repeatableRead',
	SERIALIZABLE: 'serializable',
};

type TransactionModes = Pick<SetTransaction, 'isolationLevel' | 'isReadOnly' | 'isDeferrable'>;

/** Builds a transaction_mode_list or transaction_mode_list_or_empty. The last one of a repeated mode counts. */
export function buildTransactionModes(
	ctx: BuildContext,
	node: CstNodes['transaction_mode_list_or_empty' | 'transaction_mode_list'],
): TransactionModes {
	const list = node.kind === 'transaction_mode_list' ? node : findChild(node, 'transaction_mode_list');
	const modes: { -readonly [Name in keyof TransactionModes]: TransactionModes[Name] } = {
		isolationLevel: null,
		isReadOnly: null,
		isDeferrable: null,
	};
	for (const item of list === null ? [] : childrenOfKind(list, 'transaction_mode_item')) {
		const { text: production, matched } = matchProduction(ctx, item);
		switch (production) {
			case 'ISOLATION LEVEL iso_level': {
				const level = isolationLevels[productionOf(ctx, childOf(matched, 'iso_level'))];
				if (level === undefined) throw unexpectedNode(item);
				modes.isolationLevel = level;
				break;
			}
			case 'READ ONLY':
			case 'READ WRITE':
				modes.isReadOnly = production === 'READ ONLY';
				break;
			case 'DEFERRABLE':
			case 'NOT DEFERRABLE':
				modes.isDeferrable = production === 'DEFERRABLE';
				break;
			default:
				throw unexpectedNode(item);
		}
	}
	return modes;
}
