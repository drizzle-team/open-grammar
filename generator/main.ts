import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { actionFor, gotoFor, type Tables } from '../src/core/tables.ts';
import { findCalls, splitFunctions, type CFunction } from './c-text.ts';
import { mergeFragments, type FragmentSource } from './fragments.ts';
import { readGrammar, type Grammar, type KeywordDeclaration, type Production } from './grammar-reader.ts';
import { readKeywords, renderDerivedKeywordsModule } from './keywords.ts';
import { actionOf, buildAutomaton, describeConflicts, numberGrammar, type Automaton } from './lalr.ts';
import { packTables } from './pack.ts';
import { upstreamHash } from './upstream-hash.ts';

export const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const grammarPath = join(repositoryDir, 'upstream', 'postgres', 'REL_19_0', 'gram.y');
const tablesPath = join(repositoryDir, 'src', 'postgres', 'generated', 'tables.ts');
const hashesPath = join(repositoryDir, 'src', 'postgres', 'generated', 'production-hashes.ts');
const checksPath = join(repositoryDir, 'generator', 'reports', 'checks.md');

export interface GrammarTables {
	readonly grammar: Grammar;
	readonly automaton: Automaton;
	readonly tables: Tables;
}

/**
 * Builds the automaton and the tables of a Bison grammar, with the fragments added as `mergeFragments` describes.
 * It throws on conflicts that `%expect` does not allow.
 */
export function buildTables(source: string, fragments: readonly FragmentSource[] = []): GrammarTables {
	const grammar = fragments.length === 0 ? readGrammar(source) : mergeFragments(readGrammar(source), fragments);
	const automaton = buildAutomaton(numberGrammar(grammar));
	const conflictMessage = describeConflicts(automaton, grammar);
	if (conflictMessage !== undefined) {
		throw new Error(conflictMessage);
	}
	return { grammar, automaton, tables: packTables(automaton) };
}

/** A list of the lookups where the packed tables differ from the automaton. */
export function findLookupMismatches(automaton: Automaton, tables: Tables, limit = 20): string[] {
	const mismatches: string[] = [];
	const { terminalCount } = automaton.grammar;
	for (let state = 0; state < automaton.states.length && mismatches.length < limit; state++) {
		for (let terminal = 0; terminal < terminalCount; terminal++) {
			const expected = actionOf(automaton, state, terminal);
			const action = actionFor(tables, state, terminal);
			if (action !== expected && mismatches.length < limit) {
				mismatches.push(`state ${state}, terminal ${tables.symbolNames[terminal]}: ${action} against ${expected}`);
			}
		}
		const { transitionSymbols, transitionTargets } = automaton.states[state];
		transitionSymbols.forEach((symbol, index) => {
			if (symbol >= terminalCount && gotoFor(tables, state, symbol) !== transitionTargets[index] && mismatches.length < limit) {
				mismatches.push(`state ${state}, goto ${tables.symbolNames[symbol]}: ${gotoFor(tables, state, symbol)} against ${transitionTargets[index]}`);
			}
		});
	}
	return mismatches;
}

function typedArray(values: ArrayLike<number>): string {
	const list = Array.from(values);
	const fitsInt16 = list.every((value) => value >= -32768 && value <= 32767);
	return `new ${fitsInt16 ? 'Int16Array' : 'Int32Array'}([${list.join(',')}])`;
}

function writeAtomically(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	const temporaryPath = `${path}.tmp-${process.pid}`;
	writeFileSync(temporaryPath, text);
	renameSync(temporaryPath, path);
}

export function renderTables(tables: Tables, header: string, tablesModule = '../../core/tables.ts'): string {
	return [
		header,
		`import type { Tables } from '${tablesModule}';`,
		'',
		'export const tables: Tables = {',
		`\tpact: ${typedArray(tables.pact)},`,
		`\tdefact: ${typedArray(tables.defact)},`,
		`\tpgoto: ${typedArray(tables.pgoto)},`,
		`\tdefgoto: ${typedArray(tables.defgoto)},`,
		`\ttable: ${typedArray(tables.table)},`,
		`\tcheck: ${typedArray(tables.check)},`,
		`\tr1: ${typedArray(tables.r1)},`,
		`\tr2: ${typedArray(tables.r2)},`,
		`\tpactNinf: ${tables.pactNinf},`,
		`\ttableNinf: ${tables.tableNinf},`,
		`\tlast: ${tables.last},`,
		`\tfinalState: ${tables.finalState},`,
		`\tstateCount: ${tables.stateCount},`,
		`\tterminalCount: ${tables.terminalCount},`,
		`\tnonterminalCount: ${tables.nonterminalCount},`,
		`\truleCount: ${tables.ruleCount},`,
		`\tsymbolNames: ${JSON.stringify(tables.symbolNames)},`,
		`\truleRightSides: ${typedArray(tables.ruleRightSides)},`,
		`\truleRightSideOffsets: new Int32Array([${tables.ruleRightSideOffsets.join(',')}]),`,
		`\tgotoNonterminals: ${typedArray(tables.gotoNonterminals)},`,
		`\tgotoOffsets: new Int32Array([${tables.gotoOffsets.join(',')}]),`,
		...(tables.fallback === undefined ? [] : [`\tfallback: ${typedArray(tables.fallback)},`]),
		'};',
		'',
	].join('\n');
}

