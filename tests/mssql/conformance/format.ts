// Checks the format of SQL Server on a corpus, outside of the tests.
//
// Usage: node tests/mssql/conformance/format.ts [--judge] [corpus.json oracle.json [server answers]]
// Without --judge, the tool runs the format checks of tests/kit on the corpus, by default the full set that port.ts
// writes to ~/.cache/open-grammar-mssql-tests. With --judge, it asks ScriptDOM for the tree of each accepted text and of
// its format, with each option set of the format checks and with the keywords in lower case, with the setting of
// QUOTED_IDENTIFIER of the text, and fails when a tree differs. The default corpus of --judge is the stored corpus.

import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { format } from '../../../dialects/mssql/src/format.ts';
import {
	assertCommentsKept,
	assertFormatKeepsCorpus,
	corpusFormatOptions,
	standardComments,
} from '../../kit/format.ts';
import { corpusTexts, kit, treeOf } from '../kit.ts';
import { type Answer, isTree, withJudge } from './servers.ts';

const isJudge = process.argv.includes('--judge');
const paths = process.argv.slice(2).filter((argument) => argument !== '--judge');
const directory = isJudge ? import.meta.dirname : join(homedir(), '.cache', 'open-grammar-mssql-tests');
// The answers of the server are optional. The stored corpus has them in server-oracle.json.
const [
	corpusPath = join(directory, isJudge ? 'corpus.json' : 'corpus-full.json'),
	oraclePath = join(directory, isJudge ? 'corpus-oracle.json' : 'corpus-full-oracle.json'),
] = paths;
const serverPath = paths[2] ?? (paths.length === 0 && isJudge ? join(directory, 'server-oracle.json') : undefined);
const accepted = corpusTexts(corpusPath, oraclePath, serverPath).filter((text) =>
	text.isAccepted && kit.parse(text.sql, text.options).errors.length === 0
);
const started = performance.now();

/**
 * The values of the tree that hold the text of a keyword, so the keyword case changes them: ScriptDOM keeps the text of
 * NULL and DEFAULT as a value, the words of a permission, of `NULL ON NULL` and of the options of TRIM as names, and the
 * word CSV or PARQUET of `FORMAT = CSV` of BULK INSERT and the word ON, OFF or PRIMARY of a generic option of ALTER DATABASE
 * SCOPED CONFIGURATION as a value. The server reads these words without regard to case.
 * Each key is a node type and a property, and an Identifier or an IdentifierLiteral below the property holds the word.
 */
const keywordValues: ReadonlySet<string> = new Set([
	'NullLiteral.Value',
	'DefaultLiteral.Value',
	'Permission.Identifiers',
	'FunctionCall.AbsentOrNullOnNull',
	'FunctionCall.TrimOptions',
	'LiteralBulkInsertOption.Value',
	'IdentifierOrScalarExpression.Identifier',
]);

/** The tree of an accepted answer without the offsets, which the format changes, and with the values of `keywordValues` in lower case. A text that ScriptDOM rejects counts by its rejection only. */
function treeText(answer: Answer | undefined): string {
	if (answer === undefined || !answer.accepted) return 'rejected';
	const lower = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(lower);
		return isTree(value) && (value.type === 'Identifier' || value.type === 'IdentifierLiteral')
				&& typeof value.Value === 'string'
			? { ...value, Value: value.Value.toLowerCase() }
			: value;
	};
	return JSON.stringify(answer.tree, function(this: Record<string, unknown>, key, value: unknown) {
		if (key === 'start' || key === 'end') return undefined;
		if (typeof this.type !== 'string' || !keywordValues.has(`${this.type}.${key}`)) return value;
		return typeof value === 'string' ? value.toLowerCase() : lower(value);
	});
}

if (!isJudge) {
	assertFormatKeepsCorpus(kit, accepted, { invariants: { tree: treeOf } });
	assertCommentsKept(kit, accepted, { comments: standardComments, minimumChecked: 500 });
	console.log(
		`${accepted.length} texts keep their tokens, their comments and their tree, ${
			((performance.now() - started) / 1000).toFixed(1)
		} s.`,
	);
} else {
	const optionSets = [...corpusFormatOptions, { keywordCase: 'lower' as const }];
	const differences = await withJudge(async (judge) => {
		const found: string[] = [];
		let next = 0;
		const treeOfText = async (sql: string, quotedIdentifier: boolean): Promise<string> =>
			treeText((await judge.parse(sql, { quotedIdentifier, parsers: ['170'], tree: true }))['170']);
		await Promise.all(
			Array.from({ length: 8 }, async () => {
				while (next < accepted.length) {
					const { sql, options } = accepted[next++];
					const quotedIdentifier = options.quotedIdentifier !== false;
					let before: string | undefined;
					for (const formatOptions of optionSets) {
						const formatted = format(sql, { ...options, ...formatOptions });
						if (formatted === sql) continue;
						before ??= await treeOfText(sql, quotedIdentifier);
						if ((await treeOfText(formatted, quotedIdentifier)) !== before) {
							found.push(`${quotedIdentifier ? '' : '[QUOTED_IDENTIFIER OFF] '}${sql}\n=>\n${formatted}`);
						}
					}
				}
			}),
		);
		return found;
	});
	console.log(differences.join('\n----\n'));
	console.log(
		`${accepted.length} texts compared with ScriptDOM, ${differences.length} differ, ${
			((performance.now() - started) / 1000).toFixed(1)
		} s.`,
	);
	assert.deepEqual(differences, []);
}
