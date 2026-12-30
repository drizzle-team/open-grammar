import {
	clausesOfKind,
	firstClause,
	repeatedClause,
	setOnce,
	singleClause,
} from '../../../../../shared/ast/clauses.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { NodeBase, QualifiedName } from '../../../../../shared/ast/node.ts';
import type { ReferentialAction } from '../../../../../shared/ast/tables.ts';
import type { CstNodes } from '../../generated/cst.ts';
import {
	type BuildContext,
	childOf,
	childrenOfKind,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	isFilled,
	matchProduction,
	nodeAt,
	productionOf,
	unexpectedNode,
	withRange,
	wordOf,
} from '../cst.ts';
import type { Expression, Type } from '../types/expressions.ts';
import type {
	AlterTableAction,
	ColumnClause,
	ColumnDefinition,
	ColumnGenerated,
	ColumnIdentity,
	Comment,
	ConstraintAttribute,
	CreateTrigger,
	DropObjectType,
	Persistence,
	SequenceOptions,
	TableConstraint,
	TableLike,
	TableOptions,
} from '../types/tables.ts';
import { buildIndexElement } from './dml.ts';
import { buildExpression, buildExpressionList, buildOptionalExpression, buildSignedNumber } from './expressions.ts';
import { buildSortList } from './functions.ts';
import { attributeNames, buildColumnList, buildQualifiedName } from './names.ts';
import { buildSelectStatement } from './queries.ts';
import { buildOptionalType, buildSimpleType, buildType } from './types.ts';
import { buildExecute } from './utility.ts';
import { buildDefinitionOptions, buildRelationOptions, option, wordValue } from './utility.ts';

/** `OptTemp`, `opt_persist` and `SchemaTemporary`. */
export function persistenceOf(node: CstNodes['OptTemp'] | null): Persistence | null {
	if (node === null || node.children.length === 0) return null;
	if (hasToken(node, 'UNLOGGED')) return 'unlogged';
	if (hasToken(node, 'PERSISTENT')) return 'persistent';
	return 'temporary';
}

function constraintAttributes(node: CstNodes['ConstraintAttributeSpec'] | null): ConstraintAttribute[] {
	if (node === null) return [];
	return childrenOfKind(node, 'ConstraintAttributeElem').map(attributeOf);
}

function attributeOf(node: CstNodes['ConstraintAttributeElem' | 'ConstraintAttr']): ConstraintAttribute {
	if (hasToken(node, 'VALID')) return 'notValid';
	if (hasToken(node, 'INHERIT')) return 'noInherit';
	if (hasToken(node, 'DEFERRED')) return 'initiallyDeferred';
	if (hasToken(node, 'IMMEDIATE')) return 'initiallyImmediate';
	return hasToken(node, 'NOT') ? 'notDeferrable' : 'deferrable';
}

function referentialAction(node: CstNodes['key_update' | 'key_delete'] | null): ReferentialAction {
	if (node === null) return 'noAction';
	const action = childOf(node, 'key_action');
	if (hasToken(action, 'RESTRICT')) return 'restrict';
	if (hasToken(action, 'CASCADE')) return 'cascade';
	if (hasToken(action, 'NULL_P')) return 'setNull';
	if (hasToken(action, 'DEFAULT')) return 'setDefault';
	return 'noAction';
}

function matchOf(node: CstNodes['key_match']): 'full' | 'partial' | 'simple' {
	return hasToken(node, 'FULL') ? 'full' : hasToken(node, 'PARTIAL') ? 'partial' : 'simple';
}

/** `REFERENCES table [(columns)] [MATCH ...] [ON UPDATE ...] [ON DELETE ...]`. */
function foreignKeyParts(
	ctx: BuildContext,
	node: CstNodes['ColConstraintElem' | 'ConstraintElem'],
): {
	referencedTable: QualifiedName;
	referencedColumns: string[];
	match: 'full' | 'partial' | 'simple';
	onUpdate: ReferentialAction;
	onDelete: ReferentialAction;
} {
	const actions = childOf(node, 'key_actions');
	return {
		referencedTable: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		referencedColumns: buildColumnList(ctx, childOf(node, 'opt_column_list')),
		match: matchOf(childOf(node, 'key_match')),
		onUpdate: referentialAction(findChild(actions, 'key_update')),
		onDelete: referentialAction(findChild(actions, 'key_delete')),
	};
}

type SequenceOptionFields = {
	-readonly [Name in Exclude<keyof SequenceOptions, keyof NodeBase | 'kind'>]: SequenceOptions[Name];
};

function createSequenceOptionFields(): SequenceOptionFields {
	return {
		dataType: null,
		startValue: null,
		restart: null,
		increment: null,
		minValue: null,
		maxValue: null,
		cache: null,
		isCyclic: null,
		ownedBy: null,
		sequenceName: null,
	};
}

/** Sets the field of a `SeqOptElem`. DuckDB rejects each repeated option. */
function readSequenceOption(ctx: BuildContext, node: CstNodes['SeqOptElem'], fields: SequenceOptionFields): void {
	const { text, matched } = matchProduction(ctx, node);
	const value = (): Expression | null => {
		const numeric = findChild(node, 'NumericOnly');
		return numeric === null ? buildOptionalExpression(ctx, node) : buildSignedNumber(ctx, numeric);
	};
	switch (text) {
		case 'AS SimpleTypename':
			return setOnce(fields, 'dataType', buildSimpleType(ctx, childOf(matched, 'SimpleTypename')), 'AS');
		case 'CACHE NumericOnly':
			return setOnce(fields, 'cache', value(), 'CACHE');
		case 'CYCLE':
		case 'NO CYCLE':
			return setOnce(fields, 'isCyclic', text === 'CYCLE', 'CYCLE');
		case 'NO MAXVALUE':
		case 'MAXVALUE a_expr':
			return setOnce(fields, 'maxValue', value() ?? 'none', 'MAXVALUE');
		case 'NO MINVALUE':
		case 'MINVALUE a_expr':
			return setOnce(fields, 'minValue', value() ?? 'none', 'MINVALUE');
		case 'OWNED BY any_name':
			return setOnce(fields, 'ownedBy', buildQualifiedName(ctx, childOf(matched, 'any_name')), 'OWNED BY');
		case 'SEQUENCE NAME_P any_name':
			return setOnce(fields, 'sequenceName', buildQualifiedName(ctx, childOf(matched, 'any_name')), 'SEQUENCE NAME');
		case 'RESTART':
		case 'RESTART opt_with NumericOnly':
			return setOnce(fields, 'restart', value() ?? 'start', 'RESTART');
		case 'INCREMENT opt_by a_expr':
			return setOnce(fields, 'increment', value(), 'INCREMENT');
		case 'START opt_with a_expr':
			return setOnce(fields, 'startValue', value(), 'START');
		default:
			throw unexpectedNode(node);
	}
}

