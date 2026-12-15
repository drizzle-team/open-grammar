import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { actionFor, gotoFor, type Tables } from '../src/core/tables.ts';
import { compileGrammar, type CompiledGrammar } from './compile.ts';
import type { Grammar } from './grammar-reader.ts';
import { renderReference } from './grammar-reference.ts';
import { renderDerivedKeywordsModule, renderKeywordsModule } from './keywords.ts';
import { actionOf, buildAutomaton, describeConflicts, numberGrammar, type Automaton } from './lalr.ts';
import { packTables } from './pack.ts';
import type { BaseGrammar, DerivedGrammar } from './rules.ts';
import type { SubsetOptions } from './subset.ts';

export const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The grammar of the Postgres dialect: the imported rules with our changes. */
export const postgresDefinitionFile = 'grammar/dialects/postgres.ts';
const tablesPath = join(repositoryDir, 'src', 'postgres', 'generated', 'tables.ts');
const keywordsPath = join(repositoryDir, 'src', 'postgres', 'generated', 'keywords.ts');
export const referencePath = join(repositoryDir, 'docs', 'grammar', 'postgres.md');

export interface GrammarTables {
	readonly grammar: Grammar;
	readonly automaton: Automaton;
	readonly tables: Tables;
}

/** Builds the automaton and the tables of a grammar. It throws on conflicts that `%expect` does not allow. */
export function buildTables(grammar: Grammar): GrammarTables {
	const automaton = buildAutomaton(numberGrammar(grammar));
	const conflictMessage = describeConflicts(automaton, grammar);
	if (conflictMessage !== undefined) {
		throw new Error(conflictMessage);
	}
	return { grammar, automaton, tables: packTables(automaton) };
}

