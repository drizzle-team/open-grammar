import { clausesOfKind } from '../../../../../shared/ast/clauses.ts';
import { isProduction, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	chainOf,
	createNodeOf,
	createNodeOfAt,
	findNode,
	findToken,
	hasPart,
	isNodePart,
	isTokenPart,
	itemsOf,
	nodeAfter,
	nodeOf,
	nodePartsOf,
	partsOf,
	tokenPartsOf,
} from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	AlterAction,
	AlterColumnType,
	AlterDatabase,
	AlterTable,
	ColumnDefinition,
	ColumnPosition,
	Engine,
	IndexDefinition,
	PartitionCommand,
	ProjectionDefinition,
	ProjectionQuery,
	ReferentialAction,
	StatisticsDefinition,
	Storage,
	TableElement,
	TableElements,
	TtlElement,
	ViewTarget,
} from '../types/tables.ts';
import type { AssumeConstraint, CheckConstraint } from '../types/tables.ts';
import { buildRefresh, buildSqlSecurity } from './definitions.ts';
import { buildInPartition, buildPartition } from './dml.ts';
import { buildExpression, buildExpressionElements, buildExpressionList, directionOf } from './expressions.ts';
import {
	clusterOf,
	columnNameOf,
	nameListOf,
	nameOf,
	nameOrParameterOf,
	qualifiedNameOf,
	stringOfToken,
	upperWordsOf,
} from './names.ts';
import { buildAssignments, buildSelectStatement, buildSettingList, buildTarget } from './queries.ts';
import { buildDataType } from './types.ts';

/** A column: the name, the type, which can be left out, and the attributes. COLLATE is the collation of the column. */
export function buildColumnDeclaration(ctx: BuildContext, node: CstNodes['column_declaration']): ColumnDefinition {
	const type = findNode(node, 'data_type');
	const attributes = findNode(node, 'column_attributes');
	return createNodeOf(node, {
		kind: 'columnDefinition',
		name: columnNameOf(ctx, nodeOf(node, 'column_name')),
		type: type === null ? null : buildDataType(ctx, type),
		...buildAttributes(ctx, attributes),
	});
}

function buildAttributes(
	ctx: BuildContext,
	node: CstNodes['column_attributes'] | null,
): Omit<AlterColumnType, 'kind' | 'start' | 'end' | 'cst' | 'column' | 'hasIfExists' | 'type'> {
	let collation: AlterColumnType['collation'] = null;
	let defaultClause: AlterColumnType['default'] = null;
	let notNull: AlterColumnType['notNull'] = null;
	let explicitNull: AlterColumnType['explicitNull'] = null;
	let primaryKey: AlterColumnType['primaryKey'] = null;
	let materialized: Expression | null = null;
	let alias: Expression | null = null;
	let ephemeral: AlterColumnType['ephemeral'] = null;
	let isAutoIncrement = false;
	let comment: string | null = null;
	let codecs: AlterColumnType['codecs'] | null = null;
	let statistics: AlterColumnType['statistics'] | null = null;
	let ttl: Expression | null = null;
	let settings: AlterColumnType['settings'] | null = null;
	for (const attribute of itemsOf(node, 'column_attribute')) {
		const { text, matched } = matchProduction(ctx, attribute);
		switch (text) {
			case 'NULL':
				explicitNull ??= createNodeOf(attribute, { kind: 'columnNull' });
				break;
			case 'NOT NULL':
				notNull ??= createNodeOf(attribute, { kind: 'columnNotNull' });
				break;
			case 'COLLATE name':
				collation ??= [nameOf(ctx, matched.children[1])];
				break;
			case 'DEFAULT expression':
				defaultClause ??= createNodeOf(attribute, {
					kind: 'columnDefault',
					expression: buildExpression(ctx, matched.children[1]),
				});
				break;
			case 'MATERIALIZED expression':
				materialized ??= buildExpression(ctx, matched.children[1]);
				break;
			case 'ALIAS expression':
				alias ??= buildExpression(ctx, matched.children[1]);
				break;
			case 'EPHEMERAL':
				ephemeral ??= createNodeOf(attribute, { kind: 'columnEphemeral', expression: null });
				break;
			case 'EPHEMERAL expression':
				ephemeral ??= createNodeOf(attribute, {
					kind: 'columnEphemeral',
					expression: buildExpression(ctx, matched.children[1]),
				});
				break;
			case 'AUTO_INCREMENT':
				isAutoIncrement = true;
				break;
			case 'COMMENT STRING':
				comment ??= stringOfToken(ctx, matched.children[1]);
				break;
			case 'CODEC ( element_list )':
				codecs ??= buildExpressionElements(ctx, matched.children[2]);
				break;
			case 'STATISTICS ( element_list )':
				statistics ??= buildExpressionElements(ctx, matched.children[2]);
				break;
			case 'TTL expression':
				ttl ??= buildExpression(ctx, matched.children[1]);
				break;
			case 'PRIMARY KEY':
				primaryKey ??= createNodeOf(attribute, { kind: 'columnPrimaryKey' });
				break;
			case 'SETTINGS_BRACKET ( setting_list )':
				settings ??= buildSettingList(ctx, matched.children[2]);
				break;
		}
	}
	return {
		collation,
		default: defaultClause,
		materialized,
		alias,
		ephemeral,
		notNull,
		explicitNull,
		primaryKey,
		isAutoIncrement,
		comment,
		codecs: codecs ?? [],
		statistics: statistics ?? [],
		ttl,
		settings: settings ?? [],
	};
}

