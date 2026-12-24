import type { CstNodes } from '../../generated/cst.ts';
import { childrenOfKind, integerOf, nodeAt, wordOf, type BuildContext } from '../cst.ts';
import { childOf, createNode, findChild, findFilledChild, hasToken, matchProduction, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import type { DefinitionElement } from '../types/options.ts';
import type {
	CheckConstraint,
	ColumnCheck,
	ColumnConstraintAttribute,
	ColumnConstraintClause,
	ColumnConstraints,
	ColumnDefault,
	ColumnDefinition,
	ColumnGenerated,
	ColumnIdentity,
	ColumnNotNull,
	ColumnNull,
	ColumnPrimaryKey,
	ColumnForeignKey,
	ColumnUnique,
	ConstraintDeferral,
	DefaultPartitionBound,
	ExclusionConstraint,
	ExclusionElement,
	ForeignKeyConstraint,
	ForeignKeyMatch,
	HashPartitionBound,
	IdentityGeneration,
	ListPartitionBound,
	NotNullConstraint,
	PartitionBound,
	PrimaryKeyConstraint,
	RangePartitionBound,
	ReferentialAction,
	SequenceCycle,
	SequenceDataType,
	SequenceNameOption,
	SequenceNumberOption,
	SequenceOption,
	SequenceOwnedBy,
	SequencePersistence,
	TableConstraint,
	TableElement,
	TableLikeClause,
	TableLikeOption,
	UniqueConstraint,
} from '../types/tables.ts';
import { buildIndexElement } from './dml.ts';
import { buildExpression, buildExpressionList, buildStringLiteral } from './expressions.ts';
import { buildNameList, buildOperatorName, buildQualifiedName } from './names.ts';
import { buildDefinition, buildNumericOnly } from './options.ts';
import { buildSimpleTypeName, buildTypeName } from './type-names.ts';

/** Builds a columnDef, or a columnOptions of a typed table or a partition, which has no type. `WITH OPTIONS` adds nothing. */
export function buildColumnDefinition(ctx: BuildContext, node: CstNodes['columnDef' | 'columnOptions']): ColumnDefinition {
	if (node.kind !== 'columnDef' && node.kind !== 'columnOptions') throw unexpectedNode(node);
	const type = findChild(node, 'Typename');
	const storage = findFilledChild(node, 'opt_column_storage');
	const compression = findFilledChild(node, 'opt_column_compression');
	const options = findFilledChild(node, 'create_generic_options');
	const { constraints, collation } = buildColumnConstraints(ctx, childOf(node, 'ColQualList'));
	return createNode<ColumnDefinition>(node, {
		kind: 'columnDefinition',
		name: wordOf(ctx.source, childOf(node, 'ColId')),
		type: type === null ? null : buildTypeName(ctx, type),
		storage: storage === null ? null : buildKeywordOrName(ctx, nodeAt(storage, 0)),
		compression: compression === null ? null : buildKeywordOrName(ctx, nodeAt(compression, 0)),
		options: options === null ? [] : buildGenericOptions(ctx, childOf(options, 'generic_option_list')),
		collation,
		constraints,
	});
}

/** The value of column_storage or column_compression: the name, or `default` for DEFAULT. */
export function buildKeywordOrName(ctx: BuildContext, node: CstNodes['column_storage' | 'column_compression']): string {
	const name = findChild(node, 'ColId');
	return name === null ? 'default' : wordOf(ctx.source, name);
}

/** Builds a generic_option_list: `name 'value', ...`. */
export function buildGenericOptions(ctx: BuildContext, list: CstNodes['generic_option_list']): DefinitionElement[] {
	return childrenOfKind(list, 'generic_option_elem').map((item) =>
		createNode<DefinitionElement>(item, {
			kind: 'definitionElement',
			namespace: null,
			name: wordOf(ctx.source, childOf(item, 'generic_option_name')),
			value: buildStringLiteral(ctx, childOf(childOf(item, 'generic_option_arg'), 'Sconst')),
		}),
	);
}

/** Builds an OptTableElementList, TableElementList, OptTypedTableElementList or TypedTableElementList. */
export function buildTableElementList(ctx: BuildContext, node: CstNodes['OptTableElementList' | 'OptTypedTableElementList']): TableElement[] {
	let list: CstNodes['OptTableElementList' | 'TableElementList' | 'OptTypedTableElementList' | 'TypedTableElementList'] | null = node;
	if (node.kind === 'OptTableElementList') list = findChild(node, 'TableElementList');
	else if (node.kind === 'OptTypedTableElementList') list = findChild(node, 'TypedTableElementList');
	if (list === null) return [];
	if (list.kind !== 'TableElementList' && list.kind !== 'TypedTableElementList') throw unexpectedNode(list);
	const itemKind = list.kind === 'TableElementList' ? 'TableElement' : 'TypedTableElement';
	return childrenOfKind(list, itemKind).map((item) => {
		const element = nodeAt(item, 0);
		switch (element.kind) {
			case 'columnDef':
			case 'columnOptions':
				return buildColumnDefinition(ctx, element);
			case 'TableLikeClause':
				return buildTableLikeClause(ctx, element);
			case 'TableConstraint':
				return buildTableConstraint(ctx, element);
		}
		throw unexpectedNode(element);
	});
}

const tableLikeOptions: readonly TableLikeOption[] = ['comments', 'compression', 'constraints', 'defaults', 'generated', 'identity', 'indexes', 'statistics', 'storage'];

function buildTableLikeClause(ctx: BuildContext, node: CstNodes['TableLikeClause']): TableLikeClause {
	const included = new Set<TableLikeOption>();
	let isIncluding = true;
	for (const child of childOf(node, 'TableLikeOptionList').children) {
		if (child.type === 'token') {
			isIncluding = child.kind === 'INCLUDING';
			continue;
		}
		const keyword = child.children[0];
		if (keyword.type !== 'token') throw unexpectedNode(child);
		const option = keyword.kind === 'IDENTITY_P' ? 'identity' : keyword.kind.toLowerCase();
		const options = option === 'all' ? tableLikeOptions : [option as TableLikeOption];
		for (const item of options) {
			if (isIncluding) included.add(item);
			else included.delete(item);
		}
	}
	return createNode<TableLikeClause>(node, {
		kind: 'tableLike',
		table: buildQualifiedName(ctx, childOf(node, 'qualified_name')),
		including: tableLikeOptions.filter((option) => included.has(option)),
	});
}

/** Builds a ColQualList: the column constraints and the collation of a column or a domain. */
export function buildColumnConstraints(ctx: BuildContext, node: CstNodes['ColQualList']): ColumnConstraints {
	const constraints: ColumnConstraintClause[] = [];
	let collation: ColumnConstraints['collation'] = null;
	for (const item of childrenOfKind(node, 'ColConstraint')) {
		const constraint = buildColumnConstraint(ctx, item);
		if (constraint === null) collation = buildQualifiedName(ctx, childOf(item, 'any_name'));
		else constraints.push(constraint);
	}
	return { constraints, collation };
}

/** Builds a ColConstraint. The result is null for a COLLATE clause, which is no constraint. */
export function buildColumnConstraint(ctx: BuildContext, node: CstNodes['ColConstraint']): ColumnConstraintClause | null {
	if (hasToken(node, 'COLLATE')) return null;
	const first = nodeAt(node, hasToken(node, 'CONSTRAINT') ? 2 : 0);
	if (first.kind === 'ConstraintAttr') return buildConstraintAttribute(first);
	const name = findChild(node, 'name');
	return buildColumnConstraintElement(ctx, node, first, name === null ? null : wordOf(ctx.source, name));
}

function buildConstraintAttribute(node: CstNodes['ConstraintAttr']): ColumnConstraintAttribute {
	const isNegated = hasToken(node, 'NOT');
	let attribute: ColumnConstraintAttribute['attribute'];
	if (hasToken(node, 'DEFERRABLE')) attribute = isNegated ? 'notDeferrable' : 'deferrable';
	else if (hasToken(node, 'DEFERRED')) attribute = 'initiallyDeferred';
	else if (hasToken(node, 'IMMEDIATE')) attribute = 'initiallyImmediate';
	else if (hasToken(node, 'ENFORCED')) attribute = isNegated ? 'notEnforced' : 'enforced';
	else throw unexpectedNode(node);
	return createNode<ColumnConstraintAttribute>(node, { kind: 'columnConstraintAttribute', attribute });
}

/** Builds a ColConstraintElem. A named constraint takes the range of its ColConstraint. */
function buildColumnConstraintElement(ctx: BuildContext, cst: CstNodes['ColConstraint'], node: CstNodes['ColConstraintElem'], name: string | null): ColumnConstraintClause {
	const { text: production, matched } = matchProduction(ctx, node);
	switch (production) {
		case 'NOT NULL_P opt_no_inherit':
			return createNode<ColumnNotNull>(cst, { kind: 'columnNotNull', name, isInheritable: !isNoInherit(node) });
		case 'NULL_P':
			return createNode<ColumnNull>(cst, { kind: 'columnNull', name });
		case 'UNIQUE opt_unique_null_treatment opt_definition OptConsTableSpace':
			return createNode<ColumnUnique>(cst, {
				kind: 'columnUnique',
				name,
				areNullsDistinct: buildNullsDistinct(childOf(matched, 'opt_unique_null_treatment')),
				options: buildOptionalDefinition(ctx, childOf(matched, 'opt_definition')),
				indexTablespace: buildIndexTablespace(ctx, node),
			});
		case 'PRIMARY KEY opt_definition OptConsTableSpace':
			return createNode<ColumnPrimaryKey>(cst, {
				kind: 'columnPrimaryKey',
				name,
				options: buildOptionalDefinition(ctx, childOf(matched, 'opt_definition')),
				indexTablespace: buildIndexTablespace(ctx, node),
			});
		case 'CHECK ( a_expr ) opt_no_inherit':
			return createNode<ColumnCheck>(cst, { kind: 'columnCheck', name, expression: buildExpression(ctx, childOf(matched, 'a_expr')), isInheritable: !isNoInherit(node) });
		case 'DEFAULT b_expr':
			return createNode<ColumnDefault>(cst, { kind: 'columnDefault', name, expression: buildExpression(ctx, childOf(matched, 'b_expr')) });
		case 'GENERATED generated_when AS IDENTITY_P OptParenthesizedSeqOptList':
			return createNode<ColumnIdentity>(cst, {
				kind: 'columnIdentity',
				name,
				generation: buildIdentityGeneration(childOf(matched, 'generated_when')),
				options: buildSequenceOptions(ctx, childOf(matched, 'OptParenthesizedSeqOptList')),
			});
		case 'GENERATED generated_when AS ( a_expr ) opt_virtual_or_stored':
			return createNode<ColumnGenerated>(cst, {
				kind: 'columnGenerated',
				name,
				expression: buildExpression(ctx, childOf(matched, 'a_expr')),
				storage: hasToken(childOf(matched, 'opt_virtual_or_stored'), 'STORED') ? 'stored' : 'virtual',
			});
		case 'REFERENCES qualified_name opt_column_list key_match key_actions': {
			const actions = buildKeyActions(ctx, childOf(matched, 'key_actions'));
			return createNode<ColumnForeignKey>(cst, {
				kind: 'columnForeignKey',
				name,
				table: buildQualifiedName(ctx, childOf(matched, 'qualified_name')),
				columns: buildOptionalColumnList(ctx, childOf(matched, 'opt_column_list')),
				match: buildKeyMatch(childOf(matched, 'key_match')),
				...actions,
			});
		}
	}
	throw unexpectedNode(node);
}

function isNoInherit(node: CstNodes['ColConstraintElem']): boolean {
	return findFilledChild(node, 'opt_no_inherit') !== null;
}

/** opt_unique_null_treatment: only `NULLS NOT DISTINCT` makes nulls equal. */
export function buildNullsDistinct(node: CstNodes['opt_unique_null_treatment' | 'ConstraintElem']): boolean {
	return !hasToken(node, 'NOT');
}

/** Builds an opt_definition: `WITH (...)` or empty. */
function buildOptionalDefinition(ctx: BuildContext, node: CstNodes['opt_definition']): DefinitionElement[] {
	const definition = findChild(node, 'definition');
	return definition === null ? [] : buildDefinition(ctx, definition);
}

/** The tablespace of an OptConsTableSpace child: `USING INDEX TABLESPACE name`. */
function buildIndexTablespace(ctx: BuildContext, node: CstNodes['ColConstraintElem' | 'ConstraintElem']): string | null {
	const clause = findFilledChild(node, 'OptConsTableSpace');
	return clause === null ? null : wordOf(ctx.source, childOf(clause, 'name'));
}

/** Builds a generated_when: `ALWAYS` or `BY DEFAULT`. */
export function buildIdentityGeneration(node: CstNodes['generated_when']): IdentityGeneration {
	return hasToken(node, 'ALWAYS') ? 'always' : 'byDefault';
}

/** The names of an opt_column_list: `(columns)` or empty. */
function buildOptionalColumnList(ctx: BuildContext, node: CstNodes['opt_column_list']): string[] {
	const list = findChild(node, 'columnList');
	return list === null ? [] : buildNameList(ctx, list);
}

function buildKeyMatch(node: CstNodes['key_match']): ForeignKeyMatch {
	return hasToken(node, 'FULL') ? 'full' : 'simple';
}

function buildKeyAction(node: CstNodes['key_update' | 'key_delete'] | null): ReferentialAction {
	if (node === null) return 'noAction';
	const action = childOf(node, 'key_action');
	if (hasToken(action, 'RESTRICT')) return 'restrict';
	if (hasToken(action, 'CASCADE')) return 'cascade';
	if (hasToken(action, 'NULL_P')) return 'setNull';
	if (hasToken(action, 'DEFAULT')) return 'setDefault';
	return 'noAction';
}

/** Builds key_actions. A missing action is `noAction`. */
function buildKeyActions(ctx: BuildContext, node: CstNodes['key_actions']): Pick<ColumnForeignKey, 'onUpdate' | 'onDelete' | 'onDeleteColumns'> {
	const update = findChild(node, 'key_update');
	const deletion = findChild(node, 'key_delete');
	const deleteColumns = deletion === null ? null : findChild(childOf(deletion, 'key_action'), 'opt_column_list');
	return {
		onUpdate: buildKeyAction(update),
		onDelete: buildKeyAction(deletion),
		onDeleteColumns: deleteColumns === null ? [] : buildOptionalColumnList(ctx, deleteColumns),
	};
}

/** The attributes of a ConstraintAttributeSpec, with the defaults of processCASbits in gram.y. */
interface ConstraintAttributes {
	readonly deferral: ConstraintDeferral;
	readonly isEnforced: boolean;
	readonly isValidated: boolean;
	readonly isInheritable: boolean;
	/** True if the list has a deferral clause, a clause of enforcement, or an inheritance clause. */
	readonly hasDeferral: boolean;
	readonly hasEnforcement: boolean;
	readonly hasInheritance: boolean;
}

/** Reads a ConstraintAttributeSpec. NOT ENFORCED also marks the constraint as not validated, as in Postgres. */
export function buildConstraintAttributes(node: CstNodes['ConstraintAttributeSpec']): ConstraintAttributes {
	let isDeferrable = false;
	let isInitiallyDeferred = false;
	let isEnforced = true;
	let isValidated = true;
	let isInheritable = true;
	let hasDeferral = false;
	let hasEnforcement = false;
	let hasInheritance = false;
	for (const item of childrenOfKind(node, 'ConstraintAttributeElem')) {
		const isNegated = hasToken(item, 'NOT');
		if (hasToken(item, 'DEFERRABLE')) {
			hasDeferral = true;
			if (!isNegated) isDeferrable = true;
		} else if (hasToken(item, 'INITIALLY')) {
			hasDeferral = true;
			if (hasToken(item, 'DEFERRED')) isInitiallyDeferred = true;
		} else if (hasToken(item, 'VALID')) {
			isValidated = false;
		} else if (hasToken(item, 'INHERIT')) {
			hasInheritance = true;
			isInheritable = false;
		} else if (hasToken(item, 'ENFORCED')) {
			hasEnforcement = true;
			if (isNegated) {
				isEnforced = false;
				isValidated = false;
			}
		} else {
			throw unexpectedNode(item);
		}
	}
	const deferral: ConstraintDeferral = isInitiallyDeferred ? 'initiallyDeferred' : isDeferrable ? 'deferrable' : 'notDeferrable';
	return { deferral, isEnforced, isValidated, isInheritable, hasDeferral, hasEnforcement, hasInheritance };
}

/** Builds a TableConstraint: `[CONSTRAINT name] ConstraintElem`. */
export function buildTableConstraint(ctx: BuildContext, node: CstNodes['TableConstraint']): TableConstraint {
	if (node.kind !== 'TableConstraint') throw unexpectedNode(node);
	const nameNode = findChild(node, 'name');
	const name = nameNode === null ? null : wordOf(ctx.source, nameNode);
	const element = childOf(node, 'ConstraintElem');
	const attributes = buildConstraintAttributes(childOf(element, 'ConstraintAttributeSpec'));
	const { text: production, matched } = matchProduction(ctx, element);
	switch (production) {
		case 'CHECK ( a_expr ) ConstraintAttributeSpec':
			return createNode<CheckConstraint>(node, {
				kind: 'checkConstraint',
				name,
				expression: buildExpression(ctx, childOf(matched, 'a_expr')),
				isInheritable: attributes.isInheritable,
				isEnforced: attributes.isEnforced,
				isValidated: attributes.isValidated,
			});
		case 'NOT NULL_P ColId ConstraintAttributeSpec':
			return createNode<NotNullConstraint>(node, {
				kind: 'notNullConstraint',
				name,
				column: wordOf(ctx.source, childOf(matched, 'ColId')),
				isInheritable: attributes.isInheritable,
				isValidated: attributes.isValidated,
			});
		case 'UNIQUE opt_unique_null_treatment ( columnList opt_without_overlaps ) opt_c_include opt_definition OptConsTableSpace ConstraintAttributeSpec':
		case 'UNIQUE ExistingIndex ConstraintAttributeSpec':
			return createNode<UniqueConstraint>(node, {
				kind: 'uniqueConstraint',
				name,
				areNullsDistinct: buildNullsDistinct(findChild(matched, 'opt_unique_null_treatment') ?? element),
				...buildKeyFields(ctx, element),
				deferral: attributes.deferral,
			});
		case 'PRIMARY KEY ( columnList opt_without_overlaps ) opt_c_include opt_definition OptConsTableSpace ConstraintAttributeSpec':
		case 'PRIMARY KEY ExistingIndex ConstraintAttributeSpec':
			return createNode<PrimaryKeyConstraint>(node, { kind: 'primaryKeyConstraint', name, ...buildKeyFields(ctx, element), deferral: attributes.deferral });
		case 'EXCLUDE access_method_clause ( ExclusionConstraintList ) opt_c_include opt_definition OptConsTableSpace OptWhereClause ConstraintAttributeSpec': {
			const where = findChild(childOf(matched, 'OptWhereClause'), 'a_expr');
			return createNode<ExclusionConstraint>(node, {
				kind: 'exclusionConstraint',
				name,
				accessMethod: buildAccessMethod(ctx, childOf(matched, 'access_method_clause')),
				elements: childrenOfKind(childOf(matched, 'ExclusionConstraintList'), 'ExclusionConstraintElem').map((item) => buildExclusionElement(ctx, item)),
				include: buildInclude(ctx, element),
				options: buildOptionalDefinition(ctx, childOf(matched, 'opt_definition')),
				indexTablespace: buildIndexTablespace(ctx, element),
				where: where === null ? null : buildExpression(ctx, where),
				deferral: attributes.deferral,
			});
		}
		case 'FOREIGN KEY ( columnList optionalPeriodName ) REFERENCES qualified_name opt_column_and_period_list key_match key_actions ConstraintAttributeSpec': {
			const referenced = childOf(matched, 'opt_column_and_period_list');
			const referencedColumns = findChild(referenced, 'columnList');
			return createNode<ForeignKeyConstraint>(node, {
				kind: 'foreignKeyConstraint',
				name,
				columns: buildNameList(ctx, childOf(matched, 'columnList')),
				periodColumn: buildPeriodName(ctx, childOf(matched, 'optionalPeriodName')),
				referencedTable: buildQualifiedName(ctx, childOf(matched, 'qualified_name')),
				referencedColumns: referencedColumns === null ? [] : buildNameList(ctx, referencedColumns),
				referencedPeriodColumn: referencedColumns === null ? null : buildPeriodName(ctx, childOf(referenced, 'optionalPeriodName')),
				match: buildKeyMatch(childOf(matched, 'key_match')),
				...buildKeyActions(ctx, childOf(matched, 'key_actions')),
				deferral: attributes.deferral,
				isEnforced: attributes.isEnforced,
				isValidated: attributes.isValidated,
			});
		}
	}
	throw unexpectedNode(element);
}

/** The fields that UNIQUE and PRIMARY KEY share. */
function buildKeyFields(ctx: BuildContext, element: CstNodes['ConstraintElem']): Pick<UniqueConstraint, 'columns' | 'isWithoutOverlaps' | 'include' | 'options' | 'indexTablespace' | 'existingIndex'> {
	const existing = findChild(element, 'ExistingIndex');
	if (existing !== null) {
		return { columns: [], isWithoutOverlaps: false, include: [], options: [], indexTablespace: null, existingIndex: wordOf(ctx.source, childOf(existing, 'name')) };
	}
	return {
		columns: buildNameList(ctx, childOf(element, 'columnList')),
		isWithoutOverlaps: findFilledChild(element, 'opt_without_overlaps') !== null,
		include: buildInclude(ctx, element),
		options: buildOptionalDefinition(ctx, childOf(element, 'opt_definition')),
		indexTablespace: buildIndexTablespace(ctx, element),
		existingIndex: null,
	};
}

function buildInclude(ctx: BuildContext, element: CstNodes['ConstraintElem']): string[] {
	const list = findChild(childOf(element, 'opt_c_include'), 'columnList');
	return list === null ? [] : buildNameList(ctx, list);
}

function buildPeriodName(ctx: BuildContext, node: CstNodes['optionalPeriodName']): string | null {
	const column = findChild(node, 'columnElem');
	return column === null ? null : wordOf(ctx.source, column);
}

/** Builds an access_method_clause. A missing clause is `btree`, the default index type of Postgres. */
export function buildAccessMethod(ctx: BuildContext, node: CstNodes['access_method_clause']): string {
	const name = findChild(node, 'name');
	return name === null ? 'btree' : wordOf(ctx.source, name);
}

/** Builds an ExclusionConstraintElem. */
export function buildExclusionElement(ctx: BuildContext, node: CstNodes['ExclusionConstraintElem']): ExclusionElement {
	return createNode<ExclusionElement>(node, {
		kind: 'exclusionElement',
		element: buildIndexElement(ctx, childOf(node, 'index_elem')),
		operator: buildOperatorName(ctx, childOf(node, 'any_operator')),
	});
}

/** Builds an OptSeqOptList, SeqOptList or OptParenthesizedSeqOptList. */
export function buildSequenceOptions(ctx: BuildContext, node: CstNodes['OptSeqOptList' | 'SeqOptList' | 'OptParenthesizedSeqOptList']): SequenceOption[] {
	const list = node.kind === 'SeqOptList' ? node : findChild(node, 'SeqOptList');
	if (list === null) return [];
	return childrenOfKind(list, 'SeqOptElem').map((item) => buildSequenceOption(ctx, item));
}

const sequenceNumberOptions: Record<string, SequenceNumberOption['option']> = {
	CACHE: 'cache',
	INCREMENT: 'increment',
	MAXVALUE: 'maxValue',
	MINVALUE: 'minValue',
	START: 'start',
	RESTART: 'restart',
};

/** Builds a SeqOptElem. `INCREMENT BY`, `START WITH` and `RESTART WITH` are `INCREMENT`, `START` and `RESTART`. */
export function buildSequenceOption(ctx: BuildContext, node: CstNodes['SeqOptElem']): SequenceOption {
	const first = node.children[0];
	if (first.type !== 'token') throw unexpectedNode(node);
	switch (first.kind) {
		case 'AS':
			return createNode<SequenceDataType>(node, { kind: 'sequenceDataType', type: buildSimpleTypeName(ctx, childOf(node, 'SimpleTypename')) });
		case 'CYCLE':
			return createNode<SequenceCycle>(node, { kind: 'sequenceCycle', isCyclic: true });
		case 'LOGGED':
			return createNode<SequencePersistence>(node, { kind: 'sequencePersistence', persistence: 'logged' });
		case 'UNLOGGED':
			return createNode<SequencePersistence>(node, { kind: 'sequencePersistence', persistence: 'unlogged' });
		case 'OWNED':
			return createNode<SequenceOwnedBy>(node, { kind: 'sequenceOwnedBy', column: buildQualifiedName(ctx, childOf(node, 'any_name')) });
		case 'SEQUENCE':
			return createNode<SequenceNameOption>(node, { kind: 'sequenceNameOption', name: buildQualifiedName(ctx, childOf(node, 'any_name')) });
		case 'NO': {
			if (hasToken(node, 'CYCLE')) return createNode<SequenceCycle>(node, { kind: 'sequenceCycle', isCyclic: false });
			return createNode<SequenceNumberOption>(node, { kind: 'sequenceNumberOption', option: hasToken(node, 'MAXVALUE') ? 'maxValue' : 'minValue', value: null });
		}
	}
	const option = sequenceNumberOptions[first.kind];
	if (option === undefined) throw unexpectedNode(node);
	const value = findChild(node, 'NumericOnly');
	return createNode<SequenceNumberOption>(node, { kind: 'sequenceNumberOption', option, value: value === null ? null : buildNumericOnly(ctx, value) });
}

/** Builds a PartitionBoundSpec. */
export function buildPartitionBound(ctx: BuildContext, node: CstNodes['PartitionBoundSpec']): PartitionBound {
	if (node.kind !== 'PartitionBoundSpec') throw unexpectedNode(node);
	if (hasToken(node, 'DEFAULT')) return createNode<DefaultPartitionBound>(node, { kind: 'defaultPartitionBound' });
	if (hasToken(node, 'IN_P')) return createNode<ListPartitionBound>(node, { kind: 'listPartitionBound', values: buildExpressionList(ctx, childOf(node, 'expr_list')) });
	if (hasToken(node, 'FROM')) {
		const [from, to] = childrenOfKind(node, 'expr_list');
		return createNode<RangePartitionBound>(node, { kind: 'rangePartitionBound', from: buildExpressionList(ctx, from), to: buildExpressionList(ctx, to) });
	}
	// The grammar action checks that MODULUS and REMAINDER both appear once.
	let modulus = 0;
	let remainder = 0;
	for (const item of childrenOfKind(childOf(node, 'hash_partbound'), 'hash_partbound_elem')) {
		const value = integerOf(ctx.source, childOf(item, 'Iconst'));
		if (wordOf(ctx.source, childOf(item, 'NonReservedWord')) === 'modulus') modulus = value;
		else remainder = value;
	}
	return createNode<HashPartitionBound>(node, { kind: 'hashPartitionBound', modulus, remainder });
}
