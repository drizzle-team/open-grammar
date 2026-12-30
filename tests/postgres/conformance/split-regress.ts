// Splits the Postgres regression scripts into the statements that psql sends
// to the server. The scanner follows src/fe_utils/psqlscan.l and
// src/bin/psql/psqlscanslash.l of Postgres 19.0.
//
// Usage: node tests/postgres/conformance/split-regress.ts

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type CorpusEntry = { file: string; line: number; sql: string };

export type SplitStatement = {
	line: number;
	sql: string;
	psqlVariables: string[];
};

// psql meta-commands that send the current query buffer to the server.
const sendingCommands = new Set([
	'g',
	'gx',
	'gset',
	'gexec',
	'gdesc',
	'crosstabview',
	'watch',
	'parse',
	'sendpipeline',
]);

// psql meta-commands that read the rest of the line as one argument.
const wholeLineCommands = new Set(['copy', '!', 'h', 'help', 'sf', 'sf+', 'sv', 'sv+', 'ef', 'ev']);

// Variables that psql defines itself, plus the two that pg_regress passes
// with -v.
const builtinVariables = [
	'AUTOCOMMIT',
	'COMP_KEYWORD_CASE',
	'DBNAME',
	'ECHO',
	'ECHO_HIDDEN',
	'ENCODING',
	'ERROR',
	'FETCH_COUNT',
	'HIDE_TABLEAM',
	'HIDE_TOAST_COMPRESSION',
	'HISTCONTROL',
	'HISTFILE',
	'HISTSIZE',
	'HOST',
	'IGNOREEOF',
	'LAST_ERROR_MESSAGE',
	'LAST_ERROR_SQLSTATE',
	'ON_ERROR_ROLLBACK',
	'ON_ERROR_STOP',
	'PIPELINE_COMMAND_COUNT',
	'PIPELINE_RESULT_COUNT',
	'PIPELINE_SYNC_COUNT',
	'PORT',
	'PROMPT1',
	'PROMPT2',
	'PROMPT3',
	'QUIET',
	'ROW_COUNT',
	'SERVER_VERSION_NAME',
	'SERVER_VERSION_NUM',
	'SERVICE',
	'SHELL_ERROR',
	'SHELL_EXIT_CODE',
	'SHOW_ALL_RESULTS',
	'SHOW_CONTEXT',
	'SINGLELINE',
	'SINGLESTEP',
	'SQLSTATE',
	'USER',
	'VERBOSITY',
	'VERSION',
	'VERSION_NAME',
	'VERSION_NUM',
	'WATCH_INTERVAL',
];

const identifierStart = /[A-Za-z\u0080-￿_]/;
const identifierRest = /[A-Za-z\u0080-￿_0-9$]*/y;
const variableName = /[A-Za-z\u0080-￿_0-9]+/y;
const dollarDelimiter = /\$([A-Za-z\u0080-￿_][A-Za-z\u0080-￿_0-9]*)?\$/y;
const digits = /[0-9][0-9A-Za-z_]*/y;

function matchAt(pattern: RegExp, text: string, index: number): string | null {
	pattern.lastIndex = index;
	const match = pattern.exec(text);
	return match ? match[0] : null;
}

