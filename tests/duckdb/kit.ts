import { AstNotImplementedError, duckdbAstBuilder } from '../../dialects/duckdb/src/ast/index.ts';
import { schema } from '../../dialects/duckdb/src/ast/schema.ts';
import { parse, tokenize } from '../../dialects/duckdb/src/dialect.ts';
import { createDocument } from '../../dialects/duckdb/src/document.ts';
import { format, formatText } from '../../dialects/duckdb/src/format.ts';
import { tables } from '../../dialects/duckdb/src/generated/tables.ts';
import { tokenValue } from '../../dialects/duckdb/src/lexer.ts';
import { rightSideOfRule } from '../../shared/parser/tables.ts';
import type { CstNode, ParsedStatement } from '../../shared/parser/types.ts';
import type { AstKit, DialectKit, KeywordsWithoutEffect, KitText, Normalization, SourceToken } from '../kit/dialect.ts';
import { nodeTableOf } from '../kit/node-schema.ts';
import { readCorpus } from './conformance/oracle.ts';

const valueTokenKinds = new Set([
	'IDENT',
	'SCONST',
	'BCONST',
	'XCONST',
	'ICONST',
	'FCONST',
	'PARAM',
	'Op',
	'MATCH_OPERATOR',
	'BITWISE_OPERATOR',
]);

/** The statement node of a parsed statement: the child of `stmt`, or null for an empty statement. */
function statementNode(statement: ParsedStatement): CstNode | null {
	const statementList = statement.cst.children[0] as CstNode;
	const first = statementList.children[0] as CstNode;
	return first.children.length === 0 ? null : (first.children[0] as CstNode);
}

function isStatementProduction(production: number): boolean {
	if (tables.symbolNames[tables.r1[production]] !== 'stmt') return false;
	return rightSideOfRule(tables, production).length === 1;
}

function hasAncestor(token: SourceToken, kind: string): boolean {
	return token.ancestors.some((node) => node.kind === kind);
}

function parentKind(token: SourceToken): string {
	return token.ancestors[token.ancestors.length - 1]?.kind ?? '';
}

/** The COLLATE clauses of a column definition, in the written order. */
function collateClauses(column: CstNode): CstNode[] {
	const clauses: CstNode[] = [];
	const pending: CstNode[] = [column];
	for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
		if (node.kind === 'ColConstraint' && node.children[0].kind === 'COLLATE') clauses.push(node);
		for (const child of node.children) if (child.type === 'node') pending.push(child);
	}
	return clauses.sort((left, right) => left.start - right.start);
}

function isNumber(token: SourceToken): boolean {
	return token.token.kind === 'ICONST' || token.token.kind === 'FCONST';
}

/** The rules of the lists of options, whose names DuckDB compares in lower case. */
const optionRules = new Set([
	'generic_opt_elem',
	'create_secret_generic_opt_elem',
	'explain_option_name',
	'reloption_elem',
	'def_elem',
	'generic_option_name',
]);

