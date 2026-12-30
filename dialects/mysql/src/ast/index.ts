import type { AstBuilder } from '../../../../shared/ast/builder.ts';
import { assertBuildable, findChild, readProductionTexts } from '../../../../shared/ast/cst.ts';
import { AstBuildError } from '../../../../shared/ast/errors.ts';
import type { ParsedStatement } from '../../../../shared/parser/types.ts';
import { lexicalModeOfOptions, type MysqlOptions } from '../dialect.ts';
import { tables } from '../generated/tables.ts';
import type { LexicalMode } from '../lexer.ts';
import { buildStatementNode, numberParameters } from './builder.ts';
import { type BuildContext, type BuildersByKind, createNodeOf } from './cst.ts';
import { administrationStatementBuilders } from './statements/administration.ts';
import { definitionStatementBuilders } from './statements/definitions.ts';
import { programStatementBuilders } from './statements/programs.ts';
import { queryBuilders } from './statements/queries.ts';
import { securityStatementBuilders } from './statements/security.ts';
import { sessionStatementBuilders } from './statements/sessions.ts';
import { tableBuilders } from './statements/tables.ts';
import type { Statement } from './types/statement.ts';

export { AstBuildError, AstNotImplementedError } from '../../../../shared/ast/errors.ts';
export type * from './types/index.ts';

/** The builders of the statement kinds of the AST. */
const mysqlBuilders: BuildersByKind = {
	...queryBuilders,
	...tableBuilders,
	...definitionStatementBuilders,
	...programStatementBuilders,
	...securityStatementBuilders,
	...sessionStatementBuilders,
	...administrationStatementBuilders,
};

const productionTexts = readProductionTexts(tables);

/**
 * The AST of a statement. A statement kind is the rule name of the child of `statement`, such as `select_statement`, or the
 * production of `statement` for a statement without a rule of its own.
 */
function buildWith(source: string, statement: ParsedStatement, mode: LexicalMode): Statement {
	assertBuildable(statement);
	const root = statement.cst;
	const ctx: BuildContext = {
		source,
		productionTexts,
		builders: mysqlBuilders as BuildContext['builders'],
		mode,
		parameters: numberParameters(root),
		localNames: new Set(),
		isTriggerBody: false,
	};
	const node = findChild(root, 'statement');
	if (node !== null) return buildStatementNode(ctx, node);
	// BEGIN [WORK] starts a transaction only at the top level, so it is a production of the start rule.
	if (root.children.some((child) => child.type === 'token' && child.kind === 'BEGIN')) {
		return createNodeOf(root, { kind: 'beginTransaction', hasConsistentSnapshot: false, isReadOnly: null });
	}
	throw new AstBuildError('The statement is empty, so it has no AST.');
}

const defaultMode = lexicalModeOfOptions({});

/** The AST build for the CSTs of the MySQL tables, with the default sql_mode and version. */
export const mysqlAstBuilder: AstBuilder<Statement> = {
	build: (source, statement) => buildWith(source, statement, defaultMode),
	hasBuilder: (kind) => Object.hasOwn(mysqlBuilders, kind),
};

/**
 * Builds the AST of one statement of a MySQL parse result, with the sql_mode and the version of the parse: NO_BACKSLASH_ESCAPES
 * changes the value of a string, and REAL_AS_FLOAT the type REAL. Throws `AstBuildError` if the statement has errors, a
 * repair or no content.
 */
export function buildAst(source: string, statement: ParsedStatement, options: MysqlOptions = {}): Statement {
	return buildWith(source, statement, lexicalModeOfOptions(options));
}
