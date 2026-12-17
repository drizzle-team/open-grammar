import type { CstNode, CstToken } from '../../../core/types.ts';
import { childOf, findChild, findFilledChild, hasToken, productionOf, unexpectedNode } from '../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../shared/ast/errors.ts';
import { createNodeOf, createNodeOfAt, type BuildContext } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type { ColumnConstraint, ColumnDefinition, CreateTable, CreateTableAs, ReferentialAction, TableConstraint, TableElement } from '../types/tables.ts';
import { optionalConflictAction } from './dml.ts';
import { buildExpression, buildNumber, buildTerm, buildTypeName } from './expressions.ts';
import { childNodes, eidList, firstToken, levelsOf, nameOf, optionalEidList, qualifiedName, valueOfToken } from './names.ts';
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
function buildColumn(ctx: BuildContext, level: CstNode): ColumnDefinition {
	const head = childOf(level, 'columnname');
	const constraintList = childOf(level, 'carglist');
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
	return createNodeOfAt(level, head.start, constraintList.children.length > 0 ? constraintList.end : head.end, {
		kind: 'columnDefinition',
		name: nameOf(ctx, childOf(head, 'nm')),
		type: buildTypeName(ctx, childOf(head, 'typetoken')),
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
	const elements: TableElement[] = levelsOf(childOf(args, 'columnlist')).map((level) => buildColumn(ctx, level));
	const constraints = findFilledChild(args, 'conslist_opt');
	if (constraints !== null) elements.push(...buildTableConstraints(ctx, childOf(constraints, 'conslist')));
	const options = childNodes(childOf(args, 'table_option_set'), 'table_option');
	return createNodeOf(node, {
		kind: 'createTable',
		...fields,
		elements,
		hasRowid: !options.some((option) => hasToken(option, 'WITHOUT')),
		isStrict: options.some((option) => !hasToken(option, 'WITHOUT')),
	});
}
