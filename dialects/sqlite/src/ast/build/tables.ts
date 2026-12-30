import { clausesOfKind, firstClause, lastClause, singleClause } from '../../../../../shared/ast/clauses.ts';
import {
	childOf,
	findChild,
	findFilledChild,
	hasToken,
	isProduction,
	matchProduction,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { NodeOfProduction } from '../../../../../shared/ast/typed-cst.ts';
import type { CstNode } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, type CommandNode, createNodeOf, createNodeOfAt } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type {
	AlterTable,
	AlterTableAction,
	ColumnClause,
	ColumnDefinition,
	CreateIndex,
	CreateTable,
	CreateTableAs,
	CreateTrigger,
	CreateView,
	CreateVirtualTable,
	ReferentialAction,
	TableConstraint,
	TriggerStep,
} from '../types/tables.ts';
import { buildDelete, buildInsert, buildUpdate, optionalConflictAction } from './dml.ts';
import { buildExpression, buildNumber, buildOptionalExpression, buildTerm, buildTypeName } from './expressions.ts';
import {
	childNodes,
	eidList,
	firstToken,
	levelsOf,
	nameOf,
	namesOf,
	optionalEidList,
	qualifiedName,
	tokenOf,
	valueOfToken,
} from './names.ts';
import { buildIndexElements, buildSelectStatement } from './queries.ts';

const referentialActions: Readonly<Record<string, ReferentialAction>> = {
	'SET NULL': 'setNull',
	'SET DEFAULT': 'setDefault',
	CASCADE: 'cascade',
	RESTRICT: 'restrict',
	'NO ACTION': 'noAction',
};

/** `refargs`. SQLite parses `MATCH name` and `ON INSERT action` and ignores them. A repeated clause replaces the one before it. */
function referenceActions(node: CstNodes['refargs']): { onUpdate: ReferentialAction; onDelete: ReferentialAction } {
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
function isDeferred(node: CstNodes['defer_subclause']): boolean {
	return !hasToken(node, 'NOT') && hasToken(childOf(node, 'init_deferred_pred_opt'), 'DEFERRED');
}

/** The value of a DEFAULT clause. A word without quotes is a string, and `true` and `false` are booleans. */
function buildDefault(ctx: BuildContext, node: CstNodes['ccons']): Expression {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'DEFAULT LP expr RP':
			return buildExpression(ctx, childOf(matched, 'expr'));
		case 'DEFAULT scantok term':
		case 'DEFAULT PLUS scantok term':
			return buildTerm(ctx, childOf(matched, 'term'));
		case 'DEFAULT MINUS scantok term': {
			const term = childOf(matched, 'term');
			const token = firstToken(term);
			const start = matched.children[1].start;
			if (token.kind === 'INTEGER' || token.kind === 'FLOAT' || token.kind === 'QNUMBER') {
				return buildNumber(ctx, term, token, true, start);
			}
			return createNodeOfAt(node, start, term.end, {
				kind: 'unaryExpression',
				operator: ['-'],
				operand: buildTerm(ctx, term),
			});
		}
		case 'DEFAULT scantok ID':
		case 'DEFAULT scantok INDEXED': {
			const token = matched.children[2];
			const text = ctx.source.slice(token.start, token.end);
			if (/^(true|false)$/i.test(text)) {
				return createNodeOf(token, { kind: 'booleanLiteral', value: text.toLowerCase() === 'true' });
			}
			return createNodeOf(token, { kind: 'stringLiteral', value: valueOfToken(ctx, token) });
		}
	}
	throw unexpectedNode(node);
}

/** `GENERATED ALWAYS AS (expression) [STORED | VIRTUAL]`. SQLite rejects another word after the parentheses. */
function storageOf(ctx: BuildContext, node: CstNodes['generated']): 'stored' | 'virtual' {
	const word = node.children[node.children.length - 1];
	if (word.kind !== 'ID') return 'virtual';
	const text = ctx.source.slice(word.start, word.end).toLowerCase();
	if (text === 'stored' || text === 'virtual') return text;
	throw new AstBuildError(
		`The generated column has the kind ${text}, which SQLite rejects, so the statement has no AST.`,
	);
}

