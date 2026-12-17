import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repositoryDir = join(dirname(fileURLToPath(import.meta.url)), '..');

export function compareText(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

export function quote(text: string): string {
	return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export interface SourceComment {
	readonly text: string;
	/** True when code stands before the comment on its first line. */
	readonly isTrailing: boolean;
	/** True when an empty line stands between the comment and the text before it. */
	readonly hasBlankLineBefore: boolean;
	/** The whitespace before a comment that starts its line. */
	readonly indent: string;
}

/** The comment with the indentation `tabs` for its first line. The other lines keep their place relative to the first one. */
function indentComment(comment: SourceComment, tabs: string): string {
	return comment.text
		.split('\n')
		.map((line, index) => {
			if (index === 0) return `${tabs}${line}`;
			if (line.trim() === '') return '';
			return !comment.isTrailing && line.startsWith(comment.indent) ? `${tabs}${line.slice(comment.indent.length)}` : `${tabs} ${line.trimStart()}`;
		})
		.join('\n');
}

/** Comments on their own lines, with the empty lines of the source between them. */
export function commentLines(comments: readonly SourceComment[], tabs: string, isFirstSpaced = false): string[] {
	return comments.flatMap((comment, index) => [...((index > 0 || isFirstSpaced) && comment.hasBlankLineBefore ? [''] : []), indentComment(comment, tabs)]);
}

export function trailingText(comments: readonly SourceComment[], tabs: string): string {
	return comments.map((comment) => ` ${indentComment(comment, tabs).slice(tabs.length)}`).join('');
}

export interface AlternativeComments {
	readonly leading: SourceComment[];
	readonly trailing: SourceComment[];
}

export interface RuleComments {
	readonly above: SourceComment[];
	/** True when an empty line stands between the comments above the rule and the rule. */
	readonly hasBlankLineBefore: boolean;
	readonly alternatives: AlternativeComments[];
	/** The comments on their own lines after the last alternative. */
	readonly after: SourceComment[];
}

/** A piece of TypeScript that the printer puts on one line or splits over several lines. */
export type Code =
	| {
			readonly call: string;
			readonly args: readonly Code[];
			readonly isFlat?: boolean;
			/** Several arguments per line, up to the line width. */
			readonly isFilled?: boolean;
			/** The comments of each argument. They put each argument on its own line. */
			readonly comments?: readonly AlternativeComments[];
	  }
	| string;

const lineWidth = 120;

function flatText(code: Code): string {
	return typeof code === 'string' ? code : `${code.call}(${code.args.map(flatText).join(', ')})`;
}

function fillLines(items: readonly string[], tabs: string): string[] {
	const lines: string[] = [];
	let current = '';
	for (const item of items) {
		const next = current === '' ? `${item},` : `${current} ${item},`;
		if (tabs.length * 4 + next.length > lineWidth && current !== '') {
			lines.push(`${tabs}${current}`);
			current = `${item},`;
		} else {
			current = next;
		}
	}
	if (current !== '') lines.push(`${tabs}${current}`);
	return lines;
}

/** Prints the code that starts after `prefix` on a line with `indent` tabs. */
export function printCode(code: Code, indent: number, prefixLength: number): string {
	const flat = flatText(code);
	if (typeof code === 'string' || code.isFlat === true) return flat;
	if (code.comments === undefined && indent * 4 + prefixLength + flat.length <= lineWidth) return flat;
	if (code.comments === undefined && code.args.length === 1 && typeof code.args[0] !== 'string') {
		return `${code.call}(${printCode(code.args[0], indent, prefixLength + code.call.length + 1)})`;
	}
	const tabs = '\t'.repeat(indent + 1);
	const lines =
		code.isFilled === true
			? fillLines(code.args.map(flatText), tabs)
			: code.args.flatMap((arg, index) => {
					const comments = code.comments?.[index];
					const line = `${tabs}${printCode(arg, indent + 1, 0)},${trailingText(comments?.trailing ?? [], tabs)}`;
					return [...commentLines(comments?.leading ?? [], tabs), line];
				});
	return `${code.call}(\n${lines.join('\n')}\n${'\t'.repeat(indent)})`;
}

export interface Alternative {
	readonly symbols: readonly string[];
	readonly precedenceSymbol: string | undefined;
}

/**
 * Writes the alternatives of a rule with the helpers. The forms are
 * a list, an optional part with an empty last alternative, and a choice. Every form expands to the same alternatives in the same order.
 * Only a choice has one argument per alternative.
 */
export function ruleBody(
	ruleName: string,
	alternatives: readonly Alternative[],
	symbol: (name: string) => string,
	isTerminal: (name: string) => boolean,
	canUseShortForms = true,
): Code {
	const sequenceOf = (alternative: Alternative): Code => {
		const items = alternative.symbols.map(symbol);
		const plain: Code = items.length === 0 ? 'nothing' : items.length === 1 ? items[0] : { call: 'sequence', args: items, isFlat: true };
		return alternative.precedenceSymbol === undefined ? plain : { call: 'bindsLike', args: [symbol(alternative.precedenceSymbol), plain] };
	};
	const choiceOf = (list: readonly Alternative[]): Code => {
		if (list.length === 1) return sequenceOf(list[0]);
		const args = list.map(sequenceOf);
		return { call: 'choice', args, isFilled: args.every((arg) => typeof arg === 'string' && arg !== 'nothing') };
	};
	const isPlain = alternatives.every((alternative) => alternative.precedenceSymbol === undefined);
	if (canUseShortForms && isPlain && alternatives.length === 2) {
		const [first, second] = alternatives;
		const repeated = second.symbols;
		const item = first.symbols[0];
		if (first.symbols.length === 1 && item !== ruleName && repeated[0] === ruleName && repeated[repeated.length - 1] === item) {
			if (repeated.length === 2) return { call: 'list', args: [symbol(item)] };
			if (repeated.length === 3 && isTerminal(repeated[1])) return { call: 'list', args: [symbol(item), `{ separator: ${symbol(repeated[1])} }`] };
		}
	}
	const last = alternatives[alternatives.length - 1];
	const isOptional = canUseShortForms && alternatives.length >= 2 && last.symbols.length === 0 && last.precedenceSymbol === undefined && alternatives.slice(0, -1).every((alternative) => alternative.symbols.length > 0);
	if (isOptional) return { call: 'optional', args: [choiceOf(alternatives.slice(0, -1))] };
	return choiceOf(alternatives);
}

/** Gives the comments of the alternatives to a choice. Any other form gets them above the rule. */
export function placeComments(code: Code, comments: RuleComments): { code: Code; above: SourceComment[] } {
	const hasComments = comments.alternatives.some((item) => item.leading.length > 0 || item.trailing.length > 0);
	if (!hasComments) return { code, above: [] };
	if (typeof code !== 'string' && code.call === 'choice' && code.args.length === comments.alternatives.length) {
		return { code: { ...code, isFilled: false, comments: comments.alternatives }, above: [] };
	}
	return { code, above: comments.alternatives.flatMap((item) => [...item.leading, ...item.trailing]) };
}

export function writeAtomically(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	const temporaryPath = `${path}.tmp-${process.pid}`;
	writeFileSync(temporaryPath, text);
	renameSync(temporaryPath, path);
}
