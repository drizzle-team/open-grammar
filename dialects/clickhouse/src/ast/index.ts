import type { AstBuilder } from '../../../../shared/ast/builder.ts';
import { readProductionTexts } from '../../../../shared/ast/cst.ts';
import type { ParsedStatement } from '../../../../shared/parser/types.ts';
import type { ClickhouseOptions } from '../dialect.ts';
import { tables } from '../generated/tables.ts';
import { buildBody, buildParsedStatement } from './builder.ts';
import type { BuildContext } from './cst.ts';
import { clickhouseBuilders } from './statements/index.ts';
import type { Statement } from './types/statement.ts';

export { AstBuildError, AstNotImplementedError } from '../../../../shared/ast/errors.ts';
export type * from './types/index.ts';

const productionTexts = readProductionTexts(tables);

function contextOf(source: string, options: ClickhouseOptions): BuildContext {
	return {
		source,
		productionTexts,
		builders: clickhouseBuilders as BuildContext['builders'],
		options,
		buildBody,
		buildStatement: buildParsedStatement,
	};
}

/**
 * Builds the AST of one statement of a ClickHouse parse result, with the parse settings of the parse, which the builder
 * needs to read a part of the text again, such as the rows of VALUES. Throws `AstBuildError` if the statement has errors,
 * a repair or no content.
 */
export function buildAst(source: string, statement: ParsedStatement, options: ClickhouseOptions = {}): Statement {
	return buildParsedStatement(contextOf(source, options), statement);
}

/** The AST build for the CSTs of the ClickHouse tables, with the default parse settings. */
export const clickhouseAstBuilder: AstBuilder<Statement> = {
	build: (source, statement) => buildAst(source, statement),
	hasBuilder: (kind) => Object.hasOwn(clickhouseBuilders, kind),
};
