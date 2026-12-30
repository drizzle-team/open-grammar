// Prints every step of the parse of a SQL text: the tokens that the parser reads, the nodes that it builds,
// and the errors and repairs.
//
// node dialects/postgres/tools/trace.ts "select a from t where b > 1"
// node dialects/postgres/tools/trace.ts --rules 5 "select a from t"         shows up to 5 rules in progress per line (the default is 2).
// node dialects/postgres/tools/trace.ts --query "select 1"                  uses the query subset of the grammar.
// node dialects/postgres/tools/trace.ts --dialect /tmp/purge "purge table t" uses the tables that the generator wrote into the directory.

import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import type { Dialect } from '../../../shared/parser/dialect.ts';
import type { Tables } from '../../../shared/parser/tables.ts';
import { formatTrace, trace } from '../../../shared/parser/trace.ts';
import { createPostgresDialect, type PostgresDialect, postgresDialect } from '../src/dialect.ts';
import type { Keyword } from '../src/generated/keywords.ts';
import { queryDialect } from '../src/query/dialect.ts';

async function loadDialect(dir: string): Promise<Dialect> {
	const { tables } = (await import(pathToFileURL(join(dir, 'tables.ts')).href)) as { tables: Tables };
	const keywordsPath = join(dir, 'keywords.ts');
	const keywords = existsSync(keywordsPath)
		? ((await import(pathToFileURL(keywordsPath).href)) as { keywords: readonly Keyword[] }).keywords
		: undefined;
	return createPostgresDialect({ tables, keywords });
}

const { values, positionals } = parseArgs({
	options: { rules: { type: 'string' }, query: { type: 'boolean' }, dialect: { type: 'string' } },
	allowPositionals: true,
});
if (positionals.length !== 1) {
	console.error(
		'Give the SQL text as one argument: node dialects/postgres/tools/trace.ts [--rules <count>] [--query | --dialect <dir>] "select 1"',
	);
	process.exitCode = 2;
} else {
	const dialect = values.dialect !== undefined
		? await loadDialect(resolve(values.dialect))
		: values.query === true
		? queryDialect
		: postgresDialect;
	const keywords = 'keywords' in dialect ? (dialect as PostgresDialect).keywords : postgresDialect.keywords;
	const ruleLimit = values.rules === undefined ? undefined : Number(values.rules);
	const texts = new Map(keywords.map((keyword) => [keyword.token, keyword.name.toUpperCase()]));
	console.log(formatTrace(trace(dialect, positionals[0]), dialect.tables, ruleLimit, texts));
}
