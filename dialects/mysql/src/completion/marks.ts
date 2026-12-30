import type { TextRange } from '../../../../shared/ast/node.ts';
import type { CompletionRules, NamePosition, SyntaxAnalysis } from '../../../../shared/completion/index.ts';
import { rightSideOfRule, type Tables } from '../../../../shared/parser/tables.ts';
import type { LexToken } from '../../../../shared/parser/types.ts';
import { nativeFunctionArguments } from '../checks/functions.ts';
import { modifierPlaces } from '../checks/queries.ts';
import { modifierPrefixes, showRuleOf } from '../checks/statements.ts';
import { keywords } from '../keywords.ts';
import { type LexicalMode, predicateKeywords } from '../lexer.ts';
import {
	characterSets,
	collations,
	dataVersions,
	engines,
	privileges,
	serverFunctions,
	systemVariables,
} from './data.ts';

/**
 * The kinds of name that a nonterminal of the MySQL grammar stands for. The grammar writes most names as `identifier` and
 * every object as `qualified_name`, so `positionAfter` decides most places from the tokens before the cursor.
 */
const nameMarks: Readonly<Record<string, readonly NamePosition[]>> = {
	qualified_name: ['relation'],
	column_ref: ['column'],
	expression: ['column', 'function'],
	operand: ['column', 'function'],
	bounded_expression: ['column', 'function'],
	function_name: ['function'],
	// The columns of a key, and of REFERENCES t (...).
	key_part: ['column'],
	// MODIFY takes a column definition, whose name is an existing column.
	column_definition: ['name'],
	data_type: ['type'],
	cast_target: ['type'],
	parameter_type: ['type'],
	type_name: ['type'],
	identifier: ['name'],
	alias_clause: ['name'],
	target_alias: ['name'],
};

/** The words of the objects that CREATE gives a new name. */
const createdObjects: ReadonlySet<string> = new Set([
	'TABLE',
	'VIEW',
	'PROCEDURE',
	'FUNCTION',
	'TRIGGER',
	'EVENT',
	'LIBRARY',
	'POLICY',
	'INDEX',
	'DATABASE',
	'SCHEMA',
	'TABLESPACE',
	'SERVER',
]);
/** The objects that DROP, ALTER and SHOW CREATE name, other than tables and views. */
const routineObjects: ReadonlySet<string> = new Set(['PROCEDURE', 'FUNCTION']);
const plainObjects: ReadonlySet<string> = new Set([
	'TRIGGER',
	'EVENT',
	'LIBRARY',
	'POLICY',
	'TABLESPACE',
	'SERVER',
	'GROUP',
]);
const databaseObjects: ReadonlySet<string> = new Set(['DATABASE', 'SCHEMA']);

const grantObjectTypes: ReadonlySet<string> = new Set(['TABLE', 'FUNCTION', 'PROCEDURE', 'EVENT', 'LIBRARY']);

/** The commands of ALTER TABLE after which a name is an existing column, with COLUMN after them or not. */
const columnCommands: ReadonlySet<string> = new Set(['DROP', 'CHANGE', 'MODIFY', 'ALTER', 'AFTER']);

/** The token before the innermost `(` that is still open before the cursor, or undefined. */
function tokenBeforeOpenList(before: readonly LexToken[]): LexToken | undefined {
	let depth = 0;
	for (let index = before.length - 1; index >= 0; index--) {
		const kind = before[index].kind;
		if (kind === ')') depth++;
		else if (kind === '(') {
			if (depth === 0) return before[index - 1];
			depth--;
		}
	}
	return undefined;
}

/** The object word of a statement that starts with CREATE, DROP, ALTER or SHOW CREATE: the first word of `objects` after its modifiers. */
function objectWordOf(before: readonly LexToken[], objects: ReadonlySet<string>): string | undefined {
	const start = before[0]?.kind === 'SHOW' && before[1]?.kind === 'CREATE' ? 2 : 1;
	for (let index = start; index < before.length && index < 12; index++) {
		if (objects.has(before[index].kind)) return before[index].kind;
	}
	return undefined;
}

/** True when the tokens after the object word are only IF [NOT] EXISTS. */
function isRightAfterObject(before: readonly LexToken[], object: string): boolean {
	const index = before.findIndex((token, position) => position > 0 && token.kind === object);
	if (index < 0) return false;
	const rest = before.slice(index + 1).map((token) => token.kind);
	return rest.length === 0 || rest.join(' ') === 'IF EXISTS' || rest.join(' ') === 'IF NOT EXISTS';
}

