import type { Associativity, Grammar, Production } from './grammar-reader.ts';
import { bareLabelRule, keywordCategoryRules } from './keywords.ts';
import type { Location } from './rules.ts';

/**
 * The readable grammar reference: one Markdown file per dialect, with the rules that the generator compiled.
 * `readReference` reads the notation back, so a test can compare it with the grammar.
 */

export interface ReferenceOptions {
	/** The name of the dialect in the title, for example `postgres`. */
	readonly title: string;
	/** The command that writes the file, for the header. */
	readonly command: string;
	/** The grammar definition as the header shows it, for example `grammar/dialects/postgres.ts`. */
	readonly sourceName: string;
	/** The file name that a rule line refers to, for example `gram.y`. */
	readonly sourceFileName: string;
	/** The line of the definition of each rule in the grammar file. */
	readonly ruleLines: ReadonlyMap<string, number>;
	/** The rules of the grammar file that a change set changes, with the place of the change. */
	readonly changedRules?: ReadonlyMap<string, Location>;
	/** For each keyword token: the keyword in lower case, for example `NULL_P` to `null`. */
	readonly keywordNames: ReadonlyMap<string, string>;
}

/** One alternative as the reference describes it. */
export interface ReferenceAlternative {
	readonly symbols: readonly string[];
	readonly precedenceSymbol: string | undefined;
}

const valueTokens: Readonly<Record<string, string>> = {
	IDENT: '<identifier>',
	UIDENT: '<unicode_identifier>',
	ICONST: '<integer>',
	FCONST: '<decimal>',
	SCONST: '<string>',
	USCONST: '<unicode_string>',
	BCONST: '<bit_string>',
	XCONST: '<hex_string>',
	PARAM: '<parameter>',
	Op: '<operator>',
};

const operatorTokens: Readonly<Record<string, string>> = {
	TYPECAST: "'::'",
	DOT_DOT: "'..'",
	COLON_EQUALS: "':='",
	EQUALS_GREATER: "'=>'",
	LESS_EQUALS: "'<='",
	GREATER_EQUALS: "'>='",
	NOT_EQUALS: "'<>'",
};

/** The text of each terminal in the reference, and the terminal of each text. */
export function terminalDisplay(terminals: readonly string[], keywordNames: ReadonlyMap<string, string>): { text: Map<string, string>; terminal: Map<string, string> } {
	const text = new Map<string, string>();
	const terminal = new Map<string, string>();
	for (const name of ['$end', 'error', '$undefined', ...terminals]) {
		const shown = keywordNames.has(name) ? keywordNames.get(name)!.toUpperCase() : (valueTokens[name] ?? operatorTokens[name] ?? name);
		const clash = terminal.get(shown);
		if (clash !== undefined && clash !== name) throw new Error(`The terminals ${clash} and ${name} have the same text ${shown} in the grammar reference.`);
		text.set(name, shown);
		terminal.set(shown, name);
	}
	return { text, terminal };
}

/** The line of the first definition of each rule, from the rules part of a Bison file. */
export function findRuleLines(source: string): Map<string, number> {
	const lines = source.split('\n');
	const result = new Map<string, number>();
	const first = lines.indexOf('%%');
	for (let index = first + 1; index < lines.length && lines[index] !== '%%'; index++) {
		const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(lines[index]);
		if (match !== null && !result.has(match[1])) result.set(match[1], index + 1);
	}
	return result;
}

type Shape =
	| { readonly kind: 'sequence' }
	| { readonly kind: 'optional'; readonly symbols: readonly string[] }
	| { readonly kind: 'list'; readonly item: string; readonly separator: string | undefined }
	| { readonly kind: 'oneOf' };

const oneOfMinimum = 5;

