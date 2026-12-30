import assert from 'node:assert/strict';
import type { FormatOptions } from '../../shared/format/format.ts';
import type { LexToken } from '../../shared/parser/types.ts';
import type { DialectKit, KitText } from './dialect.ts';

/** The parts of a kit that the format checks read. A dialect without an AST has no `buildAst`, and then the checks compare no ASTs. */
export type FormatKit<Options extends object> =
	& Pick<DialectKit<Options>, 'parse' | 'tokenize' | 'format' | 'formatText'>
	& Partial<Pick<DialectKit<Options>, 'buildAst'>>;

/** The options of each corpus run of the format: the defaults, and narrow lines with upper case keywords and tabs. */
export const corpusFormatOptions: readonly FormatOptions[] = [{}, {
	lineWidth: 40,
	keywordCase: 'upper',
	indent: '\t',
}];

export interface CorpusFormatCheck<Options> {
	/** Values of a text that the format must not change, by name, such as the place of the version comments of MySQL. */
	readonly invariants?: Readonly<Record<string, (sql: string, options: Options) => string>>;
	/**
	 * True when two lists of ASTs mean the same. With `isKeywordCaseChanged`, the words that the keyword case changes can
	 * differ in case. Without this function, the ASTs must be equal apart from the offsets.
	 */
	isSameAst?(left: unknown, right: unknown, isKeywordCaseChanged: boolean): boolean;
}

/** The AST of each statement of a text as plain data, or null for a statement without an AST. */
function astsOf<Options extends object>(kit: FormatKit<Options>, sql: string, options: Options): unknown[] {
	const { buildAst } = kit;
	if (buildAst === undefined) return [];
	return kit
		.parse(sql, options)
		.statements.filter((statement) => statement.end > statement.start)
		.map((statement) => {
			try {
				return JSON.parse(
					JSON.stringify(
						buildAst.call(kit, sql, statement, options),
						(key, item: unknown) => (key === 'start' || key === 'end' ? undefined : item),
					),
				) as unknown;
			} catch {
				return null;
			}
		});
}

/**
 * Fails when the format of a text keeps its text because the result would change its tokens, when a second run changes the
 * result, when the result does not parse, when the result has another AST, or when it changes an invariant. Each text runs
 * with each of `corpusFormatOptions`.
 */
export function assertFormatKeepsCorpus<Options extends object>(
	kit: FormatKit<Options>,
	texts: readonly KitText<Options>[],
	check: CorpusFormatCheck<Options> = {},
): void {
	const isSameAst = check.isSameAst
		?? ((left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right));
	const failures: Record<string, string[]> = { kept: [], unstable: [], invalid: [], changedAst: [] };
	for (const name of Object.keys(check.invariants ?? {})) failures[name] = [];
	for (const { sql, options } of texts) {
		const asts = astsOf(kit, sql, options);
		const invariants = Object.entries(check.invariants ?? {}).map(([name, invariant]) =>
			[name, invariant, invariant(sql, options)] as const
		);
		for (const formatOptions of corpusFormatOptions) {
			const allOptions = { ...options, ...formatOptions };
			const once = kit.formatText(sql, allOptions, () => failures.kept.push(sql));
			if (kit.format(once, allOptions) !== once) failures.unstable.push(sql);
			if (kit.parse(once, options).errors.length > 0) {
				failures.invalid.push(sql);
				continue;
			}
			if (!isSameAst(asts, astsOf(kit, once, options), formatOptions.keywordCase !== undefined)) {
				failures.changedAst.push(sql);
			}
			for (const [name, invariant, before] of invariants) {
				if (invariant(once, options) !== before) failures[name].push(sql);
			}
		}
	}
	assert.deepEqual(
		Object.entries(failures).filter(([, list]) => list.length > 0),
		[],
	);
}

/**
 * A judge for `CorpusFormatCheck.isSameAst`: the ASTs are equal, but when the keyword case changed, a string of a field
 * for which `isCaseFreeWord` is true can differ in case. `kind` is the kind of the node that holds the field.
 */
export function isSameAstApartFromCase(
	isCaseFreeWord: (kind: string, key: string, value: string) => boolean,
): (left: unknown, right: unknown, isKeywordCaseChanged: boolean) => boolean {
	const isSame = (left: unknown, right: unknown, isKeywordCaseChanged: boolean, kind: string, key: string): boolean => {
		if (typeof left === 'string' && typeof right === 'string') {
			return left === right
				|| (isKeywordCaseChanged && isCaseFreeWord(kind, key, left) && left.toLowerCase() === right.toLowerCase());
		}
		if (Array.isArray(left) && Array.isArray(right)) {
			return left.length === right.length
				&& left.every((item, index) => isSame(item, right[index], isKeywordCaseChanged, kind, key));
		}
		if (left !== null && right !== null && typeof left === 'object' && typeof right === 'object') {
			const leftEntries = Object.entries(left);
			const nodeKind = String((left as { kind?: unknown }).kind ?? kind);
			return leftEntries.length === Object.keys(right).length
				&& leftEntries.every(([name, value]) =>
					isSame(value, (right as Record<string, unknown>)[name], isKeywordCaseChanged, nodeKind, name)
				);
		}
		return left === right;
	};
	return (left, right, isKeywordCaseChanged) => isSame(left, right, isKeywordCaseChanged, '', '');
}

