// Imports the built package by its name, as a consumer does, and prints what the entry points give.
import * as core from 'open-grammar/parser';
import * as postgres from 'open-grammar/postgres';
import * as query from 'open-grammar/postgres/query';
import * as codemirror from 'open-grammar/codemirror';
import * as sqlite from 'open-grammar/sqlite';
import * as libsql from 'open-grammar/libsql';

async function isExported(specifier) {
	try {
		await import(specifier);
		return true;
	} catch (error) {
		if (error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') return false;
		throw error;
	}
}

const document = postgres.createDocument('select a from t');
const statement = document.statements[0];
const completion = postgres.createDocument('select a fr');
const view = query.createQueryDocument('create view v as select 1 from t; create table t (a int)');
console.log(
	JSON.stringify({
		errorCount: document.errors.length,
		text: core.cstText(document.source, statement.cst),
		line: core.lineColumnAt('a\nb', 2).line,
		astKind: document.ast(statement).kind,
		firstSuggestion: completion.suggest(11).suggestions[0]?.label,
		hasParseWith: typeof core.parseWith === 'function',
		removedFunctions: ['suggest', 'completeSyntax', 'completeScope', 'readDocument', 'highlightTokens', 'expectedAt', 'buildAst'].filter((name) => name in postgres || name in core),
		queryAstKind: view.ast(0).kind,
		sqliteError: sqlite.parse('selec 1').errors[0].message,
		sqliteTokenCount: sqlite.tokenize('select 1').tokens.length,
		libsqlDropType: libsql.createDocument('drop function f').ast(0).objectType,
		queryError: view.errors[0]?.message,
		removedEntryPoints: (await Promise.all(['open-grammar/postgres/completion', 'open-grammar/postgres/ast', 'open-grammar/core', 'open-grammar/sqlite/libsql', 'open-grammar/mysql', 'open-grammar/duckdb'].map(isExported))).filter(Boolean).length,
		isUtilsShared: postgres.utils.names.analyze === query.utils.names.analyze && postgres.utils.ast.walk === query.utils.ast.walk,
		viewReads: query.utils.names.analyze(view.ast(0)).relations().map((usage) => usage.name),
		codemirrorMembers: Object.keys(codemirror.sqlEditor(postgres.postgresEditorDialect)).sort(),
	}),
);
