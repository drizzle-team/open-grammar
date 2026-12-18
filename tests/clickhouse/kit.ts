import { join } from 'node:path';
import { highlightTokens } from '../../shared/highlight.ts';
import type { CstElement } from '../../shared/parser/types.ts';
import { parse, tokenize, type ClickhouseOptions } from '../../dialects/clickhouse/src/dialect.ts';
import { format, formatText } from '../../dialects/clickhouse/src/format.ts';
import { highlightRules } from '../../dialects/clickhouse/src/highlight.ts';
import type { DialectKit, KitText } from '../kit/dialect.ts';
import { optionsOf, readJson, type Answer, type Entry } from './conformance/compare.ts';

/** The texts of a corpus file and its answers, each with the parse settings of its file. */
export function corpusTexts(corpusPath: string, answersPath: string): KitText<ClickhouseOptions>[] {
	const answers = readJson<Answer[]>(answersPath);
	return readJson<Entry[]>(corpusPath).map((entry, index) => ({ sql: entry.sql, options: optionsOf(entry.settings), isAccepted: answers[index].accepted }));
}

/**
 * The CST of each statement with the kind and the text of each token, and the keywords in lower case. Two texts with
 * the same tree are the same statements for the parser. The format checks compare it before and after the format.
 */
export function treeOf(sql: string, options: ClickhouseOptions): string {
	const result = parse(sql, options);
	const keywords = new Set(highlightTokens(highlightRules, result).flatMap((token) => (token.class === 'keyword' || token.class === 'boolean' || token.class === 'null' ? [token.start] : [])));
	const parts: string[] = [];
	const pending: (CstElement | ')')[] = result.statements.map((statement) => statement.cst).reverse();
	while (pending.length > 0) {
		const element = pending.pop() as CstElement | ')';
		if (element === ')') {
			parts.push(')');
		} else if (element.type === 'token') {
			const text = sql.slice(element.start, element.end);
			parts.push(`${element.kind}:${keywords.has(element.start) ? text.toLowerCase() : text}`);
		} else {
			parts.push(`${element.kind}(`);
			pending.push(')', ...[...element.children].reverse());
		}
	}
	return parts.join(' ');
}

export const kit = {
	name: 'clickhouse',
	corpus: () => corpusTexts(join(import.meta.dirname, 'conformance', 'corpus.json'), join(import.meta.dirname, 'conformance', 'corpus-oracle.json')),
	parse,
	tokenize,
	format,
	formatText,
} satisfies Partial<DialectKit<ClickhouseOptions>>;
