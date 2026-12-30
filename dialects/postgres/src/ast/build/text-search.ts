import {
	childOf,
	createNode,
	findChild,
	hasToken,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind } from '../cst.ts';
import type { AlterTextSearchConfiguration, AlterTextSearchDictionary } from '../types/routines.ts';
import { buildNameList, buildQualifiedName, buildQualifiedNameList } from './names.ts';
import { buildDefinition } from './options.ts';

/** Builds an AlterTSDictionaryStmt: `ALTER TEXT SEARCH DICTIONARY name (options)`. */
export function buildAlterTextSearchDictionary(
	ctx: BuildContext,
	node: CstNodes['AlterTSDictionaryStmt'],
): AlterTextSearchDictionary {
	return createNode<AlterTextSearchDictionary>(node, {
		kind: 'alterTextSearchDictionary',
		name: buildQualifiedName(ctx, childOf(node, 'any_name')),
		options: buildDefinition(ctx, childOf(node, 'definition')),
	});
}

/** Builds an AlterTSConfigurationStmt. `WITH` and its lookahead form are one keyword. */
export function buildAlterTextSearchConfiguration(
	ctx: BuildContext,
	node: CstNodes['AlterTSConfigurationStmt'],
): AlterTextSearchConfiguration {
	const names = childrenOfKind(node, 'any_name');
	const tokens = findChild(node, 'name_list');
	const dictionaries = findChild(node, 'any_name_list');
	const fields = {
		kind: 'alterTextSearchConfiguration' as const,
		name: buildQualifiedName(ctx, names[0]),
		tokenTypes: tokens === null ? [] : buildNameList(ctx, tokens),
		dictionaries: dictionaries === null ? [] : buildQualifiedNameList(ctx, dictionaries),
		replacedDictionary: null,
		hasIfExists: hasToken(node, 'IF_P'),
	};
	const tail = productionOf(ctx, node).slice('ALTER TEXT_P SEARCH CONFIGURATION any_name '.length);
	switch (tail) {
		case 'ADD_P MAPPING FOR name_list any_with any_name_list':
			return createNode<AlterTextSearchConfiguration>(node, { ...fields, action: 'addMapping' });
		case 'ALTER MAPPING FOR name_list any_with any_name_list':
			return createNode<AlterTextSearchConfiguration>(node, { ...fields, action: 'alterMapping' });
		case 'ALTER MAPPING REPLACE any_name any_with any_name':
		case 'ALTER MAPPING FOR name_list REPLACE any_name any_with any_name':
			return createNode<AlterTextSearchConfiguration>(node, {
				...fields,
				action: 'replaceDictionary',
				dictionaries: [buildQualifiedName(ctx, names[2])],
				replacedDictionary: buildQualifiedName(ctx, names[1]),
			});
		case 'DROP MAPPING FOR name_list':
		case 'DROP MAPPING IF_P EXISTS FOR name_list':
			return createNode<AlterTextSearchConfiguration>(node, { ...fields, action: 'dropMapping' });
	}
	throw unexpectedNode(node);
}
