import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { CstNode } from '../../../../shared/parser/types.ts';
import {
	checkAlterDatabase,
	checkAlterTablespace,
	checkCreateDatabase,
	checkCreateSpatialReferenceSystem,
	checkCreateTablespace,
	checkDropObject,
	checkLogfileGroup,
	checkServerOptions,
	checkSrid,
} from './objects.ts';
import { checkOptions, optionsOf, partitionOptions } from './options.ts';
import {
	checkAlterTable,
	checkColumnDefinition,
	checkCreateIndex,
	checkCreateTable,
	checkDropIndex,
	checkFileAttribute,
	checkPartitionClause,
	checkPartitionDefinition,
	checkPartitionTarget,
	checkTableConstraint,
} from './tables.ts';
import { checkAlterView, checkCreateView, checkDualityObject, checkDualityPlacement } from './views.ts';

type NodeCheck = (node: CstNode, source: string) => CheckError | undefined;

const nodeChecks: Readonly<Record<string, NodeCheck>> = {
	create_table_statement: checkCreateTable,
	alter_table_statement: checkAlterTable,
	partition_target: checkPartitionTarget,
	column_definition: checkColumnDefinition,
	table_constraint: checkTableConstraint,
	create_index_statement: checkCreateIndex,
	drop_index_statement: checkDropIndex,
	partition_clause: checkPartitionClause,
	partition_definition: checkPartitionDefinition,
	subpartition_definition: (node, source) => checkOptions(optionsOf(node, () => false), partitionOptions, source),
	create_view_statement: checkCreateView,
	alter_view_statement: checkAlterView,
	duality_object: checkDualityObject,
	drop_object_statement: checkDropObject,
	create_database_statement: checkCreateDatabase,
	alter_database_statement: checkAlterDatabase,
	create_tablespace_statement: checkCreateTablespace,
	alter_tablespace_statement: checkAlterTablespace,
	logfile_group_statement: checkLogfileGroup,
	server_option_list: checkServerOptions,
	file_attribute: checkFileAttribute,
	create_spatial_reference_system_statement: checkCreateSpatialReferenceSystem,
	drop_spatial_reference_system_statement: (node, source) => checkSrid(node, 'DROP SPATIAL REFERENCE SYSTEM', source),
};

/** The statements of data definition. The errors of the server in them come from a pass over the whole statement. */
const statementsWithServerErrors = [
	'create_table_statement',
	'alter_table_statement',
	'create_index_statement',
	'drop_index_statement',
	'create_view_statement',
	'alter_view_statement',
	'drop_object_statement',
	'create_database_statement',
	'alter_database_statement',
	'create_tablespace_statement',
	'alter_tablespace_statement',
	'logfile_group_statement',
	'create_server_statement',
	'alter_server_statement',
	'create_spatial_reference_system_statement',
	'drop_spatial_reference_system_statement',
];

/**
 * True when nothing but white space or the terminator follows the statement. The servers report their errors of data
 * definition after the whole statement parses, so a syntax error later in the statement comes first.
 */
export function isComplete(node: CstNode, source: string): boolean {
	const rest = source.slice(node.end).trimStart();
	return rest === '' || rest.startsWith(';');
}

/** The first error of the server in the statement, in the order in which the parse reduces the nodes. */
function serverErrorOf(statement: CstNode, source: string): CheckError | undefined {
	if (!isComplete(statement, source)) return undefined;
	const pending: { node: CstNode; isVisited: boolean }[] = [{ node: statement, isVisited: false }];
	while (pending.length > 0) {
		const item = pending.pop()!;
		if (!item.isVisited) {
			pending.push({ node: item.node, isVisited: true });
			for (let index = item.node.children.length - 1; index >= 0; index--) {
				const child = item.node.children[index];
				if (child.type === 'node') pending.push({ node: child, isVisited: false });
			}
			continue;
		}
		const check = nodeChecks[item.node.kind];
		const error = check === undefined ? undefined : check(item.node, source);
		if (error?.kind === 'check') return error;
	}
	return undefined;
}

function syntaxErrorOf(check: NodeCheck): NodeCheck {
	return (node, source) => {
		const error = check(node, source);
		return error?.kind === 'syntax' ? error : undefined;
	};
}

/**
 * The grammar checks of data definition, keyed by rule name. A node reports the syntax errors that the servers raise
 * at its tokens, and a statement reports the first error of the server in it, when the text alone decides it.
 */
export const definitionChecks: Readonly<Record<string, GrammarCheck>> = {
	...Object.fromEntries(Object.entries(nodeChecks).map(([kind, check]) => [kind, syntaxErrorOf(check)])),
	...Object.fromEntries(
		statementsWithServerErrors.map((kind) => {
			const check = nodeChecks[kind] === undefined ? undefined : syntaxErrorOf(nodeChecks[kind]);
			return [kind, (node: CstNode, source: string) => check?.(node, source) ?? serverErrorOf(node, source)];
		}),
	),
	statement: (node, source) => (isComplete(node, source) ? checkDualityPlacement(node) : undefined),
};