/** The short form of a rule, when one says exactly the same as its alternatives in their order. */
function shapeOf(ruleName: string, alternatives: readonly Production[], isTerminal: (symbol: string) => boolean): Shape {
	const isPlain = alternatives.every((production) => production.precedenceSymbol === undefined && production.fileName === undefined);
	if (!isPlain) return { kind: 'sequence' };
	if (alternatives.length >= oneOfMinimum && alternatives.every((production) => production.symbols.length === 1 && isTerminal(production.symbols[0]))) return { kind: 'oneOf' };
	if (alternatives.length !== 2) return { kind: 'sequence' };
	const [first, second] = alternatives;
	if (first.symbols.length > 0 && second.symbols.length === 0) return { kind: 'optional', symbols: first.symbols };
	const recursive = second.symbols;
	if (first.symbols.length === 1 && first.symbols[0] !== ruleName && recursive[0] === ruleName && recursive[recursive.length - 1] === first.symbols[0]) {
		if (recursive.length === 2) return { kind: 'list', item: first.symbols[0], separator: undefined };
		if (recursive.length === 3 && isTerminal(recursive[1])) return { kind: 'list', item: first.symbols[0], separator: recursive[1] };
	}
	return { kind: 'sequence' };
}

interface Group {
	readonly id: string;
	readonly title: string;
	readonly description: string;
	readonly rules: string[];
}

const sharedGroups: readonly { readonly id: string; readonly title: string; readonly description: string; readonly anchors: readonly string[] }[] = [
	{
		id: 'group-names',
		title: 'Names and constants',
		description: 'Identifiers, qualified names, labels and constants that many statements use.',
		anchors: ['ColId', 'ColLabel', 'BareColLabel', 'NonReservedWord', 'type_function_name', 'name', 'attr_name', 'qualified_name', 'any_name', 'func_name', 'RoleSpec', 'Iconst', 'Sconst', 'SignedIconst', 'NumericOnly'],
	},
	{ id: 'group-types', title: 'Types', description: 'Type names, as in a cast or a column definition.', anchors: ['Typename', 'SimpleTypename', 'ConstTypename'] },
	{ id: 'group-expressions', title: 'Expressions', description: 'Value expressions: operators, function calls, constants, CASE and the JSON and XML functions.', anchors: ['a_expr', 'b_expr', 'c_expr', 'AexprConst', 'func_expr'] },
	{ id: 'group-queries', title: 'Queries', description: 'The parts of a query that other statements use too, for example a subquery in an expression.', anchors: ['select_with_parens', 'select_no_parens', 'PreparableStmt'] },
];

const keywordDescriptions: Readonly<Record<string, string>> = {
	[keywordCategoryRules.unreserved]: 'Unreserved keywords. They can be the name of anything.',
	[keywordCategoryRules.column_name]: 'Keywords that can be a column name, but not a function name or a type name.',
	[keywordCategoryRules.type_function_name]: 'Keywords that can be a function name or a type name, but not a column name.',
	[keywordCategoryRules.reserved]: 'Reserved keywords. They are a name only when they are quoted, and a column label only after AS.',
	[bareLabelRule]: 'Keywords that can be a column label without AS, as in `SELECT 1 total`.',
};

