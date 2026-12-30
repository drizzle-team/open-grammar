import { childOf, createNode, createNodeAt, findChild, findFilledChild, hasToken } from '../../../../shared/ast/cst.ts';
import type { NodeOfProduction, ProductionText } from '../../../../shared/ast/typed-cst.ts';
import type { CstNode, ParsedStatement } from '../../../../shared/parser/types.ts';
import { childNodes, firstToken, nameOf, namesOf, valueOfToken } from '../../../sqlite/src/ast/build/names.ts';
import { buildColumn, buildCreateIndex, buildCreateTable } from '../../../sqlite/src/ast/build/tables.ts';
import { createAstBuilder } from '../../../sqlite/src/ast/builder.ts';
import type { BuildContext, BuildersByKind, CommandNode as SqliteCommandNode } from '../../../sqlite/src/ast/cst.ts';
import { queryBuilders } from '../../../sqlite/src/ast/statements/queries.ts';
import { tableBuilders } from '../../../sqlite/src/ast/statements/tables.ts';
import { transactionModes, utilityBuilders } from '../../../sqlite/src/ast/statements/utility.ts';
import type { BlobLiteral, StringLiteral } from '../../../sqlite/src/ast/types/expressions.ts';
import type { ObjectName } from '../../../sqlite/src/ast/types/utility.ts';
import type { CstNodes as SqliteCstNodes } from '../../../sqlite/src/generated/cst.ts';
import type { CstNodes } from '../generated/cst.ts';
import { tables } from '../generated/tables.ts';
import type {
	AlterColumn,
	AlterTable,
	BeginTransaction,
	CreateIndex,
	CreateTable,
	CreateUserFunction,
	Drop,
	Statement,
} from './types/nodes.ts';

export type * from './types/nodes.ts';

/** The `cmd` node of the statement kinds. */
type CommandNode<Kind extends ProductionText<CstNodes['cmd']>> = NodeOfProduction<CstNodes['cmd'], Kind>;

/** The type of the node in the SQLite grammar: the same rule with the same productions. */
type SqliteNode<N extends CstNode> = NodeOfProduction<
	SqliteCstNodes[N['kind'] & keyof SqliteCstNodes],
	ProductionText<N>
>;

/** The node for a SQLite builder. Each grammar numbers its productions in its own way, but the builders compare only the texts of the productions. */
function asSqliteNode<N extends CstNodes[keyof CstNodes & keyof SqliteCstNodes]>(node: N): SqliteNode<N> {
	return node as CstNode as SqliteNode<N>;
}

function buildBeginTransaction(ctx: BuildContext, node: CommandNode<'BEGIN transtype trans_opt'>): BeginTransaction {
	const type = findFilledChild(node, 'transtype');
	const kind = type === null ? 'DEFERRED' : firstToken(type).kind;
	return createNode<BeginTransaction>(node, {
		kind: 'beginTransaction',
		mode: kind === 'READONLY' ? 'deferred' : transactionModes[kind],
		isReadOnly: kind === 'READONLY',
	});
}

function buildLibsqlCreateTable(ctx: BuildContext, node: CommandNode<'create_table create_table_args'>): Statement {
	const statement = buildCreateTable(ctx, asSqliteNode(node));
	if (statement.kind !== 'createTable') return statement;
	const options = childNodes(childOf(childOf(node, 'create_table_args'), 'table_option_set'), 'table_option');
	return createNode<CreateTable>(node, {
		...statement,
		hasRandomRowid: options.some((option) => hasToken(option, 'RANDOM')),
	});
}

function buildLibsqlCreateIndex(
	ctx: BuildContext,
	node: CommandNode<'createkw uniqueflag INDEX ifnotexists nm dbnm indextype ON nm LP sortlist RP where_opt'>,
): CreateIndex {
	const type = findChild(childOf(node, 'indextype'), 'idlist');
	// The production of SQLite has the same symbols without `indextype`, and its builder reads the children by kind.
	const sqliteNode = node as CstNode as SqliteCommandNode<
		'createkw uniqueflag INDEX ifnotexists nm dbnm ON nm LP sortlist RP where_opt'
	>;
	return createNode<CreateIndex>(node, {
		...buildCreateIndex(ctx, sqliteNode),
		indexType: type === null ? [] : namesOf(ctx, asSqliteNode(type)),
	});
}

function buildCreateUserFunction(
	ctx: BuildContext,
	node: CommandNode<`createkw FUNCTION ifnotexists nm LANGUAGE nm AS ${'STRING' | 'BLOB'}`>,
): CreateUserFunction {
	const [name, language] = childNodes(node, 'nm');
	const token = node.children[7];
	const body = token.kind === 'STRING'
		? createNode<StringLiteral>(token, { kind: 'stringLiteral', value: valueOfToken(ctx, token) })
		: createNode<BlobLiteral>(token, {
			kind: 'blobLiteral',
			value: ctx.source.slice(token.start + 2, token.end - 1).toLowerCase(),
		});
	return createNode<CreateUserFunction>(node, {
		kind: 'createUserFunction',
		hasIfNotExists: findFilledChild(node, 'ifnotexists') !== null,
		name: nameOf(ctx, name),
		language: nameOf(ctx, language),
		body,
	});
}

function buildDropFunction(ctx: BuildContext, node: CommandNode<'DROP FUNCTION ifexists nm'>): Drop {
	const name = childOf(node, 'nm');
	return createNode<Drop>(node, {
		kind: 'drop',
		objectType: 'function',
		objects: [createNode<ObjectName>(name, { kind: 'objectName', name: [nameOf(ctx, name)] })],
		hasIfExists: findFilledChild(node, 'ifexists') !== null,
	});
}

/** The type after the old column name adds nothing, because libSQL reads only the name there. */
function buildAlterColumn(
	ctx: BuildContext,
	node: CommandNode<'ALTER TABLE fullname ALTER kwcolumn_opt columnname TO columnname carglist'>,
): AlterTable {
	const table = childOf(node, 'fullname');
	const [column, definition] = childNodes(node, 'columnname');
	const action = createNodeAt<AlterColumn>(node, node.children[3].start, node.end, {
		kind: 'alterColumn',
		column: nameOf(ctx, childOf(column, 'nm')),
		definition: buildColumn(
			ctx,
			node,
			asSqliteNode(childOf(definition, 'nm')),
			asSqliteNode(childOf(definition, 'typetoken')),
			asSqliteNode(childOf(node, 'carglist')),
		),
	});
	return createNode<AlterTable>(node, {
		kind: 'alterTable',
		name: namesOf(ctx, asSqliteNode(table)),
		actions: [action],
	});
}

const libsqlBuilders: {
	readonly [Kind in ProductionText<CstNodes['cmd']>]?: (ctx: BuildContext, node: CommandNode<Kind>) => Statement;
} = {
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
export const libsqlAstBuilder = createAstBuilder(
	tables,
	{ ...queryBuilders, ...tableBuilders, ...utilityBuilders, ...libsqlBuilders } as BuildersByKind,
);

/**
 * Builds the AST of one statement of a libSQL parse result.
 * Throws `AstBuildError` if the statement has errors, a repair or no content.
 */
export function buildAst(source: string, statement: ParsedStatement): Statement {
	return libsqlAstBuilder.build(source, statement) as Statement;
}
