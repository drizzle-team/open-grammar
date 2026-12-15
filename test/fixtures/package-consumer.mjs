// Imports the built package by its name, as a consumer does, and prints one result of each entry point.
import { cstText, lineColumnAt } from 'pg-parser/core';
import { parse } from 'pg-parser/postgres';
import { buildAst } from 'pg-parser/postgres/ast';
import { suggest } from 'pg-parser/postgres/completion';

const source = 'select a from t';
const result = parse(source);
const statement = result.statements[0];
console.log(
	JSON.stringify({
		errorCount: result.errors.length,
		text: cstText(source, statement.cst),
		line: lineColumnAt('a\nb', 2).line,
		astKind: buildAst(source, statement).kind,
		firstSuggestion: suggest('select a fr', 11, 'syntax').suggestions[0]?.label,
	}),
);
