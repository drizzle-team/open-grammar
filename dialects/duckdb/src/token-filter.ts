import type { FilterResult, GrammarToken, RecoveryCosts } from '../../../shared/parser/dialect.ts';
import type { LexToken, TokenClass } from '../../../shared/parser/types.ts';
import type { Keyword } from './generated/keywords.ts';

/**
 * SHA-256 hashes of the upstream files that this filter ports, after `normalizeSource` in generator/upstream-hash.ts. The
 * paths are relative to `dialects/duckdb/upstream/`. The .gram files have the syntax whose tokens the filter decides by the
 * next tokens or by their text.
 */
export const upstreamFiles = {
	'legacy-parser-bcdf276132fe/third_party/libpg_query/src_backend_parser_parser.cpp':
		'b2f5f5b23a857c466994f4986a8b4327ea3ecd4345da01dcf797bfd250b26bb0',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/copy.gram':
		'9ae2f3ad6a761e635b1b1fcb26d61a12b850a2829cfdf2e9f55c1592428d3b67',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/explain.gram':
		'e71b35b0bac8ea33edaaf71cbb6c62cad808d8f9be48b40a0122ce32270695d7',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/expression.gram':
		'3609a7c90914c5463482b6fae49ba32cbf166f01a8693bdd882729b4660ead18',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/load.gram':
		'ba77e213af06e4b4f1861e5acc85456500104048c369d327575aa1696a9d2b28',
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/select.gram':
		'8dcdf332489cea8c400a782fb642a7fbf4cd5c4adc327fb6de6eb542e9aab366',
} as const;

const syntaxErrorCode = '42601';

/**
 * The kind that a token gets when the next token has the kind `nextKind`, as base_yylex decides it, and for the words of a
 * NEAREST join, which can also be an alias: NEAREST before a number or before BY DISTANCE or BY SIMILARITY. `nextKind` is undefined at the end of the statement. NOT before GLOB and before
 * a match operator is NOT_LA, as in the PEG grammar, although base_yylex does not list them.
 */
function lookaheadKind(kind: string, nextKind: string | undefined, afterNextKind: string | undefined): string {
	switch (kind) {
		case 'NOT':
			return nextKind === 'BETWEEN' || nextKind === 'IN_P' || nextKind === 'LIKE' || nextKind === 'ILIKE'
					|| nextKind === 'SIMILAR' || nextKind === 'GLOB' || nextKind === 'MATCH_OPERATOR'
				? 'NOT_LA'
				: kind;
		case 'NULLS_P':
			return nextKind === 'FIRST_P' || nextKind === 'LAST_P' ? 'NULLS_LA' : kind;
		case 'WITH':
			return nextKind === 'TIME' || nextKind === 'ORDINALITY' ? 'WITH_LA' : kind;
		case 'NEAREST':
			return nextKind === 'ICONST' || nextKind === 'FCONST'
					|| (nextKind === 'BY' && (afterNextKind === 'DISTANCE' || afterNextKind === 'SIMILARITY'))
				? 'NEAREST_LA'
				: kind;
		case 'APPROX':
		case 'EXACT':
			return nextKind === 'NEAREST' ? `${kind}_LA` : kind;
		default:
			return kind;
	}
}

/**
 * The kind of an operator of Op that the PEG parser of DuckDB 2.0 binds on its own level (expression.gram): `==`, the
 * bitwise operators, the match operators and the postfix `!` have their own tokens.
 */
function operatorKind(text: string): string {
	if (text === '==') return 'DOUBLE_EQUALS';
	if (text === '!') return 'FACTORIAL';
	if (text === '&' || text === '|' || text === '<<' || text === '>>') return 'BITWISE_OPERATOR';
	if (/^!?~(~|~\*|~~|\*)?$/.test(text)) return 'MATCH_OPERATOR';
	return 'Op';
}

/**
 * True for the word REPOSITORY of `CREATE EXTENSION REPOSITORY name` and `DROP EXTENSION REPOSITORY name`, which is no
 * keyword. Without a name after it, `DROP EXTENSION repository` drops the extension of that name.
 */
function isRepositoryWord(
	source: string,
	previous: LexToken | undefined,
	token: LexToken,
	next: LexToken | undefined,
): boolean {
	if (
		token.kind !== 'IDENT' || previous?.kind !== 'EXTENSION'
		|| source.slice(token.start, token.end).toLowerCase() !== 'repository'
	) return false;
	return next !== undefined && next.kind !== ',' && next.kind !== ';' && next.kind !== 'CASCADE'
		&& next.kind !== 'RESTRICT';
}

