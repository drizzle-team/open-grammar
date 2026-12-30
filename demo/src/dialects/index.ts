import type { PGlite } from '@electric-sql/pglite';
import { dialects } from '../../../dialects/index.ts';
import type { ArrangeSuggestions, Dialect, EditorDialect, SchemaDescription, TerminalTexts } from '../library.ts';

/** The name of a dialect of the list in dialects/index.ts. */
export type DialectName = string;

/** The dialects in the order of the list, with the names in the texts of the page. */
export const dialectChoices: readonly { readonly name: DialectName; readonly title: string }[] = dialects.filter((
	dialect,
) => dialect.hasEditor).map((dialect) => ({ name: dialect.name, title: dialect.title }));

/** The database of a dialect that the demo can run statements in. */
export interface DemoDatabase {
	readonly db: PGlite;
	readonly version: string;
	readSchema(db: PGlite): Promise<SchemaDescription>;
}

/** What the demo shows for one dialect. */
export interface DemoDialect {
	readonly name: DialectName;
	/** The name in the texts of the page. */
	readonly title: string;
	readonly editor: EditorDialect;
	readonly sample: string;
	format(source: string, options: { readonly keywordCase: 'preserve' | 'upper' | 'lower' }): string;
	/** The parse dialect and the keyword texts of the trace. */
	readonly parseDialect: Dialect;
	readonly terminalTexts: TerminalTexts;
	readonly arrangeSuggestions?: ArrangeSuggestions;
	/** The schema of a dialect without a database. */
	readonly schema?: SchemaDescription;
	/** Starts the database of a dialect that has one. */
	startDatabase?(): Promise<DemoDatabase>;
}

/** What the file of a dialect in this directory adds to the parts of its entry point: a sample, a schema or a database. */
export type DemoDialectFile = Omit<DemoDialect, 'name' | 'title'>;

// Each dialect is its own chunk, which loads when the dialect is chosen. A dialect without a file here uses its entry point
// and the example query of the list.
const dialectFiles = import.meta.glob<{ readonly dialect: DemoDialectFile }>([
	'./*.ts',
	'!./index.ts',
	'!./sqlite-samples.ts',
]);
const entryPoints = import.meta.glob<Record<string, unknown>>('../../../dialects/*/src/index.ts');

export async function loadDialect(name: DialectName): Promise<DemoDialect> {
	const entry = dialects.find((dialect) => dialect.name === name);
	if (entry === undefined) throw new Error(`The list of dialects has no dialect ${name}.`);
	const file = dialectFiles[`./${name}.ts`];
	if (file !== undefined) return { name, title: entry.title, ...(await file()).dialect };
	const library = await entryPoints[`../../../${entry.entryPoints[0].file}`]();
	return {
		name,
		title: entry.title,
		editor: library[`${name}EditorDialect`] as EditorDialect,
		sample: entry.example,
		format: library.format as DemoDialect['format'],
		parseDialect: library[`${name}Dialect`] as Dialect,
		terminalTexts: new Map(),
	};
}

export function isDialectName(value: string): value is DialectName {
	return dialects.some((dialect) => dialect.name === value);
}
