import { grammarOf } from '../core/parser.ts';
import type { DocumentDialect } from '../shared/dialect.ts';
import { createSqlDocument, type DocumentOptions as SharedDocumentOptions, type EditorDialect, type SqlDocument as SharedSqlDocument } from '../shared/sql-document.ts';
import type { SummaryWords } from '../shared/summary.ts';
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

/**
 * One MySQL SQL text with all results about it. The options of the document decide what the text means: with ANSI_QUOTES
 * `"x"` is a name, with PIPES_AS_CONCAT `||` joins strings.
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

/** The words that name a command. The other words of MySQL statements count as the command itself. */
const summaryWords: SummaryWords = {
	objectWords: new Set([
		'DATABASE', 'EVENT', 'FUNCTION', 'GROUP', 'INDEX', 'INSTANCE', 'LIBRARY', 'POLICY', 'PROCEDURE', 'ROLE', 'SCHEMA', 'SERVER', 'SYSTEM', 'TABLE', 'TABLES',
		'TABLESPACE', 'TRIGGER', 'USER', 'VIEW',
	]),
	modifiers: new Set(['OR', 'REPLACE', 'TEMPORARY', 'UNIQUE', 'FULLTEXT', 'SPATIAL', 'UNDO', 'EXTERNAL', 'AGGREGATE', 'MATERIALIZED', 'JSON', 'RELATIONAL', 'DUALITY']),
	aliases: { VALUES: 'SELECT', TABLE: 'SELECT', REPLACE: 'INSERT', DESCRIBE: 'EXPLAIN', DESC: 'EXPLAIN' },
	effectOf: () => null,
};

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
	document.setSchema = (schema) => setSchema(schemaForRules(schema, lowerCaseTableNames));
	return document;
}

/** What the editor extension of `pg-parser/codemirror` needs of MySQL with the default sql_mode. */
export const mysqlEditorDialect: EditorDialect = {
	createDocument,
	nameQuotes: completionRulesOf(mysqlDialect.tables, lexicalModeOf('', defaultVersion), defaultVersion).nameQuotes,
	defaultSearchPath: nameDialectOf(1).names.defaultSearchPath,
	relationHint: problemRules.messages.relationHint,
};