const normalizations: readonly Normalization[] = [
	{
		name: 'option name in lower case',
		reason: 'The name of an option is in lower case, as DuckDB compares the names.',
		applies: (token) => token.ancestors.some((node) => optionRules.has(node.kind)),
		alternatives: (token, source) => {
			const element = [...token.ancestors].reverse().find((node) => node.kind === 'reloption_elem');
			const dotted = element === undefined || element.children[1]?.kind !== '.'
				? []
				: [source.slice(element.children[0].start, element.children[2].end).toLowerCase()];
			return [token.value.toLowerCase(), token.text.toLowerCase(), ...dotted];
		},
	},
	{
		name: 'parameter number',
		reason: 'A parameter `$2` has its number.',
		applies: (token) => token.token.kind === 'PARAM',
		alternatives: (token) => [String(Number(token.text.slice(1)))],
	},
	{
		name: 'join type of JOIN BY',
		reason: 'The type of `JOIN BY (TYPE name)` is the joinType.',
		applies: (token) =>
			parentKind(token) === 'ColLabel' && token.ancestors[token.ancestors.length - 2]?.kind === 'joined_table',
		alternatives: () => [],
	},
	{
		name: 'word matched by its text',
		reason: 'PREFIX, PUBLIC and KEYS of an extension repository are words that the grammar checks match by their text.',
		applies: (token) => ['PrefixWord', 'PublicWord', 'KeysWord'].includes(parentKind(token)),
		alternatives: () => [],
	},
	{
		name: 'alias of TRUNCATE',
		reason: 'An alias after the table of TRUNCATE adds nothing.',
		applies: (token) =>
			token.ancestors.some((node) => node.kind === 'DeleteStmt' && node.children[0].kind === 'TRUNCATE')
			&& token.ancestors[token.ancestors.length - 2]?.kind === 'relation_expr_opt_alias',
		alternatives: () => [],
	},
	{
		name: 'second collation',
		reason: 'Of two COLLATE clauses of a column, the last is the collation.',
		applies: (token) => {
			const column = [...token.ancestors].reverse().find((node) => node.kind === 'columnDef');
			if (column === undefined || !hasAncestor(token, 'any_name')) return false;
			const collations = collateClauses(column);
			return collations.length > 1 && collations[collations.length - 1].end < token.token.start;
		},
		alternatives: () => [],
	},
	{
		name: 'qualifier of GROUP BY t.*',
		reason: '`GROUP BY t.*` is GROUP BY ALL, as DuckDB reads it.',
		applies: (token) => {
			const expression = token.ancestors[token.ancestors.length - 2];
			return hasAncestor(token, 'group_by_item') && expression?.kind === 'a_expr'
				&& expression.children[2]?.kind === '*';
		},
		alternatives: () => [],
	},
	{
		name: 'number without underscores',
		reason: 'A number keeps its digits without the underscores, and a minus before it folds into it.',
		applies: isNumber,
		alternatives: (token) => {
			const digits = token.text.replaceAll('_', '');
			const value = /^\d+$/.test(digits) && Number.isSafeInteger(Number(digits)) ? String(Number(digits)) : digits;
			return [value, `-${value}`, digits, `-${digits}`];
		},
	},
	{
		name: 'one name per operator',
		reason: '`==` is `=`, and `!=` is `<>`.',
		applies: (token) => token.token.kind === 'Op' && (token.text === '==' || token.text === '!='),
		alternatives: (token) => [token.text === '==' ? '=' : '<>'],
	},
	{
		name: 'name of a file without quotes',
		reason: 'A file name without quotes of COPY, such as `out.csv`, is one string of its parts.',
		applies: (token) => hasAncestor(token, 'copy_file_name'),
		alternatives: () => [],
	},
	{
		name: 'text of a dotted name',
		reason:
			'A dotted name of an extension repository, a host and a resource type is its text, because the checks reject whitespace in it.',
		applies: (token) => hasAncestor(token, 'DottedName'),
		alternatives: () => [],
	},
	{
		name: 'field of a typed literal',
		reason: 'The field of EXTRACT is a string of the call date_part.',
		applies: (token) => parentKind(token) === 'extract_arg',
		alternatives: (token) => [token.value],
	},
	{
		name: 'word of a setting',
		reason: 'The word of `SET STORAGE w`, of an option of EXPLAIN and of `SET TIME ZONE w` is a string.',
		applies: (token) => hasAncestor(token, 'zone_value') || hasAncestor(token, 'explain_option_arg'),
		alternatives: (token) => [token.text],
	},
	{
		name: 'definition argument as text',
		reason: 'A word or a type as the value of an option is its text.',
		applies: (token) => hasAncestor(token, 'def_arg'),
		alternatives: () => [],
	},
	{
		name: 'name of a type in DuckDB',
		reason: 'A keyword type has the name that DuckDB gives it, such as INTEGER for INT.',
		applies: (token) => hasAncestor(token, 'Typename') && token.token.kind === 'IDENT' && parentKind(token) !== 'ColId',
		alternatives: (token) => [token.value],
	},
];

