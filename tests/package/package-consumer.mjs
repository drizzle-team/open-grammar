// Imports the built package by its name, as a consumer does, and prints what the entry points give.
import * as codemirror from 'open-grammar/codemirror';
import * as libsql from 'open-grammar/libsql';
import * as core from 'open-grammar/parser';
import * as postgres from 'open-grammar/postgres';
import * as query from 'open-grammar/postgres/query';
import * as sqlite from 'open-grammar/sqlite';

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
const view = query.parse('create view v as select 1 from t');
console.log(
	JSON.stringify({
		errorCount: document.errors.length,
		text: core.cstText(document.source, statement.cst),
		line: core.lineColumnAt('a\nb', 2).line,
		astKind: document.ast(statement).kind,
		firstSuggestion: completion.suggest(11).suggestions[0]?.label,
		hasParseWith: typeof core.parseWith === 'function',
		removedFunctions: [
			'suggest',
			'completeSyntax',
			'completeScope',
			'readDocument',
			'highlightTokens',
			'expectedAt',
			'buildAst',
		].filter((name) => name in postgres || name in core),
		queryAstKind: view.ast.kind,
		sqliteError: sqlite.parse('selec 1').errors[0].message,
		sqliteTokenCount: sqlite.tokenize('select 1').tokens.length,
		libsqlDropType: libsql.createDocument('drop function f').ast(0).objectType,
		queryError: query.parse('create table t (a int)').errors[0].message,
		removedEntryPoints: (await Promise.all(
			[
				'open-grammar/postgres/completion',
				'open-grammar/postgres/ast',
				'open-grammar/core',
				'open-grammar/sqlite/libsql',
				'open-grammar/mysql',
				'open-grammar/duckdb',
			].map(isExported),
		)).filter(Boolean).length,
		isUtilsShared: postgres.utils.names.analyze === query.utils.names.analyze
			&& postgres.utils.ast.walk === query.utils.ast.walk,
		expressionKind: query.parseAst('a + 1', query.ast.expression).ast.kind,
		viewReads: query.utils.names.analyze(view.ast).relations().map((usage) => usage.name),
		codemirrorMembers: Object.keys(codemirror.sqlEditor(postgres.postgresEditorDialect)).sort(),
	}),
);
