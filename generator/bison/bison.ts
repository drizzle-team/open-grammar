import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const bisonPath = process.env.BISON ?? '/opt/homebrew/opt/bison/bin/bison';

export interface BisonOutput {
	readonly version: string;
	readonly parserSource: string;
	readonly report: string;
}

export function runBison(grammarPath: string): BisonOutput {
	const dir = mkdtempSync(join(tmpdir(), 'open-grammar-bison-'));
	try {
		execFileSync(bisonPath, ['-Wnone', `--xml=${join(dir, 'gram.xml')}`, '-o', join(dir, 'gram.c'), grammarPath], {
			stdio: ['ignore', 'ignore', 'inherit'],
		});
		const versionLine = execFileSync(bisonPath, ['--version'], { encoding: 'utf8' }).split('\n')[0];
		return {
			version: versionLine,
			parserSource: readFileSync(join(dir, 'gram.c'), 'utf8'),
			report: readFileSync(join(dir, 'gram.xml'), 'utf8'),
		};
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

export interface ParserArrays {
	readonly pact: number[];
	readonly defact: number[];
	readonly pgoto: number[];
	readonly defgoto: number[];
	readonly table: number[];
	readonly check: number[];
	readonly r1: number[];
	readonly r2: number[];
	readonly pactNinf: number;
	readonly tableNinf: number;
	readonly last: number;
	readonly finalState: number;
	readonly stateCount: number;
	readonly terminalCount: number;
	readonly nonterminalCount: number;
	readonly ruleCount: number;
	/** The strings of `yytname`, with the C escapes resolved. */
	readonly names: string[];
}

function readArray(source: string, name: string): number[] {
	const match = new RegExp(`\\byy${name}\\[\\] =\\s*\\{([^}]*)\\}`).exec(source);
	if (!match) {
		throw new Error(`The array yy${name} is missing in the Bison output.`);
	}
	const values = match[1].split(',').map((item) => Number(item.trim()));
	if (values.some(Number.isNaN)) {
		throw new Error(`The array yy${name} holds a value that is not a number.`);
	}
	return values;
}

function readDefine(source: string, name: string): number {
	const match = new RegExp(`#define ${name}\\s+\\(?(-?\\d+)\\)?`).exec(source);
	if (!match) {
		throw new Error(`The constant ${name} is missing in the Bison output.`);
	}
	return Number(match[1]);
}

function readNames(source: string): string[] {
	const match = /\byytname\[\] =\s*\{([\s\S]*?)YY_NULLPTR\s*\}/.exec(source);
	if (!match) {
		throw new Error('The array yytname is missing in the Bison output.');
	}
	return [...match[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((item) => item[1].replace(/\\(.)/g, '$1'));
}

export function readParserArrays(source: string): ParserArrays {
	const arrays: ParserArrays = {
		pact: readArray(source, 'pact'),
		defact: readArray(source, 'defact'),
		pgoto: readArray(source, 'pgoto'),
		defgoto: readArray(source, 'defgoto'),
		table: readArray(source, 'table'),
		check: readArray(source, 'check'),
		r1: readArray(source, 'r1'),
		r2: readArray(source, 'r2'),
		pactNinf: readDefine(source, 'YYPACT_NINF'),
		tableNinf: readDefine(source, 'YYTABLE_NINF'),
		last: readDefine(source, 'YYLAST'),
		finalState: readDefine(source, 'YYFINAL'),
		stateCount: readDefine(source, 'YYNSTATES'),
		terminalCount: readDefine(source, 'YYNTOKENS'),
		nonterminalCount: readDefine(source, 'YYNNTS'),
		ruleCount: readDefine(source, 'YYNRULES'),
		names: readNames(source),
	};
	const expectedLengths: [string, number, number][] = [
		['pact', arrays.pact.length, arrays.stateCount],
		['defact', arrays.defact.length, arrays.stateCount],
		['pgoto', arrays.pgoto.length, arrays.nonterminalCount],
		['defgoto', arrays.defgoto.length, arrays.nonterminalCount],
		['table', arrays.table.length, arrays.last + 1],
		['check', arrays.check.length, arrays.last + 1],
		['r1', arrays.r1.length, arrays.ruleCount + 1],
		['r2', arrays.r2.length, arrays.ruleCount + 1],
		['yytname', arrays.names.length, arrays.terminalCount + arrays.nonterminalCount],
	];
	for (const [name, length, expected] of expectedLengths) {
		if (length !== expected) {
			throw new Error(`The array ${name} has ${length} entries, but ${expected} are expected.`);
		}
	}
	return arrays;
}

/** A plain character in the form of the tables, for example `;` for the character token `';'`. */
export function symbolNameOf(bisonName: string): string {
	return /^'.+'$/.test(bisonName) ? bisonName.slice(1, -1) : bisonName;
}

export interface ReportRule {
	readonly leftSide: number;
	readonly rightSide: number[];
}

export interface ReportState {
	readonly shifts: [terminal: number, state: number][];
	readonly gotos: [nonterminal: number, state: number][];
	/** Terminals that are an error because of `%nonassoc`. */
	readonly errors: number[];
	readonly reductions: [terminal: number, rule: number][];
	/** The rule of the default reduction, 0 for none. */
	readonly defaultReduction: number;
	/** True for the state whose default action accepts the input. */
	readonly isAccepting: boolean;
}

/** The Bison XML report. Rule numbers are already shifted to the numbers of the tables (XML number plus 1). */
export interface Report {
	/** Symbol names as in the grammar file, for example `';'`, indexed by symbol number. */
	readonly symbolNames: string[];
	/** Indexed by rule number of the tables. Index 0 is unused. */
	readonly rules: ReportRule[];
	readonly states: ReportState[];
}

function decodeEntities(text: string): string {
	return text.replace(
		/&(lt|gt|amp|quot|apos);/g,
		(_, name: string) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[name]!,
	);
}

export function readReport(xml: string): Report {
	const symbolNames: string[] = [];
	const symbolNumbers = new Map<string, number>();
	for (const match of xml.matchAll(/<(?:terminal|nonterminal) symbol-number="(\d+)"[^>]*? name="([^"]*)"/g)) {
		const name = decodeEntities(match[2]);
		symbolNames[Number(match[1])] = name;
		symbolNumbers.set(name, Number(match[1]));
	}
	const numberOf = (name: string): number => {
		const symbol = symbolNumbers.get(decodeEntities(name));
		if (symbol === undefined) {
			throw new Error(`The symbol ${name} is missing in the symbol list of the Bison report.`);
		}
		return symbol;
	};

	const rules: ReportRule[] = [{ leftSide: -1, rightSide: [] }];
	for (const match of xml.matchAll(/<rule number="(\d+)"[^>]*>\s*<lhs>([^<]*)<\/lhs>\s*<rhs>([\s\S]*?)<\/rhs>/g)) {
		const rule = Number(match[1]) + 1;
		if (rule !== rules.length) {
			throw new Error(`The Bison report lists rule ${match[1]} out of order.`);
		}
		rules.push({
			leftSide: numberOf(match[2]),
			rightSide: [...match[3].matchAll(/<symbol>([^<]*)<\/symbol>/g)].map((item) => numberOf(item[1])),
		});
	}

	const automaton = xml.slice(xml.indexOf('<automaton>'));
	const states: ReportState[] = [];
	for (const chunk of automaton.split('<state number="').slice(1)) {
		const state = Number(chunk.slice(0, chunk.indexOf('"')));
		if (state !== states.length) {
			throw new Error(`The Bison report lists state ${state} out of order.`);
		}
		const actions = chunk.slice(chunk.indexOf('<actions>'), chunk.indexOf('</actions>'));
		const shifts: [number, number][] = [];
		const gotos: [number, number][] = [];
		for (const match of actions.matchAll(/<transition type="(shift|goto)" symbol="([^"]*)" state="(\d+)"\/>/g)) {
			(match[1] === 'shift' ? shifts : gotos).push([numberOf(match[2]), Number(match[3])]);
		}
		const errors = [...actions.matchAll(/<error symbol="([^"]*)">/g)].map((match) => numberOf(match[1]));
		const reductions: [number, number][] = [];
		let defaultReduction = 0;
		let isAccepting = false;
		for (
			const match of actions.matchAll(/<reduction symbol="([^"]*)" rule="(\d+|accept)" enabled="(true|false)"\/>/g)
		) {
			if (match[3] === 'false') {
				continue;
			}
			if (match[2] === 'accept') {
				isAccepting = true;
			} else if (match[1] === '$default') {
				defaultReduction = Number(match[2]) + 1;
			} else {
				reductions.push([numberOf(match[1]), Number(match[2]) + 1]);
			}
		}
		states.push({ shifts, gotos, errors, reductions, defaultReduction, isAccepting });
	}
	return { symbolNames, rules, states };
}
