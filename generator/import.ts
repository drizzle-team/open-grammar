import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCalls, splitFunctions, type CFunction } from './c-text.ts';
import { readGrammar, type Grammar, type KeywordDeclaration, type Production } from './grammar-reader.ts';
import { findRuleLines } from './grammar-reference.ts';
import { readKeywords } from './keywords.ts';
import { punctuationTokens } from './rules.ts';
import { upstreamHash } from './upstream-hash.ts';

/**
 * The import writes the rules of gram.y and kwlist.h as TypeScript files in `grammar/postgres/`, the production hashes
 * and the report of the grammar checks. It is the only part of the generator that reads the upstream snapshot.
 */

export const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');
export const upstreamName = 'upstream/postgres/REL_19_0';
export const importedDir = 'grammar/postgres';
const hashesFile = 'src/postgres/generated/production-hashes.ts';
const checksFile = 'generator/reports/checks.md';
const command = 'npm run grammar:import';
const fileHeader = `// This file is written by \`${command}\` from ${upstreamName}/gram.y and kwlist.h. Do not edit it.`;

/**
 * The files of the rules. Each entry starts a part of gram.y at its rule, and the part ends where the next entry starts.
 * A file can hold several parts. A rule that a new Postgres version removes must be replaced here.
 */
const fileParts: readonly (readonly [file: string, firstRule: string])[] = [
	['start', 'parse_toplevel'],
	['statements-roles', 'CallStmt'],
	['statements-settings', 'VariableSetStmt'],
	['statements-alter-table', 'AlterTableStmt'],
	['statements-cursors', 'ClosePortalStmt'],
	['statements-copy', 'CopyStmt'],
	['statements-create-table', 'CreateStmt'],
	['statements-create-objects', 'CreateStatsStmt'],
	['statements-foreign-data', 'CreateFdwStmt'],
	['statements-policies-triggers', 'CreatePolicyStmt'],
	['statements-define', 'DefineStmt'],
	['statements-drop', 'DropOwnedStmt'],
	['statements-cursors', 'FetchStmt'],
	['statements-privileges', 'GrantStmt'],
	['statements-indexes', 'IndexStmt'],
	['statements-functions', 'CreateFunctionStmt'],
	['statements-maintenance', 'ReindexStmt'],
	['statements-alter-objects', 'AlterTblSpcStmt'],
	['statements-publications', 'CreatePublicationStmt'],
	['statements-rules-notify', 'RuleStmt'],
	['statements-transactions', 'TransactionStmt'],
	['statements-create-objects', 'ViewStmt'],
	['statements-maintenance', 'LoadStmt'],
	['statements-databases', 'CreatedbStmt'],
	['statements-define', 'AlterCollationStmt'],
	['statements-settings', 'AlterSystemStmt'],
	['statements-define', 'CreateDomainStmt'],
	['statements-maintenance', 'RepackStmt'],
	['statements-explain-prepare', 'ExplainStmt'],
	['statements-modify', 'InsertStmt'],
	['statements-cursors', 'DeclareCursorStmt'],
	['queries', 'SelectStmt'],
	['from-clause', 'from_clause'],
	['types', 'Typename'],
	['expressions', 'a_expr'],
	['statements-maintenance', 'WaitStmt'],
	['windows', 'within_group_clause'],
	['expression-parts', 'row'],
	['json', 'json_passing_clause_opt'],
	['queries', 'opt_target_list'],
	['names', 'qualified_name_list'],
	['start', 'PLpgSQL_Expr'],
	['names', 'ColId'],
	['keyword-categories', 'unreserved_keyword'],
];