export function splitScript(text: string): SplitStatement[] {
	const statements: SplitStatement[] = [];
	const lineStarts = [0];
	for (let idx = 0; idx < text.length; idx++) {
		if (text[idx] === '\n') lineStarts.push(idx + 1);
	}
	const lineAt = (offset: number): number => {
		let low = 0;
		let high = lineStarts.length - 1;
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (lineStarts[middle] <= offset) low = middle;
			else high = middle - 1;
		}
		return low + 1;
	};

	let buffer = '';
	let bufferStart = -1;
	let variables: string[] = [];
	let parenDepth = 0;
	let beginDepth = 0;
	// One letter per initial keyword, as psqlscan_record_initial_keyword does.
	let initialKeywords: string[] = [];
	let initialKeywordCount = 0;
	// Each COPY FROM STDIN on the current line reads its own block of data.
	let pendingCopyDataCount = 0;
	// psql substitutes only variables that exist, so a reference to an
	// unknown name, such as the "2" in "a[1:2]", reaches the server as is.
	const definedVariables = new Set(builtinVariables);
	const definedPrefixes: string[] = [];
	const recordVariable = (name: string) => {
		if (definedVariables.has(name) || definedPrefixes.some((prefix) => name.startsWith(prefix))) {
			variables.push(name);
		}
	};

	// One entry per open \if. A branch is active, inactive, or unknown when
	// its condition depends on a variable. psql discards the text of an
	// inactive branch. The text of an unknown branch is kept.
	const conditionals: Array<{ isActive: boolean | null; isBranchTaken: boolean | null }> = [];
	const isInactive = () => conditionals.some((conditional) => conditional.isActive === false);

	const append = (piece: string, offset: number) => {
		if (isInactive()) return;
		if (buffer.length === 0) bufferStart = offset;
		buffer += piece;
	};

	const resetScanner = () => {
		buffer = '';
		bufferStart = -1;
		variables = [];
		parenDepth = 0;
		beginDepth = 0;
		initialKeywords = [];
		initialKeywordCount = 0;
	};

	const send = () => {
		let sql = buffer.trimEnd();
		if (sql.endsWith(';')) sql = sql.slice(0, -1).trimEnd();
		if (sql.length > 0 && !isInactive()) {
			statements.push({ line: lineAt(bufferStart), sql, psqlVariables: variables });
		}
		resetScanner();
	};

	const isCreateRoutine = () => {
		const [first, second, third, fourth] = initialKeywords;
		return first === 'c'
			&& (second === 'f' || second === 'p' || (second === 'o' && third === 'r' && (fourth === 'f' || fourth === 'p')));
	};

	const isCopyFromStdin = () => {
		if (initialKeywords[0] !== 'C') return false;
		for (let idx = 1; idx < 7; idx++) {
			if (initialKeywords[idx] === 'F') return initialKeywords[idx + 1] === 'S';
		}
		return false;
	};

	const trackIdentifier = (word: string) => {
		if (parenDepth !== 0) return;
		if (initialKeywordCount === 0) initialKeywords = [];
		if (initialKeywordCount < 8) {
			const lower = word.toLowerCase();
			if (['create', 'function', 'procedure', 'or', 'replace'].includes(lower)) {
				initialKeywords[initialKeywordCount] = lower[0];
			} else if (['copy', 'from', 'stdin', 'stdout'].includes(lower)) {
				initialKeywords[initialKeywordCount] = lower[0].toUpperCase();
			}
			initialKeywordCount++;
		}
		if (isCreateRoutine()) {
			const lower = word.toLowerCase();
			if (lower === 'begin') beginDepth++;
			else if (lower === 'case') {
				if (beginDepth >= 1) beginDepth++;
			} else if (lower === 'end') {
				if (beginDepth > 0) beginDepth--;
			}
		}
	};

	// Returns the offset of the first line after the COPY data, which ends at
	// a line that holds only "\." or at the end of the file.
	const skipCopyData = (lineStart: number): number => {
		let offset = lineStart;
		while (offset < text.length) {
			let lineEnd = text.indexOf('\n', offset);
			if (lineEnd === -1) lineEnd = text.length;
			const content = text.slice(offset, lineEnd).replace(/\r$/, '');
			offset = lineEnd + 1;
			if (content === '\\.') break;
		}
		return Math.min(offset, text.length);
	};

	// Scans one meta-command that starts at the backslash at `start`. Returns
	// the offset where SQL scanning continues.
	const scanMetaCommand = (start: number): number => {
		let idx = start + 1;
		while (idx < text.length && !/[\s\\]/.test(text[idx])) idx++;
		const name = text.slice(start + 1, idx);
		// An argument that starts with "|" names a shell command, which takes
		// the rest of the line.
		const isPipe = ['g', 'gx', 'o', 'out', 'w', 'write'].includes(name) && /^[ \t]*\|/.test(text.slice(idx));
		if (wholeLineCommands.has(name) || isPipe) {
			let end = text.indexOf('\n', idx);
			if (end === -1) end = text.length;
			const argument = text.slice(idx, end);
			if (isPipe && !isInactive() && sendingCommands.has(name)) send();
			if (name === 'copy' && !isInactive() && /\bfrom\s+p?stdin\b/i.test(argument)) {
				return skipCopyData(end + 1);
			}
			return end;
		}
		const argumentStart = idx;
		while (idx < text.length && text[idx] !== '\n' && text[idx] !== '\\') {
			const quote = text[idx];
			idx++;
			if (quote === "'" || quote === '"' || quote === '`') {
				while (idx < text.length && text[idx] !== quote && text[idx] !== '\n') {
					if (quote === "'" && text[idx] === '\\') idx++;
					idx++;
				}
				if (text[idx] === quote) idx++;
			}
		}
		const argumentText = text.slice(argumentStart, idx).trim();
		const firstArgument = argumentText.split(/\s+/)[0] ?? '';
		const top = conditionals[conditionals.length - 1];
		if (name === 'if') {
			const value = parseBoolean(argumentText);
			conditionals.push({ isActive: value, isBranchTaken: value });
		} else if ((name === 'elif' || name === 'else') && top) {
			const value = name === 'else' ? true : parseBoolean(argumentText);
			if (top.isBranchTaken === true) top.isActive = false;
			else if (top.isBranchTaken === null) top.isActive = value === false ? false : null;
			else {
				top.isActive = value;
				top.isBranchTaken = value;
			}
		} else if (name === 'endif') {
			conditionals.pop();
		} else if (isInactive()) {
			// psql does not run other commands inside an inactive branch.
		} else if (name === 'set' || name === 'getenv') {
			if (firstArgument) definedVariables.add(firstArgument);
		} else if (name === 'unset') {
			definedVariables.delete(firstArgument);
		} else if (name === 'gset') {
			if (firstArgument) definedPrefixes.push(firstArgument);
			// Without a prefix, \gset defines one variable per output column.
			// Every word of the query is taken as a possible column name.
			else for (const word of buffer.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) definedVariables.add(word);
		}
		if (!isInactive()) {
			if (sendingCommands.has(name)) send();
			else if (name === 'r' || name === 'reset') resetScanner();
		}
		if (text.startsWith('\\\\', idx)) return idx + 2;
		return idx;
	};

	let idx = 0;
	while (idx < text.length) {
		const character = text[idx];
		const next = text[idx + 1];

		if (' \t\n\r\f\v'.includes(character)) {
			if (buffer.length > 0) append(character, idx);
			idx++;
			if (character === '\n') {
				for (; pendingCopyDataCount > 0; pendingCopyDataCount--) idx = skipCopyData(idx);
			}
			continue;
		}
		if (character === '-' && next === '-') {
			let end = text.indexOf('\n', idx);
			if (end === -1) end = text.length;
			if (buffer.length > 0) append(text.slice(idx, end), idx);
			idx = end;
			continue;
		}
		if (character === '/' && next === '*') {
			let depth = 0;
			let end = idx + 2;
			while (end < text.length) {
				if (text.startsWith('/*', end)) {
					depth++;
					end += 2;
				} else if (text.startsWith('*/', end)) {
					end += 2;
					if (depth === 0) break;
					depth--;
				} else end++;
			}
			append(text.slice(idx, end), idx);
			idx = end;
			continue;
		}

		let stringStart = -1;
		let hasBackslashEscapes = false;
		if (character === "'") stringStart = idx;
		else if ((character === 'e' || character === 'E') && next === "'") {
			stringStart = idx + 1;
			hasBackslashEscapes = true;
		} else if ('bBxXnN'.includes(character) && next === "'") stringStart = idx + 1;
		else if ((character === 'u' || character === 'U') && next === '&' && text[idx + 2] === "'") stringStart = idx + 2;
		if (stringStart >= 0) {
			let end = stringStart + 1;
			while (end < text.length) {
				if (hasBackslashEscapes && text[end] === '\\') end += 2;
				else if (text[end] === "'") {
					end++;
					if (text[end] !== "'") break;
					end++;
				} else end++;
			}
			end = Math.min(end, text.length);
			append(text.slice(idx, end), idx);
			idx = end;
			continue;
		}

		let identifierQuoteStart = -1;
		if (character === '"') identifierQuoteStart = idx;
		else if ((character === 'u' || character === 'U') && next === '&' && text[idx + 2] === '"') {
			identifierQuoteStart = idx + 2;
		}
		if (identifierQuoteStart >= 0) {
			let end = identifierQuoteStart + 1;
			while (end < text.length) {
				if (text[end] === '"') {
					end++;
					if (text[end] !== '"') break;
				}
				end++;
			}
			end = Math.min(end, text.length);
			append(text.slice(idx, end), idx);
			idx = end;
			continue;
		}

		if (character === '$') {
			const delimiter = matchAt(dollarDelimiter, text, idx);
			if (delimiter) {
				const close = text.indexOf(delimiter, idx + delimiter.length);
				const end = close === -1 ? text.length : close + delimiter.length;
				append(text.slice(idx, end), idx);
				idx = end;
				continue;
			}
		}

		if (identifierStart.test(character)) {
			const word = character + (matchAt(identifierRest, text, idx + 1) ?? '');
			if (!isInactive()) trackIdentifier(word);
			append(word, idx);
			idx += word.length;
			continue;
		}
		if (character >= '0' && character <= '9') {
			const number = matchAt(digits, text, idx) ?? character;
			append(number, idx);
			idx += number.length;
			continue;
		}

		if (isInactive() && (character === '(' || character === ')' || character === ';')) {
			idx++;
			continue;
		}
		if (character === '(') parenDepth++;
		else if (character === ')') {
			if (parenDepth > 0) parenDepth--;
		} else if (character === ';') {
			append(character, idx);
			idx++;
			if (parenDepth === 0 && beginDepth === 0) {
				if (isCopyFromStdin()) pendingCopyDataCount++;
				send();
			}
			continue;
		} else if (character === '\\') {
			if (next === ';' || next === ':') {
				append(next, idx);
				idx += 2;
				if (next === ';' && parenDepth === 0 && beginDepth === 0 && !isInactive()) {
					if (isCopyFromStdin()) pendingCopyDataCount++;
					initialKeywordCount = 0;
				}
				continue;
			}
			idx = scanMetaCommand(idx);
			continue;
		} else if (character === ':') {
			if (next === ':') {
				append('::', idx);
				idx += 2;
				continue;
			}
			const plain = matchAt(variableName, text, idx + 1);
			if (plain) {
				recordVariable(plain);
				append(':' + plain, idx);
				idx += 1 + plain.length;
				continue;
			}
			const quoted = /:(?:'[A-Za-z\u0080-￿_0-9]+'|"[A-Za-z\u0080-￿_0-9]+"|\{\?[A-Za-z\u0080-￿_0-9]+\})/y;
			const reference = matchAt(quoted, text, idx);
			if (reference) {
				const name = reference.replace(/^:\W+|\W+$/g, '');
				// psql replaces :{?name} with TRUE or FALSE, so it is always a variable.
				if (reference.startsWith(':{')) variables.push(name);
				else recordVariable(name);
				append(reference, idx);
				idx += reference.length;
				continue;
			}
		}
		append(character, idx);
		idx++;
	}
	if (buffer.trim().length > 0) send();
	return statements;
}

