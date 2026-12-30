import type { CompletionRules, NamePosition, SyntaxAnalysis } from '../../../../shared/completion/index.ts';
import type { LexToken } from '../../../../shared/parser/types.ts';
import {
	aggregateFunctions,
	caseInsensitiveFunctions,
	caseInsensitiveTypes,
	caseSensitiveFunctions,
	caseSensitiveTypes,
	codecs,
	combinators,
	engines,
	inputFormats,
	outputFormats,
	settings,
	tableFunctions,
	virtualColumns,
} from './data.ts';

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

type Words = ReturnType<NonNullable<CompletionRules['wordsAt']>>;

const types = [...caseSensitiveTypes, ...caseInsensitiveTypes];

/** The index of the `(` that is open at the end of the tokens, or -1. */
function openBracket(before: readonly LexToken[]): number {
	let depth = 0;
	for (let index = before.length - 1; index >= 0; index--) {
		if (before[index].kind === ')') depth++;
		else if (before[index].kind === '(' && depth-- === 0) return index;
	}
	return -1;
}

/** True when the tokens end in a list of `name = value` items after SETTINGS or SET, before the next item. */
function isSettingName(before: readonly LexToken[]): boolean {
	for (let index = before.length - 1; index >= 0; index--) {
		const kind = before[index].kind;
		if (kind === 'SETTINGS' || (kind === 'SET' && index === 0)) {
			return index === before.length - 1 || before[before.length - 1].kind === ',';
		}
		if (kind === '(' || kind === ')' || kind === ';') return false;
		if (
			before[index].tokenClass === 'keyword' && kind !== 'TRUE' && kind !== 'FALSE' && kind !== 'NULL'
			&& kind !== 'DEFAULT'
		) return false;
	}
	return false;
}

/**
 * The engines after ENGINE, the formats after FORMAT, the settings in SETTINGS and SET, the codecs in CODEC, the data types
 * where a type goes, and the aggregate functions with a combinator after the whole name of an aggregate function, such as
 * `sumIf` for `sum`. The combinators come only then, so that the list does not get one entry for each pair.
 */
function wordsAt(analysis: SyntaxAnalysis): Words {
	const { before, prefix } = analysis.cursor;
	const last = before[before.length - 1]?.kind;
	const beforeLast = before[before.length - 2]?.kind;
	const words = (
		kind: 'keyword' | 'type' | 'variable' | 'function',
		labels: readonly string[],
		replacesKeywords = true,
	): Words => ({ words: labels.map((label) => ({ kind, label, isExact: true })), replacesKeywords });
	if (last === 'ENGINE' || (last === '=' && beforeLast === 'ENGINE')) return words('function', engines);
	if (last === 'FORMAT') return words('keyword', before[0]?.kind === 'INSERT' ? inputFormats : outputFormats);
	if (isSettingName(before)) return words('variable', settings);
	const bracket = openBracket(before);
	if (bracket > 0 && before[bracket - 1].kind === 'CODEC' && (last === '(' || last === ',')) {
		return words('function', codecs);
	}
	if (analysis.positions.includes('type')) return words('type', types, false);
	if (analysis.positions.includes('function') && prefix !== '') {
		const pairs = aggregateFunctions.filter((name) => prefix.startsWith(name)).flatMap((name) =>
			combinators.map((combinator) => `${name}${combinator}`).filter((pair) => pair.startsWith(prefix))
		);
		return words('function', pairs, false);
	}
	return { words: [], replacesKeywords: false };
}

const valueEnds: ReadonlySet<string> = new Set([')', ']', '}']);

/** SETTINGS of a table function stands after `(` or `,` of its arguments, and SETTINGS of a query after a value. */
function keywordsAfter(keywords: readonly string[], before: readonly LexToken[]): readonly string[] {
	const last = before[before.length - 1];
	if (
		last === undefined || last.kind === '(' || last.kind === ',' || valueEnds.has(last.kind)
		|| last.tokenClass === 'identifier' || last.tokenClass === 'quoted_identifier' || last.tokenClass === 'number'
		|| last.tokenClass === 'string'
	) return keywords;
	return keywords.filter((keyword) => keyword !== 'SETTINGS');
}

/** The completion rules of ClickHouse. Most names of functions and types compare with their case, so they keep their spelling. */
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
	dataKinds: new Set(['INSERT_DATA']),
	positionAfter: () => undefined,
	wordsAt,
	keywordsAfter,
	builtInFunctions: {
		names: [...caseSensitiveFunctions, ...caseInsensitiveFunctions].filter((name) => !name.startsWith('_')),
		isInEveryDatabase: true,
		keepsSpelling: true,
		classes: new Map(aggregateFunctions.map((name) => [name, 'aggregate function'])),
	},
	tableFunctions,
	typedSystemColumns: virtualColumns,
	systemSchemas: new Set(['system', 'INFORMATION_SCHEMA', 'information_schema']),
};