function buildSequenceOptions(ctx: BuildContext, node: CstNodes['SeqOptList']): SequenceOptions {
	const fields = createSequenceOptionFields();
	for (const item of childrenOfKind(node, 'SeqOptElem')) readSequenceOption(ctx, item, fields);
	return createNode(node, 'sequenceOptions', fields);
}

/** `OptSeqOptList` and `OptParenthesizedSeqOptList`. The result is null without options. */
function buildOptionalSequenceOptions(
	ctx: BuildContext,
	node: CstNodes['OptSeqOptList' | 'OptParenthesizedSeqOptList'],
): SequenceOptions | null {
	const list = findChild(node, 'SeqOptList');
	return list === null ? null : buildSequenceOptions(ctx, list);
}

/** `ColConstraintElem` with the name of `CONSTRAINT name`, but not `USING COMPRESSION`. */
function buildColumnClause(
	ctx: BuildContext,
	node: CstNodes['ColConstraintElem'],
	name: string | null,
	attributes: readonly ConstraintAttribute[],
): ColumnClause {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'NOT NULL_P':
			return createNode(node, 'columnNotNull', { name });
		case 'NULL_P':
			return createNode(node, 'columnNull', { name });
		case 'UNIQUE opt_definition':
			return createNode(node, 'columnUnique', {
				name,
				options: buildDefinitionOptions(ctx, childOf(matched, 'opt_definition')),
				attributes,
			});
		case 'PRIMARY KEY opt_definition':
			return createNode(node, 'columnPrimaryKey', {
				name,
				options: buildDefinitionOptions(ctx, childOf(matched, 'opt_definition')),
				attributes,
			});
		case 'CHECK_P ( a_expr ) opt_no_inherit':
			return createNode(node, 'columnCheck', {
				name,
				expression: buildExpression(ctx, childOf(matched, 'a_expr')),
				isInheritable: !isFilled(childOf(matched, 'opt_no_inherit')),
			});
		case 'DEFAULT b_expr':
			return createNode(node, 'columnDefault', { name, expression: buildExpression(ctx, childOf(matched, 'b_expr')) });
		case 'REFERENCES qualified_name opt_column_list key_match key_actions': {
			const parts = foreignKeyParts(ctx, node);
			return createNode(node, 'columnForeignKey', {
				name,
				table: parts.referencedTable,
				columns: parts.referencedColumns,
				match: parts.match,
				onUpdate: parts.onUpdate,
				onDelete: parts.onDelete,
				attributes,
			});
		}
		default:
			throw unexpectedNode(node);
	}
}

/** `GeneratedConstraintElem`. `GENERATED BY DEFAULT AS (expression)` is the same column as `GENERATED ALWAYS`. */
function buildGenerated(
	ctx: BuildContext,
	node: CstNodes['GeneratedConstraintElem'],
): ColumnGenerated | ColumnIdentity {
	const expression = findChild(node, 'a_expr');
	if (expression === null) {
		return createNode(node, 'columnIdentity', {
			name: null,
			generation: hasToken(childOf(node, 'generated_when'), 'ALWAYS') ? 'always' : 'byDefault',
			options: buildOptionalSequenceOptions(ctx, childOf(node, 'OptParenthesizedSeqOptList')),
		});
	}
	const storage = findChild(childOf(node, 'opt_GeneratedColumnType'), 'GeneratedColumnType');
	return createNode(node, 'columnGenerated', {
		name: null,
		expression: buildExpression(ctx, expression),
		storage: storage !== null && hasToken(storage, 'STORED') ? 'stored' : 'virtual',
	});
}

/**
 * The clauses of a column with its collation and its compression, of which the last one counts. An attribute such as `DEFERRABLE` is part of the clause
 * that it follows. Only the legacy parser reads attributes.
 */
function buildColumnClauses(
	ctx: BuildContext,
	nodes: readonly CstNodes['ColConstraint'][],
): { clauses: ColumnClause[]; collation: QualifiedName | null; compression: string | null } {
	const clauses: ColumnClause[] = [];
	let collation: QualifiedName | null = null;
	let compression: string | null = null;
	for (const [index, node] of nodes.entries()) {
		const element = findChild(node, 'ColConstraintElem');
		if (element === null) {
			if (!hasToken(node, 'COLLATE')) continue;
			if (collation !== null) throw repeatedClause('COLLATE');
			collation = buildQualifiedName(ctx, childOf(node, 'any_name'));
		} else if (hasToken(element, 'COMPRESSION')) {
			compression = wordOf(ctx, childOf(element, 'name'));
		} else {
			const attributes: CstNodes['ConstraintAttr'][] = [];
			for (let next = index + 1; next < nodes.length; next++) {
				const attribute = findChild(nodes[next], 'ConstraintAttr');
				if (attribute === null) break;
				attributes.push(attribute);
			}
			const name = findChild(node, 'name');
			const clause = buildColumnClause(
				ctx,
				element,
				name === null ? null : wordOf(ctx, name),
				attributes.map(attributeOf),
			);
			clauses.push(
				name === null && attributes.length === 0
					? clause
					: withRange(clause, name === null ? clause.start : node.start, attributes.at(-1)?.end ?? clause.end),
			);
		}
	}
	return { clauses, collation, compression };
}

/** `ColId regularColumnDef`, `ColId generatedColumnDef` and `ColId ColConstraint ColQualList`, with the name already read. */
function buildColumnBody(
	ctx: BuildContext,
	node: CstNodes['columnDef' | 'qualifiedColumnDef'],
	name: string,
	definition: CstNodes['regularColumnDef' | 'generatedColumnDef' | 'ColConstraint'],
): ColumnDefinition {
	const parts: CstNodes['ColConstraint'][] = [];
	let type: Type | null = null;
	let generated: ColumnGenerated | ColumnIdentity | null = null;
	if (definition.kind === 'regularColumnDef') type = buildType(ctx, childOf(definition, 'Typename'));
	else if (definition.kind === 'generatedColumnDef') {
		type = buildOptionalType(ctx, childOf(definition, 'opt_Typename'));
		generated = buildGenerated(ctx, childOf(definition, 'GeneratedConstraintElem'));
	} else parts.push(definition);
	const list = definition.kind === 'ColConstraint' ? childOf(node, 'ColQualList') : childOf(definition, 'ColQualList');
	parts.push(...childrenOfKind(list, 'ColConstraint'));
	const { clauses, collation, compression } = buildColumnClauses(ctx, parts);
	return createNode(node, 'columnDefinition', {
		name,
		type,
		collation,
		compression,
		default: singleClause(clauses, 'columnDefault', 'DEFAULT'),
		generated: generated?.kind === 'columnGenerated' ? generated : null,
		identity: generated?.kind === 'columnIdentity' ? generated : null,
		notNull: firstClause(clauses, 'columnNotNull'),
		explicitNull: firstClause(clauses, 'columnNull'),
		checks: clausesOfKind(clauses, 'columnCheck'),
		primaryKey: singleClause(clauses, 'columnPrimaryKey', 'PRIMARY KEY'),
		unique: firstClause(clauses, 'columnUnique'),
		references: clausesOfKind(clauses, 'columnForeignKey'),
	});
}