function groupRules(grammar: Grammar, alternativesOf: ReadonlyMap<string, readonly Production[]>): Group[] {
	const statements = grammar.productions.filter((production) => production.ruleName === 'stmt' && production.symbols.length === 1 && alternativesOf.has(production.symbols[0])).map((production) => production.symbols[0]);
	if (alternativesOf.has('TransactionStmtLegacy') && !statements.includes('TransactionStmtLegacy')) statements.push('TransactionStmtLegacy');
	const keywordRules = [...Object.values(keywordCategoryRules), bareLabelRule].filter((rule) => alternativesOf.has(rule));
	const anchors = sharedGroups.flatMap((group) => group.anchors).filter((rule) => alternativesOf.has(rule));
	const roots = [grammar.startSymbol, ...statements];
	const barriers = new Set([...roots, ...keywordRules, ...anchors]);

	const region = (root: string): string[] => {
		const found = [root];
		const seen = new Set(found);
		for (let index = 0; index < found.length; index++) {
			for (const production of alternativesOf.get(found[index]) ?? []) {
				for (const symbol of production.symbols) {
					if (alternativesOf.has(symbol) && !seen.has(symbol) && !barriers.has(symbol)) {
						seen.add(symbol);
						found.push(symbol);
					}
				}
			}
		}
		return found;
	};

	const regions = new Map(roots.map((root) => [root, region(root)]));
	const ownerCounts = new Map<string, number>();
	for (const rules of regions.values()) for (const rule of rules) ownerCounts.set(rule, (ownerCounts.get(rule) ?? 0) + 1);
	const placed = new Set<string>(keywordRules);
	const take = (rules: readonly string[], isAllowed: (rule: string) => boolean): string[] => {
		const result: string[] = [];
		for (const rule of rules) {
			if (placed.has(rule) || !isAllowed(rule)) continue;
			placed.add(rule);
			result.push(rule);
		}
		return result;
	};
	const isOwnedOnce = (rule: string): boolean => ownerCounts.get(rule) === 1;

	const groups: Group[] = [
		{
			id: 'group-start',
			title: 'Start',
			description: 'The rules that split the input into statements. A parse starts here.',
			rules: take(regions.get(grammar.startSymbol)!, (rule) => isOwnedOnce(rule) || alternativesOf.get(rule)!.some((production) => production.symbols.some((symbol) => statements.includes(symbol)))),
		},
	];
	for (const statement of statements) {
		groups.push({ id: statement, title: statement, description: '', rules: take(regions.get(statement)!, (rule) => rule === statement || isOwnedOnce(rule)) });
	}
	for (const shared of sharedGroups) {
		const rules = shared.anchors.filter((rule) => alternativesOf.has(rule)).flatMap((anchor) => [anchor, ...region(anchor).slice(1)]);
		groups.push({ id: shared.id, title: shared.title, description: shared.description, rules: take(rules, () => true) });
	}
	groups.push({ id: 'group-other', title: 'Other shared rules', description: 'Rules that several statements use and that no group above holds.', rules: take(grammar.nonterminals, () => true) });
	groups.push({
		id: 'group-keywords',
		title: 'Keywords',
		description: 'The keyword categories decide where a keyword can be a name. The rules below list the keywords of each category.',
		rules: keywordRules,
	});
	return groups.filter((group) => group.rules.length > 0);
}

function associativityText(associativity: Associativity): string {
	switch (associativity) {
		case 'left':
			return 'left';
		case 'right':
			return 'right';
		case 'nonassoc':
			return 'none (an error when repeated)';
		case 'precedence':
			return 'only the level';
	}
}

