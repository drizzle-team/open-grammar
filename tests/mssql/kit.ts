import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { type MssqlOptions, parse, tokenize } from '../../dialects/mssql/src/dialect.ts';
import { format, formatText } from '../../dialects/mssql/src/format.ts';
import { highlightRules, keywordWordsOf } from '../../dialects/mssql/src/highlight.ts';
import { highlightTokens } from '../../shared/highlight.ts';
import type { CstElement } from '../../shared/parser/types.ts';
import type { DialectKit, KitText } from '../kit/dialect.ts';
import { type Entry, type OracleEntry, readJson, type ServerEntry, verdictOf } from './conformance/compare.ts';

/**
 * The texts of a corpus file with the verdict of the deciding judge. A text whose answer depends on QUOTED_IDENTIFIER
 * comes twice: with the setting on and with the setting off.
 */
export function corpusTexts(corpusPath: string, oraclePath: string, serverPath?: string): KitText<MssqlOptions>[] {
	const answers = readJson<OracleEntry[]>(oraclePath);
	const servers = serverPath !== undefined && existsSync(serverPath)
		? readJson<(ServerEntry | null)[]>(serverPath)
		: [];
	return readJson<Entry[]>(corpusPath).flatMap((entry, index) => {
		const { answer, quotedIdentifierOff } = answers[index];
		const server = servers[index] ?? undefined;
		const texts: KitText<MssqlOptions>[] = [{
			sql: entry.sql,
			options: {},
			isAccepted: verdictOf(answer, server?.parseonly).isAccepted,
		}];
		if (quotedIdentifierOff !== undefined) {
			texts.push({
				sql: entry.sql,
				options: { quotedIdentifier: false },
				isAccepted: verdictOf(quotedIdentifierOff, server?.parseonlyOff).isAccepted,
			});
		}
		return texts;
	});
}

/**
 * The CST of each statement with the kind and the text of each token, and the keywords in lower case. Two texts with
 * the same tree are the same statements for the parser. The format checks compare it before and after the format.
 */
export function treeOf(sql: string, options: MssqlOptions): string {
	const result = parse(sql, options);
	const keywords = new Set(
		highlightTokens(highlightRules, result).flatMap((
			token,
		) => (token.class === 'keyword' || token.class === 'null' ? [token.start] : [])),
	);
	for (const statement of result.statements) {
		for (const start of keywordWordsOf(sql, statement.cst)) keywords.add(start);
	}
	const parts: string[] = [];
	const pending: (CstElement | ')')[] = result.statements.map((statement) => statement.cst).reverse();
	while (pending.length > 0) {
		const element = pending.pop() as CstElement | ')';
		if (element === ')') {
			parts.push(')');
		} else if (element.type === 'token') {
			const text = sql.slice(element.start, element.end);
			parts.push(`${element.kind}:${keywords.has(element.start) ? text.toLowerCase().replace(/\s+/g, ' ') : text}`);
		} else {
			parts.push(`${element.kind}(`);
			pending.push(')', ...[...element.children].reverse());
		}
	}
	return parts.join(' ');
}

const directory = join(import.meta.dirname, 'conformance');

export const kit = {
	name: 'mssql',
	corpus: () =>
		corpusTexts(
			join(directory, 'corpus.json'),
			join(directory, 'corpus-oracle.json'),
			join(directory, 'server-oracle.json'),
		),
	parse,
	tokenize,
	format,
	formatText,
} satisfies Partial<DialectKit<MssqlOptions>>;
