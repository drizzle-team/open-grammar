import type { PGlite } from '@electric-sql/pglite';
import type { ArrangeSuggestions, Dialect, EditorDialect, SchemaDescription, TerminalTexts } from '../library.ts';

export const dialectNames = ['postgres', 'sqlite', 'libsql', 'mysql'] as const;
export type DialectName = (typeof dialectNames)[number];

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

/** Each dialect is its own chunk, which loads when the dialect is chosen. */
const loaders: Readonly<Record<DialectName, () => Promise<{ readonly dialect: DemoDialect }>>> = {
	postgres: () => import('./postgres.ts'),
	sqlite: () => import('./sqlite.ts'),
	libsql: () => import('./libsql.ts'),
	mysql: () => import('./mysql.ts'),
};

export async function loadDialect(name: DialectName): Promise<DemoDialect> {
	return (await loaders[name]()).dialect;
}

export function isDialectName(value: string): value is DialectName {
	return (dialectNames as readonly string[]).includes(value);
}
