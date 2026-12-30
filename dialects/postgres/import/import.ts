import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitFunctions } from '../../../generator/c-text.ts';
import { readGrammar } from '../../../generator/grammar-reader.ts';
import {
	compareText,
	readOperatorTexts,
	renderBisonGrammarFile,
	renderChecks,
	renderHashes,
	repositoryDir,
	writeAtomically,
} from '../../../generator/writer.ts';
import { bareLabelRule, keywordCategories, readKeywords } from './keywords.ts';

/**
 * The import writes the rules of gram.y and kwlist.h as one TypeScript file in the order of gram.y, the production hashes
 * and the report of the grammar checks. It is the only part of the generator that reads the upstream snapshot.
 */

export const upstreamName = 'dialects/postgres/upstream/REL_19_0';
export const upstreamDir = new URL('../upstream/REL_19_0/', import.meta.url);
export const importedFile = 'dialects/postgres/grammar/postgres.ts';
const hashesFile = 'dialects/postgres/import/production-hashes.ts';
const checksFile = 'dialects/postgres/import/checks.md';
const command = 'npm run grammar:import';

/** All files that the import writes, keyed by their path relative to the repository, from the text of gram.y, kwlist.h and scan.l. */
export function importGrammar(gramText: string, kwlistText: string, scanText: string): Map<string, string> {
	const grammar = readGrammar(gramText);
	if (
		grammar.expectedReduceConflicts !== undefined || !grammar.usesDefaultPrecedence || grammar.fallbacks.size > 0
		|| grammar.keywords.length > 0
	) {
		throw new Error(
			'gram.y uses %expect-rr, %no-default-prec, %fallback or %keyword, which the rule file cannot express yet.',
		);
	}
	const helpers = splitFunctions(grammar.epilogue);
	const duplicate = helpers.find((helper, index) => helpers.findIndex((other) => other.name === helper.name) !== index);
	if (duplicate) throw new Error(`The epilogue defines the function ${duplicate.name} twice.`);
	const sourceName = `${upstreamName}/gram.y`;
	const files = new Map<string, string>();
	files.set(
		importedFile,
		renderBisonGrammarFile({
			grammar,
			source: gramText,
			sourceName: 'gram.y',
			importFile: 'dialects/postgres/import/import.ts',
			keywords: readKeywords(kwlistText),
			operatorTexts: readOperatorTexts(scanText),
			header:
				`// This file is written by \`${command}\` from ${upstreamName}/gram.y, kwlist.h and scan.l. Do not edit it.`,
			moduleName: 'postgres',
			grammarName: 'postgresGrammar',
			grammarComment:
				'The Postgres grammar as gram.y defines it. The places of the declarations in this file give the numbers of the tokens and the rules.',
			ruleLocation: (line) => `gram.y line ${line}`,
			keywordCategories: Object.values(keywordCategories).map(({ name, rule }) => ({
				category: name,
				bareLabel: [rule, bareLabelRule],
				asLabel: [rule],
			})),
			statementRules: ['toplevel_stmt', 'stmt'],
		}),
	);
	files.set(
		hashesFile,
		renderHashes(grammar, helpers, `// This file is written by \`${command}\` from ${sourceName}. Do not edit it.`),
	);
	files.set(
		checksFile,
		renderChecks(grammar, helpers, {
			fileName: 'gram.y',
			writtenBy: `This file is written by \`${command}\` from ${sourceName}. Do not edit it.`,
			location: (production) => `line ${production.line}`,
			helperLine: String,
		}),
	);
	return new Map([...files].sort((left, right) => compareText(left[0], right[0])));
}

export function readUpstream(): { readonly gramText: string; readonly kwlistText: string; readonly scanText: string } {
	const dir = join(repositoryDir, upstreamName);
	const read = (name: string): string => readFileSync(join(dir, name), 'utf8');
	return { gramText: read('gram.y'), kwlistText: read('kwlist.h'), scanText: read('scan.l') };
}

if (import.meta.main) {
	const { gramText, kwlistText, scanText } = readUpstream();
	const files = importGrammar(gramText, kwlistText, scanText);
	for (const [path, text] of files) writeAtomically(join(repositoryDir, path), text);
	console.log(`Wrote ${[...files.keys()].join(', ')}.`);
}