/** `columnDef`. */
export function buildColumnDefinition(ctx: BuildContext, node: CstNodes['columnDef']): ColumnDefinition {
	return buildColumnBody(ctx, node, wordOf(ctx, childOf(node, 'ColId')), nodeAt(node, 1));
}

/** `TableConstraint`. */
export function buildTableConstraint(ctx: BuildContext, node: CstNodes['TableConstraint']): TableConstraint {
	const nameNode = findChild(node, 'name');
	const name = nameNode === null ? null : wordOf(ctx, nameNode);
	const element = childOf(node, 'ConstraintElem');
	const attributes = constraintAttributes(findChild(element, 'ConstraintAttributeSpec'));
	const columns = buildColumnList(ctx, findChild(element, 'columnList_opt_comma'));
	const index = findChild(element, 'ExistingIndex');
	const indexName = index === null ? null : wordOf(ctx, childOf(index, 'index_name'));
	const options = buildDefinitionOptions(ctx, findChild(element, 'opt_definition'));
	if (hasToken(element, 'CHECK_P')) {
		return createNode(node, 'checkConstraint', {
			name,
			expression: buildExpression(ctx, childOf(element, 'a_expr')),
			attributes,
		});
	}
	if (hasToken(element, 'UNIQUE')) {
		return createNode(node, 'uniqueConstraint', { name, columns, index: indexName, options, attributes });
	}
	if (hasToken(element, 'PRIMARY')) {
		return createNode(node, 'primaryKeyConstraint', { name, columns, index: indexName, options, attributes });
	}
	return createNode(node, 'foreignKeyConstraint', { name, columns, ...foreignKeyParts(ctx, element), attributes });
}

const likeOptions: Readonly<
	Record<string, 'comments' | 'constraints' | 'defaults' | 'identity' | 'indexes' | 'statistics' | 'storage' | 'all'>
> = {
	COMMENTS: 'comments',
	CONSTRAINTS: 'constraints',
	DEFAULTS: 'defaults',
	IDENTITY_P: 'identity',
	INDEXES: 'indexes',
	STATISTICS: 'statistics',
	STORAGE: 'storage',
	ALL: 'all',
};

function buildTableLike(ctx: BuildContext, node: CstNodes['TableLikeClause']): TableLike {
	const list = childOf(node, 'TableLikeOptionList');
	const options = [];
	const children = list.children;
	for (let index = 0; index < children.length; index++) {
		const child = children[index];
		if (child.type !== 'node' || child.kind !== 'TableLikeOption') continue;
		const word = children[index - 1];
		const token = child.children[0];
		options.push(
			createNodeAt(child, word.start, child.end, 'tableLikeOption', {
				isIncluded: word.type === 'token' && word.kind === 'INCLUDING',
				option: likeOptions[token.type === 'token' ? token.kind : ''] ?? 'all',
			}),
		);
	}
	return createNode(node, 'tableLike', { table: buildQualifiedName(ctx, childOf(node, 'qualified_name')), options });
}

/** `OptTableElementList`. */
function buildTableElements(
	ctx: BuildContext,
	node: CstNodes['OptTableElementList'],
): { columns: ColumnDefinition[]; constraints: TableConstraint[]; likes: TableLike[] } {
	const columns: ColumnDefinition[] = [];
	const constraints: TableConstraint[] = [];
	const likes: TableLike[] = [];
	const list = findChild(node, 'TableElementList');
	for (const item of list === null ? [] : childrenOfKind(list, 'TableElement')) {
		const element = nodeAt(item, 0);
		if (element.kind === 'columnDef') columns.push(buildColumnDefinition(ctx, element));
		else if (element.kind === 'TableConstraint') constraints.push(buildTableConstraint(ctx, element));
		else likes.push(buildTableLike(ctx, element));
	}
	return { columns, constraints, likes };
}

/** The options of a created table: persistence, OR REPLACE, PARTITIONED BY, SORTED BY, WITH (...) and ON COMMIT. */
function tableOptions(
	ctx: BuildContext,
	statement: CstNodes['CreateAsStmt' | 'CreateStmt' | 'ExecuteStmt'],
	target: CstNodes['create_as_target' | 'CreateStmt'],
): TableOptions {
	const partitioned: Expression[] = [];
	const sorted: Expression[] = [];
	const extra = findChild(target, 'OptPartitionSortedOptions');
	if (extra !== null) {
		for (const item of childrenOfKind(extra, 'OptPartitionSortedOption')) {
			(hasToken(item, 'PARTITIONED') ? partitioned : sorted).push(
				...buildExpressionList(ctx, childOf(item, 'expr_list_opt_comma')),
			);
		}
	}
	const withNode = findChild(target, 'OptWith');
	const commit = findChild(target, 'OnCommitOption');
	return {
		persistence: persistenceOf(findChild(statement, 'OptTemp')),
		hasOrReplace: hasToken(statement, 'REPLACE'),
		partitionedBy: partitioned,
		sortedBy: sorted,
		options: withNode === null ? [] : buildRelationOptions(ctx, findChild(withNode, 'reloptions')),
		onCommit: commit === null || commit.children.length === 0
			? null
			: hasToken(commit, 'DROP')
			? 'drop'
			: hasToken(commit, 'DELETE_P')
			? 'deleteRows'
			: 'preserveRows',
	};
}

export function buildCreateTable(ctx: BuildContext, node: CstNodes['CreateStmt']) {
	return createNode(node, 'createTable', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		...buildTableElements(ctx, childOf(node, 'OptTableElementList')),
		...tableOptions(ctx, node, node),
	});
}

/** `opt_with_data`: false for `WITH NO DATA`. */
function hasData(node: CstNodes['opt_with_data'] | null): boolean {
	return node === null || !hasToken(node, 'NO');
}