// Follows ParseVariableBool of psql. Returns null when the value is not a
// literal, for example when it contains a variable reference.
function parseBoolean(value: string): boolean | null {
	const lower = value.toLowerCase();
	if (lower.length === 0) return null;
	if ('true'.startsWith(lower) || 'yes'.startsWith(lower) || lower === 'on' || lower === '1') return true;
	if (
		'false'.startsWith(lower) || 'no'.startsWith(lower) || (lower.length >= 2 && 'off'.startsWith(lower))
		|| lower === '0'
	) return false;
	return null;
}

function decodeScript(bytes: Buffer): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

function main() {
	const dir = dirname(fileURLToPath(import.meta.url));
	const sourceDir = join(dir, '..', '..', '..', 'dialects', 'postgres', 'upstream', 'REL_19_0', 'regress', 'sql');
	const outputPath = join(dir, 'corpus.json');
	const corpus: CorpusEntry[] = [];
	const perFile: string[] = [];
	const excludedByFile = new Map<string, number>();
	const excludedVariables = new Map<string, number>();
	let excludedCount = 0;

	for (const name of readdirSync(sourceDir).filter((entry) => entry.endsWith('.sql')).sort()) {
		const file = basename(name, '.sql');
		const statements = splitScript(decodeScript(readFileSync(join(sourceDir, name))));
		let kept = 0;
		for (const statement of statements) {
			if (statement.psqlVariables.length > 0) {
				excludedCount++;
				excludedByFile.set(file, (excludedByFile.get(file) ?? 0) + 1);
				for (const variable of new Set(statement.psqlVariables)) {
					excludedVariables.set(variable, (excludedVariables.get(variable) ?? 0) + 1);
				}
				continue;
			}
			corpus.push({ file, line: statement.line, sql: statement.sql });
			kept++;
		}
		const excluded = excludedByFile.get(file) ?? 0;
		perFile.push(`${file}: ${kept}${excluded > 0 ? ` (${excluded} excluded)` : ''}`);
	}

	mkdirSync(dirname(outputPath), { recursive: true });
	writeFileSync(outputPath, '[\n' + corpus.map((entry) => JSON.stringify(entry)).join(',\n') + '\n]\n');

	console.log(perFile.join('\n'));
	console.log(`\nStatements in the corpus: ${corpus.length}`);
	console.log(`Excluded because they contain a psql variable reference: ${excludedCount}`);
	const variableList = [...excludedVariables].sort((left, right) => right[1] - left[1]).slice(0, 20).map((
		[name, count],
	) => `${name} (${count})`);
	console.log(`Most common variable names: ${variableList.join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
