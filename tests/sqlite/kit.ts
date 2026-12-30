import { readFileSync } from 'node:fs';
import { statementKindOf } from '../../dialects/sqlite/src/ast/builder.ts';
import { AstNotImplementedError, sqliteAstBuilder } from '../../dialects/sqlite/src/ast/index.ts';
import { schema } from '../../dialects/sqlite/src/ast/schema.ts';
import { parse, tokenize } from '../../dialects/sqlite/src/dialect.ts';
import { createDocument } from '../../dialects/sqlite/src/document.ts';
import { format, formatText } from '../../dialects/sqlite/src/format.ts';
import { tables } from '../../dialects/sqlite/src/generated/tables.ts';
import { dequote } from '../../dialects/sqlite/src/lexer.ts';
import { readProductionTexts } from '../../shared/ast/cst.ts';
import type { Tables } from '../../shared/parser/tables.ts';
import type { CstNode } from '../../shared/parser/types.ts';
import type {
	AstAuditRules,
	DialectKit,
	KeywordsWithoutEffect,
	KitText,
	Normalization,
	SourceToken,
} from '../kit/dialect.ts';
import { isSameAstApartFromCase } from '../kit/format.ts';
import { nodeTableOf } from '../kit/node-schema.ts';

const literalKinds = new Set(['ID', 'STRING', 'INTEGER', 'FLOAT', 'QNUMBER', 'BLOB', 'VARIABLE']);
/** The operator tokens of an expression, which the AST holds as the operator name. */
const operatorKinds = new Set([
	'EQ',
	'NE',
	'LT',
	'GT',
	'LE',
	'GE',
	'BITAND',
	'BITOR',
	'LSHIFT',
	'RSHIFT',
	'PLUS',
	'MINUS',
	'STAR',
	'SLASH',
	'REM',
	'CONCAT',
	'PTR',
	'BITNOT',
]);
/** The rules whose only token is a name, also a keyword through the fallback to ID. */
const nameRules = new Set(['nm', 'as', 'typename', 'expr']);

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function parentKind(token: SourceToken): string {
	return token.ancestors[token.ancestors.length - 1]?.kind ?? '';
}

function isNumber(token: SourceToken): boolean {
	return token.token.kind === 'INTEGER' || token.token.kind === 'FLOAT' || token.token.kind === 'QNUMBER';
}

/** The value of an integer as the AST holds it: a hexadecimal number is a 64-bit integer. */
function integerValue(text: string, isNegative: boolean): string {
	let value = BigInt(text.replaceAll('_', ''));
	if (/^0x/i.test(text) && value >= 2n ** 63n && value < 2n ** 64n) value -= 2n ** 64n;
	return (isNegative ? -value : value).toString();
}

function isAfterMinus(source: string, token: SourceToken): boolean {
	return /-\s*$/.test(source.slice(Math.max(0, token.token.start - 20), token.token.start))
		&& token.ancestors.some((node) => node.children.some((child) => child.type === 'token' && child.kind === 'MINUS'));
}

/** The clauses of a column or of the constraints of a table in the written order, each with a flag for a comma before it. */
function clausesOf(list: CstNode): { readonly clause: CstNode; readonly isAfterComma: boolean }[] {
	const clauses: { clause: CstNode; isAfterComma: boolean }[] = [];
	const pending: CstNode[] = [list];
	for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
		const separator = current.children.find((child) => child.kind === 'tconscomma');
		for (const child of current.children) {
			if (child.type !== 'node') continue;
			if (child.kind === 'ccons' || child.kind === 'tcons') {
				clauses.push({
					clause: child,
					isAfterComma: separator !== undefined && separator.type === 'node' && separator.children.length > 0,
				});
			} else if (child.kind === 'conslist') pending.push(child);
		}
	}
	return clauses.sort((left, right) => left.clause.start - right.clause.start);
}

/**
 * True for the name of a CONSTRAINT clause that names no constraint: no constraint follows it before the next comma,
 * or another CONSTRAINT clause comes first. A COLLATE clause between them is no constraint.
 */
