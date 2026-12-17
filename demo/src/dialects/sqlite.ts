import { format, sqliteDialect, sqliteEditorDialect } from '../../../src/sqlite/index.ts';
import { keywordTokens } from '../../../src/sqlite/keywords.ts';
import type { DemoDialect } from './index.ts';
import { sqliteSample, sqliteSchema } from './sqlite-samples.ts';

export const dialect: DemoDialect = {
	name: 'sqlite',
	title: 'SQLite',
	editor: sqliteEditorDialect,
	sample: sqliteSample,
	format,
	parseDialect: sqliteDialect,
	terminalTexts: new Map([...keywordTokens].map(([name, token]) => [token, name.toUpperCase()])),
	schema: sqliteSchema,
};