export function buildCreateTableAs(ctx: BuildContext, node: CstNodes['CreateAsStmt']) {
	const target = childOf(node, 'create_as_target');
	return createNode(node, 'createTableAs', {
		name: buildQualifiedName(ctx, childOf(target, 'qualified_name')),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		query: buildSelectStatement(ctx, childOf(node, 'SelectStmt')),
		...tableOptions(ctx, node, target),
		columns: buildColumnList(ctx, childOf(target, 'opt_column_list')),
		hasData: hasData(findChild(node, 'opt_with_data')),
	});
}

export function buildCreateTableAsExecute(
	ctx: BuildContext,
	node: CstNodes['ExecuteStmt'],
	execute: CstNodes['ExecuteStmt'],
) {
	const target = childOf(node, 'create_as_target');
	return createNode(node, 'createTableAsExecute', {
		name: buildQualifiedName(ctx, childOf(target, 'qualified_name')),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		...tableOptions(ctx, node, target),
		columns: buildColumnList(ctx, childOf(target, 'opt_column_list')),
		execute: buildExecute(ctx, execute),
		hasData: hasData(findChild(node, 'opt_with_data')),
	});
}

/** `ViewStmt`. */
export function buildCreateView(ctx: BuildContext, node: CstNodes['ViewStmt']) {
	const columns = findChild(node, 'opt_column_list') ?? findChild(node, 'columnList');
	const check = childOf(node, 'opt_check_option');
	return createNode(node, 'createView', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		columns: columns === null ? [] : buildColumnList(ctx, columns),
		query: buildSelectStatement(ctx, childOf(node, 'SelectStmt')),
		persistence: persistenceOf(childOf(node, 'OptTemp')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		isRecursive: hasToken(node, 'RECURSIVE'),
		isSecure: hasToken(node, 'SECURE'),
		options: buildRelationOptions(ctx, childOf(node, 'opt_reloptions')),
		checkOption: check.children.length === 0 ? null : hasToken(check, 'LOCAL') ? 'local' : 'cascaded',
	});
}

/** `IndexStmt`. */
export function buildCreateIndex(ctx: BuildContext, node: CstNodes['IndexStmt']) {
	const name = findChild(node, 'opt_index_name') ?? findChild(node, 'index_name');
	const method = childOf(node, 'access_method_clause');
	return createNode(node, 'createIndex', {
		isUnique: isFilled(childOf(node, 'opt_unique')),
		table: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		elements: childrenOfKind(childOf(node, 'index_params'), 'index_elem').map((item) => buildIndexElement(ctx, item)),
		name: name === null || name.children.length === 0 ? null : wordOf(ctx, name),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		isTemporary: findChild(node, 'SchemaTemporary') !== null,
		isConcurrent: isFilled(childOf(node, 'opt_concurrently')),
		method: method.children.length === 0 ? null : wordOf(ctx, childOf(method, 'access_method')),
		options: buildRelationOptions(ctx, childOf(node, 'opt_reloptions')),
		where: buildOptionalExpression(ctx, childOf(node, 'where_clause')),
	});
}

export function buildCreateSequence(ctx: BuildContext, node: CstNodes['CreateSeqStmt']) {
	return createNode(node, 'createSequence', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		persistence: persistenceOf(findChild(node, 'OptTemp')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		options: buildOptionalSequenceOptions(ctx, childOf(node, 'OptSeqOptList')),
	});
}

export function buildAlterSequence(ctx: BuildContext, node: CstNodes['AlterSeqStmt']) {
	return createNode(node, 'alterSequence', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		hasIfExists: hasToken(node, 'EXISTS'),
		options: buildSequenceOptions(ctx, childOf(node, 'SeqOptList')),
	});
}

/** `CreateSchemaStmt`. The name can have a catalog: `catalog.schema`. */
export function buildCreateSchema(ctx: BuildContext, node: CstNodes['CreateSchemaStmt']) {
	const name = buildQualifiedName(ctx, childOf(node, 'qualified_name'));
	const options = findChild(node, 'SchemaOptions')
		?? findChild(findChild(node, 'CreateSchemaStmt_optional_SchemaOptions') ?? node, 'SchemaOptions');
	const elements = findChild(node, 'OptSchemaEltList');
	return createNode(node, 'createSchema', {
		name: name[name.length - 1],
		qualifier: name.slice(0, -1),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		hasOrReplace: hasToken(node, 'REPLACE'),
		isTemporary: findChild(node, 'SchemaTemporary') !== null,
		options: options === null ? [] : buildRelationOptions(ctx, childOf(options, 'reloptions')),
		elements: elements === null
			? []
			: childrenOfKind(elements, 'schema_stmt').map((item) => {
				const statement = nodeAt(item, 0);
				switch (statement.kind) {
					case 'CreateStmt':
						return buildCreateTable(ctx, statement);
					case 'IndexStmt':
						return buildCreateIndex(ctx, statement);
					case 'CreateSeqStmt':
						return buildCreateSequence(ctx, statement);
					default:
						return buildCreateView(ctx, statement);
				}
			}),
	});
}

/** `param_list` of a macro. `=>` is `:=`. */
function buildMacroParameters(ctx: BuildContext, node: CstNodes['param_list']) {
	const list = findChild(node, 'MacroParameterList');
	if (list === null) return [];
	return childrenOfKind(list, 'MacroParameter').map((item) =>
		createNode(item, 'macroParameter', {
			name: wordOf(ctx, childOf(item, 'param_name')),
			type: buildOptionalType(ctx, childOf(item, 'opt_Typename')),
			defaultValue: buildOptionalExpression(ctx, item),
		})
	);
}

/** `CreateFunctionStmt`: a macro with one or more definitions. `FUNCTION` is `MACRO`. */
export function buildCreateMacro(ctx: BuildContext, node: CstNodes['CreateFunctionStmt']) {
	const tableList = findChild(node, 'table_macro_list');
	const definitions = tableList !== null
		? [
			...childrenOfKind(tableList, 'table_macro_definition'),
			...childrenOfKind(
				findChild(tableList, 'table_macro_list_internal') ?? tableList,
				'table_macro_definition_parens',
			),
		].map((item) =>
			createNode(item, 'macroDefinition', {
				parameters: buildMacroParameters(ctx, childOf(item, 'param_list')),
				body: buildSelectStatement(ctx, findChild(item, 'select_no_parens') ?? childOf(item, 'select_with_parens')),
			})
		)
		: childrenOfKind(childOf(node, 'macro_definition_list'), 'macro_definition').map((item) =>
			createNode(item, 'macroDefinition', {
				parameters: buildMacroParameters(ctx, childOf(item, 'param_list')),
				body: buildExpression(ctx, childOf(item, 'a_expr')),
			})
		);
	return createNode(node, 'createMacro', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		persistence: persistenceOf(childOf(node, 'OptTemp')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		isTableMacro: tableList !== null,
		definitions,
	});
}

