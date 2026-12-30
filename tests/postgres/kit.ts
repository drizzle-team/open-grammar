import { readFileSync } from 'node:fs';
import { valueOf } from '../../dialects/postgres/src/ast/cst.ts';
import { AstNotImplementedError, buildAst, hasStatementBuilder } from '../../dialects/postgres/src/ast/index.ts';
import { schema } from '../../dialects/postgres/src/ast/schema.ts';
import { parse, tokenize } from '../../dialects/postgres/src/dialect.ts';
import { createDocument } from '../../dialects/postgres/src/document.ts';
import { format, formatText } from '../../dialects/postgres/src/format.ts';
import { tables } from '../../dialects/postgres/src/generated/tables.ts';
import { rightSideOfRule } from '../../shared/parser/tables.ts';
import type { CstNode, ParsedStatement } from '../../shared/parser/types.ts';
import type { DialectKit, KeywordsWithoutEffect, KitText, Normalization, SourceToken } from '../kit/dialect.ts';
import { nodeTableOf } from '../kit/node-schema.ts';

const valueTokenKinds = new Set([
	'IDENT',
	'UIDENT',
	'SCONST',
	'USCONST',
	'BCONST',
	'XCONST',
	'ICONST',
	'FCONST',
	'PARAM',
	'Op',
]);

/** The statement node of a parsed statement: the child of `stmt`, or `TransactionStmtLegacy`. Null for an empty statement. */
function statementNode(statement: ParsedStatement): CstNode | null {
	const statementList = statement.cst.children[0] as CstNode;
	const topLevel = statementList.children[0] as CstNode;
	const first = topLevel.children[0] as CstNode;
	if (first.kind !== 'stmt') return first;
	return first.children.length === 0 ? null : (first.children[0] as CstNode);
}

/** True for a production of `stmt` or `toplevel_stmt` that is one statement kind. */
function isStatementProduction(production: number): boolean {
	const left = tables.symbolNames[tables.r1[production]];
	if (left !== 'stmt' && left !== 'toplevel_stmt') return false;
	const right = rightSideOfRule(tables, production);
	return right.length === 1 && tables.symbolNames[right[0]] !== 'stmt';
}

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function hexadecimalToBinary(digits: string): string {
	let bits = '';
	for (const digit of digits) bits += parseInt(digit, 16).toString(2).padStart(4, '0');
	return bits;
}

/** The number of an ICONST as a decimal string: 0x10 and 1_6 are 16. */
function decimalOf(text: string): string {
	return BigInt(text.replaceAll('_', '')).toString();
}

const normalizations: readonly Normalization[] = [
	{
		name: 'integer in decimal',
		reason: 'An integer literal is a number, so 0x10, 0o20, 0b10000 and 1_6 are all 16.',
		applies: (token) => token.token.kind === 'ICONST',
		alternatives: (token) => [decimalOf(token.value)],
	},
	{
		name: 'number without underscores',
		reason: 'A numeric literal keeps its digits, but Postgres drops the underscores between them.',
		applies: (token) => token.token.kind === 'FCONST' && token.value.includes('_'),
		alternatives: (token) => [token.value.replaceAll('_', '')],
	},
	{
		name: 'minus folded into a number',
		reason:
			'A minus before a numeric literal folds into the literal, as in Postgres, also with parentheses between them: - (1).',
		applies: (token) => (token.token.kind === 'ICONST' || token.token.kind === 'FCONST') && token.previousKind === '-',
		alternatives: (token) => {
			const digits = token.value.replaceAll('_', '');
			return token.token.kind === 'ICONST' ? [`-${decimalOf(token.value)}`, `-${digits}`] : [`-${digits}`];
		},
	},
	{
		name: 'hexadecimal string as bits',
		reason: "X'1F' is the bit string B'00011111', as in Postgres.",
		applies: (token) => token.token.kind === 'XCONST',
		alternatives: (token) => [hexadecimalToBinary(token.value)],
	},
	{
		name: 'role option word as a field',
		reason:
			'The grammar reads role options such as CREATEDB and NOLOGIN from an identifier. The AST has a boolean field for each.',
		applies: (token) => token.token.kind === 'IDENT' && hasAncestor(token, 'AlterOptRoleElem'),
		alternatives: () => [],
	},
	{
		name: 'hash partition bound field',
		reason:
			'MODULUS and REMAINDER are identifiers that the grammar checks. They are the field names of hashPartitionBound.',
		applies: (token) =>
			hasAncestor(token, 'hash_partbound_elem') && (token.value === 'modulus' || token.value === 'remainder'),
		alternatives: () => [],
	},
	{
		name: 'second name of NOT NULL',
		reason: 'Several NOT NULL of a column or a domain are one, which has the first name.',
		applies: (token, source) => {
			const list = token.ancestors.find((node) => node.kind === 'ColQualList');
			return list !== undefined && token.ancestors.some((node) => node.kind === 'ColConstraint')
				&& /not null.*not null/i.test(source.slice(list.start, token.token.end + 9));
		},
		alternatives: () => [],
	},
	{
		name: 'policy type as a boolean',
		reason: 'PERMISSIVE and RESTRICTIVE are identifiers that the grammar checks. They are the boolean isPermissive.',
		applies: (token) =>
			hasAncestor(token, 'RowSecurityDefaultPermissive')
			&& (token.value === 'permissive' || token.value === 'restrictive'),
		alternatives: () => [],
	},
];

