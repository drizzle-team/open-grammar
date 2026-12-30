import { mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { actionFor, gotoFor, packNumbers, type Tables } from '../shared/parser/tables.ts';
import { type CompiledGrammar, compileGrammar } from './compile.ts';
import { renderCstTypesModule } from './cst-types.ts';
import type { Grammar } from './grammar-reader.ts';
import { renderKeywordsModule } from './keywords.ts';
import { actionOf, type Automaton, buildAutomaton, describeConflicts, numberGrammar } from './lalr.ts';
import { packTables } from './pack.ts';
import type { BaseGrammar, DerivedGrammar } from './rules.ts';
import type { SubsetOptions } from './subset.ts';

export const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');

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
		throw new Error(
			`The module ${file} does not export a grammar named ${exportName}. Export the result of defineGrammar under that name.`,
		);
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
			if (
				symbol >= terminalCount && gotoFor(tables, state, symbol) !== transitionTargets[index]
				&& mismatches.length < limit
			) {
				mismatches.push(
					`state ${state}, goto ${tables.symbolNames[symbol]}: ${gotoFor(tables, state, symbol)} against ${
						transitionTargets[index]
					}`,
				);
			}
		});
	}
	return mismatches;
}

function typedArray(values: ArrayLike<number>, width?: 2 | 4): string {
	return `unpackNumbers('${packNumbers(values, width)}')`;
}

function writeAtomically(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	const temporaryPath = `${path}.tmp-${process.pid}`;
	writeFileSync(temporaryPath, text);
	renameSync(temporaryPath, path);
}

export function renderTables(tables: Tables, header: string, tablesModule: string): string {
	return [
		header,
		`import { loadTables, unpackNumbers, type Tables } from '${tablesModule}';`,
		'',
		'export const tables: Tables = loadTables({',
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
		`\tgotoNonterminals: ${typedArray(tables.gotoNonterminals)},`,
		`\tgotoOffsets: ${typedArray(tables.gotoOffsets, 4)} as Int32Array,`,
		...(tables.fallback === undefined ? [] : [`\tfallback: ${typedArray(tables.fallback)},`]),
		...(tables.wildcard === undefined ? [] : [`\twildcard: ${tables.wildcard},`]),
		'});',
		'',
	].join('\n');
}

/** The definition file and the subset, as the headers of the generated files name them. */
export function describeSource(definitionFile: string, subset: SubsetOptions | undefined): string {
	return subset === undefined
		? definitionFile
		: `${definitionFile} with the statements ${subset.statements.join(', ')} and the modes ${
			subset.modes.join(', ') || 'none'
		}`;
}

function buildChecked(
	definition: BaseGrammar | DerivedGrammar,
	subset?: SubsetOptions,
): { compiled: CompiledGrammar; tables: Tables; buildTime: number } {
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

/** A path as a message shows it: relative inside the repository, absolute outside. */
function shownPath(path: string): string {
	const shown = relative(repositoryDir, path);
	return shown.startsWith('..') ? path : shown;
}

/** The import of the file from the directory. The real paths count, because Node resolves an import from the real path of a module. */
function importPath(fromDir: string, file: string): string {
	mkdirSync(fromDir, { recursive: true });
	const path = relative(realpathSync(fromDir), realpathSync(file)).split('\\').join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

/**
 * Writes the tables of a grammar definition into the output directory. It also writes the keyword list when the grammar
 * declares keywords, except for a grammar that keeps only some statements and adds no keywords: it uses the list of its base.
 * With `hasCstTypes`, it also writes the types of the CST nodes.
 */
async function generate(
	definitionFile: string,
	exportName: string | undefined,
	subset: SubsetOptions | undefined,
	outputDir: string,
	hasCstTypes: boolean,
): Promise<void> {
	const definition = await loadDefinition(resolve(definitionFile), exportName);
	const { compiled, tables, buildTime } = buildChecked(definition, subset);
	const base = definition.kind === 'base' ? definition : definition.base;
	const baseKeywords = compileGrammar(base).grammar.keywords;
	const { keywords } = compiled.grammar;
	const relativeFile = relative(repositoryDir, resolve(definitionFile)).split('\\').join('/');
	const source = describeSource(exportName === undefined ? relativeFile : `${relativeFile} (${exportName})`, subset);
	const header = `// This file is generated by \`node generator/main.ts\` from ${source}. Do not edit it.`;
	const written = [join(outputDir, 'tables.ts')];
	writeAtomically(
		written[0],
		renderTables(tables, header, importPath(outputDir, join(repositoryDir, 'shared', 'parser', 'tables.ts'))),
	);
	if (keywords.length > 0 && (compiled.subsetReport === undefined || keywords.length !== baseKeywords.length)) {
		const path = join(outputDir, 'keywords.ts');
		writeAtomically(path, renderKeywordsModule(keywords, Object.keys(base.keywordCategories ?? {}), header));
		written.push(path);
	}
	if (hasCstTypes) {
		const path = join(outputDir, 'cst.ts');
		writeAtomically(
			path,
			renderCstTypesModule(tables, header, importPath(outputDir, join(repositoryDir, 'shared', 'ast', 'typed-cst.ts'))),
		);
		written.push(path);
	}
	console.log(`Built ${tables.stateCount} states and ${tables.ruleCount} rules in ${Math.round(buildTime)} ms.`);
	if (compiled.subsetReport !== undefined) {
		const report = compiled.subsetReport;
		console.log(
			`The subset removed ${report.removedRuleCount} rules with ${report.removedProductionCount} productions. `
				+ `${report.unusedTerminals.length} tokens stay declared, but only the keyword category rules use them now.`,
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
			'cst-types': { type: 'boolean', default: false },
		},
	});
	const statements = listOption(values.statements);
	const modes = listOption(values.modes);
	try {
		if (values.grammar === undefined || values.output === undefined) {
			console.error(
				'node generator/main.ts --grammar <file.ts> [--export <name>] [--statements <kind>,... [--modes <token>,...|none]] --output <dir> [--cst-types]',
			);
			process.exitCode = 2;
		} else if (modes !== undefined && statements === undefined) {
			console.error('The option --modes needs --statements.');
			process.exitCode = 2;
		} else {
			const subset = statements === undefined ? undefined : { statements, modes: modes ?? [] };
			await generate(values.grammar, values.export, subset, resolve(values.output), values['cst-types']);
		}
	} catch (error) {
		console.error((error as Error).message);
		process.exitCode = 1;
	}
}
