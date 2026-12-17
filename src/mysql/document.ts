import { DialectParser } from '../core/parse.ts';
import { grammarOf } from '../core/parser.ts';
import { AstBuildError, AstNotImplementedError } from '../shared/ast/errors.ts';
import { readAstOperations } from '../shared/completion/document.ts';
import type { SchemaDescription } from '../shared/completion/types.ts';
import { findStatementProblems, ProblemContext, type NameProblem, type StatementDefinitions } from '../shared/name-problems.ts';
import { createParseDocument, type ParseDocument } from '../shared/parse-document.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { createMysqlDialect, mysqlDialect, type MysqlOptions } from './dialect.ts';
import { nameDialectOf, problemRules, schemaForRules, type LowerCaseTableNames } from './name-rules.ts';

/**
 * One MySQL SQL text with its statements, its errors, the AST of each statement and its name problems. The options of the
 * document decide what the text means: with ANSI_QUOTES `"x"` is a name, with PIPES_AS_CONCAT `||` joins strings.
 * The completion, the highlighting and the summary of MySQL are not part of it yet.
 */
export interface SqlDocument extends ParseDocument<Statement> {
	readonly schema: SchemaDescription | undefined;
	/**
	 * The names that the server rejects: unknown and ambiguous columns and tables, in input order. They are never in `errors`.
	 * Only what the schema description and the text prove is a problem. A statement with errors gives none.
	 */
	nameProblems(): readonly NameProblem[];
}

export interface DocumentOptions extends MysqlOptions {
	/** The description of the database. Its `searchPath` holds the current database. */
	readonly schema?: SchemaDescription;
	/**
	 * The value of lower_case_table_names of the server, which decides whether table names compare with their case. The
	 * default is 1: names compare without their case, so that no name of a server with another value is reported by mistake.
	 */
	readonly lowerCaseTableNames?: LowerCaseTableNames;
}

const mysqlGrammar = grammarOf(mysqlDialect.tables);

/** The statements whose AST defines a relation. */
const definitionKinds: ReadonlySet<string> = new Set(['createTable', 'createTableAs', 'createTableLike']);

/** Creates a document for a MySQL SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	const dialect = options.sqlMode === undefined && options.version === undefined ? mysqlDialect : createMysqlDialect(options);
	const document = createParseDocument(new DialectParser(dialect, mysqlGrammar), (text, statement) => buildAst(text, statement, options), source);
	const nameDialect = nameDialectOf(options.lowerCaseTableNames ?? 1);
	let problems: { readonly source: string; readonly list: readonly NameProblem[] } | undefined;
	const astOf = (index: number): Statement | undefined => {
		try {
			return document.ast(index);
		} catch (error) {
			if (error instanceof AstBuildError || error instanceof AstNotImplementedError) return undefined;
			throw error;
		}
	};
	const findProblems = (): readonly NameProblem[] => {
		const text = document.source;
		const statements = document.statements.filter((statement) => statement.end > statement.start);
		const asts = statements.map((statement) => astOf(statement.index));
		// Only the definitions of definitionKinds give facts. Any other CREATE, ALTER or RENAME is unreliable, because the
		// document does not read what it defines, and `brokenDefinition` then stops the proof for the whole text.
		const definitions = statements.map((statement, index): StatementDefinitions => {
			const ast = asts[index];
			const statementText = text.slice(statement.start, statement.end);
			if (ast === undefined || !definitionKinds.has(ast.kind)) return { operations: [], isReliable: ast !== undefined && !problemRules.brokenDefinition?.test(statementText), text: statementText };
			try {
				return { operations: readAstOperations(nameDialect, text, ast), isReliable: true, text: statementText };
			} catch {
				return { operations: [], isReliable: false, text: statementText };
			}
		});
		const context = new ProblemContext(nameDialect, schemaForRules(options.schema, options.lowerCaseTableNames ?? 1), definitions);
		return statements.flatMap((statement, index) => {
			const ast = asts[index];
			return ast === undefined ? [] : findStatementProblems(ast, context).map((problem) => ({ ...problem, statement: statement.index }));
		});
	};
	return {
		get source() {
			return document.source;
		},
		get statements() {
			return document.statements;
		},
		get errors() {
			return document.errors;
		},
		schema: options.schema,
		update: (text) => document.update(text),
		ast: (statement) => document.ast(statement),
		nameProblems() {
			if (problems?.source !== document.source) problems = { source: document.source, list: findProblems() };
			return problems.list;
		},
	};
}