const keywordsWithoutEffect: KeywordsWithoutEffect = {
	AlterDatabaseStmt: {
		keywords: ['SET', 'WITH'],
		reason: '`ALTER DATABASE d SET TABLESPACE t` is the option tablespace, and WITH adds nothing.',
	},
	AlterOptRoleElem: { keywords: ['ENCRYPTED'], reason: '`ENCRYPTED PASSWORD` is `PASSWORD`.' },
	ConstraintAttr: {
		keywords: ['DEFERRABLE', 'ENFORCED'],
		reason: '`INITIALLY DEFERRED` implies DEFERRABLE, and ENFORCED is the default.',
	},
	ConstraintAttributeElem: {
		keywords: ['DEFERRABLE', 'ENFORCED'],
		reason: '`INITIALLY DEFERRED` implies DEFERRABLE, and ENFORCED is the default.',
	},
	DeallocateStmt: { keywords: ['PREPARE'], reason: '`DEALLOCATE PREPARE` is `DEALLOCATE`.' },
	OptTempTableName: { keywords: ['TABLE'], reason: '`SELECT ... INTO TABLE t` is `INTO t`.' },
	PublicationObjSpec: {
		keywords: ['TABLE'],
		reason: 'A publication object without TABLE takes the kind of the object before it.',
	},
	TransactionStmt: { keywords: ['SAVEPOINT'], reason: 'SAVEPOINT after RELEASE and ROLLBACK TO adds nothing.' },
	TriggerForOptEach: { keywords: ['EACH'], reason: '`FOR ROW` is `FOR EACH ROW`.' },
	Typename: { keywords: ['ARRAY'], reason: '`int ARRAY[4]` is `int[4]`.' },
	VariableSetStmt: { keywords: ['SESSION'], reason: '`SET SESSION` is `SET`.' },
	alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	alter_generic_option_elem: { keywords: ['ADD_P'], reason: 'An option without ADD, SET or DROP is add.' },
	alter_table_cmd: {
		keywords: ['COLUMN'],
		reason: '`ADD COLUMN` is `ADD`, and COLUMN after ALTER and DROP adds nothing.',
	},
	c_expr: { keywords: ['ARRAY'], reason: 'An inner `ARRAY[...]` of an array constructor is `[...]`.' },
	explicit_row: { keywords: ['ROW'], reason: '`ROW(a, b)` is `(a, b)`.' },
	fetch_args: { keywords: ['FORWARD', 'NEXT'], reason: 'NEXT, FORWARD and no direction are forward 1.' },
	from_in: { keywords: ['FROM', 'IN_P'], reason: 'FROM or IN before the cursor name adds nothing.' },
	func_alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	func_expr_common_subexpr: { keywords: ['BOTH'], reason: '`TRIM(x)` has the side both.' },
	generic_set: { keywords: ['TO'], reason: '`SET ROLE TO r` is `SET ROLE r`.' },
	grantee: { keywords: ['GROUP_P'], reason: 'GROUP before a grantee adds nothing.' },
	join_type: { keywords: ['INNER_P'], reason: '`INNER JOIN` is `JOIN`.' },
	json_behavior_type: { keywords: ['ARRAY'], reason: '`EMPTY` is `EMPTY ARRAY`.' },
	json_key_uniqueness_constraint_opt: { keywords: ['KEYS'], reason: '`WITH UNIQUE KEYS` is `WITH UNIQUE`.' },
	json_predicate_type_constraint: { keywords: ['VALUE_P'], reason: '`IS JSON` is `IS JSON VALUE`.' },
	json_wrapper_behavior: {
		keywords: ['ARRAY', 'UNCONDITIONAL'],
		reason: '`WITH WRAPPER` is `WITH UNCONDITIONAL ARRAY WRAPPER`.',
	},
	opt_as: { keywords: ['AS'], reason: 'The optional AS adds nothing.' },
	opt_all_clause: { keywords: ['ALL'], reason: '`SELECT ALL` adds nothing.' },
	opt_asc_desc: { keywords: ['ASC'], reason: 'ASC is the default order.' },
	opt_by: { keywords: ['BY'], reason: '`INCREMENT BY` is `INCREMENT`.' },
	opt_check_option: { keywords: ['CASCADED'], reason: '`WITH CHECK OPTION` is cascaded.' },
	opt_column: { keywords: ['COLUMN'], reason: 'opt_column in RENAME adds nothing.' },
	opt_drop_behavior: { keywords: ['RESTRICT'], reason: 'RESTRICT is a missing drop behavior.' },
	opt_instead: { keywords: ['ALSO'], reason: '`DO ALSO` is `DO`.' },
	opt_outer: { keywords: ['OUTER_P'], reason: 'OUTER adds nothing.' },
	opt_procedural: { keywords: ['PROCEDURAL'], reason: 'PROCEDURAL adds nothing.' },
	opt_table: { keywords: ['TABLE'], reason: 'The optional TABLE of LOCK, TRUNCATE, INTO and EXCEPT adds nothing.' },
	opt_transaction: { keywords: ['TRANSACTION', 'WORK'], reason: 'WORK and TRANSACTION add nothing.' },
	opt_virtual_or_stored: { keywords: ['VIRTUAL'], reason: '`GENERATED ALWAYS AS (e)` is virtual.' },
	opt_with: { keywords: ['WITH'], reason: 'The optional WITH adds nothing.' },
	path_opt: { keywords: ['PATH'], reason: '`NESTED PATH` is `NESTED`.' },
	privilege_target: { keywords: ['TABLE'], reason: '`GRANT ... ON t` is `ON TABLE t`.' },
	privileges: { keywords: ['PRIVILEGES'], reason: '`ALL PRIVILEGES` is `ALL`.' },
	relation_expr_opt_alias: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	set_quantifier: {
		keywords: ['ALL', 'DISTINCT'],
		reason: '`SELECT ALL`, `GROUP BY ALL` with a list and `UNION DISTINCT` add nothing.',
	},
	target_el: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	trim_list: { keywords: ['FROM'], reason: '`TRIM(FROM x)` is `TRIM(x)`.' },
	unicode_normal_form: { keywords: ['NFC'], reason: '`IS NORMALIZED` and `NORMALIZE(x)` use the form nfc.' },
};