function namesNothing(token: SourceToken): boolean {
	const clause = token.ancestors[token.ancestors.length - 2];
	if (clause === undefined || clause.children[0].kind !== 'CONSTRAINT') return false;
	const list = token.ancestors.find((node) => node.kind === 'carglist' || node.kind === 'conslist');
	if (list === undefined) return false;
	const clauses = clausesOf(list);
	for (let index = clauses.findIndex((item) => item.clause === clause) + 1; index < clauses.length; index++) {
		const next = clauses[index];
		if (next.isAfterComma) return true;
		const keyword = next.clause.children[0].kind;
		if (keyword !== 'COLLATE') return keyword === 'CONSTRAINT';
	}
	return true;
}

const normalizations: readonly Normalization[] = [
	{
		name: 'integer in decimal',
		reason: 'An integer literal is a number, so 0x10 and 1_6 are 16, and a minus before it folds into it.',
		applies: (token) => isNumber(token) && /^(0x[0-9a-f_]+|[0-9_]+)$/i.test(token.text),
		alternatives: (
			token,
			source,
		) => [
			integerValue(token.text, false),
			integerValue(token.text, true),
			...(isAfterMinus(source, token) ? [`-${token.text.replaceAll('_', '')}`] : []),
		],
	},
	{
		name: 'number without underscores',
		reason: 'A numeric literal keeps its digits without the underscores, and a minus before it folds into it.',
		applies: (token) => isNumber(token),
		alternatives: (token) => [token.text.replaceAll('_', ''), `-${token.text.replaceAll('_', '')}`],
	},
	{
		name: 'one name per operator',
		reason: '`==` is `=`, and `!=` is `<>`.',
		applies: (token) => token.token.kind === 'EQ' || token.token.kind === 'NE',
		alternatives: (token) => [token.token.kind === 'EQ' ? '=' : '<>'],
	},
	{
		name: 'star of a call',
		reason: '`count(*)` has hasStar and no arguments.',
		applies: (token) =>
			token.token.kind === 'STAR'
			&& token.ancestors[token.ancestors.length - 1].children.some((child) => child.kind === 'LP'),
		alternatives: () => [],
	},
	{
		name: 'minus folded into a number',
		reason: 'A minus before a number folds into the number.',
		applies: (token) => {
			if (token.token.kind !== 'MINUS') return false;
			const operand = token.ancestors[token.ancestors.length - 1].children[1];
			const term = operand?.type === 'node' && operand.children.length === 1 ? operand.children[0] : undefined;
			return term?.type === 'node' && term.kind === 'term'
				&& ['INTEGER', 'FLOAT', 'QNUMBER'].includes(term.children[0].kind);
		},
		alternatives: () => [],
	},
	{
		name: 'name without quotes',
		reason: 'A name or a string keeps its spelling without its quotes.',
		applies: (token) =>
			token.token.kind !== 'BLOB' && token.token.kind !== 'VARIABLE' && !isNumber(token)
			&& !operatorKinds.has(token.token.kind),
		alternatives: (token) => [dequote(token.text)],
	},
	{
		name: 'blob in lower case',
		reason: "X'1F' holds the digits 1f.",
		applies: (token) => token.token.kind === 'BLOB',
		alternatives: (token) => [token.text.slice(2, -1).toLowerCase()],
	},
	{
		name: 'parameter number',
		reason: 'A parameter `?` and `?5` has its number and no name.',
		applies: (token) => token.token.kind === 'VARIABLE' && token.text.startsWith('?'),
		alternatives: () => [],
	},
	{
		name: 'type words',
		reason: 'The words of a type are one text with one space between them.',
		applies: (token) => parentKind(token) === 'typename',
		alternatives: (token, source) => {
			const typename = token.ancestors[token.ancestors.length - 1];
			return typename.children[0] === token.token
				? [typename.children.map((child) => dequote(source.slice(child.start, child.end))).join(' ')]
				: [];
		},
	},
	{
		name: 'table option',
		reason: 'STRICT and WITHOUT ROWID are the booleans isStrict and hasRowid.',
		applies: (token) => hasAncestor(token, 'table_option'),
		alternatives: () => [],
	},
	{
		name: 'join word',
		reason: 'The words of a join type are joinType and isNatural.',
		applies: (token) => hasAncestor(token, 'joinop'),
		alternatives: () => [],
	},
	{
		name: 'generated column kind',
		reason: 'STORED and VIRTUAL are the storage of the generated column.',
		applies: (token) => parentKind(token) === 'generated',
		alternatives: (token) => [token.text.toLowerCase()],
	},
	{
		name: 'boolean default',
		reason: '`DEFAULT true` and `DEFAULT false` are booleans.',
		applies: (token) => parentKind(token) === 'ccons' && /^(true|false)$/i.test(token.text),
		alternatives: () => [],
	},
	{
		name: 'constraint name without a constraint',
		reason:
			'A CONSTRAINT clause names the constraint after it. Without one, or with a second CONSTRAINT clause first, it names nothing.',
		applies: (token) => parentKind(token) === 'nm' && namesNothing(token),
		alternatives: () => [],
	},
	{
		name: 'second collation',
		reason: 'Of two COLLATE clauses of a column, the last is the collation, as in SQLite.',
		applies: (token) => {
			const [list, clause] = token.ancestors.slice(-2);
			if (list?.kind !== 'carglist' || clause.children[0].kind !== 'COLLATE') return false;
			const clauses = clausesOf(list);
			return clauses.slice(clauses.findIndex((item) => item.clause === clause) + 1).some((item) =>
				item.clause.children[0].kind === 'COLLATE'
			);
		},
		alternatives: () => [],
	},
	{
		name: 'alias inside parentheses',
		reason:
			'SQLite moves the only item of a FROM list in parentheses out of them, with the alias after the parentheses, and drops its own alias.',
		applies: (token) => {
			const [outer, inner, as] = token.ancestors.slice(-3);
			return as?.kind === 'as' && inner?.kind === 'seltablist' && outer?.kind === 'seltablist'
				&& (inner.children[0] as CstNode).children.length === 0;
		},
		alternatives: () => [],
	},
	{
		name: 'virtual table argument',
		reason: 'An argument of CREATE VIRTUAL TABLE is its text, as SQLite passes it to the module.',
		applies: (token) => hasAncestor(token, 'vtabarglist'),
		alternatives: () => [],
	},
	{
		name: 'transaction name',
		reason: 'SQLite parses the name in `BEGIN TRANSACTION name` and ignores it.',
		applies: (token) => hasAncestor(token, 'trans_opt'),
		alternatives: () => [],
	},
	{
		name: 'MATCH in REFERENCES',
		reason: 'SQLite parses `MATCH name` of a foreign key and ignores it.',
		applies: (token) => hasAncestor(token, 'refarg'),
		alternatives: () => [],
	},
];