function relationPositionAfter(before: readonly LexToken[], last: string | undefined): NamePosition | undefined {
	const first = before[0]?.kind;
	if (first === 'CALL' && before.length === 1) return 'routine';
	if (last === 'TO' || last === 'AS' || last === '=') {
		if (before.some((token) => token.kind === 'RENAME')) return 'name';
	}
	if (first === 'CREATE') {
		const object = objectWordOf(before, createdObjects);
		if (object !== undefined && isRightAfterObject(before, object)) {
			return databaseObjects.has(object)
				? 'name'
				: 'name';
		}
		return undefined;
	}
	if (first === 'DROP' || first === 'ALTER' || (first === 'SHOW' && before[1]?.kind === 'CREATE')) {
		const object = objectWordOf(
			before,
			new Set([...routineObjects, ...plainObjects, ...databaseObjects, 'TABLE', 'TABLES', 'VIEW', 'INDEX']),
		);
		if (object === undefined || !isRightAfterObject(before, object)) return undefined;
		if (routineObjects.has(object)) return 'routine';
		if (plainObjects.has(object)) return 'name';
		if (databaseObjects.has(object)) return 'schema';
	}
	return undefined;
}

function namePositionAfter(
	before: readonly LexToken[],
	beforeLast: string | undefined,
	last: string | undefined,
	isInTrigger: boolean,
): NamePosition | undefined {
	const first = before[0]?.kind;
	const kinds = before.map((token) => token.kind).join(' ');
	if (first === 'USE' && before.length === 1) return 'schema';
	// The object of GRANT and REVOKE: a table, or a database before `.*`.
	if (
		(first === 'GRANT' || first === 'REVOKE')
		&& (last === 'ON' || (beforeLast === 'ON' && last !== undefined && grantObjectTypes.has(last)))
	) return 'relation';
	if (
		first === 'SHOW' && (last === 'FROM' || last === 'IN')
		&& !before.some((token) =>
			token.kind === 'COLUMNS' || token.kind === 'FIELDS' || token.kind === 'INDEX' || token.kind === 'INDEXES'
			|| token.kind === 'KEYS'
		)
	) return 'schema';
	if (first === 'ALTER' && databaseObjects.has(before[1]?.kind ?? '') && before.length === 2) return 'schema';
	if (/^(ROLLBACK( WORK)? TO( SAVEPOINT)?|RELEASE SAVEPOINT)$/.test(kinds)) return 'savepoint';
	if (/^(EXECUTE|DEALLOCATE PREPARE|DROP PREPARE)$/.test(kinds)) return 'preparedStatement';
	if (
		last === 'OPEN' || last === 'CLOSE'
		|| (last === 'FETCH' || (last === 'FROM' && (beforeLast === 'FETCH' || beforeLast === 'NEXT')))
	) return 'cursor';
	if (last === 'LEAVE' || last === 'ITERATE') return 'label';
	// A SET of a trigger body sets a column of NEW.
	if ((last === 'SET' || last === ',') && isInTrigger && before.some((token) => token.kind === 'SET')) return 'column';
	if (isVariablePlace(before)) return 'variable';
	if (first === 'ALTER' && before[1]?.kind === 'TABLE') {
		if (last !== undefined && columnCommands.has(last)) return 'column';
		if (last === 'COLUMN' && beforeLast !== undefined && (columnCommands.has(beforeLast) || beforeLast === 'RENAME')) {
			return 'column';
		}
	}
	if (tokenBeforeOpenList(before)?.kind === 'USING' && (last === '(' || last === ',')) return 'column';
	return undefined;
}

const variableScopes: ReadonlySet<string> = new Set(['GLOBAL', 'SESSION', 'LOCAL', 'PERSIST', 'PERSIST_ONLY']);

