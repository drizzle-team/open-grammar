import type { CompletionRules, NamePosition, SyntaxAnalysis } from '../../../../shared/completion/index.ts';
import type { LexToken } from '../../../../shared/parser/types.ts';
import { dequote, nameKey } from '../lexer.ts';
import { knownPragmas, readsWithValue } from '../summary.ts';
import { builtInFunctions, tableFunctions } from './data.ts';

/**
 * The kinds of name of the SQLite grammar. parse.y writes every name as `nm`, so most marks name the symbol that the parser
 * shifted before the `nm`.
 */
const nameMarks: Readonly<Record<string, readonly NamePosition[]>> = {
	'stl_prefix nm': ['relation'],
	fullname: ['relation'],
	xfullname: ['relation'],
	'in_op nm': ['relation'],
	// The table of CREATE INDEX. The ON of a join follows `as`.
	'dbnm ON nm': ['relation'],
	'REFERENCES nm': ['relation'],

	expr: ['column', 'function'],
	idlist: ['column'],
	'idlist COMMA nm': ['column'],
	setlist: ['column'],
	'setlist COMMA nm': ['column'],
	// The grammar takes expressions in these lists, and SQLite rejects them after the parse.
	'KEY LP sortlist': ['column'],
	'KEY LP sortlist COMMA expr': ['column'],
	'UNIQUE LP sortlist': ['column'],
	'UNIQUE LP sortlist COMMA expr': ['column'],
	// The columns of FOREIGN KEY, and the columns after the table of REFERENCES.
	'KEY LP eidlist': ['column'],
	'KEY LP eidlist COMMA nm': ['column'],
	'REFERENCES nm LP eidlist': ['column'],
	'REFERENCES nm LP eidlist COMMA nm': ['column'],

	typetoken: ['type'],
	typename: ['type'],

	nm: ['name'],
	as: ['name'],
};

/** The pending tokens of the filter: WINDOW before a name and AS, OVER before `(` or a name, FILTER before `(`. Otherwise each is a name. */
function lookaheadKind(pendingKind: string, nextKind: string | undefined): string {
	if (pendingKind === 'WINDOW') return nextKind === 'ID' ? 'WINDOW' : 'ID';
	if (pendingKind === 'OVER') return nextKind === 'LP' || nextKind === 'ID' ? 'OVER' : 'ID';
	if (pendingKind === 'FILTER') return nextKind === 'LP' ? 'FILTER' : 'ID';
	return pendingKind;
}

// The values come from the documentation of the pragmas of SQLite 3.55.0. A boolean pragma takes ON and OFF.
const switches = ['ON', 'OFF'];
const pragmaValues: Readonly<Record<string, readonly string[]>> = {
	auto_vacuum: ['NONE', 'FULL', 'INCREMENTAL'],
	journal_mode: ['DELETE', 'TRUNCATE', 'PERSIST', 'MEMORY', 'WAL', 'OFF'],
	locking_mode: ['NORMAL', 'EXCLUSIVE'],
	secure_delete: ['ON', 'OFF', 'FAST'],
	synchronous: ['OFF', 'NORMAL', 'FULL', 'EXTRA'],
	temp_store: ['DEFAULT', 'FILE', 'MEMORY'],
	wal_checkpoint: ['PASSIVE', 'FULL', 'RESTART', 'TRUNCATE'],
	...Object.fromEntries(
		[
			'automatic_index',
			'cache_spill',
			'case_sensitive_like',
			'cell_size_check',
			'checkpoint_fullfsync',
			'count_changes',
			'defer_foreign_keys',
			'empty_result_callbacks',
			'foreign_keys',
			'full_column_names',
			'fullfsync',
			'ignore_check_constraints',
			'legacy_alter_table',
			'query_only',
			'read_uncommitted',
			'recursive_triggers',
			'reverse_unordered_selects',
			'short_column_names',
			'trusted_schema',
			'writable_schema',
		].map((name) => [name, switches]),
	),
};

/** The pragmas whose value names a table. The others of `readsWithValue` name an index. */
const tablePragmas: ReadonlySet<string> = new Set(
	[...readsWithValue].filter((name) => name !== 'index_info' && name !== 'index_xinfo'),
);

/** SQLite takes any words as the type of a column. These are the ones that people write most, the types of STRICT tables first. */
const commonTypes: readonly string[] = [
	'INTEGER',
	'INT',
	'TEXT',
	'REAL',
	'BLOB',
	'ANY',
	'NUMERIC',
	'BOOLEAN',
	'DATE',
	'DATETIME',
	'TIMESTAMP',
	'VARCHAR',
	'DECIMAL',
	'FLOAT',
	'DOUBLE',
	'BIGINT',
];

