import { repeatedClause, setOnce } from '../../../../../shared/ast/clauses.ts';
import {
	childOf,
	createNode,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, integerOf, wordOf } from '../cst.ts';
import type {
	AlterTable,
	AlterTableAction,
	AlterTableMoveAll,
	AlterTableObjectType,
	GenericOptionChange,
	IdentityGeneration,
	SequenceOptions,
	TriggerFiring,
} from '../types/tables.ts';
import {
	buildColumnDefinition,
	buildConstraintAttributes,
	buildIdentityGeneration,
	buildKeywordOrName,
	buildOptionalSequenceOptions,
	buildPartitionBound,
	buildTableConstraint,
	createSequenceOptionFields,
	readSequenceOption,
} from './columns.ts';
import { buildExpression, buildStringLiteral } from './expressions.ts';
import { buildQualifiedName } from './names.ts';
import { buildDropBehavior } from './object-types.ts';
import { buildNumericOnly, buildRelationOptions } from './options.ts';
import { buildRoleList, buildRoleSpecification } from './roles.ts';
import { buildSetStatisticsValue } from './statistics.ts';
import { buildRelationName } from './tables.ts';
import { buildTypeName } from './type-names.ts';

/** The fields of one action type, so that an object literal is checked against the action of its kind. */
type ActionFields = AlterTableAction extends infer Action
	? (Action extends AlterTableAction ? Omit<Action, 'start' | 'end' | 'cst'> : never)
	: never;

function createAction(
	cst: CstNodes['alter_table_cmd' | 'partition_cmd' | 'index_partition_cmd'],
	fields: ActionFields,
): AlterTableAction {
	return createNode<AlterTableAction>(cst, fields as Omit<AlterTableAction, 'start' | 'end' | 'cst'>);
}

function buildObjectType(node: CstNodes['AlterTableStmt']): AlterTableObjectType {
	if (hasToken(node, 'INDEX')) return 'index';
	if (hasToken(node, 'SEQUENCE')) return 'sequence';
	if (hasToken(node, 'MATERIALIZED')) return 'materializedView';
	if (hasToken(node, 'VIEW')) return 'view';
	return hasToken(node, 'FOREIGN') ? 'foreignTable' : 'table';
}

/** Builds an AlterTableStmt: ALTER TABLE, INDEX, SEQUENCE, VIEW, MATERIALIZED VIEW and FOREIGN TABLE with actions, and the ALL IN TABLESPACE forms. */
export function buildAlterTable(ctx: BuildContext, node: CstNodes['AlterTableStmt']): AlterTable | AlterTableMoveAll {
	const objectType = buildObjectType(node);
	if (hasToken(node, 'ALL')) {
		if (objectType !== 'table' && objectType !== 'index' && objectType !== 'materializedView') {
			throw unexpectedNode(node);
		}
		const [tablespace, newTablespace] = childrenOfKind(node, 'name').map((name) => wordOf(ctx.source, name));
		const roles = findChild(node, 'role_list');
		return createNode<AlterTableMoveAll>(node, {
			kind: 'alterTableMoveAll',
			objectType,
			tablespace,
			roles: roles === null ? [] : buildRoleList(ctx, roles),
			newTablespace,
			isNoWait: findFilledChild(node, 'opt_nowait') !== null,
		});
	}
	const relation = findChild(node, 'relation_expr');
	const { name, isOnly } = relation === null
		? { name: buildQualifiedName(ctx, childOf(node, 'qualified_name')), isOnly: false }
		: buildRelationName(ctx, relation);
	const commands = findChild(node, 'alter_table_cmds');
	return createNode<AlterTable>(node, {
		kind: 'alterTable',
		objectType,
		name,
		isOnly,
		hasIfExists: hasToken(node, 'IF_P'),
		actions: commands !== null
			? childrenOfKind(commands, 'alter_table_cmd').map((command) => buildAlterTableCommand(ctx, command))
			: [buildPartitionCommand(ctx, findChild(node, 'partition_cmd') ?? childOf(node, 'index_partition_cmd'))],
	});
}

function buildPartitionCommand(
	ctx: BuildContext,
	node: CstNodes['partition_cmd' | 'index_partition_cmd'],
): AlterTableAction {
	const partition = buildQualifiedName(ctx, childOf(node, 'qualified_name'));
	if (hasToken(node, 'ATTACH')) {
		const bound = findChild(node, 'PartitionBoundSpec');
		return createAction(node, {
			kind: 'attachPartition',
			partition,
			bound: bound === null ? null : buildPartitionBound(ctx, bound),
		});
	}
	if (!hasToken(node, 'DETACH')) throw unexpectedNode(node);
	const mode = hasToken(node, 'FINALIZE')
		? 'finalize'
		: findFilledChild(node, 'opt_concurrently') !== null
		? 'concurrently'
		: null;
	return createAction(node, { kind: 'detachPartition', partition, mode });
}

