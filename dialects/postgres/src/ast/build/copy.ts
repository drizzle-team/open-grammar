import { childOf, createNode, findChild, hasToken, productionOf } from '../../../../../shared/ast/cst.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, childrenOfKind, wordOf } from '../cst.ts';
import type { StringLiteral } from '../types/expressions.ts';
import type { Copy, UtilityOption } from '../types/utility.ts';
import { buildStringLiteral } from './expressions.ts';
import { buildNameList } from './names.ts';
import { buildPreparableStatement, buildWhere } from './queries.ts';
import { buildRelationReference } from './utility-objects.ts';
import { buildCopyGenericOptions, buildCopyOldOption, stringOption } from './utility-options.ts';

/**
 * Builds a CopyStmt. The old options, a leading `BINARY` and `USING DELIMITERS` become the options
 * of the list syntax in the order of Postgres: `BINARY`, then `DELIMITERS`, then the other options.
 */
export function buildCopy(ctx: BuildContext, node: CstNodes['CopyStmt']): Copy {
	const options: UtilityOption[] = [];
	const binary = findChild(node, 'opt_binary');
	if (binary !== null && binary.children.length > 0) {
		options.push(
			stringOption(binary, 'format', createNode<StringLiteral>(binary, { kind: 'stringLiteral', value: 'binary' })),
		);
	}
	const delimiter = findChild(node, 'copy_delimiter');
	if (delimiter !== null && delimiter.children.length > 0) {
		options.push(stringOption(delimiter, 'delimiter', buildStringLiteral(ctx, childOf(delimiter, 'Sconst'))));
	}
	const copyOptions = childOf(node, 'copy_options');
	const genericList = findChild(copyOptions, 'copy_generic_opt_list');
	if (genericList !== null) {
		options.push(...buildCopyGenericOptions(ctx, genericList));
	} else {
		options.push(
			...childrenOfKind(childOf(copyOptions, 'copy_opt_list'), 'copy_opt_item').map((item) =>
				buildCopyOldOption(ctx, item)
			),
		);
	}
	const relation = findChild(node, 'qualified_name');
	const columnList = findChild(node, 'opt_column_list');
	const columns = columnList === null ? null : findChild(columnList, 'columnList');
	const query = findChild(node, 'PreparableStmt');
	const file = childOf(node, 'copy_file_name');
	const where = findChild(node, 'where_clause');
	return createNode<Copy>(node, {
		kind: 'copy',
		relation: relation === null ? null : buildRelationReference(ctx, relation),
		columns: columns === null ? [] : buildNameList(ctx, columns),
		query: query === null ? null : buildPreparableStatement(ctx, query),
		isFrom: relation !== null && hasToken(childOf(node, 'copy_from'), 'FROM'),
		isProgram: hasToken(childOf(node, 'opt_program'), 'PROGRAM'),
		fileName: productionOf(ctx, file) === 'Sconst' ? wordOf(ctx.source, childOf(file, 'Sconst')) : null,
		options,
		where: where === null ? null : buildWhere(ctx, where),
	});
}