export interface CommentCheck<Options> {
	/** The comments to put after whitespace. */
	readonly comments: readonly string[];
	/** A token in another form that holds the same SQL, such as a MySQL version comment around it. `random(limit)` gives a number below the limit. */
	wrapToken?(text: string, token: LexToken, random: (limit: number) => number): string;
	/** A value of a text that the format must not change, such as the place of the version comments. */
	invariant?(sql: string, options: Options): string;
	/** The fewest texts that must parse with the comments. */
	readonly minimumChecked: number;
}

/** The comments that the comment check puts between the tokens, unless a dialect has more. */
export const standardComments: readonly string[] = ['-- a\n', '/* b */ ', '\n-- c\n', '/* d\n e */', '\n/* f */\n'];

/**
 * Puts comments at random between the tokens of every tenth text and fails when the format keeps the text of one of them,
 * which it does when a comment would get lost, or when it changes the invariant. The seed is fixed, so a failure repeats.
 */
export function assertCommentsKept<Options extends object>(
	kit: FormatKit<Options>,
	texts: readonly KitText<Options>[],
	check: CommentCheck<Options>,
): void {
	let seed = 7;
	const random = (limit: number): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % limit;
	const kept: string[] = [];
	const changed: string[] = [];
	let checked = 0;
	texts.forEach(({ sql, options }, index) => {
		if (index % 10 !== 0) return;
		const text = kit
			.tokenize(sql, options)
			.tokens.map((token) => {
				const tokenText = sql.slice(token.start, token.end);
				if (token.kind === 'whitespace') {
					return tokenText + (random(97) < 30 ? check.comments[random(101) % check.comments.length] : '');
				}
				return check.wrapToken === undefined ? tokenText : check.wrapToken(tokenText, token, random);
			})
			.join('');
		if (kit.parse(text, options).errors.length > 0) return;
		checked++;
		const once = kit.formatText(text, { ...options, lineWidth: 40, keywordCase: 'upper' }, () => kept.push(text));
		if (check.invariant !== undefined && check.invariant(once, options) !== check.invariant(text, options)) {
			changed.push(text);
		}
	});
	assert.ok(checked >= check.minimumChecked, `only ${checked} texts were checked`);
	assert.deepEqual(kept, []);
	assert.deepEqual(changed, []);
}

/** A statement of many items or of deep nesting, with the number of lines of its format. */
export interface LongFormatCase {
	readonly sql: string;
	readonly lineCount: number;
}

function repeat(count: number, item: (index: number) => string, separator: string): string {
	return Array.from({ length: count }, (_, index) => item(index)).join(separator);
}

/** Long statements of the SQL that the dialects share, and the lines of their format, which are the same in each dialect. */
export const longFormatCases: readonly LongFormatCase[] = [
	{ sql: `select ${repeat(10000, () => 'a', ' + ')}`, lineCount: 10001 },
	{ sql: `select ${repeat(10000, (index) => `c${index}`, ', ')} from t`, lineCount: 10002 },
	{ sql: `select x in (${repeat(10000, () => '1', ', ')})`, lineCount: 10003 },
	{ sql: `update t set ${repeat(10000, (index) => `c${index} = 1`, ', ')}`, lineCount: 10002 },
	{ sql: `insert into t values ${repeat(10000, () => '(1)', ', ')}`, lineCount: 10002 },
	{ sql: repeat(3000, () => 'select 1', ' union '), lineCount: 5999 },
	{ sql: `select * from ${repeat(3000, (index) => `t${index}`, ' cross join ')}`, lineCount: 3001 },
	{ sql: `select * from t0 ${repeat(3000, (index) => `join t${index + 1} on a = b`, ' ')}`, lineCount: 3002 },
	{ sql: `select case ${'when 1 then 2 '.repeat(5000)}end`, lineCount: 5003 },
	{ sql: `create table t(${repeat(10000, (index) => `c${index} int not null`, ', ')})`, lineCount: 10002 },
];

/** Fails when a statement in 20,000 parentheses does not keep its text, or when a long statement of the list has another number of lines. */
export function assertLongStatementsFormat<Options extends object>(
	kit: FormatKit<Options>,
	options: Options,
	cases: readonly LongFormatCase[] = longFormatCases,
): void {
	const deep = `select ${'('.repeat(20000)}1${')'.repeat(20000)}`;
	assert.equal(kit.format(deep, options), deep);
	for (const { sql, lineCount } of cases) {
		assert.equal(kit.format(sql, options).split('\n').length, lineCount, sql.slice(0, 60));
	}
}
