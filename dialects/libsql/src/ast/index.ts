import type { CstNode, CstToken, ParsedStatement } from '../../../../shared/parser/types.ts';
import { childOf, createNode, createNodeAt, findChild, findFilledChild, hasToken } from '../../../../shared/ast/cst.ts';
import { createAstBuilder } from '../../../sqlite/src/ast/builder.ts';
import { buildColumn, buildCreateIndex, buildCreateTable } from '../../../sqlite/src/ast/build/tables.ts';
import { childNodes, firstToken, nameOf, namesOf, valueOfToken } from '../../../sqlite/src/ast/build/names.ts';
import type { BuildContext, BuildersByKind } from '../../../sqlite/src/ast/cst.ts';
import { queryBuilders } from '../../../sqlite/src/ast/statements/queries.ts';
import { tableBuilders } from '../../../sqlite/src/ast/statements/tables.ts';
import { transactionModes, utilityBuilders } from '../../../sqlite/src/ast/statements/utility.ts';
import type { BlobLiteral, StringLiteral } from '../../../sqlite/src/ast/types/expressions.ts';
import type { ObjectName } from '../../../sqlite/src/ast/types/utility.ts';
import { tables } from '../generated/tables.ts';
import type { AlterColumn, AlterTable, BeginTransaction, CreateIndex, CreateTable, CreateUserFunction, Drop, Statement } from './types/nodes.ts';

export type * from './types/nodes.ts';

function buildBeginTransaction(ctx: BuildContext, node: CstNode): BeginTransaction {
	const type = findFilledChild(node, 'transtype');
	const kind = type === null ? 'DEFERRED' : firstToken(type).kind;
	return createNode<BeginTransaction>(node, { kind: 'beginTransaction', mode: kind === 'READONLY' ? 'deferred' : transactionModes[kind], isReadOnly: kind === 'READONLY' });
}

function buildLibsqlCreateTable(ctx: BuildContext, node: CstNode): Statement {
	const statement = buildCreateTable(ctx, node);
	if (statement.kind !== 'createTable') return statement;
	const options = childNodes(childOf(childOf(node, 'create_table_args'), 'table_option_set'), 'table_option');
	return createNode<CreateTable>(node, { ...statement, hasRandomRowid: options.some((option) => hasToken(option, 'RANDOM')) });
}

function buildLibsqlCreateIndex(ctx: BuildContext, node: CstNode): CreateIndex {
	const type = findChild(childOf(node, 'indextype'), 'idlist');
	return createNode<CreateIndex>(node, { ...buildCreateIndex(ctx, node), indexType: type === null ? [] : namesOf(ctx, type) });
}

function buildCreateUserFunction(ctx: BuildContext, node: CstNode): CreateUserFunction {
	const [name, language] = childNodes(node, 'nm');
	const token = node.children[node.children.length - 1] as CstToken;
	const body =
		token.kind === 'STRING'
			? createNode<StringLiteral>(token, { kind: 'stringLiteral', value: valueOfToken(ctx, token) })
			: createNode<BlobLiteral>(token, { kind: 'blobLiteral', value: ctx.source.slice(token.start + 2, token.end - 1).toLowerCase() });
	return createNode<CreateUserFunction>(node, { kind: 'createUserFunction', hasIfNotExists: findFilledChild(node, 'ifnotexists') !== null, name: nameOf(ctx, name), language: nameOf(ctx, language), body });
}

function buildDropFunction(ctx: BuildContext, node: CstNode): Drop {
	const name = childOf(node, 'nm');
	return createNode<Drop>(node, { kind: 'drop', objectType: 'function', objects: [createNode<ObjectName>(name, { kind: 'objectName', name: [nameOf(ctx, name)] })], hasIfExists: findFilledChild(node, 'ifexists') !== null });
}

/** The type after the old column name adds nothing, because libSQL reads only the name there. */
function buildAlterColumn(ctx: BuildContext, node: CstNode): AlterTable {
	const table = childOf(node, 'fullname');
	const [column, definition] = childNodes(node, 'columnname');
	const action = createNodeAt<AlterColumn>(node, node.children[node.children.indexOf(table) + 1].start, node.end, {
		kind: 'alterColumn',
		column: nameOf(ctx, childOf(column, 'nm')),
		definition: buildColumn(ctx, node, childOf(definition, 'nm'), childOf(definition, 'typetoken'), childOf(node, 'carglist')),
	});
	return createNode<AlterTable>(node, { kind: 'alterTable', name: namesOf(ctx, table), actions: [action] });
}

const libsqlBuilders: Readonly<Record<string, (ctx: BuildContext, node: CstNode) => Statement>> = {
	'BEGIN transtype trans_opt': buildBeginTransaction,
	'create_table create_table_args': buildLibsqlCreateTable,
	'createkw uniqueflag INDEX ifnotexists nm dbnm indextype ON nm LP sortlist RP where_opt': buildLibsqlCreateIndex,
	'createkw FUNCTION ifnotexists nm LANGUAGE nm AS STRING': buildCreateUserFunction,
	'createkw FUNCTION ifnotexists nm LANGUAGE nm AS BLOB': buildCreateUserFunction,
	'DROP FUNCTION ifexists nm': buildDropFunction,
	'ALTER TABLE fullname ALTER kwcolumn_opt columnname TO columnname carglist': buildAlterColumn,
};

// The SQLite builders are typed with the SQLite statements. They build the statements that libSQL keeps, and the
// libSQL builders above replace the others, so a tree of these builders holds libSQL nodes only.
export const libsqlAstBuilder = createAstBuilder(tables, { ...queryBuilders, ...tableBuilders, ...utilityBuilders, ...libsqlBuilders } as BuildersByKind);

/**
 * Builds the AST of one statement of a libSQL parse result.
 * Throws `AstBuildError` if the statement has errors, a repair or no content.
 */
export function buildAst(source: string, statement: ParsedStatement): Statement {
	return libsqlAstBuilder.build(source, statement) as Statement;
}
