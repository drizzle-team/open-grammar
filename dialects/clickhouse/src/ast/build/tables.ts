import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { createNodeOf, createNodeOfAt, findNode, findToken, hasPart, isNodePart, isTokenPart, itemsOf, nodeAfter, nodeOf, nodePartsOf, partsOf, tokenPartsOf, type BuildContext } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	AlterAction,
	AlterDatabase,
	AlterTable,
	ColumnConstraint,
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
	TtlElement,
	ViewTarget,
} from '../types/tables.ts';
import type { CheckConstraint, AssumeConstraint } from '../types/tables.ts';
import { buildElementList, buildExpression, buildExpressionElements, buildExpressionList, directionOf } from './expressions.ts';
import { buildInPartition, buildPartition } from './dml.ts';
import { clusterOf, columnNameOf, nameListOf, nameOf, nameOrParameterOf, qualifiedNameOf, stringOfToken, upperWordsOf } from './names.ts';
import { buildAssignments, buildSelectStatement, buildSettingList, buildTarget } from './queries.ts';
import { buildDataType } from './types.ts';
import { buildRefresh, buildSqlSecurity } from './definitions.ts';

/** A column: the name, the type, which can be left out, and the attributes. COLLATE is the collation of the column. */
export function buildColumnDeclaration(ctx: BuildContext, node: CstNode): ColumnDefinition {
	const type = findNode(node, 'data_type');
	const attributes = findNode(node, 'column_attributes');
	const { constraints, collation } = buildAttributes(ctx, attributes);
	return createNodeOf(node, { kind: 'columnDefinition', name: columnNameOf(ctx, nodeOf(node, 'column_name')), type: type === null ? null : buildDataType(ctx, type), collation, constraints });
}

function buildAttributes(ctx: BuildContext, node: CstNode | null): { constraints: ColumnConstraint[]; collation: readonly string[] | null } {
	const constraints: ColumnConstraint[] = [];
	let collation: readonly string[] | null = null;
	for (const attribute of itemsOf(node, 'column_attribute')) {
		const parts = partsOf(attribute);
		const [first] = parts;
		const value = findNode(attribute, 'expression');
		const expression = () => buildExpression(ctx, value as CstNode);
		switch ((first as CstToken).kind) {
			case 'NULL':
				constraints.push(createNodeOf(attribute, { kind: 'columnNull' }));
				break;
			case 'NOT':
				constraints.push(createNodeOf(attribute, { kind: 'columnNotNull' }));
				break;
			case 'COLLATE':
				collation = [nameOf(ctx, nodeOf(attribute, 'name'))];
				break;
			case 'DEFAULT':
				constraints.push(createNodeOf(attribute, { kind: 'columnDefault', expression: expression() }));
				break;
			case 'MATERIALIZED':
				constraints.push(createNodeOf(attribute, { kind: 'columnMaterialized', expression: expression() }));
				break;
			case 'ALIAS':
				constraints.push(createNodeOf(attribute, { kind: 'columnAlias', expression: expression() }));
				break;
			case 'EPHEMERAL':
				constraints.push(createNodeOf(attribute, { kind: 'columnEphemeral', expression: value === null ? null : expression() }));
				break;
			case 'AUTO_INCREMENT':
				constraints.push(createNodeOf(attribute, { kind: 'columnAutoIncrement' }));
				break;
			case 'COMMENT':
				constraints.push(createNodeOf(attribute, { kind: 'columnComment', comment: stringOfToken(ctx, parts[1] as CstToken) }));
				break;
			case 'CODEC':
				constraints.push(createNodeOf(attribute, { kind: 'columnCodec', codecs: buildExpressionElements(ctx, findNode(attribute, 'element_list')) }));
				break;
			case 'STATISTICS':
				constraints.push(createNodeOf(attribute, { kind: 'columnStatistics', types: buildExpressionElements(ctx, findNode(attribute, 'element_list')) }));
				break;
			case 'TTL':
				constraints.push(createNodeOf(attribute, { kind: 'columnTtl', expression: expression() }));
				break;
			case 'PRIMARY':
				constraints.push(createNodeOf(attribute, { kind: 'columnPrimaryKey' }));
				break;
			case 'SETTINGS_BRACKET':
				constraints.push(createNodeOf(attribute, { kind: 'columnSettings', settings: buildSettingList(ctx, findNode(attribute, 'setting_list')) }));
				break;
			default:
				throw unexpectedNode(attribute);
		}
	}
	return { constraints, collation };
}