/** True at the name of an assignment of SET, of INTO and of LIMIT, where a variable goes. */
function isVariablePlace(before: readonly LexToken[]): boolean {
	const last = before[before.length - 1]?.kind;
	if (last === 'AT_AT' || last === 'INTO' || last === 'LIMIT' || last === 'OFFSET') return true;
	const statement = statementStart(before);
	if (
		before[statement]?.kind !== 'SET'
		|| before.some((token, index) =>
			index > statement && (token.kind === 'TRANSACTION' || token.kind === 'PASSWORD' || token.kind === 'ROLE')
		)
	) {
		// The list of INTO and of FETCH ... INTO takes more variables after a comma.
		const into = before.map((token) => token.kind).lastIndexOf('INTO');
		return last === ',' && into >= 0
			&& before.slice(into + 1).every((token, index) => (index % 2 === 1 ? token.kind === ',' : token.kind !== ','));
	}
	if (last === 'SET' || (last !== undefined && variableScopes.has(last) && before[before.length - 2]?.kind === 'SET')) {
		return true;
	}
	if (last !== ',') return false;
	let depth = 0;
	for (const token of before.slice(statement)) {
		if (token.kind === '(') depth++;
		else if (token.kind === ')') depth--;
	}
	return depth === 0;
}

const programObjects: ReadonlySet<string> = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER', 'EVENT']);

/** The kind of the stored program that the tokens before the cursor define, such as TRIGGER, or undefined outside of one. */
function routineKindOf(before: readonly LexToken[]): string | undefined {
	const first = before[0]?.kind;
	if (first !== 'CREATE' && first !== 'ALTER') return undefined;
	return before.slice(1, 8).find((token) => programObjects.has(token.kind))?.kind;
}

/**
 * The tokens of the statement at the cursor: inside the body of a stored program, the tokens after the start of the statement
 * of the body, else all of them.
 */
export function statementTokens(before: readonly LexToken[]): readonly LexToken[] {
	if (routineKindOf(before) === undefined) return before;
	const start = statementStart(before);
	return start > 0 ? before.slice(start) : before;
}

/** The index of the first token of the statement at the cursor inside a program body: the token after the last `;`, BEGIN, THEN, ELSE, DO or label. */
function statementStart(before: readonly LexToken[]): number {
	for (let index = before.length - 1; index >= 0; index--) {
		const kind = before[index].kind;
		if (
			kind === ';' || kind === 'BEGIN' || kind === 'THEN' || kind === 'ELSE' || kind === 'DO' || kind === 'LOOP'
			|| kind === 'REPEAT' || (kind === ':' && index > 0)
		) return index + 1;
		if (kind === 'ROW' && before[index - 1]?.kind === 'EACH') return index + 1;
	}
	return 0;
}

/** The modifiers that the statement at the cursor still takes, when the cursor is among the words after its keyword. */
function modifiersAt(before: readonly LexToken[]): ReadonlySet<string> | undefined {
	const allWords = new Set(Object.values(modifierPlaces).flat(2));
	let index = before.length;
	while (index > 0 && (allWords.has(before[index - 1].kind) || before[index - 1].kind === 'HINT')) index--;
	const statement = before[index - 1]?.kind;
	if (statement === undefined || modifierPlaces[statement] === undefined) return undefined;
	const places = modifierPlaces[statement];
	if (statement === 'SELECT') return new Set(places[0]);
	const words = before.slice(index).map((token) => token.kind).filter((kind) => kind !== 'HINT');
	let place = 0;
	for (const word of words) {
		while (place < places.length && !places[place].includes(word)) place++;
		place++;
	}
	return new Set(places.slice(place).flat());
}

const modifierWords: ReadonlySet<string> = new Set(Object.values(modifierPlaces).flat(2));

/** The words before the listing of SHOW, and the listings that take them, by the rules of the grammar check. */
const showModifierWords: ReadonlySet<string> = new Set(['GLOBAL', 'SESSION', 'LOCAL', 'EXTENDED', 'FULL', 'STORAGE']);
/** A listing word with the word after it that the check of SHOW needs to know the listing. */
const showListings: Readonly<Record<string, string>> = {
	COLUMNS: 'COLUMNS FROM',
	FIELDS: 'FIELDS FROM',
	INDEX: 'INDEX FROM',
	INDEXES: 'INDEXES FROM',
	KEYS: 'KEYS FROM',
	TABLE: 'TABLE STATUS',
	OPEN: 'OPEN TABLES',
	CHARACTER: 'CHARACTER SET',
};

export function keywordsAfter(keywords: readonly string[], before: readonly LexToken[]): readonly string[] {
	if (
		before[0]?.kind === 'SHOW' && before.length > 1
		&& before.slice(1).every((token) => showModifierWords.has(token.kind))
	) {
		const written = before.slice(1).map((token) => token.kind).join(' ');
		return keywords.filter((
			keyword,
		) => (showModifierWords.has(keyword)
			? modifierPrefixes.includes(`${written} ${keyword}`)
			: showRuleOf(showListings[keyword] ?? keyword).modifiers.includes(written))
		);
	}
	const allowed = modifiersAt(before);
	if (allowed === undefined) return keywords;
	return keywords.filter((keyword) => !modifierWords.has(keyword) || allowed.has(keyword));
}