/** The elements of the list in brackets of CREATE TABLE. */
export function buildTableElements(ctx: BuildContext, node: CstNodes['table_elements'] | null): TableElement[] {
	return itemsOf(node, 'table_element').map((element) => buildTableElement(ctx, element));
}

/** The elements of the list in brackets, one list for each kind of element. */
export function buildTableElementLists(ctx: BuildContext, node: CstNodes['table_elements'] | null): TableElements {
	const elements = buildTableElements(ctx, node);
	return {
		columns: clausesOfKind(elements, 'columnDefinition'),
		constraints: elements.filter((element) =>
			element.kind === 'checkConstraint' || element.kind === 'assumeConstraint'
			|| element.kind === 'primaryKeyDeclaration' || element.kind === 'foreignKeyDeclaration'
		),
		indexes: clausesOfKind(elements, 'indexDefinition'),
		projections: clausesOfKind(elements, 'projectionDefinition'),
		codecs: clausesOfKind(elements, 'codecDeclaration'),
	};
}

function buildTableElement(ctx: BuildContext, node: CstNodes['table_element']): TableElement {
	const parts = partsOf(node);
	const [first] = parts;
	if (isNodePart(first, 'column_declaration')) return buildColumnDeclaration(ctx, first);
	if (isTokenPart(first, 'INDEX')) return buildIndexDeclaration(ctx, nodeOf(node, 'index_declaration'), node);
	if (isTokenPart(first, 'CONSTRAINT')) {
		return buildConstraintDeclaration(ctx, nodeOf(node, 'constraint_declaration'), node);
	}
	if (isTokenPart(first, 'PROJECTION')) {
		return buildProjectionDeclaration(ctx, nodeOf(node, 'projection_declaration'), node);
	}
	if (isTokenPart(first, 'CODEC')) {
		const column = nodePartsOf(node, 'name').map((name) => nameOf(ctx, name));
		return createNodeOf(node, {
			kind: 'codecDeclaration',
			column,
			codecs: buildExpressionElements(ctx, findNode(node, 'element_list')),
		});
	}
	if (isTokenPart(first, 'PRIMARY')) {
		return createNodeOf(node, {
			kind: 'primaryKeyDeclaration',
			expression: buildExpression(ctx, nodeOf(node, 'expression')),
		});
	}
	if (isTokenPart(first, 'FOREIGN')) {
		const [columns, referenced] = nodePartsOf(node, 'expression');
		let onDelete: ReferentialAction = 'noAction';
		let onUpdate: ReferentialAction = 'noAction';
		for (const action of nodePartsOf(node, 'foreign_key_action')) {
			const words = tokenPartsOf(action).map((token) => token.kind);
			const value: ReferentialAction = words.includes('RESTRICT')
				? 'restrict'
				: words.includes('CASCADE')
				? 'cascade'
				: words.includes('NULL')
				? 'setNull'
				: words.includes('NO')
				? 'noAction'
				: 'setDefault';
			if (words[1] === 'DELETE') onDelete = value;
			else onUpdate = value;
		}
		return createNodeOf(node, {
			kind: 'foreignKeyDeclaration',
			columns: buildExpression(ctx, columns),
			table: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
			referencedColumns: buildExpression(ctx, referenced),
			onDelete,
			onUpdate,
		});
	}
	throw unexpectedNode(node);
}