function firingOf(node: CstNodes['alter_table_cmd']): TriggerFiring {
	if (hasToken(node, 'DISABLE_P')) return 'disabled';
	if (hasToken(node, 'ALWAYS')) return 'always';
	return hasToken(node, 'REPLICA') ? 'replica' : 'enabled';
}

function buildAlterTableCommand(ctx: BuildContext, node: CstNodes['alter_table_cmd']): AlterTableAction {
	const { text: production, matched } = matchProduction(ctx, node);
	const nameNode = findChild(node, 'name');
	const name = nameNode === null ? '' : wordOf(ctx.source, nameNode);
	const columnNode = findChild(node, 'ColId');
	const column = columnNode === null ? '' : wordOf(ctx.source, columnNode);
	const hasIfExists = hasToken(node, 'IF_P');
	const behavior = (): 'cascade' | 'restrict' => buildDropBehavior(ctx, childOf(node, 'opt_drop_behavior'));
	switch (production) {
		case 'ADD_P columnDef':
		case 'ADD_P IF_P NOT EXISTS columnDef':
		case 'ADD_P COLUMN columnDef':
		case 'ADD_P COLUMN IF_P NOT EXISTS columnDef':
			return createAction(node, {
				kind: 'addColumn',
				hasIfNotExists: hasIfExists,
				column: buildColumnDefinition(ctx, childOf(matched, 'columnDef')),
			});
		case 'ALTER opt_column ColId alter_column_default': {
			const value = findChild(childOf(matched, 'alter_column_default'), 'a_expr');
			return createAction(node, {
				kind: 'alterColumnDefault',
				column,
				expression: value === null ? null : buildExpression(ctx, value),
			});
		}
		case 'ALTER opt_column ColId DROP NOT NULL_P':
		case 'ALTER opt_column ColId SET NOT NULL_P':
			return createAction(node, { kind: 'alterColumnNotNull', column, isNotNull: hasToken(matched, 'SET') });
		case 'ALTER opt_column ColId SET EXPRESSION AS ( a_expr )':
			return createAction(node, {
				kind: 'setExpression',
				column,
				expression: buildExpression(ctx, childOf(matched, 'a_expr')),
			});
		case 'ALTER opt_column ColId DROP EXPRESSION':
		case 'ALTER opt_column ColId DROP EXPRESSION IF_P EXISTS':
			return createAction(node, { kind: 'dropExpression', column, hasIfExists });
		case 'ALTER opt_column ColId SET STATISTICS set_statistics_value':
		case 'ALTER opt_column Iconst SET STATISTICS set_statistics_value': {
			const number = findChild(matched, 'Iconst');
			return createAction(node, {
				kind: 'setStatistics',
				column: columnNode === null ? null : column,
				columnNumber: number === null ? null : integerOf(ctx.source, number),
				target: buildSetStatisticsValue(ctx, childOf(matched, 'set_statistics_value')),
			});
		}
		case 'ALTER opt_column ColId SET reloptions':
		case 'ALTER opt_column ColId RESET reloptions':
			return createAction(node, {
				kind: 'alterColumnOptions',
				column,
				isReset: hasToken(matched, 'RESET'),
				options: buildRelationOptions(ctx, childOf(matched, 'reloptions')),
			});
		case 'ALTER opt_column ColId SET column_storage':
			return createAction(node, {
				kind: 'setStorage',
				column,
				storage: buildKeywordOrName(ctx, childOf(matched, 'column_storage')),
			});
		case 'ALTER opt_column ColId SET column_compression':
			return createAction(node, {
				kind: 'setCompression',
				column,
				compression: buildKeywordOrName(ctx, childOf(matched, 'column_compression')),
			});
		case 'ALTER opt_column ColId ADD_P GENERATED generated_when AS IDENTITY_P OptParenthesizedSeqOptList':
			return createAction(node, {
				kind: 'addIdentity',
				column,
				generation: buildIdentityGeneration(childOf(matched, 'generated_when')),
				options: buildOptionalSequenceOptions(ctx, childOf(matched, 'OptParenthesizedSeqOptList')),
			});
		case 'ALTER opt_column ColId alter_identity_column_option_list':
			return createAction(node, {
				kind: 'setIdentity',
				column,
				...buildIdentityOptions(ctx, childOf(matched, 'alter_identity_column_option_list')),
			});
		case 'ALTER opt_column ColId DROP IDENTITY_P':
		case 'ALTER opt_column ColId DROP IDENTITY_P IF_P EXISTS':
			return createAction(node, { kind: 'dropIdentity', column, hasIfExists });
		case 'DROP opt_column IF_P EXISTS ColId opt_drop_behavior':
		case 'DROP opt_column ColId opt_drop_behavior':
			return createAction(node, { kind: 'dropColumn', column, hasIfExists, behavior: behavior() });
		case 'ALTER opt_column ColId opt_set_data TYPE_P Typename opt_collate_clause alter_using': {
			const collation = findFilledChild(matched, 'opt_collate_clause');
			const using = findChild(childOf(matched, 'alter_using'), 'a_expr');
			return createAction(node, {
				kind: 'alterColumnType',
				column,
				type: buildTypeName(ctx, childOf(matched, 'Typename')),
				collation: collation === null ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
				using: using === null ? null : buildExpression(ctx, using),
			});
		}
		case 'ALTER opt_column ColId alter_generic_options':
			return createAction(node, {
				kind: 'alterColumnGenericOptions',
				column,
				options: buildGenericOptionChanges(ctx, childOf(matched, 'alter_generic_options')),
			});
		case 'ADD_P TableConstraint':
			return createAction(node, {
				kind: 'addConstraint',
				constraint: buildTableConstraint(ctx, childOf(matched, 'TableConstraint')),
			});
		case 'ALTER CONSTRAINT name ConstraintAttributeSpec': {
			const attributes = buildConstraintAttributes(childOf(matched, 'ConstraintAttributeSpec'));
			return createAction(node, {
				kind: 'alterConstraint',
				name,
				deferral: attributes.hasDeferral ? attributes.deferral : null,
				isEnforced: attributes.hasEnforcement ? attributes.isEnforced : null,
				isInheritable: attributes.hasInheritance ? attributes.isInheritable : null,
			});
		}
		case 'ALTER CONSTRAINT name INHERIT':
			return createAction(node, {
				kind: 'alterConstraint',
				name,
				deferral: null,
				isEnforced: null,
				isInheritable: true,
			});
		case 'VALIDATE CONSTRAINT name':
			return createAction(node, { kind: 'validateConstraint', name });
		case 'DROP CONSTRAINT IF_P EXISTS name opt_drop_behavior':
		case 'DROP CONSTRAINT name opt_drop_behavior':
			return createAction(node, { kind: 'dropConstraint', name, hasIfExists, behavior: behavior() });
		case 'SET WITHOUT OIDS':
			return createAction(node, { kind: 'setWithoutOids' });
		case 'CLUSTER ON name':
			return createAction(node, { kind: 'setCluster', index: name });
		case 'SET WITHOUT CLUSTER':
			return createAction(node, { kind: 'setCluster', index: null });
		case 'SET LOGGED':
			return createAction(node, { kind: 'setPersistence', persistence: 'logged' });
		case 'SET UNLOGGED':
			return createAction(node, { kind: 'setPersistence', persistence: 'unlogged' });
		case 'ENABLE_P TRIGGER name':
		case 'ENABLE_P ALWAYS TRIGGER name':
		case 'ENABLE_P REPLICA TRIGGER name':
		case 'DISABLE_P TRIGGER name':
			return createAction(node, { kind: 'setTriggerState', firing: firingOf(node), selection: 'named', trigger: name });
		case 'ENABLE_P TRIGGER ALL':
		case 'DISABLE_P TRIGGER ALL':
			return createAction(node, { kind: 'setTriggerState', firing: firingOf(node), selection: 'all', trigger: null });
		case 'ENABLE_P TRIGGER USER':
		case 'DISABLE_P TRIGGER USER':
			return createAction(node, { kind: 'setTriggerState', firing: firingOf(node), selection: 'user', trigger: null });
		case 'ENABLE_P RULE name':
		case 'ENABLE_P ALWAYS RULE name':
		case 'ENABLE_P REPLICA RULE name':
		case 'DISABLE_P RULE name':
			return createAction(node, { kind: 'setRuleState', firing: firingOf(node), rule: name });
		case 'INHERIT qualified_name':
		case 'NO INHERIT qualified_name':
			return createAction(node, {
				kind: 'alterInherit',
				isRemoved: hasToken(matched, 'NO'),
				parent: buildQualifiedName(ctx, childOf(matched, 'qualified_name')),
			});
		case 'OF any_name':
			return createAction(node, { kind: 'setOf', type: buildQualifiedName(ctx, childOf(matched, 'any_name')) });
		case 'NOT OF':
			return createAction(node, { kind: 'setOf', type: null });
		case 'OWNER TO RoleSpec':
			return createAction(node, { kind: 'setOwner', owner: buildRoleSpecification(ctx, childOf(matched, 'RoleSpec')) });
		case 'SET ACCESS METHOD set_access_method_name': {
			const method = findChild(childOf(matched, 'set_access_method_name'), 'ColId');
			return createAction(node, {
				kind: 'setAccessMethod',
				accessMethod: method === null ? null : wordOf(ctx.source, method),
			});
		}
		case 'SET TABLESPACE name':
			return createAction(node, { kind: 'setTablespace', tablespace: name });
		case 'SET reloptions':
		case 'RESET reloptions':
			return createAction(node, {
				kind: 'alterRelationOptions',
				isReset: hasToken(matched, 'RESET'),
				options: buildRelationOptions(ctx, childOf(matched, 'reloptions')),
			});
		case 'REPLICA IDENTITY_P replica_identity': {
			const identity = childOf(matched, 'replica_identity');
			const index = findChild(identity, 'name');
			const value = index !== null
				? 'index'
				: hasToken(identity, 'NOTHING')
				? 'nothing'
				: hasToken(identity, 'FULL')
				? 'full'
				: 'default';
			return createAction(node, {
				kind: 'setReplicaIdentity',
				identity: value,
				index: index === null ? null : wordOf(ctx.source, index),
			});
		}
		case 'ENABLE_P ROW LEVEL SECURITY':
			return createAction(node, { kind: 'setRowSecurity', setting: 'enable' });
		case 'DISABLE_P ROW LEVEL SECURITY':
			return createAction(node, { kind: 'setRowSecurity', setting: 'disable' });
		case 'FORCE ROW LEVEL SECURITY':
			return createAction(node, { kind: 'setRowSecurity', setting: 'force' });
		case 'NO FORCE ROW LEVEL SECURITY':
			return createAction(node, { kind: 'setRowSecurity', setting: 'noForce' });
		case 'alter_generic_options':
			return createAction(node, {
				kind: 'alterGenericOptions',
				options: buildGenericOptionChanges(ctx, childOf(matched, 'alter_generic_options')),
			});
	}
	throw unexpectedNode(node);
}

