import {
	buildStatementWith,
	childOf,
	findChild,
	findFilledChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { buildExpression } from '../build/expressions.ts';
import { childNodes, firstToken, nameOf, namesOf, qualifiedName } from '../build/names.ts';
import { explainKind } from '../builder.ts';
import { type BuildContext, type BuildersByKind, type CommandNode, createNodeOf, type ExplainNode } from '../cst.ts';
import type { Expression } from '../types/expressions.ts';
import type { Statement } from '../types/statement.ts';
import type { BeginTransaction, Drop, ExplainableStatement, Pragma } from '../types/utility.ts';

export const transactionModes: Readonly<Record<string, BeginTransaction['mode']>> = {
	DEFERRED: 'deferred',
	IMMEDIATE: 'immediate',
	EXCLUSIVE: 'exclusive',
};

type DropNode = CommandNode<`DROP ${'TABLE' | 'VIEW' | 'INDEX' | 'TRIGGER'} ifexists fullname`>;

function buildDrop(objectType: Drop['objectType']): (ctx: BuildContext, node: DropNode) => Drop {
	return (ctx, node) => {
		const name = childOf(node, 'fullname');
		return createNodeOf(node, {
			kind: 'drop',
			objectType,
			objects: [createNodeOf(name, { kind: 'objectName', name: namesOf(ctx, name) })],
			hasIfExists: findFilledChild(node, 'ifexists') !== null,
		});
	};
}

/** The value of `nmnum` or `minus_num`, as `sqlite3Pragma` gets it: the text without quotes, and `-` before a negative number. */
function pragmaValue(ctx: BuildContext, node: CstNodes['nmnum' | 'minus_num']): string {
	if (node.kind === 'minus_num') return `-${ctx.source.slice(node.children[1].start, node.end)}`;
	const value = node.children[0];
	if (value.type === 'token') return ctx.source.slice(value.start, value.end);
	if (value.kind === 'nm') return nameOf(ctx, value);
	const number = value.children[value.children.length - 1];
	return ctx.source.slice(number.start, number.end);
}

type PragmaNode = Extract<CstNodes['cmd'], { readonly children: readonly [{ readonly kind: 'PRAGMA' }, ...unknown[]] }>;

function buildPragma(ctx: BuildContext, node: PragmaNode): Pragma {
	const value = findChild(node, 'nmnum') ?? findChild(node, 'minus_num');
	return createNodeOf(node, {
		kind: 'pragma',
		name: qualifiedName(ctx, childOf(node, 'nm'), childOf(node, 'dbnm')),
		value: value === null ? null : pragmaValue(ctx, value),
	});
}

/** An expression of ATTACH and DETACH. `resolveAttachExpr` in attach.c makes a name a string. */
function buildAttachExpression(ctx: BuildContext, node: CstNodes['expr']): Expression {
	const expression = buildExpression(ctx, node);
	const isName = node.children.length === 1 && node.children[0].type === 'token';
	if (!isName || expression.kind !== 'columnReference') return expression;
	return createNodeOf(node, { kind: 'stringLiteral', value: expression.name[0] });
}

function schemaNameOf(ctx: BuildContext, node: CommandNode<'REINDEX nm dbnm' | 'ANALYZE nm dbnm'>): readonly string[] {
	return qualifiedName(ctx, childOf(node, 'nm'), childOf(node, 'dbnm'));
}

/** `EXPLAIN [QUERY PLAN] statement`, which the start rule holds around `cmdx`. */
function buildExplain(ctx: BuildContext, node: ExplainNode): Statement {
	const command = childOf(childOf(node, 'cmdx'), 'cmd');
	const statement = buildStatementWith<BuildContext, Statement>(ctx, productionOf(ctx, command), command);
	if (statement.kind === 'explain') throw unexpectedNode(command);
	const explained: ExplainableStatement = statement;
	return createNodeOf(node, {
		kind: 'explain',
		isQueryPlan: hasToken(childOf(node, 'explain'), 'QUERY'),
		statement: explained,
	});
}

export const utilityBuilders: BuildersByKind = {
	'BEGIN transtype trans_opt': (ctx, node) => {
		const type = findFilledChild(node, 'transtype');
		return createNodeOf(node, {
			kind: 'beginTransaction',
			mode: type === null ? 'deferred' : transactionModes[firstToken(type).kind],
		});
	},
	'COMMIT trans_opt': (ctx, node) => createNodeOf(node, { kind: 'commitTransaction' }),
	'END trans_opt': (ctx, node) => createNodeOf(node, { kind: 'commitTransaction' }),
	'ROLLBACK trans_opt': (ctx, node) => createNodeOf(node, { kind: 'rollbackTransaction' }),
	'SAVEPOINT nm': (ctx, node) => createNodeOf(node, { kind: 'savepoint', name: nameOf(ctx, childOf(node, 'nm')) }),
	'RELEASE savepoint_opt nm': (ctx, node) =>
		createNodeOf(node, { kind: 'releaseSavepoint', name: nameOf(ctx, childOf(node, 'nm')) }),
	'ROLLBACK trans_opt TO savepoint_opt nm': (ctx, node) =>
		createNodeOf(node, { kind: 'rollbackToSavepoint', name: nameOf(ctx, childOf(node, 'nm')) }),
	'DROP TABLE ifexists fullname': buildDrop('table'),
	'DROP VIEW ifexists fullname': buildDrop('view'),
	'DROP INDEX ifexists fullname': buildDrop('index'),
	'DROP TRIGGER ifexists fullname': buildDrop('trigger'),
	'PRAGMA nm dbnm': buildPragma,
	'PRAGMA nm dbnm EQ nmnum': buildPragma,
	'PRAGMA nm dbnm LP nmnum RP': buildPragma,
	'PRAGMA nm dbnm EQ minus_num': buildPragma,
	'PRAGMA nm dbnm LP minus_num RP': buildPragma,
	'ATTACH database_kw_opt expr AS expr key_opt': (ctx, node) => {
		const [file, schema] = childNodes(node, 'expr');
		const key = findChild(childOf(node, 'key_opt'), 'expr');
		return createNodeOf(node, {
			kind: 'attach',
			file: buildAttachExpression(ctx, file),
			schema: buildAttachExpression(ctx, schema),
			key: key === null ? null : buildAttachExpression(ctx, key),
		});
	},
	'DETACH database_kw_opt expr': (ctx, node) =>
		createNodeOf(node, { kind: 'detach', schema: buildAttachExpression(ctx, childOf(node, 'expr')) }),
	'VACUUM vinto': buildVacuum,
	'VACUUM nm vinto': buildVacuum,
	REINDEX: (ctx, node) => createNodeOf(node, { kind: 'reindex', name: null }),
	'REINDEX nm dbnm': (ctx, node) => createNodeOf(node, { kind: 'reindex', name: schemaNameOf(ctx, node) }),
	ANALYZE: (ctx, node) => createNodeOf(node, { kind: 'analyze', name: null }),
	'ANALYZE nm dbnm': (ctx, node) => createNodeOf(node, { kind: 'analyze', name: schemaNameOf(ctx, node) }),
	[explainKind]: buildExplain,
};

function buildVacuum(ctx: BuildContext, node: CommandNode<'VACUUM vinto' | 'VACUUM nm vinto'>): Statement {
	const schema = findChild(node, 'nm');
	const into = findChild(childOf(node, 'vinto'), 'expr');
	return createNodeOf(node, {
		kind: 'vacuum',
		schema: schema === null ? null : nameOf(ctx, schema),
		into: into === null ? null : buildExpression(ctx, into),
	});
}
