import type { ProblemMessage, ProblemRules } from '../../../shared/name-problems.ts';
import { cstOf, find, tokensOf } from '../../../shared/utils/cst.ts';

/** `"name"` with quotes, as the messages of Postgres write an identifier. */
function quotedName(name: string): string {
	return `"${name}"`;
}

function problem(code: string, message: string): ProblemMessage {
	return { message, code };
}

const droppedObjectWords: Readonly<Record<string, string>> = { table: 'table', view: 'view', materializedView: 'materialized view', foreignTable: 'foreign table', sequence: 'sequence' };

/** The hint of an unknown relation with a close name. It is the only text of the name problems that Postgres does not give. */
function relationHint(name: string): string {
	return `Perhaps you meant the relation ${quotedName(name)}.`;
}

/** The messages, the SQLSTATE codes and the hints of Postgres. */
export const problemRules: ProblemRules = {
	sequenceColumns: ['last_value', 'log_cnt', 'is_called'],
	searchPathChange: /search_path|^set\s+(?:(?:session|local)\s+)?schema\b/i,
	hiddenDefinition: /^(?:do|call|create\s+extension|alter\s+extension|import\s+foreign\s+schema)\b/i,
	unnamedSubquery: 'unnamed_subquery',
	nameQuote: '"',
	isViewCheckedAtCreation: true,
	isUnusedCommonTableExpressionChecked: true,
	relationNameTokens(node) {
		const name = find(cstOf(node), 'qualified_name');
		return name === null ? null : tokensOf(name);
	},
	messages: {
		ambiguousOutputColumn: (clause, name) => problem('42702', `${clause === 'distinctOn' ? 'DISTINCT ON' : clause === 'orderBy' ? 'ORDER BY' : 'GROUP BY'} ${quotedName(name)} is ambiguous`),
		ambiguousColumn: (name) => problem('42702', `column reference ${quotedName(name)} is ambiguous`),
		ambiguousRelation: (name) => problem('42P09', `table reference ${quotedName(name)} is ambiguous`),
		unknownColumn: (name) => problem('42703', `column ${quotedName(name)} does not exist`),
		unknownQualifiedColumn: (qualifier, name) => problem('42703', `column ${qualifier}.${name} does not exist`),
		unknownTargetColumn: (name, relation) => problem('42703', `column ${quotedName(name)} of relation ${quotedName(relation)} does not exist`),
		missingEntry: (qualifier) => problem('42P01', `missing FROM-clause entry for table ${quotedName(qualifier)}`),
		invalidEntry: (qualifier) => problem('42P01', `invalid reference to FROM-clause entry for table ${quotedName(qualifier)}`),
		unknownRelation: (name) => problem('42P01', `relation ${quotedName(name)} does not exist`),
		unknownDroppedRelation: (objectType, name) => problem('42P01', `${droppedObjectWords[objectType]} ${quotedName(name)} does not exist`),
		qualifyColumnHint: 'Try using a table-qualified name.',
		qualifySystemColumnHint: 'To reference that column, you must use a table-qualified name.',
		lateralColumnHint: 'To reference that column, you must mark this subquery with LATERAL.',
		lateralTableHint: 'To reference that table, you must mark this subquery with LATERAL.',
		aliasHint: (alias) => `Perhaps you meant to reference the table alias ${quotedName(alias)}.`,
		columnHint(labels) {
			const quoted = labels.map(quotedName);
			if (quoted.length === 1) return `Perhaps you meant to reference the column ${quoted[0]}.`;
			if (quoted.length === 2) return `Perhaps you meant to reference the column ${quoted[0]} or the column ${quoted[1]}.`;
			return undefined;
		},
		relationHint,
	},
};
