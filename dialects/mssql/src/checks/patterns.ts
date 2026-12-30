// A matcher for the clauses of the statements whose rules take any word: the phrases and the option lists in brackets.
// The data of options.ts gives each clause as a pattern in the notation of the syntax blocks of the docs, and the matcher
// reads the tokens from left to right. The error stands at the first token that no pattern takes.
//
// The notation: words in capitals match a word in any case, punctuation such as `(` and `=` matches itself, `[ x ]` is
// optional, `{ x | y }` is a choice, `x ...` repeats x, `x ,...` repeats x with commas between, `<name>` and the other
// classes match a token class, `@table` is one option of an option table, and `#part` is a named part.
//
// As in ScriptDOM, an option whose name or `=` does not match has its error at its first word. So has an option whose
// value is a name or a string of the wrong form, because ScriptDOM reads such a value and then rejects the option. Any
// other value that does not match has the error. After `!` in an option, the error stands at the word that does not
// match, as in the rules of ScriptDOM that choose an option by its name, and the other alternatives of the choice are
// not tried. `<integer:1:100>` is an integer in a range.
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstToken } from '../../../../shared/parser/types.ts';
import { keywords } from '../generated/keywords.ts';
import { describeSyntaxError } from '../token-filter.ts';

const unreservedKinds: ReadonlySet<string> = new Set(
	keywords.filter((keyword) => keyword.category === 'unreserved').map((keyword) => keyword.token),
);
const reservedKinds: ReadonlySet<string> = new Set(
	keywords.filter((keyword) => keyword.category === 'reserved').map((keyword) => keyword.token),
);
/** The reserved words that an expression can hold. */
const expressionWords: ReadonlySet<string> = new Set([
	'NULL',
	'NOT',
	'AND',
	'OR',
	'IS',
	'IN',
	'LIKE',
	'ESCAPE',
	'BETWEEN',
	'CASE',
	'WHEN',
	'THEN',
	'ELSE',
	'END',
	'COLLATE',
	'EXISTS',
	'ALL',
	'ANY',
	'SOME',
	'CONVERT',
	'LEFT',
	'RIGHT',
	'COALESCE',
	'NULLIF',
	'CURRENT_TIMESTAMP',
	'CURRENT_USER',
	'SESSION_USER',
	'SYSTEM_USER',
	'USER',
	'IDENTITY',
	'SELECT',
	'FROM',
	'WHERE',
]);

/** A word of the text: a token, or one word of a token that the filter made from several words, such as IF_EXISTS. */
export interface Word {
	readonly kind: string;
	/** The text in capitals, without the quotes of a name. */
	readonly text: string;
	readonly start: number;
	readonly end: number;
}

type Pattern =
	| { readonly type: 'word'; readonly text: string }
	| { readonly type: 'class'; readonly name: string; readonly range?: readonly [number, number] }
	| { readonly type: 'sequence'; readonly items: readonly Pattern[] }
	| { readonly type: 'optional'; readonly item: Pattern }
	| { readonly type: 'choice'; readonly items: readonly Pattern[] }
	| { readonly type: 'repeat'; readonly item: Pattern; readonly separator?: string }
	| { readonly type: 'reference'; readonly name: string }
	| { readonly type: 'cut' };

/** The parts that a pattern can name with `#part`, and the option tables that it can name with `@table`. */
export interface PatternData {
	readonly parts: Readonly<Record<string, string>>;
	/** Each option of a table is a pattern, such as `LOCATION = <string>`. An option stands at most once in a list. */
	readonly tables: Readonly<Record<string, readonly string[]>>;
	/** The tables whose options can stand more than once in a list. */
	readonly repeatableTables?: readonly string[];
	/** The errors of the server for an option that stands twice, by table, where they are not error 1039. */
	readonly duplicateErrors?: Readonly<Record<string, Problem>>;
	/** The errors of the server for a value out of its range, by option name, where they are not error 1080. */
	readonly rangeErrors?: Readonly<Record<string, Problem>>;
}

