import type { CstNode } from '../../../../../shared/parser/types.ts';
import { childrenOfKind, nodeAt, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createNode, findChild, hasToken, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { NullLiteral, StringLiteral } from '../types/expressions.ts';
import type { QualifiedName } from '../types/node.ts';
import type {
	TransactionAccessMode,
	TransactionDeferrableMode,
	IsolationLevel,
	TransactionIsolationLevel,
	ResetAllSettings,
	ResetSetting,
	SetDefault,
	SetFromCurrent,
	SetTransaction,
	SetTransactionSnapshot,
	SettingChange,
	SettingReset,
	SettingValue,
	SetValue,
	TransactionMode,
} from '../types/utility.ts';
import { buildConstant, buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildNumericOnly } from './options.ts';

/** Builds a set_rest, set_rest_more or generic_set. */
export function buildSetRest(ctx: BuildContext, node: CstNode): SettingChange {
	switch (productionOf(ctx, node)) {
		case 'set_rest_more':
		case 'generic_set':
			return buildSetRest(ctx, nodeAt(node, 0));
		case 'TRANSACTION transaction_mode_list':
		case 'SESSION CHARACTERISTICS AS TRANSACTION transaction_mode_list':
			return createNode<SetTransaction>(node, {
				kind: 'setTransaction',
				isSessionDefault: hasToken(node, 'SESSION'),
				modes: buildTransactionModes(ctx, childOf(node, 'transaction_mode_list')),
			});
		case 'var_name FROM CURRENT_P':
			return createNode<SetFromCurrent>(node, { kind: 'setFromCurrent', name: buildQualifiedName(ctx, childOf(node, 'var_name')) });
		case 'TIME ZONE zone_value':
			return buildTimeZone(ctx, node, childOf(node, 'zone_value'));
		case 'SCHEMA Sconst':
			return setValue(node, ['search_path'], [buildStringLiteral(ctx, childOf(node, 'Sconst'))]);
		case 'NAMES opt_encoding': {
			const encoding = findChild(childOf(node, 'opt_encoding'), 'Sconst');
			return encoding === null ? setDefault(node, ['client_encoding']) : setValue(node, ['client_encoding'], [buildStringLiteral(ctx, encoding)]);
		}
		case 'ROLE NonReservedWord_or_Sconst':
			return setValue(node, ['role'], [buildBooleanOrString(ctx, childOf(node, 'NonReservedWord_or_Sconst'))]);
		case 'SESSION AUTHORIZATION NonReservedWord_or_Sconst':
			return setValue(node, ['session_authorization'], [buildBooleanOrString(ctx, childOf(node, 'NonReservedWord_or_Sconst'))]);
		case 'SESSION AUTHORIZATION DEFAULT':
			return setDefault(node, ['session_authorization']);
		case 'XML_P OPTION document_or_content': {
			const value = childOf(node, 'document_or_content');
			const text = hasToken(value, 'DOCUMENT_P') ? 'DOCUMENT' : 'CONTENT';
			return setValue(node, ['xmloption'], [createNode<StringLiteral>(value, { kind: 'stringLiteral', value: text })]);
		}
		case 'TRANSACTION SNAPSHOT Sconst':
			return createNode<SetTransactionSnapshot>(node, { kind: 'setTransactionSnapshot', snapshot: wordOf(ctx.source, childOf(node, 'Sconst')) });
	}
	if (node.kind === 'generic_set') return buildGenericSet(ctx, node);
	throw unexpectedNode(node);
}

/** Builds a generic_set: `name TO value`, `name = value`, also with `NULL` or `DEFAULT`. */
function buildGenericSet(ctx: BuildContext, node: CstNode): SettingChange {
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
export function buildSettingValue(ctx: BuildContext, node: CstNode): SettingValue {
	const child = nodeAt(node, 0);
	return child.kind === 'NumericOnly' ? buildNumericOnly(ctx, child) : buildBooleanOrString(ctx, child);
}

/**
 * Builds an opt_boolean_or_string or NonReservedWord_or_Sconst as a string literal.
 * `TRUE`, `FALSE`, `ON` and a word give their names in lower case.
 */
export function buildBooleanOrString(ctx: BuildContext, node: CstNode): StringLiteral {
	return createNode<StringLiteral>(node, { kind: 'stringLiteral', value: wordOf(ctx.source, node) });
}

/** `TIME ZONE value`. `DEFAULT` and `LOCAL` set the default. */
function buildTimeZone(ctx: BuildContext, node: CstNode, value: CstNode): SettingChange {
	const name = ['timezone'];
	switch (productionOf(ctx, value)) {
		case 'DEFAULT':
		case 'LOCAL':
			return setDefault(node, name);
		case 'Sconst':
		case 'IDENT':
			return setValue(node, name, [createNode<StringLiteral>(value, { kind: 'stringLiteral', value: wordOf(ctx.source, value) })]);
		case 'NumericOnly':
			return setValue(node, name, [buildNumericOnly(ctx, childOf(value, 'NumericOnly'))]);
		case 'ConstInterval Sconst opt_interval':
		case 'ConstInterval ( Iconst ) Sconst':
			// These productions are the same as the interval literals of AexprConst.
			return setValue(node, name, [buildConstant(ctx, value) as SettingValue]);
	}
	throw unexpectedNode(value);
}

function setValue(node: CstNode, name: QualifiedName, values: SettingValue[]): SetValue {
	return createNode<SetValue>(node, { kind: 'setValue', name, values });
}

function setDefault(node: CstNode, name: QualifiedName): SetDefault {
	return createNode<SetDefault>(node, { kind: 'setDefault', name });
}

/** Builds a reset_rest or generic_reset. */
export function buildResetRest(ctx: BuildContext, node: CstNode): SettingReset {
	switch (productionOf(ctx, node)) {
		case 'generic_reset':
			return buildResetRest(ctx, nodeAt(node, 0));
		case 'ALL':
			return createNode<ResetAllSettings>(node, { kind: 'resetAllSettings' });
		case 'var_name':
			return resetSetting(node, buildQualifiedName(ctx, childOf(node, 'var_name')));
		case 'TIME ZONE':
			return resetSetting(node, ['timezone']);
		case 'TRANSACTION ISOLATION LEVEL':
			return resetSetting(node, ['transaction_isolation']);
		case 'SESSION AUTHORIZATION':
			return resetSetting(node, ['session_authorization']);
	}
	throw unexpectedNode(node);
}

function resetSetting(node: CstNode, name: QualifiedName): ResetSetting {
	return createNode<ResetSetting>(node, { kind: 'resetSetting', name });
}

/** Builds a SetResetClause or FunctionSetResetClause: `SET ...` or `RESET ...`. */
export function buildSetResetClause(ctx: BuildContext, node: CstNode): SettingChange | SettingReset {
	const reset = findChild(node, 'VariableResetStmt');
	if (reset !== null) return buildResetRest(ctx, childOf(reset, 'reset_rest'));
	return buildSetRest(ctx, findChild(node, 'set_rest') ?? childOf(node, 'set_rest_more'));
}

const isolationLevels: Record<string, IsolationLevel> = {
	'READ UNCOMMITTED': 'readUncommitted',
	'READ COMMITTED': 'readCommitted',
	'REPEATABLE READ': 'repeatableRead',
	SERIALIZABLE: 'serializable',
};

/** Builds a transaction_mode_list or transaction_mode_list_or_empty. */
export function buildTransactionModes(ctx: BuildContext, node: CstNode): TransactionMode[] {
	const list = node.kind === 'transaction_mode_list' ? node : findChild(node, 'transaction_mode_list');
	if (list === null) return [];
	return childrenOfKind(list, 'transaction_mode_item').map((item): TransactionMode => {
		const production = productionOf(ctx, item);
		switch (production) {
			case 'ISOLATION LEVEL iso_level': {
				const level = isolationLevels[productionOf(ctx, childOf(item, 'iso_level'))];
				if (level === undefined) throw unexpectedNode(item);
				return createNode<TransactionIsolationLevel>(item, { kind: 'transactionIsolationLevel', level });
			}
			case 'READ ONLY':
			case 'READ WRITE':
				return createNode<TransactionAccessMode>(item, { kind: 'transactionAccessMode', isReadOnly: production === 'READ ONLY' });
			case 'DEFERRABLE':
			case 'NOT DEFERRABLE':
				return createNode<TransactionDeferrableMode>(item, { kind: 'transactionDeferrableMode', isDeferrable: production === 'DEFERRABLE' });
		}
		throw unexpectedNode(item);
	});
}
