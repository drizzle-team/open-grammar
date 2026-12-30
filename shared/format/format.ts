import { tokensOf } from '../ast/cst.ts';
import { type HighlightRules, highlightStatement, type HighlightToken, lastToken } from '../highlight.ts';
import type {
	CstElement,
	CstNode,
	CstToken,
	LexResult,
	ParsedStatement,
	ParseResult,
	Trivia,
} from '../parser/types.ts';
import { comment, concat, group, hardLine, indent, join, type Layout, line, print, softLine } from './layout.ts';

export interface FormatOptions {
	/** The width that a line should not exceed. A long name or string can exceed it. The default is 80. */
	readonly lineWidth?: number;
	/** The text of one indentation step. The default is two spaces. */
	readonly indent?: string;
	/** The case of the keywords. Names and function names keep theirs, and so do types where the grammar reads them as names. The default is `preserve`. */
	readonly keywordCase?: 'preserve' | 'upper' | 'lower';
}

/** The rule names and token kinds of a dialect that the formatter reads. Token kinds are compared after `punctuation`. */
export interface FormatRules {
	readonly parse: (source: string) => ParseResult;
	readonly tokenize: (source: string) => LexResult;
	readonly highlight: HighlightRules;
	/** The character of each punctuation or operator token whose kind is a name, for example `LP` for `(`. */
	readonly punctuation: Readonly<Record<string, string>>;
	/** The rules in which `(` belongs to the word before it: calls, type modifiers and argument lists. */
	readonly attachedParenthesisRules: ReadonlySet<string>;
	/** The rules that start with a `(` that belongs to the word before the node. */
	readonly attachedRules: ReadonlySet<string>;
	/** The words after which `(` has a space in all rules. */
	readonly separateWords: ReadonlySet<string>;
	/** The words after which `(` has no space in an expression. */
	readonly quantifiers: ReadonlySet<string>;
	/** For each rule, a token that has no space on either side in it. */
	readonly tightTokens: Readonly<Record<string, string>>;
	/** The tokens that have no space on either side in any rule, such as `::` of Postgres. */
	readonly unspacedTokens: ReadonlySet<string>;
	/** The rules in which a `+` or `-` at the start, or after a word, is a sign. */
	readonly signRules: ReadonlySet<string>;
	readonly expressionRules: ReadonlySet<string>;
	/** The operators at which a long expression can break. */
	readonly breakingOperators: ReadonlySet<string>;
	/** The rules of a statement that has clauses. */
	readonly clauseRules: ReadonlySet<string>;
	/** The rules whose items always stand on lines of their own. */
	readonly columnListRules: ReadonlySet<string>;
	/** The rules of one option per line. */
	readonly optionListRules: ReadonlySet<string>;
	/** The rules that start a new line in any statement. */
	readonly ownLineRules: ReadonlySet<string>;
	/** The rules and the words inside parentheses before which a long list can break. */
	readonly innerClauseRules: ReadonlySet<string>;
	/** A node of these rules alone inside parentheses counts as its children, so that `innerClauseRules` can break it. */
	readonly innerListRules: ReadonlySet<string>;
	/** For the long statements without clauses: the rules and the words before which they can break. */
	readonly breakingParts: Readonly<Record<string, ReadonlySet<string>>>;
	/** The statements that hold a query without parentheses. The query starts a line. */
	readonly queryOwnerRules: ReadonlySet<string>;
	/** The rules between two levels of a list, such as `sclp ::= selcollist COMMA`. */
	readonly listPrefixRules: ReadonlySet<string>;
	/** The list rules whose items have several children, such as `sortlist ::= sortlist COMMA expr sortorder nulls`. */
	readonly itemListRules: ReadonlySet<string>;
	/** A text that is an expression is formatted as the list `listRule` after `prefix`. */
	readonly expression: { readonly prefix: string; readonly listRule: string };
	/** True when `{` and `}` enclose a group as parentheses do, without a space inside, as the struct literals of DuckDB. */
	readonly hasBraceGroups?: boolean;
	/** True for a comment that stays on the line of the token after it, such as the start `/*!80000` of a MySQL version comment. */
	readonly isLeadingComment?: (text: string) => boolean;
	/** The text of a comment without the white space at its end that it does not need. The default removes all of it. */
	readonly commentText?: (text: string) => string;
}