/** The grammar token that the token filter makes of NOT and WITH before a token of `nextKind`. */
function lookaheadKind(pendingKind: string, nextKind: string | undefined): string {
	if (pendingKind === 'NOT') return nextKind !== undefined && predicateKeywords.has(nextKind) ? 'NOT_PREDICATE' : 'NOT';
	if (pendingKind === 'WITH') {
		return nextKind === 'CHECK' || nextKind === 'CASCADED' || nextKind === 'LOCAL'
			? 'WITH_CHECK_OPTION'
			: 'WITH';
	}
	return pendingKind;
}

/** The keywords that start a type, which the type position gives as types. */
const typeWords: ReadonlySet<string> = new Set([
	'TINYINT',
	'SMALLINT',
	'MEDIUMINT',
	'MIDDLEINT',
	'INT',
	'INTEGER',
	'BIGINT',
	'INT1',
	'INT2',
	'INT3',
	'INT4',
	'INT8',
	'FLOAT',
	'FLOAT4',
	'FLOAT8',
	'DECIMAL',
	'DEC',
	'NUMERIC',
	'FIXED',
	'REAL',
	'DOUBLE',
	'BIT',
	'BOOL',
	'BOOLEAN',
	'SERIAL',
	'DATE',
	'TIME',
	'DATETIME',
	'TIMESTAMP',
	'YEAR',
	'CHAR',
	'CHARACTER',
	'VARCHAR',
	'VARCHARACTER',
	'NCHAR',
	'NATIONAL',
	'NVARCHAR',
	'BINARY',
	'VARBINARY',
	'BLOB',
	'TINYBLOB',
	'MEDIUMBLOB',
	'LONGBLOB',
	'LONG',
	'TEXT',
	'TINYTEXT',
	'MEDIUMTEXT',
	'LONGTEXT',
	'ENUM',
	'SET',
	'JSON',
	'GEOMETRY',
	'POINT',
	'LINESTRING',
	'POLYGON',
	'MULTIPOINT',
	'MULTILINESTRING',
	'MULTIPOLYGON',
	'GEOMETRYCOLLECTION',
	'GEOMCOLLECTION',
	'VECTOR',
	'SIGNED',
	'UNSIGNED',
]);

/** The words of the options whose value is an engine, a character set or a collation, from the tokens before the cursor. */
function optionValuesAt(before: readonly LexToken[]): readonly string[] | undefined {
	const kinds = before.map((token) => token.kind);
	let last = kinds.length - 1;
	if (kinds[last] === '=' || kinds[last] === 'ASSIGN') last--;
	const option = kinds[last];
	if (option === 'ENGINE') return engines;
	if (option === 'COLLATE') return collations;
	if (
		option === 'CHARSET' || option === 'NAMES'
		|| (option === 'SET' && (kinds[last - 1] === 'CHARACTER' || kinds[last - 1] === 'CHAR'))
	) return characterSets;
	if (option === 'USING' && kinds[last - 2] !== 'JOIN' && kinds.lastIndexOf('CONVERT') > kinds.lastIndexOf('JOIN')) {
		return characterSets;
	}
	return undefined;
}

/** The user variables that the text sets with SET, `:=` or INTO, in text order, without the word at the cursor. */
function userVariablesOf(source: string, tokens: readonly LexToken[], cursor: TextRange): string[] {
	const names: string[] = [];
	const name = String.raw`@(?:[A-Za-z0-9_$.]+|\x60[^\x60]*\x60|'[^']*'|"[^"]*")`;
	const pattern = new RegExp(
		String.raw`(?:\bset\s+|,\s*)(${name})\s*:?=|(${name})\s*:=|\binto\s+((?:${name}\s*,\s*)*${name})`,
		'gi',
	);
	// Strings and comments become spaces, so that a name in them sets nothing. The offsets stay.
	const parts: string[] = [];
	let end = 0;
	for (const token of tokens) {
		if (token.tokenClass !== 'string' && token.kind !== 'line_comment' && token.kind !== 'block_comment') continue;
		parts.push(source.slice(end, token.start), ' '.repeat(token.end - token.start));
		end = token.end;
	}
	const text = parts.join('') + source.slice(end);
	for (const match of text.matchAll(pattern)) {
		if (match.index <= cursor.start && cursor.start < match.index + match[0].length) continue;
		for (const found of (match[1] ?? match[2] ?? match[3]).split(/\s*,\s*/)) {
			if (!names.includes(found)) names.push(found);
		}
	}
	return names;
}

