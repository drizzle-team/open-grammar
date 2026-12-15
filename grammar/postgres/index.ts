// This file is written by `npm run grammar:import` from upstream/postgres/REL_19_0/gram.y and kwlist.h. Do not edit it.
import { baseGrammar } from '../../generator/rules.ts';
import { ruleLines, tokenOrder } from './numbering.ts';
import { precedence } from './precedence.ts';
import { parse_toplevel } from './start.ts';
import * as start from './start.ts';
import * as statementsRoles from './statements-roles.ts';
import * as statementsSettings from './statements-settings.ts';
import * as statementsAlterTable from './statements-alter-table.ts';
import * as statementsCursors from './statements-cursors.ts';
import * as statementsCopy from './statements-copy.ts';
import * as statementsCreateTable from './statements-create-table.ts';
import * as statementsCreateObjects from './statements-create-objects.ts';
import * as statementsForeignData from './statements-foreign-data.ts';
import * as statementsPoliciesTriggers from './statements-policies-triggers.ts';
import * as statementsDefine from './statements-define.ts';
import * as statementsDrop from './statements-drop.ts';
import * as statementsPrivileges from './statements-privileges.ts';
import * as statementsIndexes from './statements-indexes.ts';
import * as statementsFunctions from './statements-functions.ts';
import * as statementsMaintenance from './statements-maintenance.ts';
import * as statementsAlterObjects from './statements-alter-objects.ts';
import * as statementsPublications from './statements-publications.ts';
import * as statementsRulesNotify from './statements-rules-notify.ts';
import * as statementsTransactions from './statements-transactions.ts';
import * as statementsDatabases from './statements-databases.ts';
import * as statementsExplainPrepare from './statements-explain-prepare.ts';
import * as statementsModify from './statements-modify.ts';
import * as queries from './queries.ts';
import * as fromClause from './from-clause.ts';
import * as types from './types.ts';
import * as expressions from './expressions.ts';
import * as windows from './windows.ts';
import * as expressionParts from './expression-parts.ts';
import * as json from './json.ts';
import * as names from './names.ts';
import * as keywordCategories from './keyword-categories.ts';
import * as tokens from './tokens.ts';

/** The Postgres grammar as gram.y defines it. */
export const postgresGrammar = baseGrammar({
	modules: [tokens, start, statementsRoles, statementsSettings, statementsAlterTable, statementsCursors, statementsCopy, statementsCreateTable, statementsCreateObjects, statementsForeignData, statementsPoliciesTriggers, statementsDefine, statementsDrop, statementsPrivileges, statementsIndexes, statementsFunctions, statementsMaintenance, statementsAlterObjects, statementsPublications, statementsRulesNotify, statementsTransactions, statementsDatabases, statementsExplainPrepare, statementsModify, queries, fromClause, types, expressions, windows, expressionParts, json, names, keywordCategories],
	start: parse_toplevel,
	precedence,
	expectedConflicts: 0,
	ruleLines,
	tokenOrder,
});