/**
 * A column of CREATE TABLE. `CONSTRAINT name` names the clause after it. COLLATE is the collation of the column,
 * and the last COLLATE and the last DEFAULT win. SQLite applies a deferral to the last foreign key before it, also to one of an earlier column.
 * The AST has the deferral only if the foreign key is in the same column.
 */
export function buildColumn(
	ctx: BuildContext,
	cst: CstNode,
	name: CstNodes['nm'],
	typeToken: CstNodes['typetoken'],
	constraintList: CstNodes['carglist'],
): ColumnDefinition {
	let named: NodeOfProduction<CstNodes['ccons'], 'CONSTRAINT nm'> | null = null;
	let collation: readonly string[] | null = null;
	const clauses: ColumnClause[] = [];
	for (const item of childNodes(constraintList, 'ccons')) {
		if (isProduction(ctx, item, 'CONSTRAINT nm')) {
			named = item;
			continue;
		}
		if (isProduction(ctx, item, 'COLLATE ID') || isProduction(ctx, item, 'COLLATE STRING')) {
			collation = [valueOfToken(ctx, item.children[1])];
			continue;
		}
		if (isProduction(ctx, item, 'defer_subclause')) {
			const index = clauses.map((clause) => clause.kind).lastIndexOf('columnForeignKey');
			const foreignKey = clauses[index];
			if (foreignKey?.kind === 'columnForeignKey') {
				clauses[index] = createNodeOfAt(foreignKey.cst, foreignKey.start, item.end, {
					...foreignKey,
					isDeferred: isDeferred(childOf(item, 'defer_subclause')),
				});
			}
		} else {
			const clause = buildColumnClause(ctx, item, named === null ? null : nameOf(ctx, childOf(named, 'nm')));
			clauses.push(named === null ? clause : createNodeOfAt(item, named.start, item.end, clause));
		}
		named = null;
	}
	return createNodeOfAt(
		cst,
		name.start,
		constraintList.children.length > 0 ? constraintList.end : typeToken.children.length > 0 ? typeToken.end : name.end,
		{
			kind: 'columnDefinition',
			name: nameOf(ctx, name),
			type: buildTypeName(ctx, typeToken),
			collation,
			default: lastClause(clauses, 'columnDefault'),
			generated: singleClause(clauses, 'columnGenerated', 'GENERATED'),
			notNull: firstClause(clauses, 'columnNotNull'),
			explicitNull: firstClause(clauses, 'columnNull'),
			checks: clausesOfKind(clauses, 'columnCheck'),
			primaryKey: singleClause(clauses, 'columnPrimaryKey', 'PRIMARY KEY'),
			unique: firstClause(clauses, 'columnUnique'),
			references: clausesOfKind(clauses, 'columnForeignKey'),
		},
	);
}