/** `EnumArrayBounds` around an enum type, which nest once per bound. */
function withEnumBounds(
	ctx: BuildContext,
	element: Type,
	node: CstNodes['create_type_value_optional_EnumArrayBounds'] | null,
): Type {
	if (node === null || node.children.length === 0) return element;
	const levels: CstNodes['EnumArrayBounds'][] = [];
	for (
		let current: CstNodes['EnumArrayBounds'] | null = childOf(node, 'EnumArrayBounds');
		current !== null;
		current = findChild(current, 'EnumArrayBounds')
	) levels.unshift(current);
	let result = element;
	for (const level of levels) {
		const size = findChild(level, 'a_expr');
		result = size === null
			? createNodeAt(level, element.start, level.end, 'listType', { elementType: result })
			: createNodeAt(level, element.start, level.end, 'arrayType', {
				elementType: result,
				size: buildExpression(ctx, size),
			});
	}
	return result;
}

/** `CreateTypeStmt`. */
export function buildCreateType(ctx: BuildContext, node: CstNodes['CreateTypeStmt']) {
	const value = childOf(node, 'create_type_value');
	let type: Type;
	const typename = findChild(value, 'Typename');
	if (typename !== null) type = buildType(ctx, typename);
	else {
		const query = findChild(value, 'select_with_parens');
		const values = findChild(value, 'opt_expr_list_opt_comma');
		const bounds = findChild(value, 'create_type_value_optional_EnumArrayBounds');
		const end = bounds === null || bounds.children.length === 0 ? value.end : bounds.start;
		const enumType = createNodeAt(value, value.start, end, 'enumType', {
			values: values === null || values.children.length === 0 ? [] : buildExpressionList(ctx, nodeAt(values, 0)),
			query: query === null ? null : buildSelectStatement(ctx, query),
		});
		type = withEnumBounds(ctx, enumType, bounds);
	}
	return createNode(node, 'createType', {
		name: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		persistence: persistenceOf(childOf(node, 'OptTemp')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		type,
	});
}

function secretPersistence(node: CstNodes['CreateSecretStmt' | 'DropSecretStmt']): 'temporary' | 'persistent' | null {
	const word = childOf(node, 'opt_persist');
	if (word.children.length === 0) return null;
	return hasToken(word, 'PERSISTENT') ? 'persistent' : 'temporary';
}

/** `CreateSecretStmt`. */
export function buildCreateSecret(ctx: BuildContext, node: CstNodes['CreateSecretStmt']) {
	const name = childOf(node, 'opt_secret_name');
	const storage = childOf(node, 'opt_storage_specifier');
	return createNode(node, 'createSecret', {
		name: name.children.length === 0 ? null : wordOf(ctx, name),
		persistence: secretPersistence(node),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		storage: storage.children.length === 0 ? null : wordOf(ctx, childOf(storage, 'ColId')),
		options: childrenOfKind(childOf(node, 'create_secret_generic_opt_list'), 'create_secret_generic_opt_elem').map((
			item,
		) =>
			option(
				item,
				wordOf(ctx, childOf(item, 'ColLabel')),
				buildExpression(ctx, childOf(childOf(item, 'create_secret_generic_opt_arg'), 'a_expr')),
			)
		),
	});
}

/** `DropSecretStmt`. */
export function buildDropSecret(ctx: BuildContext, node: CstNodes['DropSecretStmt']) {
	const storage = childOf(node, 'opt_storage_drop_specifier');
	return createNode(node, 'dropSecret', {
		name: wordOf(ctx, childOf(node, 'ColId')),
		persistence: secretPersistence(node),
		hasIfExists: hasToken(node, 'EXISTS'),
		storage: storage.children.length === 0 ? null : wordOf(ctx, childOf(storage, 'ColId')),
		behavior: hasToken(node, 'CASCADE') ? 'cascade' : hasToken(node, 'RESTRICT') ? 'restrict' : null,
	});
}

/** `CreateTriggerStmt`. */
export function buildCreateTrigger(
	ctx: BuildContext,
	node: CstNodes['CreateTriggerStmt'],
	buildBody: (
		node: CstNodes['InsertStmt' | 'UpdateStmt' | 'DeleteStmt' | 'MergeIntoStmt'],
	) => CreateTrigger['body'],
) {
	const definition = childOf(node, 'TriggerDefinition');
	const timing = childOf(definition, 'TriggerTiming');
	const event = childOf(definition, 'TriggerEvent');
	const columns = findChild(event, 'TriggerEvent_ColId_list');
	const referencing = findFilledChild(
		childOf(definition, 'TriggerDefinition_optional_TriggerReferencing'),
		'TriggerReferencing',
	);
	const forEach = findFilledChild(childOf(definition, 'TriggerDefinition_optional_TriggerForEach'), 'TriggerForEach');
	return createNode(node, 'createTrigger', {
		table: buildQualifiedName(ctx, childOf(definition, 'qualified_name')),
		name: wordOf(ctx, childOf(definition, 'ColId')),
		persistence: persistenceOf(childOf(node, 'OptTemp')),
		hasOrReplace: hasToken(node, 'REPLACE'),
		hasIfNotExists: hasToken(node, 'EXISTS'),
		timing: hasToken(timing, 'BEFORE') ? 'before' : hasToken(timing, 'AFTER') ? 'after' : 'insteadOf',
		event: hasToken(event, 'INSERT') ? 'insert' : hasToken(event, 'DELETE_P') ? 'delete' : 'update',
		columns: columns === null ? [] : childrenOfKind(columns, 'ColId').map((item) => wordOf(ctx, item)),
		referencing: referencing === null
			? []
			: childrenOfKind(childOf(referencing, 'TriggerReferencing_TriggerReferencingItem_list'), 'TriggerReferencingItem')
				.map((item) =>
					createNode(item, 'triggerReference', {
						isNew: hasToken(item, 'NEW'),
						name: wordOf(ctx, childOf(item, 'ColId')),
					})
				),
		forEach: forEach === null ? null : hasToken(forEach, 'ROW') ? 'row' : 'statement',
		body: buildBody(nodeAt(childOf(definition, 'TriggerBody'), 0)),
	});
}

const dropTypes: Readonly<Record<string, DropObjectType>> = {
	TABLE: 'table',
	SEQUENCE: 'sequence',
	FUNCTION: 'function',
	MACRO: 'macro',
	'MACRO TABLE': 'macroTable',
	VIEW: 'view',
	'MATERIALIZED VIEW': 'materializedView',
	INDEX: 'index',
	'FOREIGN TABLE': 'foreignTable',
	COLLATION: 'collation',
	CONVERSION_P: 'conversion',
	SCHEMA: 'schema',
	STATISTICS: 'statistics',
	'TEXT_P SEARCH PARSER': 'textSearchParser',
	'TEXT_P SEARCH DICTIONARY': 'textSearchDictionary',
	'TEXT_P SEARCH TEMPLATE': 'textSearchTemplate',
	'TEXT_P SEARCH CONFIGURATION': 'textSearchConfiguration',
	TYPE_P: 'type',
	'ACCESS METHOD': 'accessMethod',
	'EVENT TRIGGER': 'eventTrigger',
	EXTENSION: 'extension',
	'FOREIGN DATA_P WRAPPER': 'foreignDataWrapper',
	PUBLICATION: 'publication',
	SERVER: 'server',
	POLICY: 'policy',
	RULE: 'rule',
	TRIGGER: 'trigger',
};

function behaviorOf(node: CstNodes['opt_drop_behavior'] | null): 'cascade' | 'restrict' | null {
	if (node === null || node.children.length === 0) return null;
	return hasToken(node, 'CASCADE') ? 'cascade' : 'restrict';
}

/** `DropStmt`. */
export function buildDrop(ctx: BuildContext, node: CstNodes['DropStmt']) {
	const typeNode = findChild(node, 'drop_type_any_name') ?? findChild(node, 'drop_type_name')
		?? childOf(node, 'drop_type_name_on_any_name');
	const objectType = dropTypes[productionOf(ctx, typeNode)];
	if (objectType === undefined) throw unexpectedNode(typeNode);
	const anyNames = findChild(node, 'any_name_list');
	const names = findChild(node, 'name_list');
	const onName = findChild(node, 'any_name');
	let objects;
	if (anyNames !== null) {
		objects = childrenOfKind(anyNames, 'any_name').map((item) =>
			createNode(item, 'objectName', { name: buildQualifiedName(ctx, item) })
		);
	} else if (names !== null) {
		objects = childrenOfKind(names, 'name').map((item) =>
			createNode(item, 'objectName', { name: [wordOf(ctx, item)] })
		);
	} else {
		const name = childOf(node, 'name');
		objects = [createNode(name, 'objectName', { name: [wordOf(ctx, name)] })];
	}
	return createNode(node, 'drop', {
		hasIfExists: hasToken(node, 'EXISTS'),
		objectType,
		objects,
		table: names === null && anyNames === null && onName !== null ? buildQualifiedName(ctx, onName) : null,
		behavior: behaviorOf(findChild(node, 'opt_drop_behavior')),
	});
}

/** `DropExtensionRepositoryStmt` as a DROP of the object type `extensionRepository`. */
export function buildDropExtensionRepository(ctx: BuildContext, node: CstNodes['DropExtensionRepositoryStmt']) {
	const name = childOf(node, 'ExtensionRepositoryName');
	return createNode(node, 'drop', {
		hasIfExists: hasToken(node, 'EXISTS'),
		objectType: 'extensionRepository',
		objects: [createNode(name, 'objectName', { name: [extensionRepositoryName(ctx, name)] })],
		table: null,
		behavior: null,
	});
}

/** `ExtensionRepositoryName`: a dotted name as its text, or a word. */
export function extensionRepositoryName(ctx: BuildContext, node: CstNodes['ExtensionRepositoryName']): string {
	const dotted = findChild(node, 'DottedName');
	return dotted === null ? wordOf(ctx, node) : ctx.source.slice(dotted.start, dotted.end);
}

/** `qualified_column` of ALTER TABLE: the column and the fields of a struct column after it. */
function qualifiedColumn(ctx: BuildContext, node: CstNodes['qualified_column']): { column: string; path: string[] } {
	const list = findChild(node, 'qualify_list');
	return {
		column: wordOf(ctx, childOf(node, 'ColId')),
		path: list === null
			? []
			: childrenOfKind(list, 'qualify_el').map((item) => wordOf(ctx, childOf(item, 'attr_name'))),
	};
}

/** The column of `ALTER [COLUMN] name [indirection]`. */
function alteredColumn(ctx: BuildContext, node: CstNodes['alter_table_cmd']): { column: string; path: string[] } {
	const indirection = findChild(node, 'indirection');
	return {
		column: wordOf(ctx, childOf(node, 'ColId')),
		path: indirection === null ? [] : attributeNames(ctx, indirection),
	};
}

/** `alter_generic_options`. */
function genericOptionChanges(ctx: BuildContext, node: CstNodes['alter_generic_options']) {
	return childrenOfKind(childOf(node, 'alter_generic_option_list'), 'alter_generic_option_elem').map((item) => {
		const element = findChild(item, 'generic_option_elem');
		const action = hasToken(item, 'SET') ? 'set' : hasToken(item, 'DROP') ? 'drop' : 'add';
		if (element === null) {
			return createNode(item, 'genericOptionChange', {
				action,
				name: wordOf(ctx, childOf(item, 'generic_option_name')),
				value: null,
			});
		}
		return createNode(item, 'genericOptionChange', {
			action,
			name: wordOf(ctx, childOf(element, 'generic_option_name')),
			value: wordOf(ctx, childOf(element, 'generic_option_arg')),
		});
	});
}

/** `alter_table_cmd`. */
function buildAlterTableAction(ctx: BuildContext, node: CstNodes['alter_table_cmd']): AlterTableAction {
	const { text, matched } = matchProduction(ctx, node);
	const definition = findChild(node, 'qualifiedColumnDef');
	if (definition !== null) {
		const { column, path } = qualifiedColumn(ctx, childOf(definition, 'qualified_column'));
		const name = path.length === 0 ? column : path[path.length - 1];
		return createNode(node, 'addColumn', {
			column: buildColumnBody(ctx, definition, name, nodeAt(definition, 1)),
			path: path.length === 0 ? [] : [column, ...path.slice(0, -1)],
			hasIfNotExists: hasToken(node, 'EXISTS'),
		});
	}
	switch (text) {
		case 'SET PARTITIONED BY ( expr_list_opt_comma )':
		case 'RESET PARTITIONED BY':
			return createNode(node, 'setPartitionedBy', {
				expressions: text.startsWith('SET') ? buildExpressionList(ctx, childOf(matched, 'expr_list_opt_comma')) : [],
			});
		case 'SET SORTED BY ( sortby_list )':
		case 'RESET SORTED BY':
			return createNode(node, 'setSortedBy', {
				items: text.startsWith('SET') ? buildSortList(ctx, childOf(matched, 'sortby_list')) : [],
			});
		case 'DROP opt_column IF_P EXISTS qualified_column opt_drop_behavior':
		case 'DROP opt_column qualified_column opt_drop_behavior':
			return createNode(node, 'dropColumn', {
				...qualifiedColumn(ctx, childOf(matched, 'qualified_column')),
				hasIfExists: hasToken(matched, 'EXISTS'),
				behavior: behaviorOf(childOf(matched, 'opt_drop_behavior')),
			});
		case 'ADD_P TableConstraint':
			return createNode(node, 'addConstraint', {
				constraint: buildTableConstraint(ctx, childOf(matched, 'TableConstraint')),
			});
		case 'ALTER CONSTRAINT name ConstraintAttributeSpec':
		case 'VALIDATE CONSTRAINT name':
		case 'DROP CONSTRAINT IF_P EXISTS name opt_drop_behavior':
		case 'DROP CONSTRAINT name opt_drop_behavior':
			return createNode(node, 'constraintAction', {
				action: hasToken(matched, 'ALTER') ? 'alter' : hasToken(matched, 'VALIDATE') ? 'validate' : 'drop',
				name: wordOf(ctx, childOf(matched, 'name')),
				attributes: constraintAttributes(findChild(matched, 'ConstraintAttributeSpec')),
				hasIfExists: hasToken(matched, 'EXISTS'),
				behavior: behaviorOf(findChild(matched, 'opt_drop_behavior')),
			});
		case 'SET LOGGED':
		case 'SET UNLOGGED':
			return createNode(node, 'setTableOption', {
				action: hasToken(matched, 'LOGGED') ? 'logged' : 'unlogged',
				options: [],
			});
		case 'SET reloptions':
		case 'RESET reloptions':
			return createNode(node, 'setTableOption', {
				action: hasToken(matched, 'SET') ? 'set' : 'reset',
				options: buildRelationOptions(ctx, childOf(matched, 'reloptions')),
			});
		case 'alter_generic_options':
			return createNode(node, 'alterGenericOptions', {
				column: null,
				options: genericOptionChanges(ctx, nodeAt(matched, 0)),
			});
	}
	const { column, path } = alteredColumn(ctx, node);
	const defaultNode = findChild(node, 'alter_column_default');
	if (defaultNode !== null) {
		return createNode(node, 'alterColumnDefault', {
			column,
			path,
			expression: buildOptionalExpression(ctx, defaultNode),
		});
	}
	if (text.endsWith('DROP NOT NULL_P') || text.endsWith('SET NOT NULL_P')) {
		return createNode(node, 'alterColumnNotNull', { column, path, isNotNull: text.endsWith('SET NOT NULL_P') });
	}
	if (text.includes('TYPE_P opt_Typename')) {
		const type = buildOptionalType(ctx, childOf(node, 'opt_Typename'));
		const collation = childOf(node, 'opt_collate_clause');
		const using = childOf(node, 'alter_using');
		return createNode(node, 'alterColumnType', {
			column,
			path,
			type,
			collation: collation.children.length === 0 ? null : buildQualifiedName(ctx, childOf(collation, 'any_name')),
			using: buildOptionalExpression(ctx, using),
		});
	}
	switch (text) {
		case 'ALTER opt_column ColId SET STATISTICS SignedIconst':
			return createNode(node, 'alterColumnSetting', {
				column,
				setting: 'statistics',
				value: buildSignedNumber(ctx, childOf(matched, 'SignedIconst')),
				options: [],
			});
		case 'ALTER opt_column ColId SET STORAGE ColId': {
			const word = childrenOfKind(matched, 'ColId')[1];
			return createNode(node, 'alterColumnSetting', {
				column,
				setting: 'storage',
				value: wordValue(ctx, word),
				options: [],
			});
		}
		case 'ALTER opt_column ColId SET reloptions':
		case 'ALTER opt_column ColId RESET reloptions':
			return createNode(node, 'alterColumnSetting', {
				column,
				setting: hasToken(matched, 'SET') ? 'options' : 'resetOptions',
				value: null,
				options: buildRelationOptions(ctx, childOf(matched, 'reloptions')),
			});
		case 'ALTER opt_column ColId ADD_P GENERATED generated_when AS IDENTITY_P OptParenthesizedSeqOptList':
			return createNode(node, 'alterColumnIdentity', {
				column,
				action: 'add',
				generation: hasToken(childOf(matched, 'generated_when'), 'ALWAYS') ? 'always' : 'byDefault',
				options: buildOptionalSequenceOptions(ctx, childOf(matched, 'OptParenthesizedSeqOptList')),
				hasIfExists: false,
			});
		case 'ALTER opt_column ColId alter_identity_column_option_list': {
			const list = childOf(matched, 'alter_identity_column_option_list');
			const fields = createSequenceOptionFields();
			let generation: 'always' | 'byDefault' | null = null;
			for (const item of childrenOfKind(list, 'alter_identity_column_option')) {
				const when = findChild(item, 'generated_when');
				const element = findChild(item, 'SeqOptElem');
				if (when !== null) {
					if (generation !== null) throw repeatedClause('SET GENERATED');
					generation = hasToken(when, 'ALWAYS') ? 'always' : 'byDefault';
				} else if (element !== null) readSequenceOption(ctx, element, fields);
				else {
					const numeric = findChild(item, 'NumericOnly');
					setOnce(fields, 'restart', numeric === null ? 'start' : buildSignedNumber(ctx, numeric), 'RESTART');
				}
			}
			return createNode(node, 'alterColumnIdentity', {
				column,
				action: 'set',
				generation,
				options: createNode(list, 'sequenceOptions', fields),
				hasIfExists: false,
			});
		}
		case 'ALTER opt_column ColId DROP IDENTITY_P':
		case 'ALTER opt_column ColId DROP IDENTITY_P IF_P EXISTS':
			return createNode(node, 'alterColumnIdentity', {
				column,
				action: 'drop',
				generation: null,
				options: null,
				hasIfExists: hasToken(matched, 'EXISTS'),
			});
		case 'ALTER opt_column ColId alter_generic_options':
			return createNode(node, 'alterGenericOptions', {
				column,
				options: genericOptionChanges(ctx, childOf(matched, 'alter_generic_options')),
			});
		default:
			throw unexpectedNode(node);
	}
}

const alterObjectTypes: Readonly<Record<string, 'table' | 'view' | 'sequence' | 'index'>> = {
	TABLE: 'table',
	VIEW: 'view',
	SEQUENCE: 'sequence',
	INDEX: 'index',
};

function alterTarget(
	ctx: BuildContext,
	node: CstNodes['AlterTableStmt' | 'RenameStmt' | 'AlterObjectSchemaStmt'],
): { objectType: 'table' | 'view' | 'sequence' | 'index'; name: QualifiedName; hasIfExists: boolean } {
	const word = node.children[1];
	const objectType = word.type === 'token' ? alterObjectTypes[word.kind] : undefined;
	if (objectType === undefined) throw unexpectedNode(node);
	const relation = findChild(node, 'relation_expr');
	return {
		objectType,
		name: buildQualifiedName(ctx, childOf(relation ?? node, 'qualified_name')),
		hasIfExists: hasToken(node, 'EXISTS') && productionOf(ctx, node).includes('IF_P EXISTS'),
	};
}

/** `AlterTableStmt`. */
export function buildAlterTable(ctx: BuildContext, node: CstNodes['AlterTableStmt']) {
	return createNode(node, 'alterTable', {
		...alterTarget(ctx, node),
		actions: childrenOfKind(childOf(node, 'alter_table_cmds'), 'alter_table_cmd').map((item) =>
			buildAlterTableAction(ctx, item)
		),
	});
}

/** `AlterObjectSchemaStmt`: `ALTER ... SET SCHEMA name`. */
export function buildAlterObjectSchema(ctx: BuildContext, node: CstNodes['AlterObjectSchemaStmt']) {
	const schema = childOf(node, 'name');
	return createNode(node, 'alterTable', {
		...alterTarget(ctx, node),
		actions: [
			createNodeAt(node, node.children[node.children.length - 3].start, node.end, 'setSchema', {
				schema: wordOf(ctx, schema),
			}),
		],
	});
}

/** `RenameStmt` of a table, a view, a sequence or an index, and `ALTER SCHEMA name RENAME TO new`. */
export function buildRename(ctx: BuildContext, node: CstNodes['RenameStmt']) {
	const names = childrenOfKind(node, 'name');
	const newName = wordOf(ctx, names[names.length - 1]);
	const renameStart = node.children.findIndex((child) => child.type === 'token' && child.kind === 'RENAME');
	const start = node.children[renameStart].start;
	if (hasToken(node, 'SCHEMA')) {
		const schema = names[0];
		return createNode(node, 'alterSchema', {
			name: [wordOf(ctx, schema)],
			hasIfExists: false,
			action: createNodeAt(node, start, node.end, 'renameTable', { newName }),
		});
	}
	const target = alterTarget(ctx, node);
	const column = findChild(node, 'qualified_column');
	let action: AlterTableAction;
	if (column !== null) {
		action = createNodeAt(node, start, node.end, 'renameColumn', { ...qualifiedColumn(ctx, column), newName });
	} else if (hasToken(node, 'CONSTRAINT')) {
		action = createNodeAt(node, start, node.end, 'renameConstraint', { name: wordOf(ctx, names[0]), newName });
	} else action = createNodeAt(node, start, node.end, 'renameTable', { newName });
	return createNode(node, 'alterTable', { ...target, actions: [action] });
}

/** `AlterSchemaStmt`. */
export function buildAlterSchema(ctx: BuildContext, node: CstNodes['AlterSchemaStmt']) {
	const qualified = findChild(node, 'qualified_name');
	const name = qualified !== null
		? buildQualifiedName(ctx, qualified)
		: [wordOf(ctx, childOf(node, 'ColId')), ...attributeNames(ctx, childOf(node, 'indirection'))];
	const options = findChild(node, 'reloptions');
	const renameIndex = node.children.findIndex((child) =>
		child.type === 'token' && (child.kind === 'RENAME' || child.kind === 'SET' || child.kind === 'RESET')
	);
	const start = node.children[renameIndex].start;
	const action = options !== null
		? createNodeAt(node, start, node.end, 'setTableOption', {
			action: hasToken(node, 'RESET') ? 'reset' : 'set',
			options: buildRelationOptions(ctx, options),
		})
		: createNodeAt(node, start, node.end, 'renameTable', {
			newName: wordOf(ctx, findChild(node, 'name') ?? childOf(node, 'ColIdOrString')),
		});
	return createNode(node, 'alterSchema', { name, hasIfExists: hasToken(node, 'EXISTS'), action });
}

/** `AlterDatabaseStmt`. */
export function buildAlterDatabase(ctx: BuildContext, node: CstNodes['AlterDatabaseStmt']) {
	const names = childrenOfKind(node, 'ColId');
	const option = node.children.find((child) => child.type === 'token' && child.kind === 'IDENT');
	if (option === undefined) throw unexpectedNode(node);
	return createNode(node, 'alterDatabase', {
		name: wordOf(ctx, names[0]),
		hasIfExists: hasToken(node, 'EXISTS'),
		option: wordOf(ctx, option),
		value: wordOf(ctx, names[1]),
	});
}

const commentTypes: Readonly<Record<string, Comment['objectType']>> = {
	TABLE: 'table',
	SEQUENCE: 'sequence',
	FUNCTION: 'function',
	MACRO: 'macro',
	'MACRO TABLE': 'macroTable',
	VIEW: 'view',
	DATABASE: 'database',
	INDEX: 'index',
	SCHEMA: 'schema',
	TYPE_P: 'type',
};

/** `CommentOnStmt`. The column of `COMMENT ON COLUMN` is a name with its table before it. */
export function buildComment(ctx: BuildContext, node: CstNodes['CommentOnStmt']) {
	const value = childOf(node, 'comment_value');
	const text = value.children[0].type === 'node' ? wordOf(ctx, value) : null;
	const typeNode = findChild(node, 'comment_on_type_any_name');
	if (typeNode !== null) {
		const name = childOf(node, 'qualified_name');
		return createNode(node, 'comment', {
			objectType: commentTypes[productionOf(ctx, typeNode)] ?? 'table',
			object: createNode(name, 'objectName', { name: buildQualifiedName(ctx, name) }),
			comment: text,
		});
	}
	const column = buildExpression(ctx, childOf(node, 'a_expr'));
	if (column.kind !== 'columnReference') throw new AstBuildError('COMMENT ON COLUMN needs a column name.');
	return createNode(node, 'comment', {
		objectType: 'column',
		object: createNode(column.cst, 'objectName', { name: column.name }),
		comment: text,
	});
}
