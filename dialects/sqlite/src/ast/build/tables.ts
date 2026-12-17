import type { CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import { childOf, findChild, findFilledChild, hasToken, productionOf, unexpectedNode } from '../../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import { createNodeOf, createNodeOfAt, type BuildContext } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	AlterTable,
	AlterTableAction,
	ColumnConstraint,
	ColumnDefinition,
	CreateIndex,
	CreateTable,
	CreateTableAs,
	CreateTrigger,
	CreateView,
	CreateVirtualTable,
	ReferentialAction,
	TableConstraint,
	TableElement,
	TriggerStep,
} from '../types/tables.ts';
import { buildDelete, buildInsert, buildUpdate, optionalConflictAction } from './dml.ts';
import { buildExpression, buildNumber, buildOptionalExpression, buildTerm, buildTypeName } from './expressions.ts';
import { childNodes, eidList, firstToken, levelsOf, nameOf, namesOf, optionalEidList, qualifiedName, valueOfToken } from './names.ts';
import { buildIndexElements, buildSelectStatement } from './queries.ts';

const referentialActions: Readonly<Record<string, ReferentialAction>> = {
	'SET NULL': 'setNull',
	'SET DEFAULT': 'setDefault',
	CASCADE: 'cascade',
	RESTRICT: 'restrict',
	'NO ACTION': 'noAction',
};

/** `refargs`. SQLite parses `MATCH name` and `ON INSERT action` and ignores them. A repeated clause replaces the one before it. */
function referenceActions(node: CstNode): { onUpdate: ReferentialAction; onDelete: ReferentialAction } {
	let onUpdate: ReferentialAction = 'noAction';
	let onDelete: ReferentialAction = 'noAction';
	for (const argument of childNodes(node, 'refarg')) {
		const action = findChild(argument, 'refact');
		if (action === null) continue;
		const value = referentialActions[action.children.map((token) => token.kind).join(' ')];
		if (hasToken(argument, 'UPDATE')) onUpdate = value;
		else if (hasToken(argument, 'DELETE')) onDelete = value;
	}
	return { onUpdate, onDelete };
}

/** `defer_subclause`: only `DEFERRABLE INITIALLY DEFERRED` defers the check. */
function isDeferred(node: CstNode): boolean {
	return !hasToken(node, 'NOT') && hasToken(childOf(node, 'init_deferred_pred_opt'), 'DEFERRED');
}

/** The value of a DEFAULT clause. A word without quotes is a string, and `true` and `false` are booleans. */
function buildDefault(ctx: BuildContext, node: CstNode): Expression {
	switch (productionOf(ctx, node)) {
		case 'DEFAULT LP expr RP':
			return buildExpression(ctx, childOf(node, 'expr'));
		case 'DEFAULT scantok term':
		case 'DEFAULT PLUS scantok term':
			return buildTerm(ctx, childOf(node, 'term'));
		case 'DEFAULT MINUS scantok term': {
			const term = childOf(node, 'term');
			const token = firstToken(term);
			const start = node.children[1].start;
			if (token.kind === 'INTEGER' || token.kind === 'FLOAT' || token.kind === 'QNUMBER') return buildNumber(ctx, term, token, true, start);
			return createNodeOfAt(node, start, term.end, { kind: 'unaryExpression', operator: ['-'], operand: buildTerm(ctx, term) });
		}
		case 'DEFAULT scantok ID':
		case 'DEFAULT scantok INDEXED': {
			const token = node.children[node.children.length - 1] as CstToken;
			const text = ctx.source.slice(token.start, token.end);
			if (/^(true|false)$/i.test(text)) return createNodeOf(token, { kind: 'booleanLiteral', value: text.toLowerCase() === 'true' });
			return createNodeOf(token, { kind: 'stringLiteral', value: valueOfToken(ctx, token) });
		}
	}
	throw unexpectedNode(node);
}