function buildColumnClause(ctx: BuildContext, item: CstNodes['ccons'], name: string | null): ColumnClause {
	const { text: production, matched } = matchProduction(ctx, item);
	if (production.startsWith('DEFAULT ')) {
		return createNodeOf(item, { kind: 'columnDefault', name, expression: buildDefault(ctx, item) });
	}
	switch (production) {
		case 'NULL onconf':
			return createNodeOf(item, {
				kind: 'columnNull',
				name,
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
			});
		case 'NOT NULL onconf':
			return createNodeOf(item, {
				kind: 'columnNotNull',
				name,
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
			});
		case 'PRIMARY KEY sortorder onconf autoinc': {
			const order = childOf(matched, 'sortorder');
			return createNodeOf(item, {
				kind: 'columnPrimaryKey',
				name,
				direction: hasToken(order, 'DESC') ? 'desc' : hasToken(order, 'ASC') ? 'asc' : null,
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
				isAutoIncrement: findFilledChild(matched, 'autoinc') !== null,
			});
		}
		case 'UNIQUE onconf':
			return createNodeOf(item, {
				kind: 'columnUnique',
				name,
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
			});
		case 'CHECK LP expr RP':
			return createNodeOf(item, {
				kind: 'columnCheck',
				name,
				expression: buildExpression(ctx, childOf(matched, 'expr')),
			});
		case 'REFERENCES nm eidlist_opt refargs':
			return createNodeOf(item, {
				kind: 'columnForeignKey',
				name,
				table: [nameOf(ctx, childOf(matched, 'nm'))],
				columns: optionalEidList(ctx, childOf(matched, 'eidlist_opt')),
				...referenceActions(childOf(matched, 'refargs')),
				isDeferred: false,
			});
		case 'GENERATED ALWAYS AS generated':
		case 'AS generated': {
			const generated = childOf(matched, 'generated');
			return createNodeOf(item, {
				kind: 'columnGenerated',
				name,
				expression: buildExpression(ctx, childOf(generated, 'expr')),
				storage: storageOf(ctx, generated),
			});
		}
	}
	throw unexpectedNode(item);
}

/** The constraints of the table. `CONSTRAINT name` names the constraint after it, and a comma between them ends the name. */
function buildTableConstraints(ctx: BuildContext, node: CstNodes['conslist']): TableConstraint[] {
	const constraints: TableConstraint[] = [];
	let named: NodeOfProduction<CstNodes['tcons'], 'CONSTRAINT nm'> | null = null;
	for (const level of levelsOf(node)) {
		const separator = findChild(level, 'tconscomma');
		if (separator !== null && separator.children.length > 0) named = null;
		const item = childOf(level, 'tcons');
		if (isProduction(ctx, item, 'CONSTRAINT nm')) {
			named = item;
			continue;
		}
		const constraint = buildTableConstraint(ctx, item, named === null ? null : nameOf(ctx, childOf(named, 'nm')));
		constraints.push(named === null ? constraint : createNodeOfAt(item, named.start, item.end, constraint));
		named = null;
	}
	return constraints;
}

function buildTableConstraint(ctx: BuildContext, item: CstNodes['tcons'], name: string | null): TableConstraint {
	const { text, matched } = matchProduction(ctx, item);
	switch (text) {
		case 'PRIMARY KEY LP sortlist autoinc RP onconf':
			return createNodeOf(item, {
				kind: 'primaryKeyConstraint',
				name,
				columns: buildIndexElements(ctx, childOf(matched, 'sortlist'), true),
				isAutoIncrement: findFilledChild(matched, 'autoinc') !== null,
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
			});
		case 'UNIQUE LP sortlist RP onconf':
			return createNodeOf(item, {
				kind: 'uniqueConstraint',
				name,
				columns: buildIndexElements(ctx, childOf(matched, 'sortlist'), true),
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
			});
		// SQLite parses ON CONFLICT after a CHECK of the table and ignores it.
		case 'CHECK LP expr RP onconf':
			return createNodeOf(item, {
				kind: 'checkConstraint',
				name,
				expression: buildExpression(ctx, childOf(matched, 'expr')),
			});
		case 'FOREIGN KEY LP eidlist RP REFERENCES nm eidlist_opt refargs defer_subclause_opt': {
			const deferral = findFilledChild(matched, 'defer_subclause_opt');
			return createNodeOf(item, {
				kind: 'foreignKeyConstraint',
				name,
				columns: eidList(ctx, childOf(matched, 'eidlist')),
				referencedTable: [nameOf(ctx, childOf(matched, 'nm'))],
				referencedColumns: optionalEidList(ctx, childOf(matched, 'eidlist_opt')),
				...referenceActions(childOf(matched, 'refargs')),
				isDeferred: deferral !== null && isDeferred(childOf(deferral, 'defer_subclause')),
			});
		}
	}
	throw unexpectedNode(item);
}