function commentText(rules: FormatRules, text: string): string {
	return rules.commentText?.(text) ?? text.trimEnd();
}

function isEmpty(element: CstElement): boolean {
	return element.start === element.end;
}

export function childrenOf(node: CstNode): CstElement[] {
	return node.children.filter((child) => !isEmpty(child));
}

/** The node below the nodes that hold nothing but one other node, or the first node on the way for which `stop` is true. */
export function innermost(element: CstElement, stop?: (node: CstNode) => boolean): CstElement {
	let current = element;
	while (current.type === 'node' && stop?.(current) !== true) {
		const children = childrenOf(current);
		if (children.length !== 1) break;
		current = children[0];
	}
	return current;
}

export function isOfKind(element: CstElement | undefined, kind: string): element is CstNode {
	return element?.type === 'node' && element.kind === kind;
}

/**
 * The names of the quoted identifiers below the element, without their quotes. A doubled closing quote is one quote, and
 * `[...]` has no escape.
 */
export function quotedNamesOf(source: string, element: CstElement): Set<string> {
	const names = new Set<string>();
	for (const token of tokensOf(element)) {
		if (token.tokenClass !== 'quoted_identifier') continue;
		const text = source.slice(token.start, token.end);
		const close = text[text.length - 1];
		names.add(text[0] === '[' ? text.slice(1, -1) : text.slice(1, -1).replaceAll(close + close, close));
	}
	return names;
}

type OperatorLevel = 'OR' | 'AND' | 'other';

interface Comments {
	/** The comments that stand at the end of the line of a token. */
	readonly after: ReadonlyMap<CstToken, readonly Trivia[]>;
	/** The comments between a token and the token before it, without those at the end of the line of that token. */
	readonly before: ReadonlyMap<CstToken, readonly Trivia[]>;
}

/** Builds the layout of one statement. A dialect adds the layout of its own constructs. */
export abstract class LayoutBuilder {
	readonly rules: FormatRules;
	readonly source: string;
	readonly options: Required<FormatOptions>;
	readonly comments: Comments;
	readonly keywords = new Set<number>();
	readonly tokensByStart = new Map<number, CstToken>();
	readonly tokensByEnd = new Map<number, CstToken>();

	constructor(
		rules: FormatRules,
		source: string,
		options: Required<FormatOptions>,
		comments: Comments,
		statement: ParsedStatement,
		tokens: readonly CstToken[],
	) {
		this.rules = rules;
		this.source = source;
		this.options = options;
		this.comments = comments;
		for (const token of tokens) {
			this.tokensByStart.set(token.start, token);
			this.tokensByEnd.set(token.end, token);
		}
		const classes: HighlightToken[] = [];
		if (options.keywordCase !== 'preserve') highlightStatement(rules.highlight, source, statement, classes);
		for (const token of classes) {
			if (token.class === 'keyword' || token.class === 'boolean' || token.class === 'null') {
				this.keywords.add(token.start);
			}
		}
	}

	/** The clauses of a node of `clauseRules`, each one for a line of its own. */
	abstract statementClauses(node: CstNode, children: readonly CstElement[]): Layout[];

	/** The layout of a node that has one of its own, or undefined. */
	abstract layoutOf(node: CstNode, children: readonly CstElement[]): Layout | undefined;

	kindOf(token: CstToken): string {
		return this.rules.punctuation[token.kind] ?? token.kind;
	}

	isToken(element: CstElement | undefined, kind: string): boolean {
		return element?.type === 'token' && this.kindOf(element) === kind;
	}

	isClauseStatement(node: CstNode): boolean {
		return this.rules.clauseRules.has(node.kind);
	}

	clauseStatement(element: CstElement): CstNode | undefined {
		const inner = innermost(element, (node) => this.isClauseStatement(node));
		return inner.type === 'node' && this.isClauseStatement(inner) ? inner : undefined;
	}