/** `GENERATED ALWAYS AS (expression) [STORED | VIRTUAL]`. SQLite rejects another word after the parentheses. */
function storageOf(ctx: BuildContext, node: CstNode): 'stored' | 'virtual' {
	const word = node.children[node.children.length - 1];
	if (word.kind !== 'ID') return 'virtual';
	const text = ctx.source.slice(word.start, word.end).toLowerCase();
	if (text === 'stored' || text === 'virtual') return text;
	throw new AstBuildError(`The generated column has the kind ${text}, which SQLite rejects, so the statement has no AST.`);
}

/**
 * A column of CREATE TABLE. `CONSTRAINT name` names the constraint after it. COLLATE is the collation of the column,
 * and the last COLLATE wins.
 */
export function buildColumn(ctx: BuildContext, cst: CstNode, name: CstNode, typeToken: CstNode, constraintList: CstNode): ColumnDefinition {
	let named: CstNode | null = null;
	let collation: readonly string[] | null = null;
	const constraints: ColumnConstraint[] = [];
	for (const item of childNodes(constraintList, 'ccons')) {
		const production = productionOf(ctx, item);
		if (production === 'CONSTRAINT nm') {
			named = item;
			continue;
		}
		if (production === 'COLLATE ID' || production === 'COLLATE STRING') {
			collation = [valueOfToken(ctx, item.children[1] as CstToken)];
			continue;
		}
		const constraint = buildColumnConstraint(ctx, item, production, named === null ? null : nameOf(ctx, childOf(named, 'nm')));
		constraints.push(named === null ? constraint : createNodeOfAt(item, named.start, item.end, constraint));
		named = null;
	}
	return createNodeOfAt(cst, name.start, constraintList.children.length > 0 ? constraintList.end : typeToken.children.length > 0 ? typeToken.end : name.end, {
		kind: 'columnDefinition',
		name: nameOf(ctx, name),
		type: buildTypeName(ctx, typeToken),
		collation,
		constraints,
	});
}

function buildColumnConstraint(ctx: BuildContext, item: CstNode, production: string, name: string | null): ColumnConstraint {
	if (production.startsWith('DEFAULT ')) return createNodeOf(item, { kind: 'columnDefault', name, expression: buildDefault(ctx, item) });
	switch (production) {
		case 'NULL onconf':
			return createNodeOf(item, { kind: 'columnNull', name, conflictAction: optionalConflictAction(childOf(item, 'onconf')) });
		case 'NOT NULL onconf':
			return createNodeOf(item, { kind: 'columnNotNull', name, conflictAction: optionalConflictAction(childOf(item, 'onconf')) });
		case 'PRIMARY KEY sortorder onconf autoinc': {
			const order = childOf(item, 'sortorder');
			return createNodeOf(item, {
				kind: 'columnPrimaryKey',
				name,
				direction: hasToken(order, 'DESC') ? 'desc' : hasToken(order, 'ASC') ? 'asc' : null,
				conflictAction: optionalConflictAction(childOf(item, 'onconf')),
				isAutoincrement: findFilledChild(item, 'autoinc') !== null,
			});
		}
		case 'UNIQUE onconf':
			return createNodeOf(item, { kind: 'columnUnique', name, conflictAction: optionalConflictAction(childOf(item, 'onconf')) });
		case 'CHECK LP expr RP':
			return createNodeOf(item, { kind: 'columnCheck', name, expression: buildExpression(ctx, childOf(item, 'expr')) });
		case 'REFERENCES nm eidlist_opt refargs':
			return createNodeOf(item, {
				kind: 'columnForeignKey',
				name,
				table: [nameOf(ctx, childOf(item, 'nm'))],
				columns: optionalEidList(ctx, childOf(item, 'eidlist_opt')),
				...referenceActions(childOf(item, 'refargs')),
			});
		case 'defer_subclause':
			return createNodeOf(item, { kind: 'columnDeferral', isDeferred: isDeferred(childOf(item, 'defer_subclause')) });
		case 'GENERATED ALWAYS AS generated':
		case 'AS generated': {
			const generated = childOf(item, 'generated');
			return createNodeOf(item, { kind: 'columnGenerated', name, expression: buildExpression(ctx, childOf(generated, 'expr')), storage: storageOf(ctx, generated) });
		}
	}
	throw unexpectedNode(item);
}