/** Renders the reference of a compiled grammar as Markdown. */
export function renderReference(grammar: Grammar, options: ReferenceOptions): string {
	const alternativesOf = new Map<string, Production[]>();
	for (const production of grammar.productions) {
		const list = alternativesOf.get(production.ruleName) ?? [];
		list.push(production);
		alternativesOf.set(production.ruleName, list);
	}
	const { text: shownTerminal } = terminalDisplay(grammar.terminals, options.keywordNames);
	const isTerminal = (symbol: string): boolean => !alternativesOf.has(symbol);
	const symbolText = (symbol: string): string => (isTerminal(symbol) ? `\`${shownTerminal.get(symbol) ?? symbol}\`` : `[${symbol}](#rule-${symbol})`);
	const sequenceText = (symbols: readonly string[]): string => (symbols.length === 0 ? '*nothing*' : symbols.map(symbolText).join(' '));

	const usedBy = new Map<string, string[]>();
	for (const production of grammar.productions) {
		for (const symbol of production.symbols) {
			if (isTerminal(symbol) || symbol === production.ruleName) continue;
			const users = usedBy.get(symbol) ?? [];
			if (!users.includes(production.ruleName)) users.push(production.ruleName);
			usedBy.set(symbol, users);
		}
	}

	const ruleEntry = (ruleName: string): string[] => {
		const alternatives = alternativesOf.get(ruleName)!;
		const users = usedBy.get(ruleName) ?? [];
		const baseLine = options.ruleLines.get(ruleName);
		const place = baseLine !== undefined ? `${options.sourceFileName} line ${baseLine}` : `${alternatives[0].fileName ?? options.sourceFileName} line ${alternatives[0].line}`;
		const change = options.changedRules?.get(ruleName);
		const changeNote = change === undefined ? '' : ` It differs from Postgres: ${change.file} line ${change.line} changes it.`;
		const lines = [`<a id="rule-${ruleName}"></a>`, `### ${ruleName}`, '', `${place}.${changeNote} Used by: ${users.length === 0 ? 'none' : users.map((user) => `[${user}](#rule-${user})`).join(', ')}.`, ''];
		if (keywordDescriptions[ruleName] !== undefined) lines.push(keywordDescriptions[ruleName], '');
		const shape = shapeOf(ruleName, alternatives, isTerminal);
		switch (shape.kind) {
			case 'optional':
				lines.push(`- \\[${sequenceText(shape.symbols)}\\]`);
				break;
			case 'list':
				lines.push(`- ${symbolText(shape.item)}${shape.separator === undefined ? '' : shape.separator === "','" ? ',' : ` ${symbolText(shape.separator)}`} ...`);
				break;
			case 'oneOf':
				lines.push(`- one of: ${alternatives.map((production) => symbolText(production.symbols[0])).join(' ')}`);
				break;
			case 'sequence':
				for (const production of alternatives) {
					const precedence = production.precedenceSymbol === undefined ? '' : ` (precedence of ${symbolText(production.precedenceSymbol)})`;
					const origin = production.fileName === undefined ? '' : ` (from ${production.fileName} line ${production.line})`;
					lines.push(`- ${sequenceText(production.symbols)}${precedence}${origin}`);
				}
				break;
		}
		lines.push('');
		return lines;
	};

	const groups = groupRules(grammar, alternativesOf);
	const statementGroups = groups.filter((group) => !group.id.startsWith('group-'));
	const otherGroups = groups.filter((group) => group.id.startsWith('group-'));
	const levels = new Map<number, { associativity: Associativity; symbols: string[] }>();
	for (const [symbol, precedence] of grammar.precedences) {
		const level = levels.get(precedence.level) ?? { associativity: precedence.associativity, symbols: [] };
		level.symbols.push(symbol);
		levels.set(precedence.level, level);
	}

	const output = [
		`# Grammar reference: ${options.title}`,
		'',
		`This file is generated by \`${options.command}\` from ${options.sourceName}. Do not edit it.`,
		'',
		`It shows the ${alternativesOf.size} rules and ${grammar.productions.length} alternatives that the parser runs. ` +
			'Each heading is a rule, and the node kind of a CST node is the name of its rule.',
		'',
		'## How to read this file',
		'',
		'- Each bullet under a rule is one alternative: the rule matches the text of any one of its alternatives.',
		'- A link is a rule. A word in `CODE` is a token: a keyword in upper case, an operator or a punctuation mark in quotes such as `\'(\'`, or a kind of value in angle brackets such as `<identifier>`.',
		"- `'<>'` stands for both `<>` and `!=`. `<operator>` is any other operator, for example `||`.",
		'- A token that ends in `_LA` is a keyword that the token filter renamed after a look at the next token, for example `NOT_LA` for `NOT` before `BETWEEN`, `IN`, `LIKE`, `ILIKE` or `SIMILAR`. A token that starts with `MODE_` never comes from SQL text: only a caller that parses a fragment, such as a type name, gives it.',
		'- *nothing* is an alternative without tokens: the rule can match empty text.',
		'- `[x y]` is a rule with two alternatives: `x y`, then *nothing*.',
		'- `x, ...` is a rule with two alternatives: `x`, then the rule itself, a comma and `x`. It matches one or more `x` with commas between them. `x ...` has no separator, and a token before the dots, as in `x OR ...`, is the separator.',
		'- `one of:` lists a rule whose alternatives are single tokens, in their order.',
		'- `(precedence of X)` means that the alternative binds like the token `X` in the precedence table.',
		'- `Used by` names the rules that use the rule. The line is where the rule starts in the grammar file.',
		'- No rule is put inside another one. The short forms above stand for exactly the alternatives that they name.',
		'',
		'## Contents',
		'',
		`- [Precedence](#group-precedence)`,
		...otherGroups.filter((group) => group.id === 'group-start').map((group) => `- [${group.title}](#${group.id})`),
		`- Statements: ${statementGroups.map((group) => `[${group.title}](#rule-${group.id})`).join(', ')}`,
		...otherGroups.filter((group) => group.id !== 'group-start').map((group) => `- [${group.title}](#${group.id})`),
		'',
		'<a id="group-precedence"></a>',
		'## Precedence',
		'',
		'An operator in a later row, with a higher level, binds tighter: `a + b * c` is `a + (b * c)`. Left associativity makes `a - b - c` into `(a - b) - c`, and right associativity makes `a ^ b ^ c` into `a ^ (b ^ c)`.',
		'',
		'| Level | Associativity | Tokens |',
		'| --- | --- | --- |',
		...[...levels].sort((left, right) => left[0] - right[0]).map(([level, entry]) => `| ${level} | ${associativityText(entry.associativity)} | ${entry.symbols.map((symbol) => `\`${shownTerminal.get(symbol) ?? symbol}\``.replace(/\|/g, '\\|')).join(' ')} |`),
		'',
	];
	for (const group of groups) {
		const isStatement = !group.id.startsWith('group-');
		output.push(...(isStatement ? [`## ${group.title}`, ''] : [`<a id="${group.id}"></a>`, `## ${group.title}`, '', group.description, '']));
		for (const rule of group.rules) output.push(...ruleEntry(rule));
	}
	return output.join('\n');
}

/** Reads the alternatives of each rule back from a reference that `renderReference` wrote. */
export function readReference(markdown: string, terminals: readonly string[], keywordNames: ReadonlyMap<string, string>): Map<string, ReferenceAlternative[]> {
	const { terminal: terminalOfText } = terminalDisplay(terminals, keywordNames);
	const rules = new Map<string, ReferenceAlternative[]>();
	const symbolsOf = (text: string): string[] => {
		const symbols: string[] = [];
		const pattern = /\[([^\]]+)\]\(#[^)]+\)|`([^`]+)`|(\S+)/g;
		for (const match of text.matchAll(pattern)) {
			if (match[1] !== undefined) symbols.push(match[1]);
			else if (match[2] !== undefined) symbols.push(terminalOfText.get(match[2]) ?? match[2]);
			else throw new Error(`The reference has the unknown word ${match[3]} in "${text}".`);
		}
		return symbols;
	};
	let current: ReferenceAlternative[] | undefined;
	let ruleName = '';
	for (const line of markdown.split('\n')) {
		if (line.startsWith('## ')) {
			current = undefined;
			continue;
		}
		if (line.startsWith('### ')) {
			current = [];
			ruleName = line.slice(4);
			rules.set(ruleName, current);
			continue;
		}
		if (current === undefined || !line.startsWith('- ')) continue;
		let body = line.slice(2).replace(/ \(from \S+ line \d+\)$/, '');
		let precedenceSymbol: string | undefined;
		const precedence = / \(precedence of `([^`]+)`\)$/.exec(body);
		if (precedence !== null) {
			precedenceSymbol = terminalOfText.get(precedence[1]) ?? precedence[1];
			body = body.slice(0, precedence.index);
		}
		if (body === '*nothing*') {
			current.push({ symbols: [], precedenceSymbol });
		} else if (body.startsWith('one of: ')) {
			for (const symbol of symbolsOf(body.slice(8))) current.push({ symbols: [symbol], precedenceSymbol: undefined });
		} else if (body.startsWith('\\[') && body.endsWith('\\]')) {
			const inner = body.slice(2, -2);
			current.push({ symbols: inner === '*nothing*' ? [] : symbolsOf(inner), precedenceSymbol: undefined }, { symbols: [], precedenceSymbol: undefined });
		} else if (body.endsWith(' ...')) {
			const itemText = body.slice(0, -4);
			const hasComma = itemText.endsWith(',');
			const [item, separator] = symbolsOf(hasComma ? itemText.slice(0, -1) : itemText);
			const separatorSymbol = hasComma ? "','" : separator;
			current.push({ symbols: [item], precedenceSymbol: undefined }, { symbols: separatorSymbol === undefined ? [ruleName, item] : [ruleName, separatorSymbol, item], precedenceSymbol: undefined });
		} else {
			current.push({ symbols: symbolsOf(body), precedenceSymbol });
		}
	}
	return rules;
}