export function productionHash(production: Production): string {
	return upstreamHash(`${production.text} ${production.actionText}`);
}

export function helperHash(helper: CFunction): string {
	return upstreamHash(helper.text);
}

function propertyName(name: string): string {
	return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

function renderHashes(grammar: Grammar, helpers: readonly CFunction[], header: string): string {
	const productionHashes = new Map<string, string[]>();
	for (const production of grammar.productions) {
		const hashes = productionHashes.get(production.ruleName) ?? [];
		hashes[production.alternativeIndex] = productionHash(production);
		productionHashes.set(production.ruleName, hashes);
	}
	const lines = [
		header,
		'',
		'/**',
		' * The SHA-256 hash of each production, keyed by rule name and indexed by the alternative.',
		' * A hash is `upstreamHash` of the rule text and the action text, so whitespace and C comments do not count.',
		' */',
		'export const productionHashes: Readonly<Record<string, readonly string[]>> = {',
		...[...productionHashes].map(([ruleName, hashes]) => `\t${propertyName(ruleName)}: [${hashes.map((hash) => `'${hash}'`).join(', ')}],`),
		'};',
		'',
		'/** The `upstreamHash` of each C helper function in the epilogue of the grammar. */',
		'export const helperHashes: Readonly<Record<string, string>> = {',
		...helpers.map((helper) => `\t${propertyName(helper.name)}: '${helperHash(helper)}',`),
		'};',
		'',
	];
	return lines.join('\n');
}

const checkCalls = ['ereport', 'parser_yyerror', 'strcmp', 'pg_strcasecmp'];
const errorCalls = ['ereport', 'parser_yyerror'];

/** The helpers that report an error themselves or call a helper that does. */
export function findCheckingHelpers(helpers: readonly CFunction[]): Map<string, string[]> {
	const callsOf = new Map(helpers.map((helper) => [helper.name, findCalls(helper.text)]));
	const reasons = new Map<string, string[]>();
	for (let isChanged = true; isChanged; ) {
		isChanged = false;
		for (const [name, calls] of callsOf) {
			const triggers = [...calls].filter((call) => errorCalls.includes(call) || (call !== name && reasons.has(call))).sort();
			if (triggers.length > (reasons.get(name)?.length ?? 0)) {
				reasons.set(name, triggers);
				isChanged = true;
			}
		}
	}
	return reasons;
}

function dedent(text: string): string {
	const lines = text.split('\n');
	const indents = lines.slice(1).filter((line) => line.trim() !== '').map((line) => /^[\t ]*/.exec(line)![0]);
	const common = indents.reduce((shortest, indent) => (indent.length < shortest.length ? indent : shortest), indents[0] ?? '');
	return lines.map((line, index) => (index > 0 && line.startsWith(common) ? line.slice(common.length) : line)).join('\n');
}

function renderChecks(grammar: Grammar, helpers: readonly CFunction[], sourceName: string): { text: string; count: number } {
	const checkingHelpers = findCheckingHelpers(helpers);
	const entries: string[] = [];
	for (const production of grammar.productions) {
		const calls = findCalls(production.actionText);
		const triggers = [...calls].filter((call) => checkCalls.includes(call) || checkingHelpers.has(call)).sort();
		if (triggers.length === 0) {
			continue;
		}
		entries.push(
			[
				`### ${entries.length + 1}. \`${production.ruleName}\`, alternative ${production.alternativeIndex}, line ${production.line}`,
				'',
				`Checks: ${triggers.map((trigger) => `\`${trigger}\``).join(', ')}`,
				'',
				'```',
				production.text,
				'```',
				'',
				'```c',
				dedent(production.actionText),
				'```',
				'',
			].join('\n'),
		);
	}
	const helperRows = helpers
		.filter((helper) => checkingHelpers.has(helper.name))
		.map((helper) => `| \`${helper.name}\` | ${grammar.epilogueLine + helper.line - 1} | ${checkingHelpers.get(helper.name)!.map((call) => `\`${call}\``).join(', ')} |`);
	const text = [
		'# Grammar checks in the actions of gram.y',
		'',
		`This file is generated by \`npm run generate\` from ${sourceName}. Do not edit it.`,
		'',
		`It lists the ${entries.length} productions whose action calls \`ereport\`, \`parser_yyerror\`, \`strcmp\` or \`pg_strcasecmp\`, ` +
			'or a helper function of the epilogue that reports an error. A helper counts when it calls `ereport` or `parser_yyerror`, ' +
			'or when it calls another helper that counts.',
		'',
		'The alternative index counts from 0 over all alternatives of the rule, in the order of the file.',
		'',
		'## Helper functions that report errors',
		'',
		'| Helper | Line | Calls |',
		'| --- | --- | --- |',
		...helperRows,
		'',
		'## Productions',
		'',
		...entries,
	].join('\n');
	return { text, count: entries.length };
}