/** Readable names for the tokens whose gram.y names are short codes. The doc comment says what the token is. */
const tokenNames: Readonly<Record<string, readonly [name: string, description: string]>> = {
	IDENT: ['IDENTIFIER', 'A name, without quotes or in double quotes.'],
	UIDENT: ['UNICODE_IDENTIFIER', 'A name in the form U&"...".'],
	FCONST: ['DECIMAL_LITERAL', 'A number with a decimal point or an exponent.'],
	SCONST: ['STRING_LITERAL', "A string in single quotes or in dollar quotes."],
	USCONST: ['UNICODE_STRING_LITERAL', "A string in the form U&'...'."],
	BCONST: ['BIT_STRING_LITERAL', "A bit string in the form B'...'."],
	XCONST: ['HEX_STRING_LITERAL', "A hexadecimal bit string in the form X'...'."],
	Op: ['OPERATOR_SYMBOL', 'An operator that has no token of its own, for example `||`.'],
	ICONST: ['INTEGER_LITERAL', 'An integer.'],
	PARAM: ['PARAMETER_REFERENCE', 'A parameter such as `$1`.'],
	UMINUS: ['UNARY_MINUS', 'No text has this token. It names the precedence of a minus sign before a value.'],
	FORMAT_LA: ['FORMAT_BEFORE_JSON', 'FORMAT when JSON follows it. The token filter makes it.'],
	NOT_LA: ['NOT_BEFORE_PREDICATE', 'NOT when BETWEEN, IN, LIKE, ILIKE or SIMILAR follows it. The token filter makes it.'],
	NULLS_LA: ['NULLS_BEFORE_FIRST_OR_LAST', 'NULLS when FIRST or LAST follows it. The token filter makes it.'],
	WITH_LA: ['WITH_BEFORE_TIME_OR_ORDINALITY', 'WITH when TIME or ORDINALITY follows it. The token filter makes it.'],
	WITHOUT_LA: ['WITHOUT_BEFORE_TIME', 'WITHOUT when TIME follows it. The token filter makes it.'],
};

const helperNames = ['rule', 'sequence', 'choice', 'optional', 'list', 'nothing', 'bindsLike', 'left', 'right', 'nonAssociative', 'keyword', 'token', 'baseGrammar'];

const literalOf = new Map<string, string>(Object.entries(punctuationTokens).map(([literal, name]) => [name, literal]));

