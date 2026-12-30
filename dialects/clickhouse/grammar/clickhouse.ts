import { baseGrammar, fallback, type Token } from '../../../generator/rules.ts';
import * as administration from './administration.ts';
import * as definitions from './definitions.ts';
import * as expressions from './expressions.ts';
import * as keywords from './keywords.ts';
import * as names from './names.ts';
import * as queries from './queries.ts';
import * as security from './security.ts';
import * as sessions from './sessions.ts';
import * as statements from './statements.ts';
import * as tables from './tables.ts';
import * as tokens from './tokens.ts';
import * as types from './types.ts';
import * as writes from './writes.ts';

const keywordTokens = Object.values(keywords) as Token[];
/** The tokens of the calls with keywords in their arguments are names where the parser cannot shift them, as in `CREATE TABLE cast`. */
const functionTokens = [
	tokens.CAST_FUNCTION,
	tokens.EXTRACT_FUNCTION,
	tokens.SUBSTRING_FUNCTION,
	tokens.OVERLAY_FUNCTION,
	tokens.TRIM_FUNCTION,
	tokens.POSITION_FUNCTION,
	tokens.DATE_FUNCTION,
];

/**
 * The ClickHouse grammar. The rules are our own, written from the parsers of src/Parsers in the ClickHouse repository
 * (dialects/clickhouse/README.md). The places of the declarations give the numbers of the tokens and the rules: the
 * modules in the order of this list, then the lines.
 */
export const clickhouseGrammar = baseGrammar({
	modules: [
		administration,
		definitions,
		expressions,
		keywords,
		names,
		queries,
		security,
		sessions,
		statements,
		tables,
		tokens,
		types,
		writes,
	],
	start: statements.statement_or_empty,
	precedence: [...queries.queryPrecedence, ...expressions.expressionPrecedence],
	expectedConflicts: 0,
	// A keyword of a change set gets its fallback from its category.
	keywordCategories: {
		name: { 'bare label': [tokens.IDENT], 'as label': [] },
		restricted: { 'bare label': [], 'as label': [tokens.KEYWORD_NAME] },
	},
	fallbacks: new Map([
		...fallback(tokens.IDENT, ...keywordTokens.filter((token) => token.keyword!.isBareLabel), ...functionTokens),
		...fallback(
			tokens.KEYWORD_NAME,
			...keywordTokens.filter((token) => !token.keyword!.isBareLabel),
			tokens.SETTINGS_BRACKET,
		),
	]),
});