const keywordsWithoutEffect: KeywordsWithoutEffect = {
	opt_all_clause: { keywords: ['ALL'], reason: '`SELECT ALL` adds nothing.' },
	opt_asc_desc: { keywords: [], reason: 'ASC and DESC are the direction.' },
	opt_as: { keywords: ['AS'], reason: 'The optional AS adds nothing.' },
	alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	func_alias_clause: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	relation_expr_opt_alias: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	target_el: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	insert_target: { keywords: ['AS'], reason: 'AS before an alias adds nothing.' },
	join_outer: { keywords: ['OUTER_P'], reason: 'OUTER adds nothing.' },
	join_type: { keywords: ['INNER_P'], reason: '`INNER JOIN` is `JOIN`.' },
	opt_transaction: { keywords: ['TRANSACTION', 'WORK'], reason: 'WORK and TRANSACTION add nothing.' },
	opt_column: { keywords: ['COLUMN'], reason: 'COLUMN in ALTER TABLE and RENAME adds nothing.' },
	opt_table: { keywords: ['TABLE'], reason: 'The optional TABLE of TRUNCATE and INTO adds nothing.' },
	opt_by: { keywords: ['BY'], reason: '`INCREMENT BY` is `INCREMENT`.' },
	opt_with: { keywords: ['WITH'], reason: 'The optional WITH adds nothing.' },
	opt_drop_behavior: { keywords: [], reason: 'CASCADE and RESTRICT are the behavior.' },
	opt_database: { keywords: ['DATABASE'], reason: 'DATABASE in ATTACH adds nothing.' },
	DetachStmt: { keywords: ['DATABASE'], reason: 'DATABASE in DETACH adds nothing.' },
	DeallocateStmt: { keywords: ['PREPARE'], reason: '`DEALLOCATE PREPARE` is `DEALLOCATE`.' },
	opt_asymmetric: { keywords: ['ASYMMETRIC'], reason: 'ASYMMETRIC adds nothing.' },
	all_or_distinct: { keywords: ['DISTINCT'], reason: '`UNION DISTINCT` is `UNION`.' },
	opt_set_data: { keywords: ['SET', 'DATA_P'], reason: '`SET DATA TYPE` is `TYPE`.' },
	opt_by_name_or_position: { keywords: ['POSITION'], reason: '`BY POSITION` is the default.' },
	macro_alias: { keywords: [], reason: 'FUNCTION is MACRO.' },
	key_match: { keywords: ['SIMPLE'], reason: '`MATCH SIMPLE` is the default.' },
	key_action: { keywords: ['NO', 'ACTION'], reason: '`NO ACTION` is the default.' },
	opt_check_option: { keywords: ['CASCADED'], reason: '`WITH CHECK OPTION` is cascaded.' },
	relation_expr: { keywords: ['ONLY'], reason: 'ONLY adds nothing in DuckDB.' },
	describe_or_desc: { keywords: [], reason: 'DESC is DESCRIBE.' },
	pivot_keyword: { keywords: [], reason: 'PIVOT_WIDER is PIVOT.' },
	unpivot_keyword: { keywords: [], reason: 'PIVOT_LONGER is UNPIVOT.' },
	value_or_values: { keywords: [], reason: 'VALUES is VALUE.' },
	opt_include_nulls: { keywords: ['EXCLUDE', 'NULLS_P'], reason: '`EXCLUDE NULLS` is the default.' },
	OptWith: { keywords: ['WITHOUT', 'OIDS', 'WITH'], reason: '`WITH OIDS` and `WITHOUT OIDS` add nothing.' },
	opt_with_data: { keywords: ['WITH', 'DATA_P'], reason: '`WITH DATA` is the default.' },
	Typename: { keywords: ['SETOF', 'ARRAY'], reason: 'SETOF adds nothing, and `t ARRAY` is `t[]`.' },
	opt_timezone: { keywords: ['WITHOUT', 'TIME', 'ZONE'], reason: '`WITHOUT TIME ZONE` is the default.' },
	opt_varying: { keywords: ['VARYING'], reason: 'A character type with or without VARYING is VARCHAR.' },
	character: {
		keywords: ['CHARACTER', 'CHAR_P', 'NATIONAL', 'NCHAR', 'VARCHAR'],
		reason: 'The character types are VARCHAR.',
	},
	opt_interval: { keywords: [], reason: 'The unit of an interval type adds nothing.' },
	trim_list: { keywords: ['FROM'], reason: '`TRIM(FROM x)` is `TRIM(x)`.' },
	func_expr_common_subexpr: { keywords: ['BOTH'], reason: '`TRIM(x)` trims both sides.' },
	opt_ignore_nulls: { keywords: [], reason: 'The words are the null treatment.' },
	sub_type: { keywords: ['SOME'], reason: 'SOME is ANY.' },
	for_locking_clause: { keywords: ['FOR', 'READ_P', 'ONLY'], reason: '`FOR READ ONLY` takes no lock.' },
	opt_existing_window_name: { keywords: [], reason: 'The name of a window copies it.' },
	opt_window_exclusion_clause: {
		keywords: ['EXCLUDE', 'NO', 'OTHERS'],
		reason: '`EXCLUDE NO OTHERS` is no exclusion.',
	},
	OptTemp: { keywords: ['LOCAL', 'GLOBAL'], reason: '`LOCAL TEMP` and `GLOBAL TEMP` are TEMP.' },
	OptTempTableName: {
		keywords: ['TABLE', 'LOCAL', 'GLOBAL'],
		reason: '`INTO TABLE t` is `INTO t`, and LOCAL and GLOBAL TEMP are TEMP.',
	},
	analyze_keyword: { keywords: [], reason: 'ANALYSE is ANALYZE.' },
	opt_persist: { keywords: [], reason: 'TEMP is TEMPORARY.' },
	VariableSetStmt: { keywords: ['SESSION'], reason: 'SET SESSION keeps its scope.' },
	alter_using: { keywords: [], reason: 'USING has its expression.' },
	opt_nulls_order: { keywords: [], reason: 'The words are the NULLS order.' },
	ConstraintAttributeElem: { keywords: [], reason: 'The words are the attributes.' },
	ExplainStmt: { keywords: [], reason: 'The words are options.' },
	opt_verbose: { keywords: [], reason: 'VERBOSE is an option.' },
	RepositoryPrefix_optional_WITH: { keywords: ['WITH'], reason: 'WITH before PREFIX adds nothing.' },
	RepositoryKeys_optional_USING: { keywords: ['USING'], reason: 'USING before PUBLIC KEYS adds nothing.' },
	opt_force: { keywords: [], reason: 'FORCE is a flag.' },
	a_expr: { keywords: ['IS'], reason: '`x IS NOT NULL` is `x NOT NULL`.' },
	filter_clause: { keywords: ['WHERE'], reason: '`FILTER (WHERE x)` is `FILTER (x)`.' },
	qualified_row: { keywords: ['ROW'], reason: '`ROW(a, b)` is `(a, b)`.' },
	alter_table_cmd: { keywords: ['COLUMN'], reason: '`ADD COLUMN` is `ADD`.' },
	row_or_rows: { keywords: ['ROW', 'ROWS'], reason: '`OFFSET n ROWS` is `OFFSET n`.' },
	GeneratedColumnType: { keywords: ['VIRTUAL'], reason: 'A generated column without STORED is virtual.' },
};

