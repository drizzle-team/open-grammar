/**
 * The tables of one grammar, in the layout of the packed arrays of GNU Bison 3.8.
 *
 * Symbol numbers are Bison's internal symbol numbers. The terminals come first:
 * 0 is `$end`, 1 is `error`, 2 is `$undefined`. The nonterminals follow, from
 * `terminalCount` to `terminalCount + nonterminalCount - 1`.
 *
 * Rule numbers are the numbers of Bison's tables. They start at 1, and rule 1 is
 * the start rule `$accept: <start> $end`. Index 0 of every array that is indexed
 * by rule number is unused. Bison's XML report numbers the same rules from 0.
 */

export type TableArray = Int16Array | Int32Array;

export interface Tables {
	/** For each state: the index in `table` of the actions of the state, or `pactNinf` for a state with only a default reduction. */
	readonly pact: TableArray;
	/** For each state: the rule of the default reduction, or 0 when the default action is an error. */
	readonly defact: TableArray;
	/** For each nonterminal, indexed by symbol number minus `terminalCount`: the index in `table` of its gotos. */
	readonly pgoto: TableArray;
	/** For each nonterminal, indexed by symbol number minus `terminalCount`: the goto target that most states use. */
	readonly defgoto: TableArray;
	/**
	 * Actions and goto targets. For an action: a positive value is the target state of a shift,
	 * a negative value is the rule to reduce, and `tableNinf` is an error.
	 */
	readonly table: TableArray;
	/** For each entry of `table`: the terminal of an action entry, or the state of a goto entry. */
	readonly check: TableArray;
	/** For each rule: the symbol number of its left-hand side. */
	readonly r1: TableArray;
	/** For each rule: the number of symbols on its right-hand side. */
	readonly r2: TableArray;

	readonly pactNinf: number;
	readonly tableNinf: number;
	/** The last valid index of `table` and `check`. */
	readonly last: number;
	/** The state after the shift of `$end`. Entering it accepts the input. */
	readonly finalState: number;
	readonly stateCount: number;
	readonly terminalCount: number;
	readonly nonterminalCount: number;
	/** The number of rules. Valid rule numbers are 1 to `ruleCount`. */
	readonly ruleCount: number;

	/**
	 * The name of each symbol, indexed by symbol number. A terminal has the token name of the grammar,
	 * for example `SELECT` or `IDENT`. A character token has the plain character without quotes,
	 * for example `;` or `(`. A nonterminal has its rule name, for example `select_no_parens`.
	 */
	readonly symbolNames: readonly string[];

	/** The right-hand symbols of all rules, one rule after the other. */
	readonly ruleRightSides: TableArray;
	/** The right side of rule `r` is `ruleRightSides[ruleRightSideOffsets[r]]` up to `ruleRightSideOffsets[r + 1]`. It has `ruleCount + 2` entries. */
	readonly ruleRightSideOffsets: Int32Array;

	/** For each state, in ascending order: the nonterminals that have a goto from that state. */
	readonly gotoNonterminals: TableArray;
	/** The gotos of state `s` are `gotoNonterminals[gotoOffsets[s]]` up to `gotoOffsets[s + 1]`. It has `stateCount + 1` entries. */
	readonly gotoOffsets: Int32Array;

	/**
	 * For each terminal: the terminal to use when the terminal itself would not be shifted, or -1.
	 * The parser decides before any reduction, with a trial on the stack. See `resolveFallback`.
	 */
	readonly fallback?: TableArray;
	/**
	 * The terminal that matches any other terminal without an action, except the end of the input and `$undefined`.
	 * A state with an action on it has no default reduction, so the parser looks at it only after `actionFor` gives an error.
	 */
	readonly wildcard?: number;
}

const packedDigits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const digitValues = new Uint8Array(128);
for (let digit = 0; digit < packedDigits.length; digit++) digitValues[packedDigits.charCodeAt(digit)] = digit;

/**
 * Reads an array of a generated file. The text is much shorter than a list of numbers, and a bundler does not reformat it.
 * The first character is `d` if each number is stored as the difference to the number before it, else `p`.
 * The second character is `2` for an Int16Array and `4` for an Int32Array. Each number follows as digits of
 * 5 bits, lowest first, and bit 6 of a digit says that another digit follows. The sign is the lowest bit of the number.
 */
export function unpackNumbers(text: string): TableArray {
	const isDelta = text.charCodeAt(0) === 100;
	const values: number[] = [];
	let previous = 0;
	for (let position = 2; position < text.length;) {
		let packed = 0;
		let shift = 0;
		let digit: number;
		do {
			digit = digitValues[text.charCodeAt(position++)];
			packed |= (digit & 31) << shift;
			shift += 5;
		} while (digit & 32);
		const value = (packed >>> 1) ^ -(packed & 1);
		previous = isDelta ? previous + value : value;
		values.push(previous);
	}
	return text.charCodeAt(1) === 50 ? Int16Array.from(values) : Int32Array.from(values);
}