/** The system variables of the version in a scope, or in all scopes. */
function systemVariablesOf(mask: number, scope: 'global' | 'session' | undefined): string[] {
	return systemVariables.filter(([, scopes, versions]) =>
		(versions & mask) !== 0 && (scope === undefined || scopes === 'both' || scopes === scope)
	).map(([name]) => name);
}

/** The scope that the words before a system variable name: GLOBAL and PERSIST, or SESSION and LOCAL. */
function variableScopeOf(word: string | undefined): 'global' | 'session' | undefined {
	if (word === undefined) return undefined;
	const upper = word.toUpperCase();
	if (upper === 'GLOBAL' || upper === 'PERSIST' || upper === 'PERSIST_ONLY') return 'global';
	if (upper === 'SESSION' || upper === 'LOCAL') return 'session';
	return undefined;
}

function wordsAtOf(mask: number): (analysis: SyntaxAnalysis) => ReturnType<NonNullable<CompletionRules['wordsAt']>> {
	return (analysis) => {
		const source = analysis.cursor.source;
		const before = statementTokens(analysis.cursor.before);
		const first = before[0]?.kind;
		const words = (kind: 'keyword' | 'type' | 'variable', labels: readonly string[], replacesKeywords = false) => ({
			words: labels.map((label) => ({ kind, label })),
			replacesKeywords,
		});
		if (analysis.prefix.startsWith('@')) {
			return words('variable', userVariablesOf(source, analysis.cursor.tokens, analysis.replace), true);
		}
		if (analysis.positions.includes('variable')) {
			const qualifier = analysis.qualifier;
			const atSign = before.length - 1 - qualifier.length * 2;
			if (before[atSign]?.kind === 'AT_AT') {
				return words('variable', systemVariablesOf(mask, variableScopeOf(qualifier[0])), true);
			}
			const last = before[before.length - 1]?.kind;
			if (last === 'INTO' || last === 'LIMIT' || last === 'OFFSET' || last === ',') {
				return words(
					'variable',
					last === ',' && before.some((token) => token.kind === 'SET')
						? systemVariablesOf(mask, 'session')
						: [],
				);
			}
			// SET without a scope sets the session value.
			return words('variable', systemVariablesOf(mask, last === 'SET' ? 'session' : variableScopeOf(last)));
		}
		const values = analysis.positions.includes('column') ? undefined : optionValuesAt(before);
		if (values !== undefined) return words('keyword', values);
		// After IF the grammar takes NOT and NOT_HIGH_PRECEDENCE, so the phrase does not follow from the grammar alone.
		if (
			analysis.keywords.includes('IF') && !analysis.positions.includes('function')
			&& (first === 'CREATE' || first === 'DROP')
		) return words('keyword', [first === 'CREATE' ? 'IF NOT EXISTS' : 'IF EXISTS']);
		// The index hints after a table take INDEX or KEY.
		if (analysis.keywords.includes('USE') && analysis.keywords.includes('FORCE')) {
			return words('keyword', ['USE INDEX', 'FORCE INDEX', 'IGNORE INDEX']);
		}
		if (analysis.positions.includes('type')) {
			return words(
				'type',
				analysis.keywords.filter((keyword) => typeWords.has(keyword)),
				true,
			);
		}
		// The attributes of a column: NOT takes NULL, ENFORCED and SECONDARY, and PRIMARY KEY shares its state with KEY.
		if (analysis.keywords.includes('AUTO_INCREMENT') && analysis.keywords.includes('COMMENT')) {
			return words('keyword', ['NOT NULL', 'PRIMARY KEY']);
		}
		// The privileges of GRANT and REVOKE: the words of the grammar and the names that the grammar reads as roles.
		if (
			(first === 'GRANT' || first === 'REVOKE')
			&& !before.some((token) => token.kind === 'ON' || token.kind === 'TO' || token.kind === 'FROM')
			&& (before.length === 1 || before[before.length - 1].kind === ',')
		) {
			return words('keyword', ['ALL PRIVILEGES', ...privileges], true);
		}
		return words('keyword', []);
	};
}