function readJson<T>(name: string): T {
	return JSON.parse(readFileSync(new URL(`conformance/${name}`, import.meta.url), 'utf8')) as T;
}

/** The statements of the regression tests of Postgres and the extra statements, with the answers of Postgres. */
function corpus(): KitText<Record<never, never>>[] {
	return [
		['corpus.json', 'oracle.json'],
		['extra.sql.json', 'extra-oracle.json'],
	].flatMap(([corpusName, oracleName]) => {
		const oracle = readJson<{ accepted: boolean }[]>(oracleName);
		return readJson<{ sql: string }[]>(corpusName).map((entry, index) => ({
			sql: entry.sql,
			options: {},
			isAccepted: oracle[index].accepted,
		}));
	});
}

export const kit: DialectKit = {
	name: 'postgres',
	corpus,
	parse: (sql) => parse(sql),
	tokenize: (sql) => tokenize(sql),
	createDocument: (sql) => createDocument(sql),
	buildAst: (sql, statement) => buildAst(sql, statement),
	isNotImplemented: (error) => error instanceof AstNotImplementedError,
	format,
	formatText,
	tables,
	nodeTable: nodeTableOf(schema),
	audit: {
		statementNode,
		statementKind: (statement) => statementNode(statement)?.kind ?? '',
		hasBuilder: hasStatementBuilder,
		grammarStatementKinds: () => {
			const kinds = new Set<string>();
			for (let production = 1; production <= tables.ruleCount; production++) {
				if (isStatementProduction(production)) kinds.add(tables.symbolNames[rightSideOfRule(tables, production)[0]]);
			}
			return [...kinds].sort();
		},
		isValueToken: (token) => valueTokenKinds.has(token.kind),
		tokenValue: valueOf,
		normalizations,
		keywordsWithoutEffect,
		keywordRule: (ancestors) => ancestors[ancestors.length - 1].kind,
		isStartProduction: (production) =>
			isStatementProduction(production)
			&& hasStatementBuilder(tables.symbolNames[rightSideOfRule(tables, production)[0]]),
	},
};