/** The text that `unpackNumbers` reads. It stores the differences if that text has more repeats, which compresses better. */
export function packNumbers(values: ArrayLike<number>, width?: 2 | 4): string {
	const list = Array.from(values);
	const fitsInt16 = list.every((value) => value >= -32768 && value <= 32767);
	const digitsOf = (numbers: readonly number[]): string => {
		let text = '';
		for (const value of numbers) {
			let packed = ((value << 1) ^ (value >> 31)) >>> 0;
			do {
				const digit = packed & 31;
				packed >>>= 5;
				text += packedDigits[packed > 0 ? digit | 32 : digit];
			} while (packed > 0);
		}
		return text;
	};
	const plain = digitsOf(list);
	const delta = digitsOf(list.map((value, index) => (index === 0 ? value : value - list[index - 1])));
	const distinct = (text: string): number => new Set(text.match(/.{1,4}/g)).size;
	const isDelta = delta.length < plain.length && distinct(delta) <= distinct(plain);
	const text = `${isDelta ? 'd' : 'p'}${width ?? (fitsInt16 ? 2 : 4)}${isDelta ? delta : plain}`;
	const unpacked = unpackNumbers(text);
	if (unpacked.length !== list.length || list.some((value, index) => unpacked[index] !== value)) {
		throw new Error('A number does not fit the packed form of the tables.');
	}
	return text;
}

/** The tables as a generated file holds them, without the data that the loader computes from the other fields. */
export type GeneratedTables = Omit<Tables, 'ruleRightSideOffsets'>;

/** The tables of a generated file, with the offsets of the right sides of the rules, which follow from `r2`. */
export function loadTables(generated: GeneratedTables): Tables {
	const ruleRightSideOffsets = new Int32Array(generated.ruleCount + 2);
	for (let rule = 0; rule <= generated.ruleCount; rule++) {
		ruleRightSideOffsets[rule + 1] = ruleRightSideOffsets[rule] + generated.r2[rule];
	}
	return Object.assign(generated, { ruleRightSideOffsets });
}

export const endSymbol = 0;
export const errorSymbol = 1;
export const undefinedSymbol = 2;

/**
 * The action that `actionFor` returns:
 * - `errorAction` (0) for a syntax error;
 * - `acceptAction` for the shift into `finalState`, which accepts the input;
 * - a positive number for a shift into that state;
 * - a negative number for a reduction by rule `-action`.
 *
 * `acceptAction` is positive, so compare with it before the test for a shift.
 */
export const errorAction = 0;
export const acceptAction = 0x7fffffff;

export function actionFor(tables: Tables, state: number, terminal: number): number {
	const base = tables.pact[state];
	if (base !== tables.pactNinf) {
		const index = base + terminal;
		if (index >= 0 && index <= tables.last && tables.check[index] === terminal) {
			const value = tables.table[index];
			if (value > 0) {
				return value === tables.finalState ? acceptAction : value;
			}
			return value === tables.tableNinf ? errorAction : value;
		}
	}
	const rule = tables.defact[state];
	return rule === 0 ? errorAction : -rule;
}

/** The action of `actionFor`, or the action of the wildcard when the terminal itself has none. */
export function actionWithWildcard(tables: Tables, state: number, terminal: number): number {
	const action = actionFor(tables, state, terminal);
	const wildcard = tables.wildcard;
	if (action !== errorAction || wildcard === undefined || terminal === endSymbol || terminal === undefinedSymbol) {
		return action;
	}
	return actionFor(tables, state, wildcard);
}

/** The rule of the default reduction of the state, or 0 if the state has none. */
export function defaultReductionOf(tables: Tables, state: number): number {
	return tables.defact[state];
}

/**
 * The target state of the goto on a nonterminal symbol number.
 * The result is valid only for a nonterminal in `nonterminalsWithGoto(tables, state)`.
 * For any other nonterminal the result is a meaningless state.
 */
export function gotoFor(tables: Tables, state: number, nonterminal: number): number {
	const nonterminalIndex = nonterminal - tables.terminalCount;
	const index = tables.pgoto[nonterminalIndex] + state;
	if (index >= 0 && index <= tables.last && tables.check[index] === state) {
		return tables.table[index];
	}
	return tables.defgoto[nonterminalIndex];
}

/** The nonterminals that have a goto from the state, in ascending order. */
export function nonterminalsWithGoto(tables: Tables, state: number): TableArray {
	return tables.gotoNonterminals.subarray(tables.gotoOffsets[state], tables.gotoOffsets[state + 1]);
}

/** The right-hand symbol numbers of the rule. */
export function rightSideOfRule(tables: Tables, rule: number): TableArray {
	return tables.ruleRightSides.subarray(tables.ruleRightSideOffsets[rule], tables.ruleRightSideOffsets[rule + 1]);
}