/** The keyword tokens that add nothing to the AST of SQLite, by the rule that holds them, with the reason. */
const keywordsWithoutEffect: KeywordsWithoutEffect = {
	as: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	ccons: { keywords: ['UNIQUE'], reason: '`UNIQUE UNIQUE` is `UNIQUE`.' },
	distinct: { keywords: ['ALL'], reason: '`SELECT ALL` adds nothing.' },
	sortorder: { keywords: ['ASC'], reason: 'ASC is the default order of ORDER BY.' },
	joinop: { keywords: ['JOIN_KW'], reason: 'INNER and OUTER add nothing: `LEFT OUTER JOIN` is `LEFT JOIN`.' },
	defer_subclause: {
		keywords: ['NOT', 'DEFERRABLE'],
		reason: 'Only `DEFERRABLE INITIALLY DEFERRED` defers the check, so `NOT DEFERRABLE` and `DEFERRABLE` add nothing.',
	},
	expr: { keywords: ['IS'], reason: '`x IS NOT NULL` is `x NOT NULL`.' },
	generated: { keywords: ['VIRTUAL'], reason: 'A generated column without STORED is virtual.' },
	init_deferred_pred_opt: { keywords: ['IMMEDIATE'], reason: '`INITIALLY IMMEDIATE` is the default.' },
	refarg: {
		keywords: ['MATCH', 'ON', 'INSERT'],
		reason: 'SQLite parses `MATCH name` and `ON INSERT action` of a foreign key and ignores them.',
	},
	trigger_time: { keywords: ['BEFORE'], reason: 'A trigger without a timing is BEFORE.' },
	kwcolumn_opt: { keywords: ['COLUMNKW'], reason: 'COLUMN in ALTER TABLE adds nothing.' },
	database_kw_opt: { keywords: ['DATABASE'], reason: 'DATABASE in ATTACH and DETACH adds nothing.' },
	trans_opt: { keywords: ['TRANSACTION'], reason: 'TRANSACTION after BEGIN, COMMIT and ROLLBACK adds nothing.' },
	savepoint_opt: { keywords: ['SAVEPOINT'], reason: 'SAVEPOINT after RELEASE and ROLLBACK TO adds nothing.' },
	transtype: { keywords: ['DEFERRED'], reason: 'A transaction without a mode is DEFERRED.' },
};

