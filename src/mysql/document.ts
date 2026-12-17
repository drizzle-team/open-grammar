import { grammarOf } from '../core/parser.ts';
import type { DocumentDialect } from '../shared/dialect.ts';
import { createSqlDocument, type DocumentOptions as SharedDocumentOptions, type EditorDialect, type SqlDocument as SharedSqlDocument } from '../shared/sql-document.ts';
import { AstBuildError } from '../shared/ast/errors.ts';
import type { StatementSummary } from '../shared/summary.ts';
import type { ParsedStatement } from '../core/types.ts';
import { buildAst } from './ast/index.ts';
import type { Statement } from './ast/types/statement.ts';
import { completionRulesOf } from './completion/marks.ts';
import { readStatementNames, scopeAt } from './completion/scope.ts';
import { createMysqlDialect, defaultVersion, mysqlDialect, type MysqlOptions } from './dialect.ts';
import { highlightRules } from './highlight.ts';
import { keywords } from './keywords.ts';
import { unquote } from './ast/build/names.ts';
import { lexicalModeOf } from './lexer.ts';
import { nameDialectOf, problemRules, schemaForRules, type LowerCaseTableNames } from './name-rules.ts';
import { summarizeMysql, summaryWords } from './summary.ts';

/**
 * One MySQL SQL text with all results about it. The options of the document decide what the text means: with ANSI_QUOTES
 * `"x"` is a name, with PIPES_AS_CONCAT `||` joins strings. An option of `parse` that is not given is not known to the
 * summary, which then counts each reading of the other values.
 */
export interface SqlDocument extends SharedSqlDocument<Statement> {}

export interface DocumentOptions extends SharedDocumentOptions, MysqlOptions {
	/**
	 * The value of lower_case_table_names of the server, which decides whether table names compare with their case. The
	 * default is 1: names compare without their case, so that no name of a server with another value is reported by mistake.
	 */
	readonly lowerCaseTableNames?: LowerCaseTableNames;
}

const mysqlGrammar = grammarOf(mysqlDialect.tables);

const dialects = new Map<string, DocumentDialect<Statement>>();

/** The document dialect of the options. The dialects of the same options are one object, so that their caches are shared. */
export function documentDialectOf(options: DocumentOptions): DocumentDialect<Statement> {
	const sqlMode = options.sqlMode ?? '';
	const version = options.version ?? defaultVersion;
	const lowerCaseTableNames = options.lowerCaseTableNames ?? 1;
	const key = `${sqlMode}\u0000${version}\u0000${lowerCaseTableNames}`;
	const known = dialects.get(key);
	if (known !== undefined) return known;
	const dialect = options.sqlMode === undefined && options.version === undefined ? mysqlDialect : createMysqlDialect(options);
	const recovery = dialect.recovery;
	if (recovery === undefined) throw new TypeError('The MySQL dialect has no recovery costs.');
	const mode = lexicalModeOf(sqlMode, version);
	const documentDialect: DocumentDialect<Statement> = {
		...dialect,
		...nameDialectOf(lowerCaseTableNames),
		recovery,
		keywords: [...keywords].map((name) => ({ name: name.toLowerCase(), token: name })),
		tokenValue(source, token) {
			const text = source.slice(token.start, token.end);
			if (token.tokenClass === 'string') return unquote(token.kind === 'NCHAR_STRING' ? text.slice(1) : text, !mode.hasNoBackslashEscapes);
			return token.tokenClass === 'quoted_identifier' && text.length >= 2 ? unquote(text, false) : text;
		},
		buildAst: (source, statement) => buildAst(source, statement, options),
		scopeAt,
		readStatementNames,
		completion: completionRulesOf(dialect.tables, mode, version),
		highlight: highlightRules,
		summary: summaryWords,
	};
	dialects.set(key, documentDialect);
	return documentDialect;
}

/** Creates a document for a MySQL SQL text. */
export function createDocument(source: string, options: DocumentOptions = {}): SqlDocument {
	const lowerCaseTableNames = options.lowerCaseTableNames ?? 1;
	const document = createSqlDocument(documentDialectOf(options), mysqlGrammar, source, { ...options, schema: schemaForRules(options.schema, lowerCaseTableNames) });
	const setSchema = document.setSchema.bind(document);
	// The document reads the description of the rules, and shows the one of the caller, which an editor compares with its own.
	let given = options.schema;
	Object.defineProperty(document, 'schema', { get: () => given });
	document.setSchema = (schema) => {
		given = schema;
		setSchema(schemaForRules(schema, lowerCaseTableNames));
	};
	const astOrUndefined = (statement: ParsedStatement): Statement | undefined => {
		try {
			return document.ast(statement);
		} catch (error) {
			if (error instanceof AstBuildError) return undefined;
			throw error;
		}
	};
	// The summary needs the text around the statement and the options that were not given, which the document dialect
	// does not see.
	document.summary = (statement): StatementSummary => {
		const index = typeof statement === 'number' ? statement : statement.index;
		const statements = document.statements;
		const current = statements[index];
		if (current === undefined || (typeof statement !== 'number' && current !== statement)) {
			throw new RangeError('The statement is not part of the current text. Take the statement from `statements` after the last update.');
		}
		const previous = statements[index - 1];
		const next = statements[index + 1];
		const text = {
			start: previous === undefined ? 0 : (previous.terminator?.end ?? previous.end),
			end: current.terminator?.end ?? (next === undefined ? document.source.length : current.end),
		};
		return summarizeMysql(document.source, current, text, astOrUndefined(current), options);
	};
	return document;
}

const editorDialects = new Map<string, EditorDialect>();

/**
 * What the editor extension of `pg-parser/codemirror` needs of MySQL with the options of a server: its documents get
 * the options, and with ANSI_QUOTES `"` quotes a name. The same options give the same object, because the editor reads
 * the whole text again for another dialect object.
 */
export function createMysqlEditorDialect(options: Pick<DocumentOptions, 'sqlMode' | 'version' | 'lowerCaseTableNames'>): EditorDialect {
	const { sqlMode, version, lowerCaseTableNames } = options;
	// An option that is not given stays unknown to the summary, so it is part of the key as null.
	const key = JSON.stringify([sqlMode ?? null, version ?? null, lowerCaseTableNames ?? null]);
	const known = editorDialects.get(key);
	if (known !== undefined) return known;
	const bound = { ...(sqlMode !== undefined ? { sqlMode } : {}), ...(version !== undefined ? { version } : {}), ...(lowerCaseTableNames !== undefined ? { lowerCaseTableNames } : {}) };
	const dialect: EditorDialect = {
		createDocument: (source, documentOptions) => createDocument(source, { ...documentOptions, ...bound }),
		nameQuotes: completionRulesOf(mysqlDialect.tables, lexicalModeOf(sqlMode ?? '', version ?? defaultVersion), version ?? defaultVersion).nameQuotes,
		// `--` starts a comment only before white space, and `#` before any text.
		lineComment: '#',
		defaultSearchPath: nameDialectOf(lowerCaseTableNames ?? 1).names.defaultSearchPath,
		relationHint: problemRules.messages.relationHint,
	};
	editorDialects.set(key, dialect);
	return dialect;
}

/** What the editor extension of `pg-parser/codemirror` needs of MySQL with the default sql_mode. */
export const mysqlEditorDialect: EditorDialect = createMysqlEditorDialect({});