/** `CREATE [TEMP] TABLE [IF NOT EXISTS] name (...)` and `... AS select`. */
export function buildCreateTable(
	ctx: BuildContext,
	node: CommandNode<'create_table create_table_args'>,
): CreateTable | CreateTableAs {
	const head = childOf(node, 'create_table');
	const args = childOf(node, 'create_table_args');
	const fields = {
		name: qualifiedName(ctx, childOf(head, 'nm'), childOf(head, 'dbnm')),
		hasIfNotExists: findFilledChild(head, 'ifnotexists') !== null,
		isTemporary: findFilledChild(head, 'temp') !== null,
	};
	const query = findChild(args, 'select');
	if (query !== null) {
		return createNodeOf(node, { kind: 'createTableAs', ...fields, query: buildSelectStatement(ctx, query) });
	}
	const columns = levelsOf(childOf(args, 'columnlist')).map((level) => {
		const head = childOf(level, 'columnname');
		return buildColumn(ctx, level, childOf(head, 'nm'), childOf(head, 'typetoken'), childOf(level, 'carglist'));
	});
	const constraints = findFilledChild(args, 'conslist_opt');
	const options = childNodes(childOf(args, 'table_option_set'), 'table_option');
	return createNodeOf(node, {
		kind: 'createTable',
		...fields,
		columns,
		constraints: constraints === null ? [] : buildTableConstraints(ctx, childOf(constraints, 'conslist')),
		hasRowid: !options.some((option) => hasToken(option, 'WITHOUT')),
		isStrict: options.some((option) => option.children.length === 1),
	});
}