function generate(): void {
	const startTime = performance.now();
	const source = readFileSync(grammarPath, 'utf8');
	const sourceName = relative(repositoryDir, grammarPath);
	const { grammar, automaton, tables } = buildTables(source);
	const buildTime = performance.now() - startTime;

	const mismatches = findLookupMismatches(automaton, tables);
	if (mismatches.length > 0) {
		throw new Error(`The packed tables differ from the automaton:\n${mismatches.join('\n')}`);
	}

	const helpers = splitFunctions(grammar.epilogue);
	const duplicate = helpers.find((helper, index) => helpers.findIndex((other) => other.name === helper.name) !== index);
	if (duplicate) {
		throw new Error(`The epilogue defines the function ${duplicate.name} twice.`);
	}
	const header = `// This file is generated by \`npm run generate\` from ${sourceName}. Do not edit it.`;
	const checks = renderChecks(grammar, helpers, sourceName);

	writeAtomically(tablesPath, renderTables(tables, header));
	writeAtomically(hashesPath, renderHashes(grammar, helpers, header));
	writeAtomically(checksPath, checks.text);
	console.log(`Built ${tables.stateCount} states and ${tables.ruleCount} rules in ${Math.round(buildTime)} ms.`);
	console.log(`Wrote ${relative(repositoryDir, tablesPath)}, ${relative(repositoryDir, hashesPath)} and ${relative(repositoryDir, checksPath)} (${checks.count} productions with checks).`);
}

function importPath(fromDir: string, file: string): string {
	const path = relative(fromDir, file).split('\\').join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

/** Writes the tables and the keyword list of the Postgres grammar with fragments into the output directory. */
function generateDerived(fragmentPaths: readonly string[], outputDir: string): void {
	const startTime = performance.now();
	const fragments = fragmentPaths.map((path) => ({ name: basename(path), source: readFileSync(path, 'utf8') }));
	const { grammar, automaton, tables } = buildTables(readFileSync(grammarPath, 'utf8'), fragments);
	const buildTime = performance.now() - startTime;
	const mismatches = findLookupMismatches(automaton, tables);
	if (mismatches.length > 0) {
		throw new Error(`The packed tables differ from the automaton:\n${mismatches.join('\n')}`);
	}

	const keywords: KeywordDeclaration[] = readKeywords(readFileSync(join(dirname(grammarPath), 'kwlist.h'), 'utf8'));
	for (const keyword of grammar.keywords) {
		const clash = keywords.find((other) => other.name === keyword.name || other.token === keyword.token);
		if (clash !== undefined) {
			throw new Error(`The fragment keyword ${keyword.name} (${keyword.token}) clashes with the Postgres keyword ${clash.name} (${clash.token}).`);
		}
		keywords.push({ name: keyword.name, token: keyword.token, category: keyword.category, isBareLabel: keyword.isBareLabel });
	}
	keywords.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));

	const header = `// This file is generated by \`node generator/main.ts\` from gram.y and the fragments ${fragments.map((fragment) => fragment.name).sort().join(', ')}. Do not edit it.`;
	const tablesPath = join(outputDir, 'tables.ts');
	const keywordsPath = join(outputDir, 'keywords.ts');
	const keywordsModule = importPath(outputDir, join(repositoryDir, 'src', 'postgres', 'generated', 'keywords.ts'));
	writeAtomically(tablesPath, renderTables(tables, header, importPath(outputDir, join(repositoryDir, 'src', 'core', 'tables.ts'))));
	writeAtomically(keywordsPath, renderDerivedKeywordsModule(keywords, header, keywordsModule));
	console.log(`Built ${tables.stateCount} states and ${tables.ruleCount} rules in ${Math.round(buildTime)} ms.`);
	console.log(`Wrote ${tablesPath} and ${keywordsPath}.`);
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({
		options: { fragment: { type: 'string', multiple: true }, output: { type: 'string' } },
		allowPositionals: true,
	});
	const fragmentPaths = [...(values.fragment ?? []), ...positionals].map((path) => resolve(path));
	if (fragmentPaths.length === 0 && values.output === undefined) {
		generate();
	} else if (fragmentPaths.length === 0 || values.output === undefined) {
		console.error('A derived dialect needs both: node generator/main.ts --fragment <file>... --output <dir>');
		process.exitCode = 2;
	} else {
		try {
			generateDerived(fragmentPaths, resolve(values.output));
		} catch (error) {
			console.error((error as Error).message);
			process.exitCode = 1;
		}
	}
}