export function buildIndexDeclaration(
	ctx: BuildContext,
	node: CstNodes['index_declaration'],
	range: CstNodes['table_element' | 'index_declaration'] = node,
): IndexDefinition {
	const type = findNode(node, 'data_type');
	const granularity = findToken(node, 'NUMBER');
	return createNodeOf(range, {
		kind: 'indexDefinition',
		name: nameOf(ctx, nodeOf(node, 'name')),
		expression: buildExpression(ctx, nodeOf(node, 'expression')),
		type: type === null ? null : buildDataType(ctx, type),
		granularity: granularity === null
			? null
			: Number(ctx.source.slice(granularity.start, granularity.end).replaceAll('_', '')),
	});
}

export function buildConstraintDeclaration(
	ctx: BuildContext,
	node: CstNodes['constraint_declaration'],
	range: CstNodes['table_element' | 'constraint_declaration'] = node,
): CheckConstraint | AssumeConstraint {
	const name = nameOf(ctx, nodeOf(node, 'name'));
	const expression = buildExpression(ctx, nodeOf(node, 'expression'));
	if (hasPart(node, 'ASSUME')) return createNodeOf(range, { kind: 'assumeConstraint', name, expression });
	return createNodeOf(range, { kind: 'checkConstraint', name, expression });
}

export function buildProjectionDeclaration(
	ctx: BuildContext,
	node: CstNodes['projection_declaration'],
	range: CstNodes['table_element' | 'projection_declaration'] = node,
): ProjectionDefinition {
	const query = findNode(node, 'projection_select');
	const type = findNode(node, 'data_type');
	return createNodeOf(range, {
		kind: 'projectionDefinition',
		name: nameOf(ctx, nodeOf(node, 'name')),
		query: query === null ? null : buildProjectionQuery(ctx, query),
		index: query === null ? buildExpressionList(ctx, findNode(node, 'expression_list')) : [],
		indexType: type === null ? null : buildDataType(ctx, type),
		settings: buildSettingList(ctx, findNode(node, 'setting_list')),
	});
}

/** The query of a projection: WITH, SELECT, WHERE, GROUP BY and ORDER BY. */
export function buildProjectionQuery(ctx: BuildContext, node: CstNodes['projection_select']): ProjectionQuery {
	const where = findNode(node, 'expression');
	const lists = nodePartsOf(node, 'expression_list');
	const groupBy = hasPart(node, 'GROUP') ? lists[0] : null;
	const orderBy = hasPart(node, 'ORDER') ? lists[lists.length - 1] : null;
	return createNodeOf(node, {
		kind: 'projectionQuery',
		with: nodePartsOf(node, 'element').map((element) => buildExpressionElements(ctx, element)[0]),
		targets: nodePartsOf(node, 'aliased_expression').map((item) => buildTarget(ctx, item)),
		where: where === null ? null : buildExpression(ctx, where),
		groupBy: groupBy === null ? [] : buildExpressionList(ctx, groupBy),
		orderBy: orderBy === null ? [] : buildExpressionList(ctx, orderBy),
	});
}

/** `ENGINE [=] name[(args)]`. */
export function buildEngine(ctx: BuildContext, node: CstNodes['engine_clause']): Engine {
	const hasList = hasPart(node, '(');
	return createNodeOf(node, {
		kind: 'engine',
		name: nameOf(ctx, nodeOf(node, 'name')),
		arguments: hasList ? buildExpressionElements(ctx, findNode(node, 'element_list')) : null,
	});
}

/**
 * The storage: the engine and the clauses. The clauses after an inner table of a TimeSeries table with an engine, such as
 * `TAGS INNER ENGINE = MergeTree ORDER BY id`, are the storage of that table.
 */
export function buildStorage(ctx: BuildContext, node: CstNodes['storage']): Storage {
	const list = findNode(node, 'storage_clauses');
	const clauses = list === null ? [] : chainOf(list).filter((child) => child.kind === 'storage_clause');
	const own: CstNodes['storage_clause'][] = [];
	const targets: ViewTarget[] = [];
	for (let index = 0; index < clauses.length; index++) {
		const clause = clauses[index];
		const first = partsOf(clause)[0];
		if (!isNodePart(first, 'view_target_kind')) {
			own.push(clause);
			continue;
		}
		const engine = findNode(clause, 'engine_clause');
		const inner: CstNodes['storage_clause'][] = [];
		while (
			engine !== null && index + 1 < clauses.length && !isNodePart(partsOf(clauses[index + 1])[0], 'view_target_kind')
		) inner.push(clauses[++index]);
		const end = inner.length > 0 ? inner[inner.length - 1].end : clause.end;
		const storage = engine === null ? null : storageOf(ctx, engine, engine.start, end, engine, inner);
		targets.push(buildViewTarget(ctx, clause, first, storage, end));
	}
	const engine = findNode(node, 'engine_clause');
	return storageOf(ctx, node, node.start, node.end, engine, own, targets);
}

