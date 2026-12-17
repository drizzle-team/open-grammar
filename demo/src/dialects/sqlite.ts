import { format, sqliteDialect, sqliteEditorDialect } from '../../../dialects/sqlite/src/index.ts';
import { keywordTokens } from '../../../dialects/sqlite/src/keywords.ts';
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