/** Reads a pattern of the notation. */
export function compilePattern(text: string): Pattern {
	const symbols = text.split(/\s+/).filter((symbol) => symbol.length > 0);
	let position = 0;
	const sequence = (ends: readonly string[]): Pattern => {
		const items: Pattern[] = [];
		while (position < symbols.length && !ends.includes(symbols[position])) {
			const symbol = symbols[position++];
			let item: Pattern;
			if (symbol === '[' || symbol === '{') {
				const end = symbol === '[' ? ']' : '}';
				const choices: Pattern[] = [sequence(['|', end])];
				while (symbols[position] === '|') {
					position++;
					choices.push(sequence(['|', end]));
				}
				position++;
				const choice: Pattern = choices.length === 1 ? choices[0] : { type: 'choice', items: choices };
				item = symbol === '[' ? { type: 'optional', item: choice } : choice;
			} else if (/^<[a-z-]+>$/.test(symbol)) {
				item = { type: 'class', name: symbol.slice(1, -1) };
			} else if (/^<integer:-?\d+:\d+>$/.test(symbol)) {
				const [, low, high] = symbol.slice(1, -1).split(':');
				item = { type: 'class', name: 'integer', range: [Number(low), Number(high)] };
			} else if (symbol === '!') {
				item = { type: 'cut' };
			} else if (/^[@#][A-Za-z]+$/.test(symbol)) {
				item = { type: 'reference', name: symbol };
			} else {
				item = { type: 'word', text: symbol };
			}
			if (symbols[position] === '...') {
				position++;
				item = { type: 'repeat', item };
			} else if (symbols[position] === ',...') {
				position++;
				item = { type: 'repeat', item, separator: ',' };
			}
			items.push(item);
		}
		return items.length === 1 ? items[0] : { type: 'sequence', items };
	};
	const pattern = sequence([]);
	if (position < symbols.length) throw new Error(`The pattern has an unexpected ${symbols[position]}: ${text}`);
	return pattern;
}

/** The kinds of the filter that join words, which a pattern names word by word. */
const joinedKinds: ReadonlySet<string> = new Set([
	'IF_EXISTS',
	'END_CONVERSATION',
	'START_UPDATE',
	'MERGE_RANGE',
	'DML_EVENT',
	'NULL_ON_NULL',
	'ABSENT_ON_NULL',
	'AT_TIME_ZONE',
	'NEXT_VALUE_FOR',
	'WITHIN_GROUP',
	'NULLS_TREATMENT',
	'FOR_SYSTEM_TIME',
	'FOR_PATH',
	'WITH_CHECK_OPTION',
]);

function tokensOf(element: CstElement, into: CstToken[]): CstToken[] {
	if (element.type === 'token') {
		if (!element.isMissing) into.push(element);
	} else for (const child of element.children) tokensOf(child, into);
	return into;
}

/** The words of a node, with the joined tokens of the filter split into their words. */
export function wordsOf(source: string, node: CstElement): Word[] {
	const words: Word[] = [];
	for (const token of tokensOf(node, [])) {
		const text = source.slice(token.start, token.end);
		if (!joinedKinds.has(token.kind)) {
			const isQuoted = token.kind === 'QUOTED_IDENT';
			words.push({
				kind: token.kind,
				text: isQuoted ? text.slice(1, -1).toUpperCase() : text.toUpperCase(),
				start: token.start,
				end: token.end,
			});
			continue;
		}
		for (const match of text.matchAll(/\S+/g)) {
			words.push({
				kind: 'IDENT',
				text: match[0].toUpperCase(),
				start: token.start + match.index,
				end: token.start + match.index + match[0].length,
			});
		}
	}
	return words;
}

/** A name, which can be a word that is no reserved word. A name in quotes is never empty. */
function isName(word: Word): boolean {
	return word.kind === 'IDENT' || (word.kind === 'QUOTED_IDENT' && word.text.length > 0)
		|| unreservedKinds.has(word.kind);
}

/** The classes of the notation. A class takes the words from `index` and gives the index after them, or -1. */
const classes: Readonly<Record<string, (words: readonly Word[], index: number) => number>> = {
	name: (words, index) => (words[index] !== undefined && isName(words[index]) ? index + 1 : -1),
	string: (words, index) => (words[index]?.kind === 'STRING' ? index + 1 : -1),
	integer: (words, index) => (words[index]?.kind === 'INTEGER' ? index + 1 : -1),
	variable: (words, index) => (words[index]?.kind === 'VARIABLE' ? index + 1 : -1),
	binary: (words, index) => (words[index]?.kind === 'BINARY' ? index + 1 : -1),
	/** A number with an optional sign. */
	number: (words, index) => {
		const at = words[index]?.text === '-' || words[index]?.text === '+' ? index + 1 : index;
		return words[at]?.kind === 'INTEGER' || words[at]?.kind === 'NUMBER' ? at + 1 : -1;
	},
	/** A name of one to four parts, such as `db.dbo.t`, where a part before a dot can be empty, as in `.db..t`. */
	'qualified-name': (words, index) => {
		let at = index;
		while (words[at]?.text === '.') at++;
		if (words[at] === undefined || !isName(words[at])) return -1;
		at++;
		while (words[at]?.text === '.') {
			let next = at + 1;
			while (words[next]?.text === '.') next++;
			if (words[next] === undefined || !isName(words[next])) return at;
			at = next + 1;
		}
		return at;
	},
	/** A name of one or two parts, such as `dbo.t`, for the objects that a database name cannot qualify. */
	'schema-name': (words, index) => {
		if (words[index] === undefined || !isName(words[index])) return -1;
		return words[index + 1]?.text === '.' && words[index + 2] !== undefined && isName(words[index + 2])
			? index + 3
			: index + 1;
	},
	/** The words of an expression: any words with closed brackets, up to `,`, `)` or a reserved word that ends an expression. */
	expression: (words, index) => {
		let depth = 0;
		let at = index;
		for (; at < words.length; at++) {
			const word = words[at];
			if (
				depth === 0
				&& (word.text === ',' || word.text === ')' || (reservedKinds.has(word.kind) && !expressionWords.has(word.text)))
			) break;
			if (word.text === '(') depth++;
			else if (word.text === ')') depth--;
		}
		return at > index && depth === 0 ? at : -1;
	},
	/** Any value: a literal, a name, a variable or a word. */
	value: (words, index) => {
		const word = words[index];
		if (word === undefined || word.text === ',' || word.text === '(' || word.text === ')' || word.text === '=') {
			return -1;
		}
		return classes.number(words, index) > 0 ? classes.number(words, index) : index + 1;
	},
	/** All words to the end of the statement, such as the query of CREATE EXTERNAL TABLE ... AS SELECT. */
	rest: (words, index) => (index < words.length ? words.length : -1),
	/** An integer or a decimal number without a sign. */
	decimal: (words, index) => (words[index]?.kind === 'INTEGER' || words[index]?.kind === 'NUMBER' ? index + 1 : -1),
	/** The words of an expression or of a part that no pattern describes: any words with closed brackets, up to `,` or `)`. */
	tokens: (words, index) => {
		let depth = 0;
		let at = index;
		for (; at < words.length; at++) {
			const text = words[at].text;
			if (depth === 0 && (text === ',' || text === ')')) break;
			if (text === '(') depth++;
			else if (text === ')') depth--;
		}
		return at > index && depth === 0 ? at : -1;
	},
};

/** Where a match fails: the word that no pattern takes, and the problem when the words fit and their values do not. */
export interface Failure {
	readonly index: number;
	readonly problem?: 'duplicate' | 'range';
	/** The table of an option that stands twice. */
	readonly table?: string;
	/** The word of a value out of its range. */
	readonly value?: number;
}

/** The error of the server for a problem of the data. */
export interface Problem {
	readonly code: string;
	readonly message: (name: string, value: string) => string;
}

/** The compiled patterns of the data, by part name and by table name. */
export class PatternSet {
	private readonly references = new Map<string, Pattern>();
	private readonly tables = new Map<string, readonly Pattern[]>();
	private readonly repeatableTables: ReadonlySet<string>;

	constructor(data: PatternData) {
		for (const [name, text] of Object.entries(data.parts)) this.references.set(`#${name}`, compilePattern(text));
		for (const [name, options] of Object.entries(data.tables)) this.tables.set(`@${name}`, options.map(compilePattern));
		this.repeatableTables = new Set((data.repeatableTables ?? []).map((name) => `@${name}`));
		this.data = data;
	}

	private readonly data: PatternData;

	/**
	 * Matches the words from `start` to the end against the pattern. Gives null when the pattern takes all words. After a
	 * match, `matched` holds the index of each word that a word of the pattern took.
	 */
	match(pattern: Pattern, words: readonly Word[], start: number, matched: number[] = []): Failure | null {
		let furthest: Failure = { index: start };
		/** The index of the word where the furthest failure stands before its move to the start of its option. */
		let furthestWord = start;
		/** The first word of the option that the matcher reads, where its errors stand, or undefined after `!`. */
		let optionStart: number | undefined;
		/** The options of each list that the matcher reads, as the table and the number of the option. */
		const lists: Set<string>[] = [];
		const record = (word: number, failure: Failure): false => {
			if (word > furthestWord || (word === furthestWord && furthest.problem === undefined)) {
				furthestWord = word;
				furthest = failure;
			}
			return false;
		};
		const fail = (index: number): false => {
			const word = words[index];
			const isOptionError = optionStart !== undefined
				&& (index < optionStart + 2 || (word !== undefined && (word.kind === 'STRING' || isName(word))));
			return record(index, { index: isOptionError ? optionStart! : index });
		};
		/** The alternatives that the matcher tries now. After `!` in one of them, the others are not tried. */
		let alternatives: { isCut: boolean } | undefined;
		/** Tries the items in order. `next` gets the index after the item that matches and the number of that item. */
		const choose = <T>(
			items: readonly T[],
			tryItem: (item: T, next: (index: number) => boolean) => boolean,
			next: (index: number, number: number) => boolean,
		): boolean => {
			const saved = alternatives;
			const state = { isCut: false };
			let isMatched = false;
			for (let number = 0; number < items.length && !isMatched && !state.isCut; number++) {
				alternatives = state;
				isMatched = tryItem(items[number], (after) => {
					alternatives = saved;
					const isRestMatched = next(after, number);
					alternatives = state;
					return isRestMatched;
				});
			}
			alternatives = saved;
			return isMatched;
		};
		const run = (node: Pattern, index: number, next: (index: number) => boolean): boolean => {
			switch (node.type) {
				case 'word': {
					if (words[index]?.text !== node.text) return fail(index);
					matched.push(index);
					const isMatched = next(index + 1);
					if (!isMatched) matched.pop();
					return isMatched;
				}
				case 'class': {
					const end = classes[node.name](words, index);
					if (end < 0) return fail(index);
					if (node.range !== undefined) {
						const value = Number(words[index].text);
						if (value < node.range[0] || value > node.range[1]) {
							return record(index, { index: optionStart ?? index, problem: 'range', value: index });
						}
					}
					return next(end);
				}
				case 'sequence': {
					const step = (
						item: number,
						at: number,
					): boolean => (item === node.items.length
						? next(at)
						: run(node.items[item], at, (after) => step(item + 1, after)));
					return step(0, index);
				}
				case 'optional':
					return run(node.item, index, next) || next(index);
				case 'choice':
					return choose(node.items, (item, after) => run(item, index, after), next);
				case 'repeat': {
					const list = new Set<string>();
					const leave = (after: number): boolean => {
						lists.pop();
						const isMatched = next(after);
						lists.push(list);
						return isMatched;
					};
					const more = (at: number): boolean =>
						run(
							node.item,
							at,
							(after) =>
								(after > at && (node.separator === undefined
									? more(after)
									: words[after]?.text === node.separator && more(after + 1))) || leave(after),
						);
					lists.push(list);
					const isMatched = more(index);
					lists.pop();
					return isMatched;
				}
				case 'cut': {
					if (alternatives !== undefined) alternatives.isCut = true;
					const saved = optionStart;
					optionStart = undefined;
					const isMatched = next(index);
					optionStart = saved;
					return isMatched;
				}
				case 'reference': {
					const options = this.tables.get(node.name);
					if (options !== undefined) {
						const saved = optionStart;
						const list = this.repeatableTables.has(node.name) ? undefined : lists[lists.length - 1];
						const isMatched = choose(
							options,
							(option, after) => {
								optionStart = index;
								return run(option, index, after);
							},
							(after, number) => {
								const key = `${node.name} ${number}`;
								if (list?.has(key)) return record(after, { index, problem: 'duplicate', table: node.name.slice(1) });
								list?.add(key);
								const inner = optionStart;
								optionStart = saved;
								const isRestMatched = next(after);
								optionStart = inner;
								list?.delete(key);
								return isRestMatched;
							},
						);
						optionStart = saved;
						return isMatched;
					}
					const target = this.references.get(node.name);
					if (target === undefined) throw new Error(`The pattern names ${node.name}, which the data does not have.`);
					return run(target, index, next);
				}
			}
		};
		return run(pattern, start, (index) => index === words.length || fail(index)) ? null : furthest;
	}

	/** The error of a failure, at its word, or at `end` when the words end there. */
	errorOf(source: string, words: readonly Word[], failure: Failure, end: number): CheckError {
		const word = words[failure.index];
		if (word !== undefined && failure.problem !== undefined) {
			const name = source.slice(word.start, word.end);
			const value = failure.value === undefined
				? ''
				: source.slice(words[failure.value].start, words[failure.value].end);
			const problem = failure.problem === 'duplicate'
				? (this.data.duplicateErrors?.[failure.table ?? '']
					?? { code: '1039', message: (option: string) => `Option '${option}' is specified more than once.` })
				: (this.data.rangeErrors?.[word.text]
					?? { code: '1080', message: (option: string) => `The integer value ${option} is out of range.` });
			return {
				kind: 'check',
				message: problem.message(name, value),
				code: problem.code,
				start: word.start,
				end: word.end,
			};
		}
		const token = word === undefined
			? { kind: '', start: end, end }
			: { kind: word.kind, start: word.start, end: word.end };
		const described = word === undefined
			? { message: 'Incorrect syntax near the end of the statement.', code: '102' }
			: describeSyntaxError(source, { ...token, tokenIndex: 0, tokenCount: 1 });
		return { kind: 'syntax', message: described.message, code: described.code, start: token.start, end: token.end };
	}
}

export type { Pattern };