	/**
	 * The children of a node. A list rule nests once per item in its first child, also through a rule of `listPrefixRules`,
	 * so the items of all levels come in one list.
	 */
	partsOf(node: CstNode): CstElement[] {
		const levels: CstElement[][] = [];
		let current = node;
		for (;;) {
			const children = childrenOf(current);
			const first = children[0];
			if (first !== undefined && first.type === 'node' && this.rules.listPrefixRules.has(first.kind)) {
				const prefix = childrenOf(first);
				if (isOfKind(prefix[0], node.kind)) {
					levels.push([...prefix.slice(1), ...children.slice(1)]);
					current = prefix[0];
					continue;
				}
			}
			if (first === undefined || first.type === 'token' || first.kind !== node.kind || children.length === 1) {
				levels.push(children);
				break;
			}
			levels.push(children.slice(1));
			current = first;
		}
		return levels.reverse().flat();
	}

	/** The level of an expression with a left operand, or undefined for any other expression. */
	operatorLevelOf(element: CstElement): OperatorLevel | undefined {
		const { expressionRules } = this.rules;
		if (element.type === 'token' || !expressionRules.has(element.kind)) return undefined;
		const [left, operator] = childrenOf(element);
		if (operator === undefined || left.type === 'token' || !expressionRules.has(left.kind)) return undefined;
		return this.isToken(operator, 'OR') ? 'OR' : this.isToken(operator, 'AND') ? 'AND' : 'other';
	}

	/** The first operand, and the operator with its operand for each further one. */
	operandsOf(node: CstNode, level: OperatorLevel): { first: CstElement; rest: CstElement[][] } {
		const rest: CstElement[][] = [];
		let current: CstElement = node;
		while (this.operatorLevelOf(current) === level) {
			const children = childrenOf(current as CstNode);
			rest.push(children.slice(1));
			current = children[0];
		}
		return { first: current, rest: rest.reverse() };
	}

	textOf(range: { readonly start: number; readonly end: number }): string {
		return this.source.slice(range.start, range.end);
	}

	token(token: CstToken): Layout {
		let text = this.textOf(token);
		if (this.keywords.has(token.start)) {
			text = this.options.keywordCase === 'upper'
				? text.toUpperCase()
				: text.toLowerCase();
		}
		return this.withComments(token, text, token);
	}

	/** The text of a node as the source has it, with the comments before and after it. */
	verbatim(node: CstNode): Layout {
		const first = this.tokensByStart.get(node.start) as CstToken;
		const last = this.tokensByEnd.get(node.end) as CstToken;
		return this.withComments(first, this.source.slice(first.start, last.end), last);
	}

	/** The text from the token `first` to the token `last`, with the comments before `first` and after `last`. */
	withComments(first: CstToken, text: Layout, last: CstToken): Layout {
		const before = this.comments.before.get(first) ?? [];
		const after = this.comments.after.get(last) ?? [];
		if (before.length === 0 && after.length === 0) return text;
		return concat([
			...before.flatMap((trivia, index): Layout[] => {
				const content = commentText(this.rules, this.textOf(trivia));
				const next = before[index + 1] ?? first;
				const isOnLineOfNext = trivia.kind === 'block_comment'
					&& !this.source.slice(trivia.end, next.start).includes('\n');
				return isOnLineOfNext ? [content, ' '] : [comment(content, 'ownLine')];
			}),
			text,
			...this.commentsAfter(last),
		]);
	}

	commentsAfter(token: CstToken): Layout[] {
		return (this.comments.after.get(token) ?? []).map((trivia) =>
			comment(commentText(this.rules, this.textOf(trivia)), 'lineEnd')
		);
	}