/** Reads the grammar definition that a module exports, by default under the name `grammar`. */
export async function loadDefinition(file: string, exportName = 'grammar'): Promise<BaseGrammar | DerivedGrammar> {
	const module = (await import(pathToFileURL(resolve(repositoryDir, file)).href)) as Record<string, unknown>;
	const definition = module[exportName] as BaseGrammar | DerivedGrammar | undefined;
	if (definition === undefined || (definition.kind !== 'base' && definition.kind !== 'derived')) {
		throw new Error(`The module ${file} does not export a grammar named ${exportName}. Export the result of defineGrammar under that name.`);
	}
	return definition;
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

/** For each keyword token of the grammar: the keyword in lower case. */
export function keywordNamesOf(grammar: Grammar): Map<string, string> {
	return new Map(grammar.keywords.map((keyword) => [keyword.token, keyword.name]));
}

/** The Markdown grammar reference of a compiled grammar. `command` is the command that writes it, and `sourceName` names the definition. */
export function buildReference(compiled: CompiledGrammar, title: string, command: string, sourceName: string): string {
	return renderReference(compiled.grammar, {
		title,
		command,
		sourceName,
		sourceFileName: 'gram.y',
		ruleLines: compiled.ruleLines,
		changedRules: compiled.changedRules,
		keywordNames: keywordNamesOf(compiled.grammar),
	});
}

/** The definition file and the subset, as the headers of the generated files name them. */
export function describeSource(definitionFile: string, subset: SubsetOptions | undefined): string {
	return subset === undefined ? definitionFile : `${definitionFile} with the statements ${subset.statements.join(', ')} and the modes ${subset.modes.join(', ') || 'none'}`;
}

function buildChecked(definition: BaseGrammar | DerivedGrammar, subset?: SubsetOptions): { compiled: CompiledGrammar; tables: Tables; buildTime: number } {
	const startTime = performance.now();
	const compiled = compileGrammar(definition, subset);
	const { automaton, tables } = buildTables(compiled.grammar);
	const buildTime = performance.now() - startTime;
	const mismatches = findLookupMismatches(automaton, tables);
	if (mismatches.length > 0) {
		throw new Error(`The packed tables differ from the automaton:\n${mismatches.join('\n')}`);
	}
	return { compiled, tables, buildTime };
}

async function generate(): Promise<void> {
	const { compiled, tables, buildTime } = buildChecked(await loadDefinition(postgresDefinitionFile));
	const header = `// This file is generated by \`npm run generate\` from ${postgresDefinitionFile}. Do not edit it.`;
	writeAtomically(tablesPath, renderTables(tables, header));
	writeAtomically(keywordsPath, renderKeywordsModule(compiled.grammar.keywords, header));
	writeAtomically(referencePath, buildReference(compiled, 'postgres', 'npm run generate', postgresDefinitionFile));
	console.log(`Built ${tables.stateCount} states and ${tables.ruleCount} rules in ${Math.round(buildTime)} ms.`);
	console.log(`Wrote ${[tablesPath, keywordsPath, referencePath].map((path) => relative(repositoryDir, path)).join(', ')}.`);
}

/** A path as a message shows it: relative inside the repository, absolute outside. */
function shownPath(path: string): string {
	const shown = relative(repositoryDir, path);
	return shown.startsWith('..') ? path : shown;
}

function importPath(fromDir: string, file: string): string {
	const path = relative(fromDir, file).split('\\').join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

/** The start modes that a subset of the command line keeps when it names none. The type name mode costs two states. */
export const defaultSubsetModes: readonly string[] = ['MODE_TYPE_NAME'];

/**
 * Writes the tables of a grammar definition into the output directory. When the change sets add keywords,
 * it also writes the keyword list. Otherwise the dialect uses the Postgres keyword list.
 */
async function generateDerived(definitionFile: string, exportName: string | undefined, subset: SubsetOptions | undefined, outputDir: string, referenceFile: string | undefined): Promise<void> {
	const definition = await loadDefinition(resolve(definitionFile), exportName);
	const { compiled, tables, buildTime } = buildChecked(definition, subset);
	const postgresKeywords = compileGrammar(definition.kind === 'base' ? definition : definition.base).grammar.keywords;
	const relativeFile = relative(repositoryDir, resolve(definitionFile)).split('\\').join('/');
	const source = describeSource(exportName === undefined ? relativeFile : `${relativeFile} (${exportName})`, subset);
	const header = `// This file is generated by \`node generator/main.ts\` from ${source}. Do not edit it.`;
	const written = [join(outputDir, 'tables.ts')];
	writeAtomically(written[0], renderTables(tables, header, importPath(outputDir, join(repositoryDir, 'src', 'core', 'tables.ts'))));
	if (compiled.grammar.keywords.length !== postgresKeywords.length) {
		const path = join(outputDir, 'keywords.ts');
		writeAtomically(path, renderDerivedKeywordsModule(compiled.grammar.keywords, header, importPath(outputDir, keywordsPath)));
		written.push(path);
	}
	if (referenceFile !== undefined) {
		writeAtomically(referenceFile, buildReference(compiled, basename(referenceFile).replace(/\.md$/, ''), 'node generator/main.ts', source));
		written.push(referenceFile);
	}
	console.log(`Built ${tables.stateCount} states and ${tables.ruleCount} rules in ${Math.round(buildTime)} ms.`);
	if (compiled.subsetReport !== undefined) {
		const report = compiled.subsetReport;
		console.log(
			`The subset removed ${report.removedRuleCount} rules with ${report.removedProductionCount} productions. ` +
				`${report.unusedTerminals.length} tokens stay declared, but only the keyword category rules use them now.`,
		);
	}
	console.log(`Wrote ${written.map(shownPath).join(' and ')}.`);
}

function listOption(value: string | undefined): string[] | undefined {
	if (value === undefined) return undefined;
	return value === 'none' ? [] : value.split(',').map((item) => item.trim()).filter((item) => item !== '');
}

if (import.meta.main) {
	const { values } = parseArgs({
		options: {
			grammar: { type: 'string' },
			export: { type: 'string' },
			statements: { type: 'string' },
			modes: { type: 'string' },
			output: { type: 'string' },
			reference: { type: 'string' },
		},
	});
	const statements = listOption(values.statements);
	const modes = listOption(values.modes);
	try {
		if (Object.values(values).every((value) => value === undefined)) {
			await generate();
		} else if (values.output === undefined) {
			console.error('A derived dialect needs an output directory:');
			console.error('node generator/main.ts [--grammar <file.ts> [--export <name>]] [--statements <kind>,... [--modes <token>,...|none]] --output <dir> [--reference <file.md>]');
			process.exitCode = 2;
		} else if (modes !== undefined && statements === undefined) {
			console.error('The option --modes needs --statements.');
			process.exitCode = 2;
		} else {
			const subset = statements === undefined ? undefined : { statements, modes: modes ?? defaultSubsetModes };
			await generateDerived(values.grammar ?? postgresDefinitionFile, values.export, subset, resolve(values.output), values.reference === undefined ? undefined : resolve(values.reference));
		}
	} catch (error) {
		console.error((error as Error).message);
		process.exitCode = 1;
	}
}