/** `CREATE [TEMP] VIEW [IF NOT EXISTS] name [(columns)] AS select`. */
export function buildCreateView(
	ctx: BuildContext,
	node: CommandNode<'createkw temp VIEW ifnotexists nm dbnm eidlist_opt AS select'>,
): CreateView {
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
export function buildCreateIndex(
	ctx: BuildContext,
	node: CommandNode<'createkw uniqueflag INDEX ifnotexists nm dbnm ON nm LP sortlist RP where_opt'>,
): CreateIndex {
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
export function buildCreateVirtualTable(
	ctx: BuildContext,
	node: CommandNode<'create_vtab' | 'create_vtab LP vtabarglist RP'>,
): CreateVirtualTable {
	const head = childOf(node, 'create_vtab');
	const [tableName, moduleName] = childNodes(head, 'nm');
	const list = findChild(node, 'vtabarglist');
	const argumentNodes = list === null
		? []
		: childNodes(list, 'vtabarg').filter((argument) => argument.children.length > 0);
	return createNodeOf(node, {
		kind: 'createVirtualTable',
		name: qualifiedName(ctx, tableName, childOf(head, 'dbnm')),
		hasIfNotExists: findFilledChild(head, 'ifnotexists') !== null,
		module: nameOf(ctx, moduleName),
		arguments: argumentNodes.map((argument) => ctx.source.slice(argument.start, argument.end)),
	});
}

type AlterNode = Extract<CstNodes['cmd'], { readonly children: readonly [{ readonly kind: 'ALTER' }, ...unknown[]] }>;

/** The action of ALTER TABLE, which starts after the table name. SQLite parses ON CONFLICT after an added CHECK and ignores it. */
function buildAlterTableAction(ctx: BuildContext, node: AlterNode, start: number): AlterTableAction {
	const names = childNodes(node, 'nm');
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'ALTER TABLE fullname RENAME TO nm':
			return createNodeOfAt(node, start, node.end, { kind: 'renameTable', newName: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname DROP kwcolumn_opt nm':
			return createNodeOfAt(node, start, node.end, { kind: 'dropColumn', column: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname RENAME kwcolumn_opt nm TO nm':
			return createNodeOfAt(node, start, node.end, {
				kind: 'renameColumn',
				column: nameOf(ctx, names[0]),
				newName: nameOf(ctx, names[1]),
			});
		case 'ALTER TABLE fullname DROP CONSTRAINT nm':
			return createNodeOfAt(node, start, node.end, { kind: 'dropConstraint', name: nameOf(ctx, names[0]) });
		case 'ALTER TABLE fullname ALTER kwcolumn_opt nm DROP NOT NULL':
			return createNodeOfAt(node, start, node.end, {
				kind: 'alterColumnNotNull',
				column: nameOf(ctx, names[0]),
				isNotNull: false,
				conflictAction: null,
			});
		case 'ALTER TABLE fullname ALTER kwcolumn_opt nm SET NOT NULL onconf':
			return createNodeOfAt(node, start, node.end, {
				kind: 'alterColumnNotNull',
				column: nameOf(ctx, names[0]),
				isNotNull: true,
				conflictAction: optionalConflictAction(childOf(matched, 'onconf')),
			});
		case 'ALTER TABLE fullname ADD CONSTRAINT nm CHECK LP expr RP onconf':
		case 'ALTER TABLE fullname ADD CHECK LP expr RP onconf': {
			const first = matched.children[4];
			const constraint = createNodeOfAt(node, first.start, tokenOf(matched, 'RP').end, {
				kind: 'checkConstraint',
				name: names.length > 0 ? nameOf(ctx, names[0]) : null,
				expression: buildExpression(ctx, childOf(matched, 'expr')),
			});
			return createNodeOfAt(node, start, node.end, { kind: 'addConstraint', constraint });
		}
	}
	throw unexpectedNode(node);
}

/** `ALTER TABLE name action`. */
export function buildAlterTable(ctx: BuildContext, node: AlterNode | CommandNode<'alter_add carglist'>): AlterTable {
	if (isProduction(ctx, node, 'alter_add carglist')) {
		const head = node.children[0];
		const table = childOf(head, 'fullname');
		const name = childOf(head, 'nm');
		const column = buildColumn(ctx, node, name, childOf(head, 'typetoken'), childOf(node, 'carglist'));
		const action = createNodeOfAt(node, head.children[3].start, node.end, { kind: 'addColumn', column });
		return createNodeOf(node, { kind: 'alterTable', name: namesOf(ctx, table), actions: [action] });
	}
	const table = childOf(node, 'fullname');
	const start = node.children[3].start;
	return createNodeOf(node, {
		kind: 'alterTable',
		name: namesOf(ctx, table),
		actions: [buildAlterTableAction(ctx, node, start)],
	});
}

/** A statement of a trigger body. */
function buildTriggerStep(ctx: BuildContext, node: CstNodes['trigger_cmd']): TriggerStep {
	const { text, matched } = matchProduction(ctx, node);
	switch (text) {
		case 'scanpt select scanpt':
			return buildSelectStatement(ctx, matched.children[1]);
		case 'UPDATE orconf xfullname tridxby SET setlist from where_opt scanpt':
			return buildUpdate(ctx, matched);
		case 'DELETE FROM xfullname tridxby where_opt scanpt':
			return buildDelete(ctx, matched);
		case 'scanpt insert_cmd INTO xfullname idlist_opt select upsert scanpt':
			return buildInsert(ctx, matched);
	}
	throw unexpectedNode(node);
}

const triggerTimings: Readonly<Record<string, CreateTrigger['timing']>> = {
	BEFORE: 'before',
	AFTER: 'after',
	INSTEAD: 'insteadOf',
};
const triggerEvents: Readonly<Record<string, CreateTrigger['event']>> = {
	INSERT: 'insert',
	UPDATE: 'update',
	DELETE: 'delete',
};

/** `CREATE [TEMP] TRIGGER [IF NOT EXISTS] name [timing] event ON table [FOR EACH ROW] [WHEN condition] BEGIN steps END`. */
export function buildCreateTrigger(
	ctx: BuildContext,
	node: CommandNode<'createkw trigger_decl BEGIN trigger_cmd_list END'>,
): CreateTrigger {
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
		steps: levelsOf(childOf(node, 'trigger_cmd_list')).map((level) =>
			buildTriggerStep(ctx, childOf(level, 'trigger_cmd'))
		),
	});
}