/** The constraints of the table. `CONSTRAINT name` names the constraint after it, and a comma between them ends the name. */
function buildTableConstraints(ctx: BuildContext, node: CstNode): TableConstraint[] {
	const constraints: TableConstraint[] = [];
	let named: CstNode | null = null;
	for (const level of levelsOf(node)) {
		const separator = findChild(level, 'tconscomma');
		if (separator !== null && separator.children.length > 0) named = null;
		const item = childOf(level, 'tcons');
		const production = productionOf(ctx, item);
		if (production === 'CONSTRAINT nm') {
			named = item;
			continue;
		}
		const constraint = buildTableConstraint(ctx, item, production, named === null ? null : nameOf(ctx, childOf(named, 'nm')));
		constraints.push(named === null ? constraint : createNodeOfAt(item, named.start, item.end, constraint));
		named = null;
	}
	return constraints;
}

function buildTableConstraint(ctx: BuildContext, item: CstNode, production: string, name: string | null): TableConstraint {
	switch (production) {
		case 'PRIMARY KEY LP sortlist autoinc RP onconf':
			return createNodeOf(item, {
				kind: 'primaryKeyConstraint',
				name,
				columns: buildIndexElements(ctx, childOf(item, 'sortlist'), true),
				isAutoincrement: findFilledChild(item, 'autoinc') !== null,
				conflictAction: optionalConflictAction(childOf(item, 'onconf')),
			});
		case 'UNIQUE LP sortlist RP onconf':
			return createNodeOf(item, { kind: 'uniqueConstraint', name, columns: buildIndexElements(ctx, childOf(item, 'sortlist'), true), conflictAction: optionalConflictAction(childOf(item, 'onconf')) });
		// SQLite parses ON CONFLICT after a CHECK of the table and ignores it.
		case 'CHECK LP expr RP onconf':
			return createNodeOf(item, { kind: 'checkConstraint', name, expression: buildExpression(ctx, childOf(item, 'expr')) });
		case 'FOREIGN KEY LP eidlist RP REFERENCES nm eidlist_opt refargs defer_subclause_opt': {
			const deferral = findFilledChild(item, 'defer_subclause_opt');
			return createNodeOf(item, {
				kind: 'foreignKeyConstraint',
				name,
				columns: eidList(ctx, childOf(item, 'eidlist')),
				referencedTable: [nameOf(ctx, childOf(item, 'nm'))],
				referencedColumns: optionalEidList(ctx, childOf(item, 'eidlist_opt')),
				...referenceActions(childOf(item, 'refargs')),
				isDeferred: deferral !== null && isDeferred(childOf(deferral, 'defer_subclause')),
			});
		}
	}
	throw unexpectedNode(item);
}

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name (...)` and `... AS select`. */
export function buildCreateTable(ctx: BuildContext, node: CstNode): CreateTable | CreateTableAs {
	const head = childOf(node, 'create_table');
	const args = childOf(node, 'create_table_args');
	const fields = {
		name: qualifiedName(ctx, childOf(head, 'nm'), childOf(head, 'dbnm')),
		hasIfNotExists: findFilledChild(head, 'ifnotexists') !== null,
		isTemporary: findFilledChild(head, 'temp') !== null,
	};
	const query = findChild(args, 'select');
	if (query !== null) return createNodeOf(node, { kind: 'createTableAs', ...fields, query: buildSelectStatement(ctx, query) });
	const elements: TableElement[] = levelsOf(childOf(args, 'columnlist')).map((level) => {
		const head = childOf(level, 'columnname');
		return buildColumn(ctx, level, childOf(head, 'nm'), childOf(head, 'typetoken'), childOf(level, 'carglist'));
	});
	const constraints = findFilledChild(args, 'conslist_opt');
	if (constraints !== null) elements.push(...buildTableConstraints(ctx, childOf(constraints, 'conslist')));
	const options = childNodes(childOf(args, 'table_option_set'), 'table_option');
	return createNodeOf(node, {
		kind: 'createTable',
		...fields,
		elements,
		hasRowid: !options.some((option) => hasToken(option, 'WITHOUT')),
		isStrict: options.some((option) => option.children.length === 1),
	});
}

/** `CREATE [TEMP] VIEW [IF NOT EXISTS] name [(columns)] AS select`. */
export function buildCreateView(ctx: BuildContext, node: CstNode): CreateView {
	return createNodeOf(node, {
		kind: 'createView',
		isTemporary: findFilledChild(node, 'temp') !== null,
		hasIfNotExists: findFilledChild(node, 'ifnotexists') !== null,
		name: qualifiedName(ctx, childOf(node, 'nm'), childOf(node, 'dbnm')),
		columns: optionalEidList(ctx, childOf(node, 'eidlist_opt')),
		query: buildSelectStatement(ctx, childOf(node, 'select')),
	});
}

/** `CREATE [UNIQUE] INDEX [IF NOT EXISTS] name ON table (elements) [WHERE condition]`. The table is in the schema of the index. */
export function buildCreateIndex(ctx: BuildContext, node: CstNode): CreateIndex {
	const [indexName, tableName] = childNodes(node, 'nm');
	const name = qualifiedName(ctx, indexName, childOf(node, 'dbnm'));
	return createNodeOf(node, {
		kind: 'createIndex',
		isUnique: findFilledChild(node, 'uniqueflag') !== null,
		hasIfNotExists: findFilledChild(node, 'ifnotexists') !== null,
		name,
		table: [...name.slice(0, -1), nameOf(ctx, tableName)],
		elements: buildIndexElements(ctx, childOf(node, 'sortlist'), true),
		where: buildOptionalExpression(ctx, childOf(node, 'where_opt')),
	});
}

/** `CREATE VIRTUAL TABLE [IF NOT EXISTS] name USING module [(arguments)]`. */
export function buildCreateVirtualTable(ctx: BuildContext, node: CstNode): CreateVirtualTable {
	const head = childOf(node, 'create_vtab');
	const [tableName, moduleName] = childNodes(head, 'nm');
	const list = findChild(node, 'vtabarglist');
	const argumentNodes = list === null ? [] : childNodes(list, 'vtabarg').filter((argument) => argument.children.length > 0);
	return createNodeOf(node, {
		kind: 'createVirtualTable',
		name: qualifiedName(ctx, tableName, childOf(head, 'dbnm')),
		hasIfNotExists: findFilledChild(head, 'ifnotexists') !== null,
		module: nameOf(ctx, moduleName),
		arguments: argumentNodes.map((argument) => ctx.source.slice(argument.start, argument.end)),
	});
}

/** The action of ALTER TABLE, which starts after the table name. SQLite parses ON CONFLICT after an added CHECK and ignores it. */
function buildAlterTableAction(ctx: BuildContext, node: CstNode, start: number): AlterTableAction {
	const names = childNodes(node, 'nm');
	switch (productionOf(ctx, node)) {
		case 'ALTER TABLE fullname RENAME TO nm':
			return createNodeOfAt(node, start, node.end, { kind: 'renameTable', newName: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname DROP kwcolumn_opt nm':
			return createNodeOfAt(node, start, node.end, { kind: 'dropColumn', column: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname RENAME kwcolumn_opt nm TO nm':
			return createNodeOfAt(node, start, node.end, { kind: 'renameColumn', column: nameOf(ctx, names[0]), newName: nameOf(ctx, names[1]) });
		case 'ALTER TABLE fullname DROP CONSTRAINT nm':
			return createNodeOfAt(node, start, node.end, { kind: 'dropConstraint', name: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname ALTER kwcolumn_opt nm DROP NOT NULL':
			return createNodeOfAt(node, start, node.end, { kind: 'dropNotNull', column: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname ALTER kwcolumn_opt nm SET NOT NULL onconf':
			return createNodeOfAt(node, start, node.end, { kind: 'setNotNull', column: nameOf(ctx, names[0]), conflictAction: optionalConflictAction(childOf(node, 'onconf')) });
		case 'ALTER TABLE fullname ADD CONSTRAINT nm CHECK LP expr RP onconf':
		case 'ALTER TABLE fullname ADD CHECK LP expr RP onconf': {
			const tokens = node.children.filter((child): child is CstToken => child.type === 'token');
			const first = tokens.find((token) => token.kind === 'CONSTRAINT' || token.kind === 'CHECK') as CstToken;
			const close = tokens.find((token) => token.kind === 'RP') as CstToken;
			const constraint = createNodeOfAt(node, first.start, close.end, { kind: 'checkConstraint', name: names.length > 0 ? nameOf(ctx, names[0]) : null, expression: buildExpression(ctx, childOf(node, 'expr')) });
			return createNodeOfAt(node, start, node.end, { kind: 'addConstraint', constraint });
		}
	}
	throw unexpectedNode(node);
}

/** `ALTER TABLE name action`. */
export function buildAlterTable(ctx: BuildContext, node: CstNode): AlterTable {
	const head = findChild(node, 'alter_add');
	if (head !== null) {
		const table = childOf(head, 'fullname');
		const name = childOf(head, 'nm');
		const column = buildColumn(ctx, node, name, childOf(head, 'typetoken'), childOf(node, 'carglist'));
		const action = createNodeOfAt(node, head.children[head.children.indexOf(table) + 1].start, node.end, { kind: 'addColumn', column });
		return createNodeOf(node, { kind: 'alterTable', name: namesOf(ctx, table), actions: [action] });
	}
	const table = childOf(node, 'fullname');
	const start = node.children[node.children.indexOf(table) + 1].start;
	return createNodeOf(node, { kind: 'alterTable', name: namesOf(ctx, table), actions: [buildAlterTableAction(ctx, node, start)] });
}

/** A statement of a trigger body. */
function buildTriggerStep(ctx: BuildContext, node: CstNode): TriggerStep {
	const select = findChild(node, 'select');
	if (select !== null && !hasToken(node, 'INTO')) return buildSelectStatement(ctx, select);
	const first = node.children.find((child) => child.type === 'token' || child.children.length > 0);
	return first?.kind === 'UPDATE' ? buildUpdate(ctx, node) : first?.kind === 'DELETE' ? buildDelete(ctx, node) : buildInsert(ctx, node);
}

const triggerTimings: Readonly<Record<string, CreateTrigger['timing']>> = { BEFORE: 'before', AFTER: 'after', INSTEAD: 'insteadOf' };
const triggerEvents: Readonly<Record<string, CreateTrigger['event']>> = { INSERT: 'insert', UPDATE: 'update', DELETE: 'delete' };

/** `CREATE [TEMP] TRIGGER [IF NOT EXISTS] name [timing] event ON table [FOR EACH ROW] [WHEN condition] BEGIN steps END`. */
export function buildCreateTrigger(ctx: BuildContext, node: CstNode): CreateTrigger {
	const declaration = childOf(node, 'trigger_decl');
	const timing = findFilledChild(declaration, 'trigger_time');
	const event = childOf(declaration, 'trigger_event');
	const columns = findChild(event, 'idlist');
	return createNodeOf(node, {
		kind: 'createTrigger',
		isTemporary: findFilledChild(declaration, 'temp') !== null,
		hasIfNotExists: findFilledChild(declaration, 'ifnotexists') !== null,
		name: qualifiedName(ctx, childOf(declaration, 'nm'), childOf(declaration, 'dbnm')),
		timing: timing === null ? 'before' : triggerTimings[firstToken(timing).kind],
		event: triggerEvents[firstToken(event).kind],
		updateColumns: columns === null ? [] : namesOf(ctx, columns),
		table: namesOf(ctx, childOf(declaration, 'fullname')),
		when: buildOptionalExpression(ctx, childOf(declaration, 'when_clause')),
		steps: levelsOf(childOf(node, 'trigger_cmd_list')).map((level) => buildTriggerStep(ctx, childOf(level, 'trigger_cmd'))),
	});
}