function storageOf(
	ctx: BuildContext,
	cst: CstNodes['storage' | 'engine_clause'],
	start: number,
	end: number,
	engine: CstNodes['engine_clause'] | null,
	clauses: readonly CstNodes['storage_clause'][],
	targets: ViewTarget[] = [],
): Storage {
	let partitionBy: Expression | null = null;
	let primaryKey: Expression | null = null;
	let orderBy: Storage['orderBy'] = null;
	let sampleBy: Expression | null = null;
	let uniqueKey: Expression | null = null;
	const ttl: TtlElement[] = [];
	const settings: Storage['settings'][number][] = [];
	for (const clause of clauses) {
		const { text, matched } = matchProduction(ctx, clause);
		switch (text) {
			case 'PARTITION BY expression':
				partitionBy = buildExpression(ctx, matched.children[2]);
				break;
			case 'PRIMARY KEY expression':
				primaryKey = buildExpression(ctx, matched.children[2]);
				break;
			case 'ORDER BY expression storage_clause_optional_sort_direction':
				orderBy = createNodeOf(clause, {
					kind: 'storageOrderBy',
					expression: buildExpression(ctx, matched.children[2]),
					direction: directionOf(findNode(matched, 'sort_direction')),
				});
				break;
			case 'SAMPLE BY expression':
				sampleBy = buildExpression(ctx, matched.children[2]);
				break;
			case 'UNIQUE KEY expression':
				uniqueKey = buildExpression(ctx, matched.children[2]);
				break;
			case 'TTL ttl_list':
				ttl.push(...itemsOf(matched.children[1], 'ttl_element').map((element) => buildTtlElement(ctx, element)));
				break;
			case 'SETTINGS setting_list':
				settings.push(...buildSettingList(ctx, matched.children[1]));
				break;
			default:
				throw unexpectedNode(clause);
		}
	}
	return createNodeOfAt(cst, start, end, {
		kind: 'storage',
		engine: engine === null ? null : buildEngine(ctx, engine),
		partitionBy,
		primaryKey,
		orderBy,
		sampleBy,
		uniqueKey,
		ttl,
		settings,
		targets,
	});
}

const viewTargets: Readonly<Record<string, ViewTarget['target']>> = {
	SAMPLES: 'samples',
	DATA: 'data',
	'RECENT SAMPLES': 'recentSamples',
	TAGS: 'tags',
	'TIME RANGES': 'timeRanges',
	'METRIC FAMILIES': 'metricFamilies',
	METRICS: 'metrics',
};

function buildViewTarget(
	ctx: BuildContext,
	clause: CstNodes['storage_clause'],
	kind: CstNodes['view_target_kind'],
	storage: Storage | null,
	end: number,
): ViewTarget {
	const name = findNode(clause, 'qualified_name');
	const uuid = findToken(clause, 'STRING');
	const elements = findNode(clause, 'table_elements');
	return createNodeOfAt(clause, clause.start, end, {
		kind: 'viewTarget',
		target: viewTargets[upperWordsOf(ctx, tokenPartsOf(kind))],
		table: name === null ? null : qualifiedNameOf(ctx, name),
		isInner: hasPart(clause, 'INNER'),
		uuid: uuid === null ? null : stringOfToken(ctx, uuid),
		...buildTableElementLists(ctx, elements),
		storage,
	});
}

export function buildTtlElement(ctx: BuildContext, node: CstNodes['ttl_element']): TtlElement {
	const parts = partsOf(node);
	const expressions = nodePartsOf(node, 'expression');
	const words = tokenPartsOf(node).map((token) => token.kind);
	const action: TtlElement['action'] = words.includes('DELETE')
		? 'delete'
		: words.includes('RECOMPRESS')
		? 'recompress'
		: words.includes('DISK')
		? 'toDisk'
		: words.includes('VOLUME')
		? 'toVolume'
		: words.includes('GROUP')
		? 'groupBy'
		: null;
	const destination = parts.find((part) => isTokenPart(part, 'STRING'));
	const where = nodeAfter(node, 'WHERE', 'expression');
	const assignments = findNode(node, 'assignments');
	return createNodeOf(node, {
		kind: 'ttlElement',
		expression: buildExpression(ctx, expressions[0]),
		action,
		codecs: buildExpressionElements(ctx, findNode(node, 'element_list')),
		destination: isTokenPart(destination, 'STRING') ? stringOfToken(ctx, destination) : null,
		hasIfExists: findNode(node, 'if_exists') !== null,
		groupBy: buildExpressionList(ctx, findNode(node, 'expression_list')),
		assignments: assignments === null ? [] : buildAssignments(ctx, assignments),
		where: where === null ? null : buildExpression(ctx, where),
	});
}