/** The tokens after EXCEPT of a set operation: ALL or DISTINCT, or the start of its operand. */
const queryStarts = new Set([
	'ALL',
	'DISTINCT',
	'SELECT',
	'VALUES',
	'WITH',
	'TABLE',
	'FROM',
	'PIVOT',
	'PIVOT_WIDER',
	'PIVOT_LONGER',
	'UNPIVOT',
	'DESCRIBE',
	'SHOW',
	'SUMMARIZE',
	'(',
]);

/** True for the parenthesis after EXPLAIN ANALYZE that opens options and no query. */
function isExplainOptions(tokens: readonly LexToken[], index: number): boolean {
	const analyze = tokens[index - 1]?.kind;
	return tokens[index].kind === '(' && (analyze === 'ANALYZE' || analyze === 'ANALYSE')
		&& tokens[index - 2]?.kind === 'EXPLAIN' && !queryStarts.has(tokens[index + 1]?.kind ?? '(');
}

/** True for EXCEPT after `*` that names the columns to leave out, as in `SELECT * EXCEPT (a, b)`. */
function isStarExcept(tokens: readonly LexToken[], index: number): boolean {
	const next = tokens[index + 1];
	if (tokens[index].kind !== 'EXCEPT' || tokens[index - 1]?.kind !== '*' || next === undefined || next.kind === ';') {
		return false;
	}
	if (next.kind !== '(') return !queryStarts.has(next.kind);
	const afterParenthesis = tokens[index + 2];
	return afterParenthesis !== undefined && !queryStarts.has(afterParenthesis.kind);
}

/**
 * The kinds that the option lists of a COPY statement give their tokens, by the index of the token. An option list is a
 * parenthesis at the level of COPY that does not follow COPY, which opens a query. In it, BY after PARTITION, PARTITIONED or
 * ORDER at the start of an option is COPY_OPTION_BY, and a parenthesis after an option name with ASC, DESC or NULLS at its
 * own top level is SORTED_LIST.
 */
function copyOptionKinds(tokens: readonly LexToken[]): Map<number, string> {
	const kinds = new Map<number, string>();
	// COPY starts the statement, follows EXPLAIN and its options, or opens a CTE body. Elsewhere it is a name.
	const copyIndex = tokens.findIndex((token, index) =>
		token.kind === 'COPY'
		&& (index === 0 || ['(', ')', 'EXPLAIN', 'ANALYZE', 'ANALYSE', 'VERBOSE'].includes(tokens[index - 1].kind))
		&& (index === 0 || tokens[0].kind === 'EXPLAIN' || tokens[index - 1].kind === '(')
	);
	if (copyIndex < 0) return kinds;
	const closing = new Map<number, number>();
	const open: number[] = [];
	for (let index = 0; index < tokens.length; index++) {
		if (tokens[index].kind === '(') open.push(index);
		else if (tokens[index].kind === ')' && open.length > 0) closing.set(open.pop()!, index);
	}
	let depth = 0;
	let copyDepth = 0;
	let isInOptions = false;
	for (let index = 0; index < tokens.length; index++) {
		const kind = tokens[index].kind;
		if (index === copyIndex) copyDepth = depth;
		if (kind === '(') {
			if (depth === copyDepth) isInOptions = index > copyIndex && tokens[index - 1].kind !== 'COPY';
			else if (
				depth === copyDepth + 1 && isInOptions && !['(', ','].includes(tokens[index - 1].kind)
				&& hasOrderAtTop(tokens, index, closing.get(index) ?? tokens.length)
			) kinds.set(index, 'SORTED_LIST');
			depth++;
		} else if (kind === ')') depth = Math.max(0, depth - 1);
		else if (
			kind === 'BY' && depth === copyDepth + 1 && isInOptions
			&& ['PARTITION', 'PARTITIONED', 'ORDER'].includes(tokens[index - 1].kind)
			&& ['(', ','].includes(tokens[index - 2]?.kind ?? '')
		) kinds.set(index, 'COPY_OPTION_BY');
	}
	return kinds;
}

/** True when the tokens between a parenthesis and its closing one have ASC, DESC or NULLS outside inner parentheses. */
function hasOrderAtTop(tokens: readonly LexToken[], start: number, end: number): boolean {
	let depth = 0;
	for (let index = start + 1; index < end; index++) {
		const kind = tokens[index].kind;
		if (kind === '(') depth++;
		else if (kind === ')') depth--;
		else if (depth === 0 && (kind === 'ASC_P' || kind === 'DESC_P' || kind === 'NULLS_P')) return true;
	}
	return false;
}