/** The first token of each rule of the kind that is a terminal. */
function firstTokensOf(tables: Tables, kinds: ReadonlySet<string>): string[] {
	const found = new Set<string>();
	for (let rule = 1; rule <= tables.ruleCount; rule++) {
		if (!kinds.has(tables.symbolNames[tables.r1[rule]])) continue;
		const first = rightSideOfRule(tables, rule)[0];
		if (first !== undefined && first < tables.terminalCount) found.add(tables.symbolNames[first]);
	}
	return [...found];
}

/** The tokens that name a function: the called keywords, the aggregates, the window functions and the functions with a syntax of their own. */
export function calledTokensOf(tables: Tables): string[] {
	return [
		...firstTokensOf(
			tables,
			new Set([
				'callable_keyword',
				'niladic_keyword',
				'aggregate_name',
				'window_function_name',
				'special_function',
				'window_function_call',
			]),
		),
		'EXISTS',
	];
}

/** The class of a built-in function: an aggregate or a window function, from the rules of the grammar. */
function functionClassesOf(tables: Tables): ReadonlyMap<string, string> {
	const classes = new Map<string, string>();
	for (const name of firstTokensOf(tables, new Set(['aggregate_name']))) {
		classes.set(name.toLowerCase(), 'aggregate function');
	}
	classes.set('group_concat', 'aggregate function');
	for (const name of firstTokensOf(tables, new Set(['window_function_name', 'window_function_call']))) {
		classes.set(name.toLowerCase(), 'window function');
	}
	return classes;
}

/** The completion rules of MySQL for the tables of the dialect, a lexical mode and a version. With ANSI_QUOTES, `"` opens a name too. */
export function completionRulesOf(tables: Tables, mode: LexicalMode, version: string): CompletionRules {
	const calledTokens = calledTokensOf(tables);
	// The tokens such as CAST and COUNT are no keywords, so they are in the list of the functions.
	const callKeywords = calledTokens.filter((kind) => keywords.has(kind));
	const called = new Set(callKeywords);
	const bit = dataVersions.indexOf(version);
	// A version that the data does not hold gets the functions of the newest version.
	const mask = 1 << (bit < 0 ? dataVersions.length - 1 : bit);
	// The native functions of functions.ts exist in every supported version. Some of them, such as EXTRACTVALUE, have no help topic in a category of functions.
	const native = [...nativeFunctionArguments.keys()].filter((name) => !called.has(name));
	const names = [
		...serverFunctions.filter(([name, versions]) => (versions & mask) !== 0 && !called.has(name)).map(([name]) => name),
		...native,
		...calledTokens.filter((kind) => !keywords.has(kind)),
	];
	const functions = [...new Set(names.map((name) => name.toLowerCase()))].sort();
	return {
		identifierKind: 'IDENT',
		nameMarks,
		keywordCategoryRules: new Set(['non_reserved_keyword', 'alias_keyword', 'new_keyword']),
		nameKeywordTokens: new Set(),
		callRules: new Set(),
		callKeywords,
		lookaheadSources: { NOT_PREDICATE: 'NOT', WITH_CHECK_OPTION: 'WITH' },
		lookaheadForms: { NOT: ['NOT', 'NOT_PREDICATE'], WITH: ['WITH', 'WITH_CHECK_OPTION'] },
		lookaheadKind,
		dotKind: '.',
		nameQuotes: mode.hasAnsiQuotes ? { '`': '`', '"': '"' } : { '`': '`' },
		positionAfter(position, beforeLast, last, before) {
			if (position === 'column' && last === 'AT_AT') return 'variable';
			const statement = statementTokens(before);
			if (position === 'relation') return relationPositionAfter(statement, last);
			if (position === 'name') {
				return namePositionAfter(statement, beforeLast, last, routineKindOf(before) === 'TRIGGER');
			}
			return undefined;
		},
		keywordsAfter: (keywords, before) => keywordsAfter(keywords, statementTokens(before)),
		typeKeywordKinds: ['INT', 'CHAR'],
		wordsAt: wordsAtOf(mask),
		wordTokenKinds: new Set(['USER_VARIABLE', 'AT_SIGN']),
		systemSchemas: new Set(['information_schema', 'mysql', 'performance_schema', 'sys']),
		builtInFunctions: { names: functions, isInEveryDatabase: true, classes: functionClassesOf(tables) },
		tableFunctions: [],
		typedSystemColumns: [],
	};
}