/** `ALTER TABLE` and `ALTER DATABASE`. */
export function buildAlter(ctx: BuildContext, node: CstNodes['alter_table_statement']): AlterTable | AlterDatabase {
	const commands = nodeOf(node, 'alter_commands');
	const actions = buildAlterCommands(ctx, commands);
	if (hasPart(node, 'DATABASE')) {
		return createNodeOf(node, {
			kind: 'alterDatabase',
			name: nameOrParameterOf(ctx, nodeOf(node, 'name_or_parameter')),
			cluster: clusterOf(ctx, node),
			actions,
		});
	}
	const settings = findNode(node, 'settings_clause');
	return createNodeOf(node, {
		kind: 'alterTable',
		name: qualifiedNameOf(ctx, nodeOf(node, 'qualified_name')),
		isTemporary: hasPart(node, 'TEMPORARY'),
		cluster: clusterOf(ctx, node),
		actions,
		settings: settings === null ? [] : buildSettingList(ctx, findNode(settings, 'setting_list')),
	});
}

/** The commands, in the written order. A command in brackets is the command. */
function buildAlterCommands(ctx: BuildContext, node: CstNodes['alter_commands']): AlterAction[] {
	return partsOf(node).flatMap((part) => {
		if (isNodePart(part, 'modify_query')) {
			return [createNodeOf(part, { kind: 'modifyQuery', query: buildSelectStatement(ctx, part.children[2]) })];
		}
		if (!isNodePart(part, 'alter_command')) return [];
		let command: CstNodes['alter_command'] = part;
		while (isProduction(ctx, command, '( alter_command )')) command = command.children[1];
		return [buildAlterCommand(ctx, command)];
	});
}

function buildPosition(ctx: BuildContext, position: CstNodes['column_position'] | null): ColumnPosition | null {
	if (position === null) return null;
	const after = findNode(position, 'column_name');
	return createNodeOf(position, { kind: 'columnPosition', after: after === null ? null : columnNameOf(ctx, after) });
}

const alterObjects = { COLUMN: 'column', INDEX: 'index', PROJECTION: 'projection', CONSTRAINT: 'constraint' } as const;

function buildStatisticsDefinition(
	ctx: BuildContext,
	node: CstNodes['alter_command'],
	names: CstNodes['name_list'],
	types: CstNodes['element_list'],
): StatisticsDefinition {
	return createNodeOfAt(node, names.start, types.end, {
		kind: 'statisticsDefinition',
		columns: nameListOf(ctx, names),
		types: buildExpressionElements(ctx, types),
	});
}