/**
 * The tokens of a statement as the grammar sees them. For NOT, NULLS and WITH, base_yylex reads the next token before it
 * returns, so a lexical error in that token comes before the parser sees the first one.
 */
export function filterTokens(source: string, tokens: readonly LexToken[]): FilterResult {
	const output: GrammarToken[] = [];
	const copyKinds = copyOptionKinds(tokens);
	for (let index = 0; index < tokens.length; index++) {
		const token = tokens[index];
		const next = tokens[index + 1];
		const nextKind = next?.kind === 'Op' ? operatorKind(source.slice(next.start, next.end)) : next?.kind;
		const kind = copyKinds.get(index)
			?? (token.kind === 'Op'
				? operatorKind(source.slice(token.start, token.end))
				: isRepositoryWord(source, tokens[index - 1], token, next)
				? 'REPOSITORY'
				: isStarExcept(tokens, index)
				? 'EXCEPT_LA'
				: isExplainOptions(tokens, index)
				? 'EXPLAIN_OPTIONS'
				: lookaheadKind(token.kind, nextKind, tokens[index + 2]?.kind));
		const readsNext = next !== undefined && (token.kind === 'NOT' || token.kind === 'NULLS_P' || token.kind === 'WITH');
		output.push(
			readsNext
				? { kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1, readEnd: next.end }
				: { kind, start: token.start, end: token.end, tokenIndex: index, tokenCount: 1 },
		);
	}
	return { tokens: output };
}

/** The syntax error of the parsers of DuckDB for a token without an action, or for the end of the input. */
export function describeSyntaxError(
	source: string,
	token: GrammarToken | null,
): { readonly message: string; readonly code: string } {
	if (token === null) return { message: 'syntax error at end of input', code: syntaxErrorCode };
	return { message: `syntax error at or near "${source.slice(token.start, token.end)}"`, code: syntaxErrorCode };
}

/** Terminals that the recovery never inserts: the precedence names and the tokens that only the filter makes. No rule uses DOT_DOT. */
const unproducedTerminals = new Set([
	'APPROX_LA',
	'COPY_OPTION_BY',
	'EXACT_LA',
	'EXCEPT_LA',
	'EXPLAIN_OPTIONS',
	'SORTED_LIST',
	'NEAREST_LA',
	'REPOSITORY',
	'UMINUS',
	'POSTFIXOP',
	'DISTINCT_FROM',
	'PREFIX_OPERATOR',
	'NOT_LA',
	'NULLS_LA',
	'WITH_LA',
	'DOT_DOT',
]);
const operatorTerminals = new Set([
	'Op',
	'DOUBLE_EQUALS',
	'BITWISE_OPERATOR',
	'MATCH_OPERATOR',
	'FACTORIAL',
	'TYPECAST',
	'COLON_EQUALS',
	'EQUALS_GREATER',
	'LESS_EQUALS',
	'GREATER_EQUALS',
	'NOT_EQUALS',
	'INTEGER_DIVISION',
	'POWER_OF',
	'SINGLE_ARROW',
	'DOUBLE_ARROW',
	'<',
	'>',
	'=',
	'+',
	'-',
	'*',
	'/',
	'%',
	'^',
]);
const constantClasses: Readonly<Record<string, TokenClass>> = {
	ICONST: 'number',
	FCONST: 'number',
	SCONST: 'string',
	BCONST: 'string',
	XCONST: 'string',
	PARAM: 'parameter',
};

/** An identifier and a closing bracket are the cheapest insertions, and a keyword is the most expensive one. */
export function createRecoveryCosts(keywordList: readonly Keyword[]): RecoveryCosts {
	const keywordTokens = new Set(keywordList.map((keyword) => keyword.token));
	return {
		insertion(kind) {
			if (unproducedTerminals.has(kind)) return Infinity;
			if (kind === 'IDENT' || kind === ')' || kind === ']') return 1;
			if (keywordTokens.has(kind)) return 3;
			return 2;
		},
		deletion() {
			return 2;
		},
		tokenClass(kind) {
			if (kind === 'IDENT') return 'identifier';
			if (keywordTokens.has(kind)) return 'keyword';
			if (operatorTerminals.has(kind)) return 'operator';
			return constantClasses[kind] ?? 'punctuation';
		},
	};
}