/**
 * The pragma that the statement before the cursor names, and whether the cursor is at its name or at its value.
 * The statement is `PRAGMA [schema.]name`, then `=` or `(` before the value.
 */
function pragmaAt(
	source: string,
	before: readonly LexToken[],
): { readonly part: 'name' | 'value'; readonly name?: string } | undefined {
	const start = before.findIndex((token) => token.kind === 'PRAGMA');
	if (
		start < 0
		|| before.slice(0, start).some((token) =>
			token.kind !== 'EXPLAIN' && token.kind !== 'QUERY' && token.kind !== 'PLAN'
		)
	) return undefined;
	const rest = before.slice(start + 1).map((token) => token.kind);
	if (rest.length === 0 || (rest.length === 2 && rest[1] === 'DOT')) return { part: 'name' };
	const last = rest[rest.length - 1];
	const nameToken = before[before.length - 2];
	if ((last === 'EQ' || last === 'LP') && (rest.length === 2 || (rest.length === 4 && rest[1] === 'DOT'))) {
		return { part: 'value', name: nameKey(dequote(source.slice(nameToken.start, nameToken.end))) };
	}
	return undefined;
}

/** The pragma names, the values of a pragma, the common types and the table options. The values of a pragma replace ON, DELETE and DEFAULT of the grammar. */
function wordsAt(analysis: SyntaxAnalysis): ReturnType<NonNullable<CompletionRules['wordsAt']>> {
	const { before, source } = analysis.cursor;
	const pragma = pragmaAt(source, before);
	const words = (kind: 'keyword' | 'type', labels: readonly string[], replacesKeywords = false) => ({
		words: labels.map((label) => ({ kind, label })),
		replacesKeywords,
	});
	if (pragma?.part === 'name') return words('keyword', [...knownPragmas].map((name) => name.toUpperCase()));
	if (pragma?.part === 'value') return words('keyword', pragmaValues[pragma.name as string] ?? [], true);
	if (analysis.positions.includes('type')) return words('type', commonTypes);
	// Only the lists of PRIMARY KEY and UNIQUE are a column position without a function position that has keywords.
	// The grammar takes an expression there, and SQLite rejects it after the parse.
	if (analysis.positions.length === 1 && analysis.positions[0] === 'column') return words('keyword', [], true);
	if (analysis.keywords.includes('WITHOUT') && before[0]?.kind === 'CREATE') {
		return words('keyword', ['STRICT', 'WITHOUT ROWID']);
	}
	return words('keyword', []);
}

export const completionRules: CompletionRules = {
	identifierKind: 'ID',
	nameMarks,
	keywordCategoryRules: new Set(),
	nameKeywordTokens: new Set(['INDEXED', 'JOIN_KW']),
	callRules: new Set(),
	callKeywords: ['CAST', 'EXISTS', 'RAISE'],
	lookaheadSources: {},
	lookaheadForms: { WINDOW: ['WINDOW', 'ID'], OVER: ['OVER', 'ID'], FILTER: ['FILTER', 'ID'] },
	lookaheadKind,
	positionAfter(position, beforeLast, last, before, source) {
		// DROP INDEX and DROP TRIGGER name an index and a trigger with `fullname`.
		if (
			position === 'relation' && before[0]?.kind === 'DROP'
			&& (before[1]?.kind === 'INDEX' || before[1]?.kind === 'TRIGGER')
		) return 'name';
		// ALTER TABLE names an existing column after RENAME COLUMN, DROP COLUMN and the ALTER COLUMN of libSQL.
		if (
			position === 'name' && last === 'COLUMNKW' && before[0]?.kind === 'ALTER'
			&& (beforeLast === 'RENAME' || beforeLast === 'DROP' || beforeLast === 'ALTER')
		) return 'column';
		if (position !== 'name' || last !== 'LP') return undefined;
		const pragma = pragmaAt(source, before);
		return pragma?.part === 'value' && tablePragmas.has(pragma.name as string) ? 'relation' : undefined;
	},
	wordsAt,
	systemSchemas: new Set(),
	dotKind: 'DOT',
	// A name in `'` is a string where a value can stand. The engine reads it as a name only where no value can stand.
	nameQuotes: { '"': '"', '[': ']', '`': '`', "'": "'" },
	builtInFunctions: { names: builtInFunctions, isInEveryDatabase: true },
	tableFunctions,
	typedSystemColumns: ['rowid'],
};