/** Builds an alter_identity_column_option_list. `SET option` is the option. */
function buildIdentityOptions(
	ctx: BuildContext,
	node: CstNodes['alter_identity_column_option_list'],
): { generation: IdentityGeneration | null; options: SequenceOptions } {
	let generation: IdentityGeneration | null = null;
	const fields = createSequenceOptionFields();
	for (const item of childrenOfKind(node, 'alter_identity_column_option')) {
		const { text, matched } = matchProduction(ctx, item);
		switch (text) {
			case 'RESTART':
				setOnce(fields, 'restart', 'start', 'RESTART');
				break;
			case 'RESTART opt_with NumericOnly':
				setOnce(fields, 'restart', buildNumericOnly(ctx, childOf(matched, 'NumericOnly')), 'RESTART');
				break;
			case 'SET SeqOptElem':
				readSequenceOption(ctx, childOf(matched, 'SeqOptElem'), fields);
				break;
			case 'SET GENERATED generated_when':
				if (generation !== null) throw repeatedClause('SET GENERATED');
				generation = buildIdentityGeneration(childOf(matched, 'generated_when'));
				break;
			default:
				throw unexpectedNode(item);
		}
	}
	return { generation, options: createNode<SequenceOptions>(node, { kind: 'sequenceOptions', ...fields }) };
}

/** Builds an alter_generic_options: `OPTIONS ([ADD | SET] name 'value' | DROP name, ...)`. */
export function buildGenericOptionChanges(
	ctx: BuildContext,
	node: CstNodes['alter_generic_options'],
): GenericOptionChange[] {
	return childrenOfKind(childOf(node, 'alter_generic_option_list'), 'alter_generic_option_elem').map((item) => {
		const element = findChild(item, 'generic_option_elem');
		const nameNode = element === null ? childOf(item, 'generic_option_name') : childOf(element, 'generic_option_name');
		const value = element === null ? null : childOf(childOf(element, 'generic_option_arg'), 'Sconst');
		return createNode<GenericOptionChange>(item, {
			kind: 'genericOptionChange',
			action: hasToken(item, 'DROP') ? 'drop' : hasToken(item, 'SET') ? 'set' : 'add',
			name: wordOf(ctx.source, nameNode),
			value: value === null ? null : buildStringLiteral(ctx, value),
		});
	});
}