function buildAlterCommand(ctx: BuildContext, node: CstNodes['alter_command']): AlterAction {
	const hasIfExists = findNode(node, 'if_exists') !== null;
	const hasIfNotExists = findNode(node, 'if_not_exists') !== null;
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'ADD COLUMN alter_command_optional_if_not_exists column_declaration alter_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'addElement',
				element: buildColumnDeclaration(ctx, matched.children[3]),
				hasIfNotExists,
				position: buildPosition(ctx, findNode(matched, 'column_position')),
			});
		case 'ADD INDEX alter_command_optional_if_not_exists index_declaration alter_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'addElement',
				element: buildIndexDeclaration(ctx, matched.children[3]),
				hasIfNotExists,
				position: buildPosition(ctx, findNode(matched, 'column_position')),
			});
		case 'ADD PROJECTION alter_command_optional_if_not_exists projection_declaration alter_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'addElement',
				element: buildProjectionDeclaration(ctx, matched.children[3]),
				hasIfNotExists,
				position: buildPosition(ctx, findNode(matched, 'column_position')),
			});
		case 'ADD CONSTRAINT alter_command_optional_if_not_exists constraint_declaration':
			return createNodeOf(node, {
				kind: 'addElement',
				element: buildConstraintDeclaration(ctx, matched.children[3]),
				hasIfNotExists,
				position: null,
			});
		case 'ADD STATISTICS alter_command_optional_if_not_exists name_list TYPE element_list':
			return createNodeOf(node, {
				kind: 'addElement',
				element: buildStatisticsDefinition(ctx, node, matched.children[3], matched.children[5]),
				hasIfNotExists,
				position: null,
			});
		case 'MODIFY COLUMN alter_command_optional_if_exists column_name ADD ENUM VALUES ( element_list )':
			return createNodeOf(node, {
				kind: 'addEnumValues',
				column: columnNameOf(ctx, matched.children[3]),
				hasIfExists,
				values: buildExpressionElements(ctx, matched.children[8]),
			});
		case 'MODIFY COLUMN alter_command_optional_if_exists column_name REMOVE name': {
			const property = matched.children[5];
			return createNodeOf(node, {
				kind: 'removeColumnProperty',
				column: columnNameOf(ctx, matched.children[3]),
				hasIfExists,
				property: ctx.source.slice(property.start, property.end).toUpperCase(),
			});
		}
		case 'MODIFY COLUMN alter_command_optional_if_exists name RESET SETTING name_list':
			return createNodeOf(node, {
				kind: 'columnSettingChange',
				column: nameOf(ctx, matched.children[3]),
				hasIfExists,
				settings: [],
				resets: nameListOf(ctx, matched.children[6]),
			});
		case 'MODIFY COLUMN alter_command_optional_if_exists name MODIFY SETTING setting_list':
			return createNodeOf(node, {
				kind: 'columnSettingChange',
				column: nameOf(ctx, matched.children[3]),
				hasIfExists,
				settings: buildSettingList(ctx, matched.children[6]),
				resets: [],
			});
		case 'MODIFY COLUMN alter_command_optional_if_exists column_declaration alter_command_optional_column_position':
			return createNodeOf(node, {
				kind: 'modifyElement',
				element: buildColumnDeclaration(ctx, matched.children[3]),
				hasIfExists,
				position: buildPosition(ctx, findNode(matched, 'column_position')),
			});
		case 'MODIFY PROJECTION alter_command_optional_if_exists projection_declaration':
			return createNodeOf(node, {
				kind: 'modifyElement',
				element: buildProjectionDeclaration(ctx, matched.children[3]),
				hasIfExists,
				position: null,
			});
		case 'MODIFY CONSTRAINT alter_command_optional_if_exists constraint_declaration':
			return createNodeOf(node, {
				kind: 'modifyElement',
				element: buildConstraintDeclaration(ctx, matched.children[3]),
				hasIfExists,
				position: null,
			});
		case 'MODIFY STATISTICS name_list TYPE element_list':
			return createNodeOf(node, {
				kind: 'modifyElement',
				element: buildStatisticsDefinition(ctx, node, matched.children[2], matched.children[4]),
				hasIfExists,
				position: null,
			});
		case 'MODIFY ORDER BY expression':
			return createNodeOf(node, {
				kind: 'modifyTableExpression',
				property: 'orderBy',
				expression: buildExpression(ctx, matched.children[3]),
			});
		case 'MODIFY SAMPLE BY expression':
			return createNodeOf(node, {
				kind: 'modifyTableExpression',
				property: 'sampleBy',
				expression: buildExpression(ctx, matched.children[3]),
			});
		case 'MODIFY TTL ttl_list':
			return createNodeOf(node, {
				kind: 'modifyTtl',
				ttl: itemsOf(matched.children[2], 'ttl_element').map((element) => buildTtlElement(ctx, element)),
			});
		case 'MODIFY SETTING setting_list':
			return createNodeOf(node, {
				kind: 'tableSettingChange',
				settings: buildSettingList(ctx, matched.children[2]),
				resets: [],
			});
		case 'MODIFY COMMENT STRING':
			return createNodeOf(node, { kind: 'modifyComment', comment: stringOfToken(ctx, matched.children[2]) });
		case 'MODIFY sql_security':
			return createNodeOf(node, { kind: 'modifySqlSecurity', security: buildSqlSecurity(ctx, matched.children[1]) });
		case 'MODIFY refresh_clause':
			return createNodeOf(node, { kind: 'modifyRefresh', refresh: buildRefresh(ctx, matched.children[1]) });
		case 'RESET SETTING name_list':
			return createNodeOf(node, {
				kind: 'tableSettingChange',
				settings: [],
				resets: nameListOf(ctx, matched.children[2]),
			});
		case 'MATERIALIZE TTL alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'partsOperation',
				operation: 'materializeTtl',
				partitions: buildInPartition(ctx, node),
			});
		case 'DROP STATISTICS alter_command_optional_if_exists name_list':
			return createNodeOf(node, {
				kind: 'alterElement',
				action: 'drop',
				objectType: 'statistics',
				names: nameListOf(ctx, matched.children[3]),
				hasIfExists,
				partitions: [],
			});
		case 'CLEAR STATISTICS alter_command_optional_if_exists name_list':
		case 'CLEAR STATISTICS alter_command_optional_if_exists name_list in_partition':
			return createNodeOf(node, {
				kind: 'alterElement',
				action: 'clear',
				objectType: 'statistics',
				names: nameListOf(ctx, matched.children[3]),
				hasIfExists,
				partitions: buildInPartition(ctx, node),
			});
		case 'MATERIALIZE STATISTICS alter_command_optional_if_exists name_list':
		case 'MATERIALIZE STATISTICS alter_command_optional_if_exists name_list in_partition':
			return createNodeOf(node, {
				kind: 'alterElement',
				action: 'materialize',
				objectType: 'statistics',
				names: nameListOf(ctx, matched.children[3]),
				hasIfExists,
				partitions: buildInPartition(ctx, node),
			});
		case 'DROP alter_object alter_command_optional_if_exists column_name alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'alterElement',
				action: 'drop',
				objectType: alterObjects[matched.children[1].children[0].kind],
				names: [columnNameOf(ctx, matched.children[3])],
				hasIfExists,
				partitions: buildInPartition(ctx, node),
			});
		case 'CLEAR alter_object alter_command_optional_if_exists column_name alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'alterElement',
				action: 'clear',
				objectType: alterObjects[matched.children[1].children[0].kind],
				names: [columnNameOf(ctx, matched.children[3])],
				hasIfExists,
				partitions: buildInPartition(ctx, node),
			});
		case 'MATERIALIZE alter_object alter_command_optional_if_exists column_name alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'alterElement',
				action: 'materialize',
				objectType: alterObjects[matched.children[1].children[0].kind],
				names: [columnNameOf(ctx, matched.children[3])],
				hasIfExists,
				partitions: buildInPartition(ctx, node),
			});
		case 'ALTER COLUMN alter_command_optional_if_exists name TYPE data_type alter_command_optional_column_attributes': {
			return createNodeOf(node, {
				kind: 'alterColumnType',
				column: nameOf(ctx, matched.children[3]),
				hasIfExists,
				type: buildDataType(ctx, matched.children[5]),
				...buildAttributes(ctx, findNode(matched, 'column_attributes')),
			});
		}
		case 'RENAME COLUMN alter_command_optional_if_exists column_name TO column_name':
			return createNodeOf(node, {
				kind: 'renameColumn',
				column: columnNameOf(ctx, matched.children[3]),
				newName: columnNameOf(ctx, matched.children[5]),
				hasIfExists,
			});
		case 'COMMENT COLUMN alter_command_optional_if_exists column_name STRING':
			return createNodeOf(node, {
				kind: 'commentColumn',
				column: columnNameOf(ctx, matched.children[3]),
				hasIfExists,
				comment: stringOfToken(ctx, matched.children[4]),
			});
		case 'REMOVE TTL':
			return createNodeOf(node, { kind: 'removeTableProperty', property: 'ttl' });
		case 'REMOVE SAMPLE BY':
			return createNodeOf(node, { kind: 'removeTableProperty', property: 'sampleBy' });
		case 'DELETE alter_command_optional_in_partition WHERE expression':
			return createNodeOf(node, {
				kind: 'deleteMutation',
				partitions: buildInPartition(ctx, node),
				where: buildExpression(ctx, matched.children[3]),
			});
		case 'UPDATE assignments alter_command_optional_in_partition WHERE expression':
			return createNodeOf(node, {
				kind: 'updateMutation',
				assignments: buildAssignments(ctx, matched.children[1]),
				partitions: buildInPartition(ctx, node),
				where: buildExpression(ctx, matched.children[4]),
			});
		case 'DROP alter_command_optional_DETACHED PARTITION partition':
		case 'DROP alter_command_optional_DETACHED PART partition':
			return buildPartitionCommand(ctx, node, 'drop', matched.children[3]);
		case 'FORGET PARTITION partition':
			return buildPartitionCommand(ctx, node, 'forget', matched.children[2]);
		case 'ATTACH PARTITION partition alter_command_optional_FROM_qualified_name':
		case 'ATTACH PART partition alter_command_optional_FROM_qualified_name':
			return buildPartitionCommand(ctx, node, 'attach', matched.children[2], {
				fromTable: tableNameOf(ctx, findNode(matched, 'qualified_name')),
			});
		case 'DETACH PARTITION partition alter_command_optional_FROM_qualified_name':
		case 'DETACH PART partition alter_command_optional_FROM_qualified_name':
			return buildPartitionCommand(ctx, node, 'detach', matched.children[2], {
				fromTable: tableNameOf(ctx, findNode(matched, 'qualified_name')),
			});
		case 'REPLACE PARTITION partition FROM qualified_name':
			return buildPartitionCommand(ctx, node, 'replace', matched.children[2], {
				fromTable: qualifiedNameOf(ctx, matched.children[4]),
			});
		case 'FETCH PARTITION partition FROM STRING':
		case 'FETCH PART partition FROM STRING':
			return buildPartitionCommand(ctx, node, 'fetch', matched.children[2], {
				fromPath: stringOfToken(ctx, matched.children[4]),
			});
		case 'MOVE PARTITION partition TO DISK STRING':
		case 'MOVE PART partition TO DISK STRING':
			return buildPartitionCommand(ctx, node, 'move', matched.children[2], {
				destination: createNodeOfAt(node, matched.children[3].start, node.end, {
					kind: 'moveDestination',
					destinationType: 'disk',
					name: stringOfToken(ctx, matched.children[5]),
					table: null,
				}),
			});
		case 'MOVE PARTITION partition TO VOLUME STRING':
		case 'MOVE PART partition TO VOLUME STRING':
			return buildPartitionCommand(ctx, node, 'move', matched.children[2], {
				destination: createNodeOfAt(node, matched.children[3].start, node.end, {
					kind: 'moveDestination',
					destinationType: 'volume',
					name: stringOfToken(ctx, matched.children[5]),
					table: null,
				}),
			});
		case 'MOVE PART partition TO SHARD STRING':
			return buildPartitionCommand(ctx, node, 'move', matched.children[2], {
				destination: createNodeOfAt(node, matched.children[3].start, node.end, {
					kind: 'moveDestination',
					destinationType: 'shard',
					name: stringOfToken(ctx, matched.children[5]),
					table: null,
				}),
			});
		case 'MOVE PARTITION partition TO TABLE qualified_name':
			return buildPartitionCommand(ctx, node, 'move', matched.children[2], {
				destination: createNodeOfAt(node, matched.children[3].start, node.end, {
					kind: 'moveDestination',
					destinationType: 'table',
					name: null,
					table: qualifiedNameOf(ctx, matched.children[5]),
				}),
			});
		case 'FREEZE alter_command_optional_PARTITION_partition alter_command_optional_WITH_NAME_STRING':
		case 'UNFREEZE alter_command_optional_PARTITION_partition alter_command_optional_WITH_NAME_STRING': {
			const partition = findNode(matched, 'partition');
			const name = findToken(matched, 'STRING');
			return createNodeOf(node, {
				kind: 'freeze',
				isUnfreeze: matched.children[0].kind === 'UNFREEZE',
				partition: partition === null ? null : buildPartition(ctx, partition),
				name: name === null ? null : stringOfToken(ctx, name),
			});
		}
		case 'APPLY DELETED MASK alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'partsOperation',
				operation: 'applyDeletedMask',
				partitions: buildInPartition(ctx, node),
			});
		case 'APPLY PATCHES alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'partsOperation',
				operation: 'applyPatches',
				partitions: buildInPartition(ctx, node),
			});
		case 'REWRITE PARTS alter_command_optional_in_partition':
			return createNodeOf(node, {
				kind: 'partsOperation',
				operation: 'rewriteParts',
				partitions: buildInPartition(ctx, node),
			});
		case 'EXECUTE name ( alter_command_optional_element_list )':
			return createNodeOf(node, {
				kind: 'executeCommand',
				name: nameOf(ctx, matched.children[1]),
				arguments: buildExpressionElements(ctx, findNode(matched, 'element_list')),
			});
		case '( alter_command )':
			throw unexpectedNode(node);
	}
}

function tableNameOf(ctx: BuildContext, table: CstNodes['qualified_name'] | null): PartitionCommand['fromTable'] {
	return table === null ? null : qualifiedNameOf(ctx, table);
}

function buildPartitionCommand(
	ctx: BuildContext,
	node: CstNodes['alter_command'],
	action: PartitionCommand['action'],
	partition: CstNodes['partition'],
	source: Partial<Pick<PartitionCommand, 'fromTable' | 'fromPath' | 'destination'>> = {},
): PartitionCommand {
	return createNodeOf(node, {
		kind: 'partitionCommand',
		action,
		isPart: hasPart(node, 'PART'),
		isDetached: hasPart(node, 'DETACHED'),
		partition: buildPartition(ctx, partition),
		fromTable: source.fromTable ?? null,
		fromPath: source.fromPath ?? null,
		destination: source.destination ?? null,
	});
}