/** The statements of the corpus with the answer of DuckDB 2.0: true when the PEG parser parses the statement. */
function corpus(): KitText<Record<never, never>>[] {
	return readCorpus().map((entry) => ({ sql: entry.sql, options: {}, isAccepted: entry.peg === true }));
}

/** The kit of DuckDB. The document of DuckDB has no completion, highlighting and name problems yet, so the kit is no full DialectKit. */
export const kit: AstKit & Pick<DialectKit, 'format' | 'formatText'> = {
	name: 'duckdb',
	corpus,
	parse: (sql) => parse(sql),
	tokenize: (sql) => tokenize(sql),
	createDocument: (sql) => createDocument(sql),
	buildAst: (sql, statement) => duckdbAstBuilder.build(sql, statement),
	isNotImplemented: (error) => error instanceof AstNotImplementedError,
	format,
	formatText,
	tables,
	nodeTable: nodeTableOf(schema),
	shapeDifferences: {
		"SELECT j->'a'->>'b' = ANY(['x', 'q']) FROM t;":
			'The range of the inner arrow expression starts before the range of its parent.',
		'SELECT cast (1 as main.decimal(4,1))': 'The range of a type name with a schema ends before its modifiers.',
	},
	audit: {
		statementNode,
		statementKind: (statement) => statementNode(statement)?.kind ?? '',
		hasBuilder: (kind) => duckdbAstBuilder.hasBuilder(kind),
		grammarStatementKinds: () => {
			const kinds = new Set<string>();
			for (let production = 1; production <= tables.ruleCount; production++) {
				if (isStatementProduction(production)) kinds.add(tables.symbolNames[rightSideOfRule(tables, production)[0]]);
			}
			return [...kinds].sort();
		},
		isValueToken: (token) => valueTokenKinds.has(token.kind),
		tokenValue: (source, token) => tokenValue(source, token),
		normalizations,
		keywordsWithoutEffect,
		keywordRule: (ancestors) => ancestors[ancestors.length - 1].kind,
		isStartProduction: (production) =>
			isStatementProduction(production)
			&& duckdbAstBuilder.hasBuilder(tables.symbolNames[rightSideOfRule(tables, production)[0]]),
	},
};