/** The elements of the list in brackets of CREATE TABLE. */
export function buildTableElements(ctx: BuildContext, node: CstNode | null): TableElement[] {
	return itemsOf(node, 'table_element').map((element) => buildTableElement(ctx, element));
}

function buildTableElement(ctx: BuildContext, node: CstNode): TableElement {
	const parts = partsOf(node);
	const [first] = parts;
	if (isNodePart(first, 'column_declaration')) return buildColumnDeclaration(ctx, first);
	if (isTokenPart(first, 'INDEX')) return buildIndexDeclaration(ctx, nodeOf(node, 'index_declaration'), node);
	if (isTokenPart(first, 'CONSTRAINT')) return buildConstraintDeclaration(ctx, nodeOf(node, 'constraint_declaration'), node);
	if (isTokenPart(first, 'PROJECTION')) return buildProjectionDeclaration(ctx, nodeOf(node, 'projection_declaration'), node);
	if (isTokenPart(first, 'CODEC')) {
		const column = nodePartsOf(node, 'name').map((name) => nameOf(ctx, name));
		return createNodeOf(node, { kind: 'codecDeclaration', column, codecs: buildExpressionElements(ctx, findNode(node, 'element_list')) });
	}
	if (isTokenPart(first, 'PRIMARY')) return createNodeOf(node, { kind: 'primaryKeyDeclaration', expression: buildExpression(ctx, nodeOf(node, 'expression')) });
	if (isTokenPart(first, 'FOREIGN')) {
		const [columns, referenced] = nodePartsOf(node, 'expression');
		let onDelete: ReferentialAction = 'noAction';
		let onUpdate: ReferentialAction = 'noAction';
		for (const action of nodePartsOf(node, 'foreign_key_action')) {
			const words = tokenPartsOf(action).map((token) => token.kind);
			const value: ReferentialAction = words.includes('RESTRICT') ? 'restrict' : words.includes('CASCADE') ? 'cascade' : words.includes('NULL') ? 'setNull' : words.includes('NO') ? 'noAction' : 'setDefault';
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

export function buildIndexDeclaration(ctx: BuildContext, node: CstNode, range: CstNode = node): IndexDefinition {
	const type = nodeAfter(node, 'TYPE');
	const granularity = findToken(node, 'NUMBER');
	return createNodeOf(range, {
		kind: 'indexDefinition',
		name: nameOf(ctx, nodeOf(node, 'name')),
		expression: buildExpression(ctx, nodeOf(node, 'expression')),
		type: type === null ? null : buildDataType(ctx, type),
		granularity: granularity === null ? null : Number(ctx.source.slice(granularity.start, granularity.end).replaceAll('_', '')),
	});
}

export function buildConstraintDeclaration(ctx: BuildContext, node: CstNode, range: CstNode = node): CheckConstraint | AssumeConstraint {
	const name = nameOf(ctx, nodeOf(node, 'name'));
	const expression = buildExpression(ctx, nodeOf(node, 'expression'));
	if (hasPart(node, 'ASSUME')) return createNodeOf(range, { kind: 'assumeConstraint', name, expression });
	return createNodeOf(range, { kind: 'checkConstraint', name, expression });
}

export function buildProjectionDeclaration(ctx: BuildContext, node: CstNode, range: CstNode = node): ProjectionDefinition {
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
export function buildProjectionQuery(ctx: BuildContext, node: CstNode): ProjectionQuery {
	const where = nodeAfter(node, 'WHERE');
	const lists = nodePartsOf(node, 'expression_list');
	const parts = partsOf(node);
	const groupIndex = parts.findIndex((part) => isTokenPart(part, 'GROUP'));
	const orderIndex = parts.findIndex((part) => isTokenPart(part, 'ORDER'));
	const groupBy = groupIndex < 0 ? null : (parts[groupIndex + 2] as CstNode);
	const orderBy = orderIndex < 0 ? null : (parts[orderIndex + 2] as CstNode);
	return createNodeOf(node, {
		kind: 'projectionQuery',
		with: nodePartsOf(node, 'element').map((element) => buildExpressionElements(ctx, element)[0]),
		targets: nodePartsOf(node, 'aliased_expression').map((item) => buildTarget(ctx, item)),
		where: where === null ? null : buildExpression(ctx, where),
		groupBy: lists.length > 0 && groupBy !== null ? buildExpressionList(ctx, groupBy) : [],
		orderBy: orderBy === null ? [] : buildExpressionList(ctx, orderBy),
	});
}

/** `ENGINE [=] name[(args)]`. */
export function buildEngine(ctx: BuildContext, node: CstNode): Engine {
	const hasList = hasPart(node, '(');
	return createNodeOf(node, { kind: 'engine', name: nameOf(ctx, nodeOf(node, 'name')), arguments: hasList ? buildExpressionElements(ctx, findNode(node, 'element_list')) : null });
}

/**
 * The storage: the engine and the clauses. The clauses after an inner table of a TimeSeries table with an engine, such as
 * `TAGS INNER ENGINE = MergeTree ORDER BY id`, are the storage of that table.
 */
export function buildStorage(ctx: BuildContext, node: CstNode): Storage {
	const clauses: CstNode[] = [];
	const pending = nodePartsOf(node, 'storage_clauses');
	while (pending.length > 0) {
		const list = pending.pop() as CstNode;
		for (const child of list.children) {
			if (isNodePart(child, 'storage_clause')) clauses.push(child);
			else if (isNodePart(child, 'storage_clauses')) pending.push(child);
		}
	}
	clauses.sort((left, right) => left.start - right.start);
	const own: CstNode[] = [];
	const targets: ViewTarget[] = [];
	for (let index = 0; index < clauses.length; index++) {
		const clause = clauses[index];
		const first = partsOf(clause)[0];
		if (!isNodePart(first, 'view_target_kind')) {
			own.push(clause);
			continue;
		}
		const engine = findNode(clause, 'engine_clause');
		const inner: CstNode[] = [];
		while (engine !== null && index + 1 < clauses.length && !isNodePart(partsOf(clauses[index + 1])[0], 'view_target_kind')) inner.push(clauses[++index]);
		const end = inner.length > 0 ? inner[inner.length - 1].end : clause.end;
		const storage = engine === null ? null : storageOf(ctx, engine, engine.start, end, engine, inner);
		targets.push(buildViewTarget(ctx, clause, first, storage, end));
	}
	const engine = findNode(node, 'engine_clause');
	return storageOf(ctx, node, node.start, node.end, engine, own, targets);
}

function storageOf(ctx: BuildContext, cst: CstNode, start: number, end: number, engine: CstNode | null, clauses: readonly CstNode[], targets: ViewTarget[] = []): Storage {
	let partitionBy: Expression | null = null;
	let primaryKey: Expression | null = null;
	let orderBy: Storage['orderBy'] = null;
	let sampleBy: Expression | null = null;
	let uniqueKey: Expression | null = null;
	const ttl: TtlElement[] = [];
	const settings: Storage['settings'][number][] = [];
	for (const clause of clauses) {
		const first = partsOf(clause)[0];
		const expression = () => buildExpression(ctx, nodeOf(clause, 'expression'));
		switch ((first as CstToken).kind) {
			case 'PARTITION':
				partitionBy = expression();
				break;
			case 'PRIMARY':
				primaryKey = expression();
				break;
			case 'ORDER':
				orderBy = createNodeOf(clause, { kind: 'storageOrderBy', expression: expression(), direction: directionOf(findNode(clause, 'sort_direction')) });
				break;
			case 'SAMPLE':
				sampleBy = expression();
				break;
			case 'UNIQUE':
				uniqueKey = expression();
				break;
			case 'TTL':
				ttl.push(...itemsOf(nodeOf(clause, 'ttl_list'), 'ttl_element').map((element) => buildTtlElement(ctx, element)));
				break;
			case 'SETTINGS':
				settings.push(...buildSettingList(ctx, nodeOf(clause, 'setting_list')));
				break;
			default:
				throw unexpectedNode(clause);
		}
	}
	return createNodeOfAt(cst, start, end, { kind: 'storage', engine: engine === null ? null : buildEngine(ctx, engine), partitionBy, primaryKey, orderBy, sampleBy, uniqueKey, ttl, settings, targets });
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

function buildViewTarget(ctx: BuildContext, clause: CstNode, kind: CstNode, storage: Storage | null, end: number): ViewTarget {
	const name = findNode(clause, 'qualified_name');
	const uuid = findToken(clause, 'STRING');
	const elements = findNode(clause, 'table_elements');
	return createNodeOfAt(clause, clause.start, end, {
		kind: 'viewTarget',
		target: viewTargets[upperWordsOf(ctx, tokenPartsOf(kind))],
		table: name === null ? null : qualifiedNameOf(ctx, name),
		isInner: hasPart(clause, 'INNER'),
		uuid: uuid === null ? null : stringOfToken(ctx, uuid),
		elements: buildTableElements(ctx, elements),
		storage,
	});
}

export function buildTtlElement(ctx: BuildContext, node: CstNode): TtlElement {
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
	const where = nodeAfter(node, 'WHERE');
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
export function buildAlter(ctx: BuildContext, node: CstNode): AlterTable | AlterDatabase {
	const commands = nodeOf(node, 'alter_commands');
	const actions = buildAlterCommands(ctx, commands);
	if (hasPart(node, 'DATABASE')) return createNodeOf(node, { kind: 'alterDatabase', name: nameOrParameterOf(ctx, nodeOf(node, 'name_or_parameter')), cluster: clusterOf(ctx, node), actions });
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
function buildAlterCommands(ctx: BuildContext, node: CstNode): AlterAction[] {
	const commands: CstNode[] = [];
	const pending: CstNode[] = [node];
	while (pending.length > 0) {
		const current = pending.pop() as CstNode;
		for (const child of [...current.children].reverse()) {
			if (child.type !== 'node') continue;
			if (child.kind === 'alter_command' && isTokenPart(child.children[0], '(')) pending.push(child);
			else if (child.kind === 'alter_command' || child.kind === 'modify_query') commands.push(child);
			else pending.push(child);
		}
	}
	return commands.sort((left, right) => left.start - right.start).map((command) => (command.kind === 'modify_query' ? createNodeOf(command, { kind: 'modifyQuery', query: buildSelectStatement(ctx, nodeOf(command, 'select_statement')) }) : buildAlterCommand(ctx, command)));
}

function buildPosition(ctx: BuildContext, node: CstNode): ColumnPosition | null {
	const position = findNode(node, 'column_position');
	if (position === null) return null;
	const after = findNode(position, 'column_name');
	return createNodeOf(position, { kind: 'columnPosition', after: after === null ? null : columnNameOf(ctx, after) });
}

const alterObjects: Readonly<Record<string, 'column' | 'index' | 'projection' | 'constraint'>> = { COLUMN: 'column', INDEX: 'index', PROJECTION: 'projection', CONSTRAINT: 'constraint' };

function buildStatisticsDefinition(ctx: BuildContext, node: CstNode): StatisticsDefinition {
	const parts = partsOf(node);
	const names = findNode(node, 'name_list');
	const types = findNode(node, 'element_list');
	const start = names === null ? node.start : names.start;
	const end = types === null ? node.end : types.end;
	return createNodeOfAt(node, start, end, { kind: 'statisticsDefinition', columns: nameListOf(ctx, names), types: types === null ? [] : buildExpressionElements(ctx, types) });
	void parts;
}

function buildAlterCommand(ctx: BuildContext, node: CstNode): AlterAction {
	const parts = partsOf(node);
	const words = parts.filter((part): part is CstToken => part.type === 'token').map((token) => token.kind);
	const [verb, object] = words;
	const hasIfExists = findNode(node, 'if_exists') !== null;
	const hasIfNotExists = findNode(node, 'if_not_exists') !== null;
	const partitions = () => buildInPartition(ctx, node);
	const column = () => columnNameOf(ctx, nodeOf(node, 'column_name'));
	const string = () => stringOfToken(ctx, parts.find((part): part is CstToken => isTokenPart(part, 'STRING')) as CstToken);
	const where = () => {
		const expressions = nodePartsOf(node, 'expression');
		return buildExpression(ctx, expressions[expressions.length - 1]);
	};
	switch (verb) {
		case 'ADD': {
			const element =
				object === 'COLUMN'
					? buildColumnDeclaration(ctx, nodeOf(node, 'column_declaration'))
					: object === 'INDEX'
						? buildIndexDeclaration(ctx, nodeOf(node, 'index_declaration'))
						: object === 'PROJECTION'
							? buildProjectionDeclaration(ctx, nodeOf(node, 'projection_declaration'))
							: object === 'CONSTRAINT'
								? buildConstraintDeclaration(ctx, nodeOf(node, 'constraint_declaration'))
								: buildStatisticsDefinition(ctx, node);
			return createNodeOf(node, { kind: 'addElement', element, hasIfNotExists, position: buildPosition(ctx, node) });
		}
		case 'MODIFY': {
			if (object === 'COLUMN') {
				if (words.includes('ENUM')) return createNodeOf(node, { kind: 'addEnumValues', column: column(), hasIfExists, values: buildExpressionElements(ctx, findNode(node, 'element_list')) });
				if (words.includes('REMOVE')) {
					const property = parts[parts.length - 1];
					return createNodeOf(node, { kind: 'removeColumnProperty', column: column(), hasIfExists, property: ctx.source.slice(property.start, property.end).toUpperCase() });
				}
				if (words.includes('SETTING')) {
					const name = nameOf(ctx, nodeOf(node, 'name'));
					if (words.includes('RESET')) return createNodeOf(node, { kind: 'columnSettingChange', column: name, hasIfExists, settings: [], resets: nameListOf(ctx, findNode(node, 'name_list')) });
					return createNodeOf(node, { kind: 'columnSettingChange', column: name, hasIfExists, settings: buildSettingList(ctx, findNode(node, 'setting_list')), resets: [] });
				}
				return createNodeOf(node, { kind: 'modifyElement', element: buildColumnDeclaration(ctx, nodeOf(node, 'column_declaration')), hasIfExists, position: buildPosition(ctx, node) });
			}
			if (object === 'PROJECTION') return createNodeOf(node, { kind: 'modifyElement', element: buildProjectionDeclaration(ctx, nodeOf(node, 'projection_declaration')), hasIfExists, position: null });
			if (object === 'CONSTRAINT') return createNodeOf(node, { kind: 'modifyElement', element: buildConstraintDeclaration(ctx, nodeOf(node, 'constraint_declaration')), hasIfExists, position: null });
			if (object === 'STATISTICS') return createNodeOf(node, { kind: 'modifyElement', element: buildStatisticsDefinition(ctx, node), hasIfExists, position: null });
			if (object === 'ORDER' || object === 'SAMPLE') return createNodeOf(node, { kind: 'modifyTableExpression', property: object === 'ORDER' ? 'orderBy' : 'sampleBy', expression: buildExpression(ctx, nodeOf(node, 'expression')) });
			if (object === 'TTL') return createNodeOf(node, { kind: 'modifyTtl', ttl: itemsOf(nodeOf(node, 'ttl_list'), 'ttl_element').map((element) => buildTtlElement(ctx, element)) });
			if (object === 'SETTING') return createNodeOf(node, { kind: 'tableSettingChange', settings: buildSettingList(ctx, findNode(node, 'setting_list')), resets: [] });
			if (object === 'COMMENT') return createNodeOf(node, { kind: 'modifyComment', comment: string() });
			if (findNode(node, 'sql_security') !== null) return createNodeOf(node, { kind: 'modifySqlSecurity', security: buildSqlSecurity(ctx, nodeOf(node, 'sql_security')) });
			if (findNode(node, 'refresh_clause') !== null) return createNodeOf(node, { kind: 'modifyRefresh', refresh: buildRefresh(ctx, nodeOf(node, 'refresh_clause')) });
			break;
		}
		case 'RESET':
			return createNodeOf(node, { kind: 'tableSettingChange', settings: [], resets: nameListOf(ctx, findNode(node, 'name_list')) });
		case 'DROP':
		case 'CLEAR':
		case 'MATERIALIZE': {
			if (object === 'PARTITION' || object === 'PART' || object === 'DETACHED') return buildPartitionCommand(ctx, node, words);
			if (object === 'TTL') return createNodeOf(node, { kind: 'partsOperation', operation: 'materializeTtl', partitions: partitions() });
			const action = verb === 'DROP' ? 'drop' : verb === 'CLEAR' ? 'clear' : 'materialize';
			if (object === 'STATISTICS') return createNodeOf(node, { kind: 'alterElement', action, objectType: 'statistics', names: nameListOf(ctx, findNode(node, 'name_list')), hasIfExists, partitions: partitions() });
			return createNodeOf(node, { kind: 'alterElement', action, objectType: alterObjects[onlyWord(node)], names: [column()], hasIfExists, partitions: partitions() });
		}
		case 'ALTER': {
			const { constraints } = buildAttributes(ctx, findNode(node, 'column_attributes'));
			return createNodeOf(node, { kind: 'alterColumnType', column: nameOf(ctx, nodeOf(node, 'name')), hasIfExists, type: buildDataType(ctx, nodeOf(node, 'data_type')), constraints });
		}
		case 'RENAME': {
			const [from, to] = nodePartsOf(node, 'column_name');
			return createNodeOf(node, { kind: 'renameColumn', column: columnNameOf(ctx, from), newName: columnNameOf(ctx, to), hasIfExists });
		}
		case 'COMMENT':
			return createNodeOf(node, { kind: 'commentColumn', column: column(), hasIfExists, comment: string() });
		case 'REMOVE':
			return createNodeOf(node, { kind: 'removeTableProperty', property: object === 'TTL' ? 'ttl' : 'sampleBy' });
		case 'DELETE':
			return createNodeOf(node, { kind: 'deleteMutation', partitions: partitions(), where: where() });
		case 'UPDATE':
			return createNodeOf(node, { kind: 'updateMutation', assignments: buildAssignments(ctx, nodeOf(node, 'assignments')), partitions: partitions(), where: where() });
		case 'FORGET':
		case 'ATTACH':
		case 'DETACH':
		case 'REPLACE':
		case 'FETCH':
		case 'MOVE':
			return buildPartitionCommand(ctx, node, words);
		case 'FREEZE':
		case 'UNFREEZE': {
			const partition = findNode(node, 'partition');
			const name = parts.find((part): part is CstToken => isTokenPart(part, 'STRING'));
			return createNodeOf(node, { kind: 'freeze', isUnfreeze: verb === 'UNFREEZE', partition: partition === null ? null : buildPartition(ctx, partition), name: name === undefined ? null : stringOfToken(ctx, name) });
		}
		case 'APPLY':
			return createNodeOf(node, { kind: 'partsOperation', operation: object === 'DELETED' ? 'applyDeletedMask' : 'applyPatches', partitions: partitions() });
		case 'REWRITE':
			return createNodeOf(node, { kind: 'partsOperation', operation: 'rewriteParts', partitions: partitions() });
		case 'EXECUTE':
			return createNodeOf(node, { kind: 'executeCommand', name: nameOf(ctx, nodeOf(node, 'name')), arguments: buildExpressionElements(ctx, findNode(node, 'element_list')) });
	}
	throw unexpectedNode(node);
}

/** The word of the `alter_object` of a command. */
function onlyWord(node: CstNode): string {
	return (nodeOf(node, 'alter_object').children[0] as CstToken).kind;
}

function buildPartitionCommand(ctx: BuildContext, node: CstNode, words: readonly string[]): AlterAction {
	const verb = words[0];
	const actions: Readonly<Record<string, PartitionCommand['action']>> = { DROP: 'drop', FORGET: 'forget', ATTACH: 'attach', DETACH: 'detach', REPLACE: 'replace', FETCH: 'fetch', MOVE: 'move' };
	const action = actions[verb];
	const table = findNode(node, 'qualified_name');
	const string = partsOf(node).find((part): part is CstToken => isTokenPart(part, 'STRING'));
	const destinationWord = words.find((word) => ['DISK', 'VOLUME', 'TABLE', 'SHARD'].includes(word));
	const toIndex = partsOf(node).findIndex((part) => isTokenPart(part, 'TO'));
	const destination =
		action !== 'move' || destinationWord === undefined
			? null
			: createNodeOfAt(node, partsOf(node)[toIndex].start, node.end, {
					kind: 'moveDestination',
					destinationType: destinationWord.toLowerCase() as 'disk' | 'volume' | 'table' | 'shard',
					name: destinationWord === 'TABLE' || string === undefined ? null : stringOfToken(ctx, string),
					table: destinationWord === 'TABLE' && table !== null ? qualifiedNameOf(ctx, table) : null,
				});
	return createNodeOf(node, {
		kind: 'partitionCommand',
		action,
		isPart: words.includes('PART'),
		isDetached: words.includes('DETACHED'),
		partition: buildPartition(ctx, nodeOf(node, 'partition')),
		fromTable: action === 'move' || table === null ? null : qualifiedNameOf(ctx, table),
		fromPath: action === 'fetch' && string !== undefined ? stringOfToken(ctx, string) : null,
		destination,
	});
}