	/** The space between two neighbors, or nothing. `parent` is the node that holds both. */
	separator(left: CstElement, right: CstElement, parent: CstNode): string {
		const previousToken = this.tokensByEnd.get(left.end);
		const nextToken = this.tokensByStart.get(right.start);
		if (previousToken === undefined || nextToken === undefined) return ' ';
		const previous = this.kindOf(previousToken);
		const next = this.kindOf(nextToken);
		if (previous === '(' || previous === '[' || previous === '.') return '';
		if (next === ')' || next === ']' || next === ',' || next === ';' || next === '.') return '';
		if (this.rules.hasBraceGroups === true && (previous === '{' || next === '}')) return '';
		if (this.rules.unspacedTokens.has(previous) || this.rules.unspacedTokens.has(next)) return '';
		if (next === '[') return previous === ',' ? ' ' : '';
		const tight = this.rules.tightTokens[parent.kind];
		if (tight !== undefined && (previous === tight || next === tight)) return '';
		if (next === '(') {
			if (this.rules.quantifiers.has(previous) && this.rules.expressionRules.has(parent.kind)) return '';
			return this.isAttached(left, right, parent) && !this.rules.separateWords.has(previous) ? '' : ' ';
		}
		if ((previous === '-' || previous === '+') && left.type === 'token' && this.rules.signRules.has(parent.kind)) {
			const siblings = childrenOf(parent);
			const index = siblings.indexOf(left);
			if (index === 0 || (index > 0 && siblings[index - 1].type === 'token')) {
				return /^[-+*/<>=~!@#%^&|`?]/.test(this.textOf(nextToken)) ? ' ' : '';
			}
		}
		return ' ';
	}

	/** True when the `(` with which `right` starts belongs to `left`. */
	isAttached(_left: CstElement, right: CstElement, parent: CstNode): boolean {
		return right.type === 'node'
			? this.rules.attachedRules.has(this.parenthesisOwner(right))
			: this.rules.attachedParenthesisRules.has(parent.kind);
	}

	/** The rule that holds the `(` with which a node starts. */
	parenthesisOwner(node: CstNode): string {
		let current = node;
		for (;;) {
			const first = childrenOf(current)[0];
			if (first === undefined || first.type === 'token') return current.kind;
			current = first;
		}
	}

	/** The elements with a space where one belongs, a possible line break after each comma, and each pair of brackets as a group. */
	sequence(elements: readonly CstElement[], parent: CstNode, breaksBefore?: (element: CstElement) => boolean): Layout {
		if (this.rules.itemListRules.has(parent.kind) && breaksBefore === undefined) return this.items(elements, parent);
		return this.elements(elements, parent, breaksBefore);
	}

	elements(elements: readonly CstElement[], parent: CstNode, breaksBefore?: (element: CstElement) => boolean): Layout {
		const parts: Layout[] = [];
		for (let index = 0; index < elements.length; index++) {
			const element = elements[index];
			const previous = elements[index - 1];
			if (previous !== undefined) {
				const space = this.separator(previous, element, parent);
				const isLine = space !== ''
					&& (this.isToken(previous, ',') || this.isToken(previous, ';') || breaksBefore?.(element) === true);
				parts.push(isLine ? line : space);
			}
			const [open, close] = this.isToken(element, '[')
				? ['[', ']']
				: this.rules.hasBraceGroups === true && this.isToken(element, '{')
				? ['{', '}']
				: ['(', ')'];
			if (!this.isToken(element, open)) {
				// An item of a list breaks on its own, not together with the list.
				const isItem = this.isToken(previous, ',') || this.isToken(elements[index + 1], ',');
				parts.push(isItem ? group(this.build(element)) : this.build(element));
				continue;
			}
			let depth = 1;
			let end = index + 1;
			for (; end < elements.length; end++) {
				if (this.isToken(elements[end], open)) depth++;
				else if (this.isToken(elements[end], close) && --depth === 0) break;
			}
			parts.push(this.parentheses(element, elements.slice(index + 1, end), elements[end], parent));
			index = end;
		}
		return concat(parts);
	}

	/** The elements of a list whose items have several elements: each item as a group, and a possible line break after each comma. */
	items(elements: readonly CstElement[], parent: CstNode): Layout {
		const parts: Layout[] = [];
		let start = 0;
		for (let index = 0; index <= elements.length; index++) {
			if (index < elements.length && !this.isToken(elements[index], ',')) continue;
			if (index > start) parts.push(group(this.elements(elements.slice(start, index), parent)));
			if (index < elements.length) parts.push(this.build(elements[index]), line);
			start = index + 1;
		}
		return concat(parts);
	}

	parentheses(open: CstElement, inner: readonly CstElement[], close: CstElement, parent: CstNode): Layout {
		if (inner.length === 0) return concat([this.build(open), this.build(close)]);
		const isColumnList = inner.length === 1 && inner[0].type === 'node'
			&& this.rules.columnListRules.has(inner[0].kind);
		const parts = inner.length === 1 && inner[0].type === 'node' && this.rules.innerListRules.has(inner[0].kind)
			? childrenOf(inner[0])
			: inner;
		const owner = parts === inner ? parent : (inner[0] as CstNode);
		const content = parts.length === 1
			? this.content(parts[0])
			: this.sequence(parts, owner, (element) => this.rules.innerClauseRules.has(element.kind));
		return this.enclose(open, content, close, isColumnList ? hardLine : softLine);
	}

	/** The content between the parentheses, indented on lines of its own when the group breaks. */
	enclose(open: CstElement, content: Layout, close: CstElement, lineBreak: Layout): Layout {
		const lines = [this.build(open), indent(lineBreak, content), lineBreak];
		// A comment after the closing parenthesis does not break the group.
		if (close.type === 'token' && !this.comments.before.has(close)) {
			return concat([group(...lines, this.textOf(close)), ...this.commentsAfter(close)]);
		}
		return group(...lines, this.build(close));
	}

	/** The content of parentheses or of a clause: its lines break together with those of the owner. */
	content(element: CstElement): Layout {
		const statement = this.clauseStatement(element);
		if (statement !== undefined) return join(this.clauses(statement), line);
		const inner = innermost(element, (node) => this.rules.expressionRules.has(node.kind));
		return this.logical(inner) ?? this.logical(innermost(element)) ?? this.build(element);
	}

	/** AND or OR with one condition per line. */
	logical(element: CstElement): Layout | undefined {
		const level = this.operatorLevelOf(element);
		if (level !== 'AND' && level !== 'OR') return undefined;
		const { first, rest } = this.operandsOf(element as CstNode, level);
		return concat([
			this.build(first),
			...rest.flatMap((part): Layout[] => [line, this.sequence(part, element as CstNode)]),
		]);
	}

	expression(node: CstNode): Layout {
		const level = this.operatorLevelOf(node);
		if (level === undefined) return this.sequence(childrenOf(node), node);
		if (level !== 'other') return group(indent(this.logical(node) as Layout));
		const { first, rest } = this.operandsOf(node, level);
		const parts: Layout[] = [this.build(first)];
		let previous = first;
		for (const part of rest) {
			const operator = innermost(part[0]);
			const space = this.separator(previous, part[0], node);
			parts.push(
				space !== '' && operator.type === 'token' && this.rules.breakingOperators.has(this.kindOf(operator))
					? line
					: space,
				this.sequence(part, node),
			);
			previous = part[part.length - 1];
		}
		return group(indent(...parts));
	}

	/** A clause: its words, and its content on the same line or indented below. */
	clause(elements: readonly CstElement[], parent: CstNode): Layout {
		const content = elements[elements.length - 1];
		if (elements.length === 1) return this.build(content);
		return group(this.sequence(elements.slice(0, -1), parent), indent(line, this.content(content)));
	}

	/** The clauses of a query or of a write, each one for a line of its own. */
	clauses(element: CstElement): Layout[] {
		const node = this.clauseStatement(element);
		if (node === undefined) return [this.build(element)];
		return this.statementClauses(node, childrenOf(node));
	}

	/** The word VALUES and the rows that follow it, all on one line when they fit, otherwise one row per line. */
	values(word: CstElement, rest: readonly CstElement[], parent: CstNode): Layout {
		const rows: Layout[] = [];
		for (let index = 0; index < rest.length; index++) {
			if (this.isToken(rest[index], ',')) {
				rows[rows.length - 1] = concat([rows[rows.length - 1], this.build(rest[index])]);
				continue;
			}
			rows.push(this.parentheses(rest[index], [rest[index + 1]], rest[index + 2], parent));
			index += 2;
		}
		return rows.length === 1
			? concat([this.build(word), ' ', rows[0]])
			: group(this.build(word), indent(line, join(rows, line)));
	}

	build(element: CstElement): Layout {
		let current = element;
		for (;;) {
			if (current.type === 'token') return this.token(current);
			const children = childrenOf(current);
			if (this.rules.expressionRules.has(current.kind) && children.length > 1) return this.expression(current);
			if (this.isClauseStatement(current) && children.length > 1) return join(this.clauses(current), hardLine);
			const own = this.layoutOf(current, children);
			if (own !== undefined) return own;
			if (this.rules.optionListRules.has(current.kind)) {
				return join(this.partsOf(current).map((child) => this.build(child)), hardLine);
			}
			if (this.rules.columnListRules.has(current.kind) && children.length > 1) {
				return join(this.commaItems(current), hardLine);
			}
			if (children.length !== 1) return this.statement(current);
			current = children[0];
		}
	}

	/** The items of a list, each with the comma after it. */
	commaItems(list: CstNode): Layout[] {
		const items: Layout[] = [];
		for (const child of this.partsOf(list)) {
			if (this.isToken(child, ',')) items[items.length - 1] = concat([items[items.length - 1], this.build(child)]);
			else items.push(group(this.build(child)));
		}
		return items;
	}

	/** Any node without a layout of its own. A query or a rule of `ownLineRules` in it starts on a new line. */
	statement(node: CstNode): Layout {
		const parts = this.partsOf(node);
		const isOnNewLine = (element: CstElement): boolean => {
			if (element.type === 'token') return false;
			if (this.rules.ownLineRules.has(element.kind)) return true;
			return this.rules.queryOwnerRules.has(node.kind) && this.clauseStatement(element) !== undefined;
		};
		const first = parts.findIndex(isOnNewLine);
		const breaking = this.rules.breakingParts[node.kind];
		if (first < 0) {
			if (breaking === undefined) return this.sequence(parts, node);
			const start = parts.findIndex((part) => breaking.has(part.kind));
			if (start < 1) return this.sequence(parts, node);
			const breaks = (element: CstElement): boolean => breaking.has(element.kind);
			return group(
				this.sequence(parts.slice(0, start), node),
				indent(line, this.sequence(parts.slice(start), node, breaks)),
			);
		}
		const lines = parts.slice(first).map((part) => this.build(part));
		return concat([
			...(first > 0 ? [this.sequence(parts.slice(0, first), node), hardLine] : []),
			join(lines, hardLine),
		]);
	}
}

export type LayoutBuilderClass = new(
	rules: FormatRules,
	source: string,
	options: Required<FormatOptions>,
	comments: Comments,
	statement: ParsedStatement,
	tokens: readonly CstToken[],
) => LayoutBuilder;

export interface FormatDialect {
	readonly rules: FormatRules;
	readonly builder: LayoutBuilderClass;
}

function tokensIn(root: CstElement): CstToken[] {
	const tokens: CstToken[] = [];
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') tokens.push(element);
		else for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
	return tokens;
}

/** Gives each comment of the text to the token before it on the same line, or to the token after it. */
function attachComments(
	source: string,
	tokens: readonly CstToken[],
	trailing: readonly Trivia[],
): Comments & { readonly trailing: readonly Trivia[] } {
	const after = new Map<CstToken, Trivia[]>();
	const before = new Map<CstToken, Trivia[]>();
	const hasLineBreak = (trivia: Trivia): boolean =>
		trivia.kind !== 'block_comment' && source.slice(trivia.start, trivia.end).includes('\n');
	const split = (trivia: readonly Trivia[], previous: CstToken | undefined, isEnd: boolean): Trivia[] => {
		const lineEnd = trivia.findIndex(hasLineBreak);
		const end = lineEnd < 0
			? (isEnd ? trivia.length : 0)
			: trivia[lineEnd].kind === 'line_comment'
			? lineEnd + 1
			: lineEnd;
		const isComment = (item: Trivia): boolean => item.kind !== 'whitespace';
		const own = previous === undefined ? [] : trivia.slice(0, end).filter(isComment);
		if (previous !== undefined && own.length > 0) after.set(previous, own);
		return trivia.slice(previous === undefined ? 0 : end).filter(isComment);
	};
	let previous: CstToken | undefined;
	for (const token of tokens) {
		if (token.leading.length > 0) {
			const rest = split(token.leading, previous, false);
			if (rest.length > 0) before.set(token, rest);
		}
		previous = token;
	}
	return { after, before, trailing: split(trailing, previous, true) };
}

/**
 * The tokens and the comments of a text. Two texts with the same signature hold the same SQL.
 * `isCaseFree` gets the index of a token among the tokens that are no trivia, and is true for a token whose case the keyword case changes.
 */
function signatureOf(rules: FormatRules, source: string, isCaseFree: (index: number) => boolean): string {
	const tokens: string[] = [];
	const comments: string[] = [];
	for (const token of rules.tokenize(source).tokens) {
		const text = source.slice(token.start, token.end);
		if (!token.isTrivia) tokens.push(`${token.kind} ${isCaseFree(tokens.length) ? text.toLowerCase() : text}`);
		else if (token.kind !== 'whitespace') comments.push(text.trimEnd());
	}
	return JSON.stringify([tokens, comments.sort()]);
}

/** True when the formatted text holds the same SQL as `original`, which starts at `offset` of the text that the builder read. */
function isSameSql(builder: LayoutBuilder, original: string, offset: number, text: string): boolean {
	const caseFree = new Set<number>();
	let index = 0;
	for (const token of builder.rules.tokenize(original).tokens) {
		if (token.isTrivia) continue;
		if (builder.keywords.has(token.start + offset)) caseFree.add(index);
		index++;
	}
	const isCaseFree = (tokenIndex: number): boolean => caseFree.has(tokenIndex);
	return signatureOf(builder.rules, text, isCaseFree) === signatureOf(builder.rules, original, isCaseFree);
}

/** True when the text between two offsets has an empty line. */
function hasEmptyLine(source: string, start: number, end: number): boolean {
	return /\n[^\S\n]*\n/.test(source.slice(start, end));
}

function formatStatement(
	dialect: FormatDialect,
	result: ParseResult,
	statement: ParsedStatement,
	comments: Comments,
	options: Required<FormatOptions>,
	onKept: (text: string) => void,
): string {
	const { source } = result;
	const tokens = tokensIn(statement.cst).filter((token) => !token.isMissing);
	const all = statement.terminator !== undefined ? [...tokens, statement.terminator] : tokens;
	const last = all[all.length - 1];
	const lineEnd = (comments.after.get(last) ?? []).map((trivia) =>
		` ${commentText(dialect.rules, source.slice(trivia.start, trivia.end))}`
	).join('');
	const original = source.slice(all[0].start, last.end) + lineEnd;
	if (tokens.length === 0 || statement.errors.length > 0 || statement.hasRepair) return original;
	const first = tokens[0];
	// A line comment at the end of the line of the last token goes after the terminator, where the next run finds it. In the
	// statement, it would break the line. A block comment stays, because it can end a MySQL version comment.
	const { terminator } = statement;
	const endComments = terminator === undefined || comments.before.has(terminator)
		? undefined
		: comments.after.get(tokens[tokens.length - 1]);
	const after = terminator === undefined || endComments === undefined
			|| !endComments.every((trivia) => trivia.kind === 'line_comment')
		? comments.after
		: new Map([...comments.after].filter(([token]) => token !== tokens[tokens.length - 1])).set(terminator, [
			...endComments,
			...(comments.after.get(terminator) ?? []),
		]);
	const withoutFirst: Comments = {
		after,
		before: new Map(
			[...all].filter((token) => token !== first).flatMap((
				token,
			) => (comments.before.has(token) ? [[token, comments.before.get(token) as readonly Trivia[]]] : [])),
		),
	};
	try {
		const builder = new dialect.builder(dialect.rules, source, options, withoutFirst, statement, tokens);
		// A statement without clauses, such as `DROP TABLE a, b`, breaks at its commas only when it does not fit.
		const layout = group(builder.build(statement.cst));
		const text = print(
			statement.terminator !== undefined ? concat([layout, builder.token(statement.terminator)]) : layout,
			options.lineWidth,
			options.indent,
		);
		if (isSameSql(builder, original, all[0].start, text)) return text;
		onKept(text);
	} catch (error) {
		// A very deep nesting exceeds the call stack. Such a statement keeps its text.
		if (!(error instanceof RangeError)) throw error;
		onKept('');
	}
	return original;
}

/** The first node of the kind in a walk from the root, before the nodes below it. */
function firstNode(root: CstElement, kind: string): CstElement | null {
	const pending: CstElement[] = [root];
	while (pending.length > 0) {
		const element = pending.pop() as CstElement;
		if (element.type === 'token') continue;
		if (element.kind === kind) return element;
		for (let index = element.children.length - 1; index >= 0; index--) pending.push(element.children[index]);
	}
	return null;
}

/** Formats a text that is an expression, or a list of them, and no statement. Undefined when it is something else. */
function formatExpression(
	dialect: FormatDialect,
	source: string,
	options: Required<FormatOptions>,
): string | undefined {
	const { rules } = dialect;
	const result = rules.parse(rules.expression.prefix + source);
	if (result.errors.length > 0 || result.statements.length !== 1 || result.statements[0].hasRepair) return undefined;
	const [statement] = result.statements;
	const list = firstNode(statement.cst, rules.expression.listRule);
	if (list === null || list.end !== lastToken(statement.cst)?.end) return undefined;
	const tokens = tokensIn(list);
	const comments = attachComments(result.source, tokensIn(statement.cst), result.trailing);
	const builder = new dialect.builder(rules, result.source, options, comments, statement, tokens);
	const layouts = [
		group(builder.content(list)),
		...comments.trailing.map((trivia) => comment(commentText(rules, builder.textOf(trivia)), 'ownLine')),
	];
	const text = print(concat(layouts), options.lineWidth, options.indent);
	return isSameSql(builder, source, rules.expression.prefix.length, text) ? text : undefined;
}

/**
 * Formats an SQL text. It changes only the whitespace, and the case of the keywords when the options say so.
 * Comments stay. A statement with a syntax error keeps its text, and the statements around it are formatted.
 * `onKept` is called for a correct statement that keeps its text, because its layout was not possible. The tests use it.
 */
export function formatText(
	dialect: FormatDialect,
	source: string,
	options: FormatOptions,
	onKept: (text: string) => void,
): string {
	const resolved: Required<FormatOptions> = {
		lineWidth: options.lineWidth ?? 80,
		indent: options.indent ?? '  ',
		keywordCase: options.keywordCase ?? 'preserve',
	};
	const result = dialect.rules.parse(source);
	if (result.errors.length > 0) {
		const expression = formatExpression(dialect, source, resolved);
		if (expression !== undefined) return expression;
	}
	const statements = result.statements.filter((statement) =>
		statement.end > statement.start || statement.terminator !== undefined
	);
	const tokens = statements.flatMap((
		statement,
	) => [
		...tokensIn(statement.cst).filter((token) => !token.isMissing),
		...(statement.terminator !== undefined ? [statement.terminator] : []),
	]);
	const comments = attachComments(source, tokens, result.trailing);

	let output = '';
	let previousEnd = 0;
	/** True when the last part of the output has several lines. */
	let wasLong = false;
	const add = (text: string, start: number, end: number, isStatement: boolean): void => {
		const isLong = isStatement && text.includes('\n');
		if (output !== '') {
			output += hasEmptyLine(source, previousEnd, start) || wasLong
					|| (isLong && !output.endsWith('*/') && !/(^|\n)--[^\n]*$/.test(output))
				? '\n\n'
				: '\n';
		}
		output += text;
		previousEnd = end;
		wasLong = isLong;
	};
	for (const statement of statements) {
		const first = tokensIn(statement.cst).find((token) => !token.isMissing) ?? (statement.terminator as CstToken);
		const before = comments.before.get(first) ?? [];
		const leading = before[before.length - 1];
		const isLeading = leading !== undefined
			&& dialect.rules.isLeadingComment?.(source.slice(leading.start, leading.end)) === true
			&& !source.slice(leading.end, first.start).includes('\n');
		for (const trivia of isLeading ? before.slice(0, -1) : before) {
			add(commentText(dialect.rules, source.slice(trivia.start, trivia.end)), trivia.start, trivia.end, false);
		}
		const last = statement.terminator ?? { end: statement.end };
		const after = statement.terminator !== undefined ? comments.after.get(statement.terminator) : undefined;
		const text = formatStatement(dialect, result, statement, comments, resolved, onKept);
		add(
			isLeading ? `${source.slice(leading.start, leading.end)} ${text}` : text,
			isLeading ? leading.start : first.start,
			after !== undefined ? after[after.length - 1].end : last.end,
			true,
		);
	}
	for (const trivia of comments.trailing) {
		add(commentText(dialect.rules, source.slice(trivia.start, trivia.end)), trivia.start, trivia.end, false);
	}
	return output;
}