function compareText(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

function camelCase(file: string): string {
	return file.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

/** The exported name of each token that has a constant. Punctuation has none, because rules write it as a literal. */
function tokenExportNames(grammar: Grammar, keywords: readonly KeywordDeclaration[]): Map<string, string> {
	const keywordOf = new Map(keywords.map((keyword) => [keyword.token, keyword]));
	const result = new Map<string, string>();
	const owners = new Map<string, string>();
	for (const terminal of grammar.terminals) {
		if (literalOf.has(terminal)) continue;
		const keyword = keywordOf.get(terminal);
		const name = keyword !== undefined ? keyword.name.toUpperCase() : (tokenNames[terminal]?.[0] ?? terminal);
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`The token ${terminal} has no name that can be a TypeScript constant. Add one to tokenNames.`);
		const owner = owners.get(name);
		if (owner !== undefined || grammar.nonterminals.includes(name) || helperNames.includes(name)) {
			throw new Error(`The token ${terminal} gets the constant name ${name}, which ${owner === undefined ? 'a rule or a helper' : `the token ${owner}`} has too. Add another name to tokenNames.`);
		}
		owners.set(name, terminal);
		result.set(terminal, name);
	}
	for (const keyword of keywords) {
		if (!result.has(keyword.token)) throw new Error(`The keyword ${keyword.name} of kwlist.h has the token ${keyword.token}, which gram.y does not declare.`);
	}
	return result;
}

/** A piece of TypeScript that the printer puts on one line or splits over several lines. */
type Code = { readonly call: string; readonly args: readonly Code[]; readonly isFlat?: boolean } | string;

const lineWidth = 120;

function flatText(code: Code): string {
	return typeof code === 'string' ? code : `${code.call}(${code.args.map(flatText).join(', ')})`;
}

/** Prints the code that starts after `prefix` on a line with `indent` tabs. */
function printCode(code: Code, indent: number, prefixLength: number): string {
	const flat = flatText(code);
	if (typeof code === 'string' || code.isFlat === true || indent * 4 + prefixLength + flat.length <= lineWidth) return flat;
	if (code.args.length === 1 && typeof code.args[0] !== 'string') {
		return `${code.call}(${printCode(code.args[0], indent, prefixLength + code.call.length + 1)})`;
	}
	const tabs = '\t'.repeat(indent + 1);
	return `${code.call}(\n${code.args.map((arg) => `${tabs}${printCode(arg, indent + 1, 0)},`).join('\n')}\n${'\t'.repeat(indent)})`;
}

function collectHelpers(code: Code, found: Set<string>): void {
	if (typeof code === 'string') {
		if (code === 'nothing') found.add(code);
		return;
	}
	found.add(code.call);
	for (const arg of code.args) collectHelpers(arg, found);
}

interface Alternative {
	readonly symbols: readonly string[];
	readonly precedenceSymbol: string | undefined;
}

/**
 * Writes the alternatives of a rule with the helpers. The forms are those of the grammar reference:
 * a list, an optional part with an empty last alternative, and a choice. Every form expands to the same alternatives in the same order.
 */
function ruleBody(ruleName: string, alternatives: readonly Alternative[], symbol: (name: string) => string, isTerminal: (name: string) => boolean): Code {
	const sequenceOf = (alternative: Alternative): Code => {
		const items = alternative.symbols.map(symbol);
		const plain: Code = items.length === 0 ? 'nothing' : items.length === 1 ? items[0] : { call: 'sequence', args: items, isFlat: true };
		return alternative.precedenceSymbol === undefined ? plain : { call: 'bindsLike', args: [symbol(alternative.precedenceSymbol), plain] };
	};
	const choiceOf = (list: readonly Alternative[]): Code => (list.length === 1 ? sequenceOf(list[0]) : { call: 'choice', args: list.map(sequenceOf) });
	const isPlain = alternatives.every((alternative) => alternative.precedenceSymbol === undefined);
	if (isPlain && alternatives.length === 2) {
		const [first, second] = alternatives;
		const repeated = second.symbols;
		const item = first.symbols[0];
		if (first.symbols.length === 1 && item !== ruleName && repeated[0] === ruleName && repeated[repeated.length - 1] === item) {
			if (repeated.length === 2) return { call: 'list', args: [symbol(item)] };
			if (repeated.length === 3 && isTerminal(repeated[1])) return { call: 'list', args: [symbol(item), `{ separator: ${symbol(repeated[1])} }`] };
		}
	}
	const last = alternatives[alternatives.length - 1];
	const isOptional = alternatives.length >= 2 && last.symbols.length === 0 && last.precedenceSymbol === undefined && alternatives.slice(0, -1).every((alternative) => alternative.symbols.length > 0);
	if (isOptional) return { call: 'optional', args: [choiceOf(alternatives.slice(0, -1))] };
	return choiceOf(alternatives);
}

/** The block comment of gram.y that ends on the line above the rule, if there is one. */
function commentAbove(lines: readonly string[], ruleLine: number): string | undefined {
	let end = ruleLine - 2;
	if (end < 0 || !lines[end].trimEnd().endsWith('*/')) return undefined;
	let start = end;
	while (start >= 0 && !lines[start].includes('/*')) start--;
	if (start < 0 || !lines[start].trimStart().startsWith('/*')) return undefined;
	return lines.slice(start, end + 1).join('\n');
}

function importList(names: Iterable<string>, from: string): string {
	const sorted = [...new Set(names)].sort(compareText);
	const single = `import { ${sorted.join(', ')} } from '${from}';`;
	if (single.length <= lineWidth) return single;
	const lines: string[] = [];
	let current = '';
	for (const name of sorted) {
		const next = current === '' ? `\t${name},` : `${current} ${name},`;
		if (next.length > lineWidth && current !== '') {
			lines.push(current);
			current = `\t${name},`;
		} else {
			current = next;
		}
	}
	lines.push(current);
	return `import {\n${lines.join('\n')}\n} from '${from}';`;
}

function quote(text: string): string {
	return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function renderRuleFiles(grammar: Grammar, source: string, exportNames: ReadonlyMap<string, string>): Map<string, string> {
	const ruleLines = findRuleLines(source);
	const sourceLines = source.split('\n');
	const alternativesOf = new Map<string, Production[]>();
	for (const production of grammar.productions) {
		const list = alternativesOf.get(production.ruleName) ?? [];
		list.push(production);
		alternativesOf.set(production.ruleName, list);
	}
	const partStarts = new Map(fileParts.map(([file, rule]) => [rule, file]));
	for (const [, rule] of fileParts) {
		if (!alternativesOf.has(rule)) throw new Error(`The rule ${rule} starts a file part in generator/import.ts, but gram.y has no such rule. Choose another first rule.`);
	}
	if (grammar.nonterminals[0] !== fileParts[0][1]) throw new Error(`The first file part must start at the first rule of gram.y, ${grammar.nonterminals[0]}.`);

	const fileOf = new Map<string, string>();
	let currentFile = fileParts[0][0];
	for (const name of grammar.nonterminals) {
		currentFile = partStarts.get(name) ?? currentFile;
		fileOf.set(name, currentFile);
	}
	const isTerminal = (name: string): boolean => !alternativesOf.has(name);
	const files = new Map<string, string>();
	for (const file of new Set(fileParts.map(([name]) => name))) {
		const rules = grammar.nonterminals.filter((name) => fileOf.get(name) === file);
		const usedTokens = new Set<string>();
		const usedRules = new Map<string, Set<string>>();
		const usedHelpers = new Set<string>(['rule']);
		const symbol = (name: string): string => {
			if (isTerminal(name)) {
				const literal = literalOf.get(name);
				if (literal !== undefined) return quote(literal);
				usedTokens.add(exportNames.get(name)!);
				return exportNames.get(name)!;
			}
			const owner = fileOf.get(name)!;
			if (owner !== file) {
				const set = usedRules.get(owner) ?? new Set<string>();
				set.add(name);
				usedRules.set(owner, set);
			}
			return name;
		};
		const body: string[] = [];
		for (const name of rules) {
			const code = ruleBody(name, alternativesOf.get(name)!, symbol, isTerminal);
			collectHelpers(code, usedHelpers);
			const line = ruleLines.get(name)!;
			const comment = commentAbove(sourceLines, line);
			const prefix = `export const ${name} = rule(() => `;
			body.push('', ...(comment === undefined ? [] : [comment]), `// gram.y line ${line}`, `${prefix}${printCode(code, 0, prefix.length)});`);
		}
		const imports = [
			importList(usedHelpers, '../../generator/rules.ts'),
			...[...usedRules].sort((left, right) => compareText(left[0], right[0])).map(([owner, names]) => importList(names, `./${owner}.ts`)),
			...(usedTokens.size === 0 ? [] : [importList(usedTokens, './tokens.ts')]),
		];
		files.set(`${importedDir}/${file}.ts`, [fileHeader, ...imports, ...body, ''].join('\n'));
	}
	return files;
}

function renderTokens(grammar: Grammar, keywords: readonly KeywordDeclaration[], exportNames: ReadonlyMap<string, string>): string {
	const keywordOf = new Map(keywords.map((keyword) => [keyword.token, keyword]));
	const lines = [
		fileHeader,
		"import { keyword, token } from '../../generator/rules.ts';",
		'',
		'// Punctuation and operators have no constants. A rule writes them as literals, for example `\'(\'` or `\'::\'`.',
		'',
	];
	for (const terminal of grammar.terminals) {
		const name = exportNames.get(terminal);
		if (name === undefined) continue;
		const keyword = keywordOf.get(terminal);
		if (keyword !== undefined) {
			const label = keyword.isBareLabel ? 'bare label' : 'as label';
			const tokenName = keyword.token === keyword.name.toUpperCase() ? '' : `, ${quote(keyword.token)}`;
			lines.push(`export const ${name} = keyword(${quote(keyword.name)}, '${keyword.category}', '${label}'${tokenName});`);
		} else {
			const description = tokenNames[terminal]?.[1];
			if (description !== undefined) lines.push(`/** ${description} */`);
			lines.push(`export const ${name} = token(${quote(terminal)});`);
		}
	}
	lines.push('');
	return lines.join('\n');
}

function renderPrecedence(grammar: Grammar, exportNames: ReadonlyMap<string, string>): string {
	const levels = new Map<number, { associativity: string; symbols: string[] }>();
	for (const [symbol, precedence] of grammar.precedences) {
		const level = levels.get(precedence.level) ?? { associativity: precedence.associativity, symbols: [] };
		level.symbols.push(literalOf.has(symbol) ? quote(literalOf.get(symbol)!) : exportNames.get(symbol)!);
		levels.set(precedence.level, level);
	}
	const helpers: Record<string, string> = { left: 'left', right: 'right', nonassoc: 'nonAssociative' };
	for (const level of levels.values()) {
		if (helpers[level.associativity] === undefined) throw new Error(`gram.y declares a %${level.associativity} level, which the rule files cannot express yet.`);
	}
	const used = new Set([...levels.values()].map((level) => helpers[level.associativity]));
	const tokens = [...levels.values()].flatMap((level) => level.symbols.filter((symbol) => !symbol.startsWith("'")));
	return [
		fileHeader,
		importList(used, '../../generator/rules.ts'),
		importList(tokens, './tokens.ts'),
		'',
		'/** The precedence levels, from the weakest to the strongest binding. */',
		'export const precedence = [',
		...[...levels].sort((left, right) => left[0] - right[0]).map(([, level]) => `\t${helpers[level.associativity]}(${level.symbols.join(', ')}),`),
		'];',
		'',
	].join('\n');
}

function renderNumbering(grammar: Grammar, source: string): string {
	const ruleLines = findRuleLines(source);
	const tokenLines: string[] = [];
	let current = '';
	for (const terminal of grammar.terminals) {
		const item = `${quote(terminal)},`;
		if (current.length + item.length + 1 > lineWidth - 4) {
			tokenLines.push(`\t${current}`);
			current = item;
		} else {
			current = current === '' ? item : `${current} ${item}`;
		}
	}
	tokenLines.push(`\t${current}`);
	return [
		fileHeader,
		'',
		'/** The line of each rule in gram.y. The order of the rules gives their numbers in the tables. */',
		'export const ruleLines: Readonly<Record<string, number>> = {',
		...grammar.nonterminals.map((name) => `\t${name}: ${ruleLines.get(name)},`),
		'};',
		'',
		'/** The tokens in the order of gram.y. The order gives their numbers in the tables. */',
		'export const tokenOrder: readonly string[] = [',
		...tokenLines,
		'];',
		'',
	].join('\n');
}

function renderIndex(grammar: Grammar): string {
	const files = [...new Set(fileParts.map(([name]) => name))];
	const startFile = fileParts.find(([, rule]) => rule === grammar.startSymbol)?.[0] ?? fileParts[0][0];
	return [
		fileHeader,
		"import { baseGrammar } from '../../generator/rules.ts';",
		`import { ruleLines, tokenOrder } from './numbering.ts';`,
		`import { precedence } from './precedence.ts';`,
		`import { ${grammar.startSymbol} } from './${startFile}.ts';`,
		...files.map((file) => `import * as ${camelCase(file)} from './${file}.ts';`),
		`import * as tokens from './tokens.ts';`,
		'',
		'/** The Postgres grammar as gram.y defines it. */',
		'export const postgresGrammar = baseGrammar({',
		`\tmodules: [tokens, ${files.map(camelCase).join(', ')}],`,
		`\tstart: ${grammar.startSymbol},`,
		'\tprecedence,',
		`\texpectedConflicts: ${grammar.expectedConflicts ?? 0},`,
		'\truleLines,',
		'\ttokenOrder,',
		'});',
		'',
	].join('\n');
}

export function productionHash(production: Production): string {
	return upstreamHash(`${production.text} ${production.actionText}`);
}

export function helperHash(helper: CFunction): string {
	return upstreamHash(helper.text);
}

function propertyName(name: string): string {
	return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

function renderHashes(grammar: Grammar, helpers: readonly CFunction[], header: string): string {
	const productionHashes = new Map<string, string[]>();
	for (const production of grammar.productions) {
		const hashes = productionHashes.get(production.ruleName) ?? [];
		hashes[production.alternativeIndex] = productionHash(production);
		productionHashes.set(production.ruleName, hashes);
	}
	const lines = [
		header,
		'',
		'/**',
		' * The SHA-256 hash of each production, keyed by rule name and indexed by the alternative.',
		' * A hash is `upstreamHash` of the rule text and the action text, so whitespace and C comments do not count.',
		' */',
		'export const productionHashes: Readonly<Record<string, readonly string[]>> = {',
		...[...productionHashes].map(([ruleName, hashes]) => `\t${propertyName(ruleName)}: [${hashes.map((hash) => `'${hash}'`).join(', ')}],`),
		'};',
		'',
		'/** The `upstreamHash` of each C helper function in the epilogue of the grammar. */',
		'export const helperHashes: Readonly<Record<string, string>> = {',
		...helpers.map((helper) => `\t${propertyName(helper.name)}: '${helperHash(helper)}',`),
		'};',
		'',
	];
	return lines.join('\n');
}

const checkCalls = ['ereport', 'parser_yyerror', 'strcmp', 'pg_strcasecmp'];
const errorCalls = ['ereport', 'parser_yyerror'];

/** The helpers that report an error themselves or call a helper that does. */
export function findCheckingHelpers(helpers: readonly CFunction[]): Map<string, string[]> {
	const callsOf = new Map(helpers.map((helper) => [helper.name, findCalls(helper.text)]));
	const reasons = new Map<string, string[]>();
	for (let isChanged = true; isChanged; ) {
		isChanged = false;
		for (const [name, calls] of callsOf) {
			const triggers = [...calls].filter((call) => errorCalls.includes(call) || (call !== name && reasons.has(call))).sort();
			if (triggers.length > (reasons.get(name)?.length ?? 0)) {
				reasons.set(name, triggers);
				isChanged = true;
			}
		}
	}
	return reasons;
}

function dedent(text: string): string {
	const lines = text.split('\n');
	const indents = lines.slice(1).filter((line) => line.trim() !== '').map((line) => /^[\t ]*/.exec(line)![0]);
	const common = indents.reduce((shortest, indent) => (indent.length < shortest.length ? indent : shortest), indents[0] ?? '');
	return lines.map((line, index) => (index > 0 && line.startsWith(common) ? line.slice(common.length) : line)).join('\n');
}

function renderChecks(grammar: Grammar, helpers: readonly CFunction[], sourceName: string): string {
	const checkingHelpers = findCheckingHelpers(helpers);
	const entries: string[] = [];
	for (const production of grammar.productions) {
		const calls = findCalls(production.actionText);
		const triggers = [...calls].filter((call) => checkCalls.includes(call) || checkingHelpers.has(call)).sort();
		if (triggers.length === 0) continue;
		entries.push(
			[
				`### ${entries.length + 1}. \`${production.ruleName}\`, alternative ${production.alternativeIndex}, line ${production.line}`,
				'',
				`Checks: ${triggers.map((trigger) => `\`${trigger}\``).join(', ')}`,
				'',
				'```',
				production.text,
				'```',
				'',
				'```c',
				dedent(production.actionText),
				'```',
				'',
			].join('\n'),
		);
	}
	const helperRows = helpers
		.filter((helper) => checkingHelpers.has(helper.name))
		.map((helper) => `| \`${helper.name}\` | ${grammar.epilogueLine + helper.line - 1} | ${checkingHelpers.get(helper.name)!.map((call) => `\`${call}\``).join(', ')} |`);
	return [
		'# Grammar checks in the actions of gram.y',
		'',
		`This file is written by \`${command}\` from ${sourceName}. Do not edit it.`,
		'',
		`It lists the ${entries.length} productions whose action calls \`ereport\`, \`parser_yyerror\`, \`strcmp\` or \`pg_strcasecmp\`, ` +
			'or a helper function of the epilogue that reports an error. A helper counts when it calls `ereport` or `parser_yyerror`, ' +
			'or when it calls another helper that counts.',
		'',
		'The alternative index counts from 0 over all alternatives of the rule, in the order of the file.',
		'',
		'## Helper functions that report errors',
		'',
		'| Helper | Line | Calls |',
		'| --- | --- | --- |',
		...helperRows,
		'',
		'## Productions',
		'',
		...entries,
	].join('\n');
}

