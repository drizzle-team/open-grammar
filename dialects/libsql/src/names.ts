import type { ProblemRules, StatementNames } from '../../../shared/problems/name-problems.ts';
import {
	alterTableNames,
	createIndexNames,
	createTriggerNames,
	dropNames,
	noNames,
	problemRules as sqliteProblemRules,
	queryNames,
} from '../../sqlite/src/names.ts';
import type { LibsqlNodes } from './ast/types/nodes.ts';

/** The names that libSQL checks: those of SQLite. A function of CREATE FUNCTION names no table. */
function statementNames(statement: LibsqlNodes['statement']): StatementNames {
	switch (statement.kind) {
		case 'select':
		case 'values':
		case 'setOperation':
		case 'insert':
		case 'update':
		case 'delete':
		case 'explain':
			return queryNames;
		case 'createTableAs':
			return statement.hasIfNotExists ? noNames : queryNames;
		case 'createIndex':
			return createIndexNames(statement);
		case 'createTrigger':
			return createTriggerNames(statement);
		case 'alterTable':
			return alterTableNames(statement);
		case 'drop':
			return dropNames(statement);
		case 'createView':
		case 'createTable':
		case 'createVirtualTable':
		case 'createUserFunction':
		case 'analyze':
		case 'reindex':
		case 'pragma':
		case 'vacuum':
		case 'attach':
		case 'detach':
		case 'beginTransaction':
		case 'commitTransaction':
		case 'rollbackTransaction':
		case 'savepoint':
		case 'releaseSavepoint':
		case 'rollbackToSavepoint':
			return noNames;
	}
}

export const problemRules: ProblemRules = { ...sqliteProblemRules, statementNames };
