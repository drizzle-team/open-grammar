// The clauses that CREATE TABLE, CREATE TABLE AS, CREATE VIEW, CREATE MATERIALIZED VIEW, CREATE INDEX and CREATE SEQUENCE share.
import { findChild, hasToken } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, wordOf } from '../cst.ts';
import type { DefinitionElement } from '../types/options.ts';
import type { RelationPersistence } from '../types/tables.ts';
import { buildNameList } from './names.ts';
import { buildRelationOptions } from './options.ts';

/** Builds an OptTemp or OptNoLog. */
export function buildPersistence(node: CstNodes['OptTemp']): RelationPersistence {
	if (hasToken(node, 'TEMPORARY', 'TEMP')) return 'temporary';
	return hasToken(node, 'UNLOGGED') ? 'unlogged' : 'permanent';
}

/** The options of an opt_reloptions or OptWith. `WITHOUT OIDS` gives no options. */
export function buildOptionalRelationOptions(
	ctx: BuildContext,
	node: CstNodes['OptWith' | 'opt_reloptions'],
): DefinitionElement[] {
	const options = findChild(node, 'reloptions');
	return options === null ? [] : buildRelationOptions(ctx, options);
}

/** The name of a table_access_method_clause, or null. */
export function buildTableAccessMethod(ctx: BuildContext, node: CstNodes['table_access_method_clause']): string | null {
	const name = findChild(node, 'name');
	return name === null ? null : wordOf(ctx.source, name);
}

/** The name of an OptTableSpace, or null. */
export function buildTablespace(ctx: BuildContext, node: CstNodes['OptTableSpace']): string | null {
	const name = findChild(node, 'name');
	return name === null ? null : wordOf(ctx.source, name);
}

/** The names of an opt_column_list, or an empty list. */
export function buildOptionalColumns(ctx: BuildContext, node: CstNodes['opt_column_list' | 'ViewStmt']): string[] {
	const list = findChild(node, 'columnList');
	return list === null ? [] : buildNameList(ctx, list);
}

/** True unless an opt_with_data says `WITH NO DATA`. */
export function buildHasData(node: CstNodes['opt_with_data']): boolean {
	return !hasToken(node, 'NO');
}