/** All files that the import writes, keyed by their path relative to the repository, from the text of gram.y and kwlist.h. */
export function importGrammar(gramText: string, kwlistText: string): Map<string, string> {
	const grammar = readGrammar(gramText);
	if (grammar.expectedReduceConflicts !== undefined || !grammar.usesDefaultPrecedence || grammar.fallbacks.size > 0 || grammar.keywords.length > 0) {
		throw new Error('gram.y uses %expect-rr, %no-default-prec, %fallback or %keyword, which the rule files cannot express yet.');
	}
	const keywords = readKeywords(kwlistText);
	const exportNames = tokenExportNames(grammar, keywords);
	const helpers = splitFunctions(grammar.epilogue);
	const duplicate = helpers.find((helper, index) => helpers.findIndex((other) => other.name === helper.name) !== index);
	if (duplicate) throw new Error(`The epilogue defines the function ${duplicate.name} twice.`);
	const sourceName = `${upstreamName}/gram.y`;
	const files = renderRuleFiles(grammar, gramText, exportNames);
	files.set(`${importedDir}/tokens.ts`, renderTokens(grammar, keywords, exportNames));
	files.set(`${importedDir}/precedence.ts`, renderPrecedence(grammar, exportNames));
	files.set(`${importedDir}/numbering.ts`, renderNumbering(grammar, gramText));
	files.set(`${importedDir}/index.ts`, renderIndex(grammar));
	files.set(hashesFile, renderHashes(grammar, helpers, `// This file is written by \`${command}\` from ${sourceName}. Do not edit it.`));
	files.set(checksFile, renderChecks(grammar, helpers, sourceName));
	return new Map([...files].sort((left, right) => compareText(left[0], right[0])));
}

export function readUpstream(): { readonly gramText: string; readonly kwlistText: string } {
	const dir = join(repositoryDir, upstreamName);
	return { gramText: readFileSync(join(dir, 'gram.y'), 'utf8'), kwlistText: readFileSync(join(dir, 'kwlist.h'), 'utf8') };
}

function writeAtomically(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	const temporaryPath = `${path}.tmp-${process.pid}`;
	writeFileSync(temporaryPath, text);
	renameSync(temporaryPath, path);
}

if (import.meta.main) {
	const { gramText, kwlistText } = readUpstream();
	const files = importGrammar(gramText, kwlistText);
	const dir = join(repositoryDir, importedDir);
	mkdirSync(dir, { recursive: true });
	for (const name of readdirSync(dir)) {
		if (!files.has(`${importedDir}/${name}`)) rmSync(join(dir, name), { recursive: true, force: true });
	}
	for (const [path, text] of files) writeAtomically(join(repositoryDir, path), text);
	console.log(`Wrote ${files.size} files: the rules in ${importedDir}/, ${hashesFile} and ${checksFile}.`);
}
