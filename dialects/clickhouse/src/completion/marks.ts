import type { CompletionRules, NamePosition } from '../../../../shared/completion/index.ts';
import { caseInsensitiveFunctions, caseSensitiveFunctions, tableFunctions } from './data.ts';

/** The kinds of name of the ClickHouse grammar, by the rule of the name. */
const nameMarks: Readonly<Record<string, readonly NamePosition[]>> = {
	qualified_name: ['relation'],
	table_function: ['function'],
	expression: ['column', 'function'],
	data_type: ['type'],
	name: ['name'],
};

/** The tokens of the token filter, each with the token of the lexer that it replaces. */
const lookaheadSources: Readonly<Record<string, string>> = {
	NOT_LA: 'NOT',
	NOT_BETWEEN: 'NOT',
	GLOBAL_LA: 'GLOBAL',
	INTERVAL_TEXT: 'INTERVAL',
	INTERVAL_RANGE: 'INTERVAL',
	CAST_FUNCTION: 'IDENT',
	EXTRACT_FUNCTION: 'IDENT',
	SUBSTRING_FUNCTION: 'IDENT',
	OVERLAY_FUNCTION: 'IDENT',
	POSITION_FUNCTION: 'IDENT',
	DATE_FUNCTION: 'IDENT',
	TRIM_FUNCTION: 'IDENT',
	SETTINGS_BRACKET: 'SETTINGS',
};

/** The completion rules of ClickHouse: names, columns and functions, without the suggestions of the clauses. */
export const completionRules: CompletionRules = {
	identifierKind: 'IDENT',
	nameMarks,
	keywordCategoryRules: new Set(['name']),
	nameKeywordTokens: new Set(),
	callRules: new Set(['function_head', 'special_function']),
	callKeywords: [],
	lookaheadSources,
	lookaheadForms: {},
	lookaheadKind: (pendingKind) => pendingKind,
	dotKind: '.',
	nameQuotes: { '`': '`', '"': '"' },
	positionAfter: () => undefined,
	builtInFunctions: { names: [...caseSensitiveFunctions, ...caseInsensitiveFunctions.map((name) => name.toLowerCase())], isInEveryDatabase: true },
	tableFunctions,
	typedSystemColumns: [],
	systemSchemas: new Set(['system', 'INFORMATION_SCHEMA', 'information_schema']),
};