/** The statements of the test files of SQLite with the answers of SQLite: true, or the message of the error. */
function corpus(): KitText<Record<never, never>>[] {
	const entries = JSON.parse(readFileSync(new URL('conformance/corpus.json', import.meta.url), 'utf8')) as Record<
		string,
		[number, string, true | string][]
	>;
	return Object.values(entries).flatMap((list) =>
		list.map(([, sql, answer]) => ({ sql, options: {}, isAccepted: answer === true }))
	);
}

/** The audit rules of SQLite for the tables and the builder of SQLite or of a dialect that extends it, with the normalizations that the dialect adds. */
export function sqliteAuditRules(
	grammarTables: Tables,
	builder: { hasBuilder(kind: string): boolean },
	addedNormalizations: readonly Normalization[] = [],
): AstAuditRules {
	const texts = readProductionTexts(grammarTables);
	return {
		statementNode: (statement) => (statementKindOf(texts, statement.cst) === null ? null : statement.cst),
		statementKind: (statement) => statementKindOf(texts, statement.cst) ?? '',
		hasBuilder: (kind) => builder.hasBuilder(kind),
		isValueToken: (token, ancestors) => {
			const parent = ancestors[ancestors.length - 1];
			const isName = parent !== undefined && nameRules.has(parent.kind) && token.kind !== 'AS'
				&& (parent.kind !== 'expr' || parent.children.length === 1);
			const isOperator = parent?.kind === 'expr' && operatorKinds.has(token.kind);
			return literalKinds.has(token.kind) || isName || isOperator;
		},
		operatorKinds,
		normalizations: [...normalizations, ...addedNormalizations],
		keywordsWithoutEffect,
		// A keyword that is a name belongs to the rule that holds the name.
		keywordRule: (ancestors) => {
			const parent = ancestors[ancestors.length - 1];
			return parent.kind === 'nm' && ancestors.length > 1 ? ancestors[ancestors.length - 2].kind : parent.kind;
		},
		isStartProduction: (production) =>
			grammarTables.symbolNames[grammarTables.r1[production]] === 'cmd' && builder.hasBuilder(texts[production]),
	};
}

export const kit: DialectKit = {
	name: 'sqlite',
	corpus,
	parse: (sql) => parse(sql),
	tokenize: (sql) => tokenize(sql),
	createDocument: (sql) => createDocument(sql),
	buildAst: (sql, statement) => sqliteAstBuilder.build(sql, statement),
	isNotImplemented: (error) => error instanceof AstNotImplementedError,
	format,
	formatText,
	tables,
	nodeTable: nodeTableOf(schema),
	audit: sqliteAuditRules(tables, sqliteAstBuilder),
	sharedNodeDifferences: {
		'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)':
			'SQLite reads a comma in FROM as a join.',
		'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)':
			'Postgres folds a minus before a number into the number, as Postgres does, so `- -1` is the number 1.',
	},
};

/**
 * SQLite reads TRUE and FALSE as names that fall back to the values when no column has the name, and the value of a PRAGMA
 * without regard to case. The keyword case writes them as keywords, which changes only their case.
 */
export const isSameSqliteAst = isSameAstApartFromCase((kind, key, value) =>
	(kind === 'columnReference' && key === 'name' && /^(true|false)$/i.test(value))
	|| (kind === 'pragma' && key === 'value')
);
