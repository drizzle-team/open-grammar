import type { CheckError, GrammarCheck } from '../../../../shared/parser/dialect.ts';
import type { Tables } from '../../../../shared/parser/tables.ts';
import type { CstElement, CstNode } from '../../../../shared/parser/types.ts';
import { readProductionTexts, tokensOf } from '../../../../shared/ast/cst.ts';
import { textOf } from '../../../../shared/ast/cst-walk.ts';
import { tokenize } from '../lexer.ts';

/**
 * SHA-256 hashes of the C helper functions of grammar.cpp that the checks port, as `helperHashes` of
 * dialects/duckdb/import/production-hashes.ts gives them. The hash of each production is in `checkedProductions`.
 * The C++ port of DuckDB replaces some functions of Postgres with functions that throw, in pg_functions.cpp: an action
 * that calls NameListToString, exprLocation or errhint reports the text of that throw, without a position.
 * check_indirection and makeColumnRef reject a `*` before the end of an indirection, but no indirection of this grammar has
 * a `*`, so their productions need no check. CopyStmt rejects PROGRAM without a file name, but copy_file_name always gives a
 * file name, also `/dev/stdin` for STDIN, so CopyStmt needs no check either.
 */
export const helperHashes = {
	check_qualified_name: 'af560b20cf5bd76b785e7305e52236c348512a355c61e144f25f7d3e71aca23f',
	check_func_name: '7f89ae60412a4f7fea6ddf635951120f0268e2113b915477f03a79441b72fe2c',
	insertSelectOptions: '7bfb9dccb0cf8e6fedcc2b31722b85783caf5e6ac20639fb5d57853f7015d714',
	SplitColQualList: 'a044d057204dabd74f9aa38d0f40daffdda48637d1e3cf7b92b62bc2208b51c6',
	processCASbits: 'faccdc51bc443ae137ab97285d9133355ac180cb19faaec5ec108907edd8d052',
} as const;

export function checkError(element: CstElement, message: string): CheckError {
	return { kind: 'check', message, start: element.start, end: element.end };
}

function isNode(element: CstElement | undefined): element is CstNode {
	return element !== undefined && element.type === 'node';
}

function hasTokens(element: CstElement | undefined): boolean {
	return element !== undefined && (element.type === 'token' || element.end > element.start);
}

/** The error of an ereport with parser_errposition(@n): at the symbol, or without a position for a symbol without text. */
function errorAt(node: CstNode, at: CstElement, message: string): CheckError {
	return checkError(hasTokens(at) ? at : node, message);
}

/** The error of a function that throws instead of the Postgres function. DuckDB gives no position for it. */
function throwingFunctionError(node: CstNode, name: string): CheckError {
	return checkError(node, `${name} NOT IMPLEMENTED`);
}

/**
 * The error of parser_yyerror: the message with the token that the lexer read last. The parser has read the token after
 * the node to decide the reduction.
 */
function scannerErrorAfter(source: string, node: CstNode, message: string): CheckError {
	const next = tokenize(source.slice(node.end)).tokens.find((token) => !token.isTrivia);
	if (next === undefined) return { kind: 'check', message: `${message} at end of input`, start: source.length, end: source.length };
	const start = next.start + node.end;
	const end = next.end + node.end;
	return { kind: 'check', message: `${message} at or near "${source.slice(start, end)}"`, start, end };
}

interface CheckedContext {
	readonly source: string;
	/** The production text of a node, for example `frame_bound: UNBOUNDED FOLLOWING`. */
	production(node: CstNode): string;
}

type Check = (context: CheckedContext, node: CstNode) => CheckError | undefined;

/** The elements of an indirection, in the order of the text. `indirection` and `opt_indirection` are left recursive. */
function indirectionElements(list: CstElement): CstNode[] {
	if (!isNode(list)) return [];
	return list.children.flatMap((child) => (isNode(child) && child.kind === list.kind ? indirectionElements(child) : isNode(child) ? [child] : []));
}

/** check_qualified_name and check_func_name: each element of the indirection must be `.name`. */
function hasNonNameElement(context: CheckedContext, indirection: CstElement): boolean {
	return indirectionElements(indirection).some((element) => context.production(element) !== 'indirection_el: . attr_name');
}

/** The bits of ConstraintAttributeSpec, as the actions of ConstraintAttributeElem give them. */
const constraintBits: Readonly<Record<string, number>> = {
	'ConstraintAttributeElem: NOT DEFERRABLE': 1,
	'ConstraintAttributeElem: DEFERRABLE': 2,
	'ConstraintAttributeElem: INITIALLY IMMEDIATE': 4,
	'ConstraintAttributeElem: INITIALLY DEFERRED': 8,
	'ConstraintAttributeElem: NOT VALID': 16,
	'ConstraintAttributeElem: NO INHERIT': 32,
};

function constraintBitsOf(context: CheckedContext, spec: CstElement): number {
	if (!isNode(spec)) return 0;
	return spec.children.reduce((bits, child) => bits | (isNode(child) ? (child.kind === spec.kind ? constraintBitsOf(context, child) : (constraintBits[context.production(child)] ?? 0)) : 0), 0);
}

/** processCASbits: the attributes that a kind of constraint does not take. */
function checkConstraintBits(index: number, kind: string, allowed: { readonly deferrable?: boolean; readonly notValid?: boolean; readonly noInherit?: boolean }): Check {
	return (context, node) => {
		const spec = node.children[index];
		const bits = constraintBitsOf(context, spec);
		if (bits & (2 | 8) && allowed.deferrable !== true) return errorAt(node, spec, `${kind} constraints cannot be marked DEFERRABLE`);
		if (bits & 16 && allowed.notValid !== true) return errorAt(node, spec, `${kind} constraints cannot be marked NOT VALID`);
		if (bits & 32 && allowed.noInherit !== true) return errorAt(node, spec, `${kind} constraints cannot be marked NO INHERIT`);
		return undefined;
	};
}

/** The frame options of a frame_bound as a start: the bits of FRAMEOPTION_START_*. The end options are the next bits. */
const frameStarts: Readonly<Record<string, number>> = {
	'frame_bound: UNBOUNDED PRECEDING': 0x20,
	'frame_bound: UNBOUNDED FOLLOWING': 0x80,
	'frame_bound: CURRENT_P ROW': 0x200,
	'frame_bound: a_expr PRECEDING': 0x800,
	'frame_bound: a_expr FOLLOWING': 0x2000,
};

function frameStartOf(context: CheckedContext, bound: CstElement): number {
	return isNode(bound) ? (frameStarts[context.production(bound)] ?? 0) : 0;
}

/** What insertSelectOptions finds in a select: whether it is a SelectStmt, and the options that it already has. */
interface SelectOptions {
	readonly isSelect: boolean;
	readonly sort: boolean;
	readonly offset: boolean;
	readonly limit: boolean;
	readonly with: boolean;
}

const plainSelect: SelectOptions = { isSelect: true, sort: false, offset: false, limit: false, with: false };

function childOfKind(node: CstNode, kind: string): CstNode | undefined {
	return node.children.find((child): child is CstNode => isNode(child) && child.kind === kind);
}

function hasChildWithTokens(node: CstNode, ...kinds: string[]): boolean {
	return node.children.some((child) => isNode(child) && kinds.includes(child.kind) && hasTokens(child));
}

/** The LIMIT and OFFSET parts of a select_limit or opt_select_limit node. */
function limitParts(node: CstNode | undefined): { readonly offset: boolean; readonly limit: boolean } {
	if (node === undefined) return { offset: false, limit: false };
	const limit = node.kind === 'opt_select_limit' ? childOfKind(node, 'select_limit') : node;
	if (limit === undefined) return { offset: false, limit: false };
	return { offset: childOfKind(limit, 'offset_clause') !== undefined, limit: childOfKind(limit, 'limit_clause') !== undefined };
}

/** The options of a select_no_parens, after its own options went into its select. */
function optionsOfSelect(context: CheckedContext, node: CstNode): SelectOptions {
	if (node.kind === 'select_with_parens') {
		const inner = node.children[1];
		if (!isNode(inner)) return plainSelect;
		return inner.kind === 'VariableShowStmt' ? { ...plainSelect, isSelect: false } : optionsOfSelect(context, inner);
	}
	if (node.kind === 'select_clause') {
		const inner = node.children[0];
		return isNode(inner) && inner.kind === 'select_with_parens' ? optionsOfSelect(context, inner) : plainSelect;
	}
	if (node.kind !== 'select_no_parens') return plainSelect;
	const clause = childOfKind(node, 'select_clause');
	if (clause === undefined) return plainSelect;
	const inner = optionsOfSelect(context, clause);
	const limits = limitParts(childOfKind(node, 'select_limit') ?? childOfKind(node, 'opt_select_limit'));
	return {
		isSelect: inner.isSelect,
		sort: inner.sort || hasChildWithTokens(node, 'sort_clause', 'opt_sort_clause'),
		offset: inner.offset || limits.offset,
		limit: inner.limit || limits.limit,
		with: inner.with || childOfKind(node, 'with_clause') !== undefined,
	};
}

/** insertSelectOptions: each of its errors passes exprLocation to parser_errposition, so each reports the throw of exprLocation. */
const checkSelectOptions: Check = (context, node) => {
	const clause = childOfKind(node, 'select_clause');
	if (clause === undefined) return undefined;
	const inner = optionsOfSelect(context, clause);
	const limits = limitParts(childOfKind(node, 'select_limit') ?? childOfKind(node, 'opt_select_limit'));
	const hasError =
		!inner.isSelect ||
		(inner.sort && hasChildWithTokens(node, 'sort_clause', 'opt_sort_clause')) ||
		(inner.offset && limits.offset) ||
		(inner.limit && limits.limit) ||
		(inner.with && childOfKind(node, 'with_clause') !== undefined);
	return hasError ? throwingFunctionError(node, 'exprLocation') : undefined;
};

const globalTemporary: Check = (_context, node) => errorAt(node, node.children[0], 'GLOBAL is deprecated in temporary table creation');

/** The number of names in a qualified_name: 1 for ColId, and one more for each element of its indirection. */
function qualifiedNameLength(node: CstElement): number {
	return isNode(node) ? 1 + indirectionElements(node.children[1]).length : 1;
}

const checkCreateSchema =
	(index: number): Check =>
	(_context, node) =>
		qualifiedNameLength(node.children[index]) === 3 ? errorAt(node, node.children[index], 'CREATE SCHEMA too many dots: expected "catalog.schema" or "schema"') : undefined;

const expectAlias =
	(index: number): Check =>
	(context, node) => {
		const word = textOf(context.source, node.children[index]);
		return word.toLowerCase() === 'alias' ? undefined : errorAt(node, node.children[index], `expected SET ALIAS TO, got SET ${word} TO`);
	};

/** The value of an Iconst, as strtol reads it. */
function integerOf(context: CheckedContext, element: CstElement): number {
	return Number(textOf(context.source, element).replaceAll('_', ''));
}

/** The number of expressions of a `row`: `ROW(a, ...)`, `ROW()` or `(a, b, ...)`. An expression list is one flat node. */
function rowLength(row: CstElement): number {
	if (!isNode(row)) return 0;
	const qualified = childOfKind(row, 'qualified_row');
	const holder = qualified === undefined ? row : (childOfKind(qualified, 'expr_list_opt_comma') ?? qualified);
	const list = childOfKind(holder, 'expr_list');
	const count = list === undefined ? 0 : list.children.filter((child) => isNode(child)).length;
	return qualified === undefined ? count + 1 : count;
}

/** The interval units of opt_interval that a time zone interval allows: only the bits of HOUR and MINUTE. */
const timeZoneUnits = new Set(['opt_interval: hour_keyword', 'opt_interval: minute_keyword', 'opt_interval: hour_keyword TO minute_keyword']);

/** The function call parts that func_expr checks, as func_application gives them. */
function functionCallParts(context: CheckedContext, application: CstElement): { readonly order: boolean; readonly distinct: boolean; readonly variadic: boolean } {
	if (!isNode(application)) return { order: false, distinct: false, variadic: false };
	const production = context.production(application);
	return {
		order: application.children.some((child) => isNode(child) && (child.kind === 'sort_clause' || child.kind === 'opt_sort_clause') && hasTokens(child)),
		distinct: production.startsWith('func_application: func_name ( DISTINCT'),
		variadic: production.includes('VARIADIC'),
	};
}

/** COLLATE clauses of a ColQualList, in the order of the text. */
function collateClauses(context: CheckedContext, list: CstElement): CstNode[] {
	if (!isNode(list)) return [];
	return list.children.flatMap((child) => (isNode(child) && child.kind === 'ColQualList' ? collateClauses(context, child) : isNode(child) && context.production(child) === 'ColConstraint: COLLATE any_name' ? [child] : []));
}

const checkCollate =
	(index: number): Check =>
	(context, node) => {
		const clauses = collateClauses(context, node.children[index]);
		return clauses.length > 1 ? errorAt(node, clauses[1], 'multiple COLLATE clauses not allowed') : undefined;
	};

/** A production of the grammar whose C code raises an error, and the hand port of that code. */
export interface CheckedProduction {
	/** The production as the tables name it, for example `frame_extent: frame_bound`. */
	readonly production: string;
	/** The hash of the production in dialects/duckdb/import/production-hashes.ts when the check was written. */
	readonly hash: string;
	readonly check: Check;
}

export const checkedProductions: readonly CheckedProduction[] = [
	{ production: 'AlterDatabaseStmt: ALTER DATABASE ColId SET IDENT TO ColId', hash: '088b0f6fa3f91fa23783782573537a68ba375a05fc725328f1fe413905fa5ed3', check: expectAlias(4) },
	{ production: 'AlterDatabaseStmt: ALTER DATABASE IF_P EXISTS ColId SET IDENT TO ColId', hash: 'd4e1487c8c91e5af594ab27a6c8fabdd014affa654421384c8049052efa119d4', check: expectAlias(6) },
	{
		production: 'alter_identity_column_option: SET SeqOptElem',
		hash: '694e48acc006414e93db7c3c831e87a971e8c47471cebb905061b0b600853887',
		check: (context, node) => {
			const option = node.children[1];
			if (!isNode(option)) return undefined;
			const production = context.production(option);
			const name = production.startsWith('SeqOptElem: AS ') ? 'as' : production.startsWith('SeqOptElem: RESTART') ? 'restart' : production.startsWith('SeqOptElem: OWNED BY') ? 'owned_by' : undefined;
			return name === undefined ? undefined : errorAt(node, option, `sequence option "${name}" not supported here`);
		},
	},
	{ production: 'alter_table_cmd: ALTER CONSTRAINT name ConstraintAttributeSpec', hash: 'e45791c52ff1fa902fe144a7631d86e3b4300abc4437f2345dd79ea255c821bb', check: checkConstraintBits(3, 'ALTER CONSTRAINT statement', { deferrable: true }) },
	{
		production: 'qualified_name: ColId indirection',
		hash: 'ee67b6e67a40729da38d465dec31abaceb94e35987dcad5a93ebf680a9cb6bd5',
		check: (context, node) => {
			if (hasNonNameElement(context, node.children[1])) return scannerErrorAfter(context.source, node, 'syntax error');
			return indirectionElements(node.children[1]).length >= 3 ? throwingFunctionError(node, 'NameListToString') : undefined;
		},
	},
	{
		production: 'ConstraintAttributeSpec: ConstraintAttributeSpec ConstraintAttributeElem',
		hash: 'ff7635e3fa7bd567a5d6b16589c0c171ff8015c22ddbfb8ecbde2ca81ddc9fd8',
		check: (context, node) => {
			const bits = constraintBitsOf(context, node);
			if ((bits & (1 | 8)) === (1 | 8)) return errorAt(node, node.children[1], 'constraint declared INITIALLY DEFERRED must be DEFERRABLE');
			if ((bits & (1 | 2)) === (1 | 2) || (bits & (4 | 8)) === (4 | 8)) return errorAt(node, node.children[1], 'conflicting constraint properties');
			return undefined;
		},
	},
	{
		production: 'GeneratedConstraintElem: GENERATED generated_when AS ( a_expr ) opt_GeneratedColumnType',
		hash: 'eaeb94854908e7c47535ab9977937d92a0f94386a9ab1c5a7a2b8326fd3fd227',
		check: (context, node) => (isNode(node.children[1]) && context.production(node.children[1]) !== 'generated_when: ALWAYS' ? errorAt(node, node.children[1], 'for a generated column, GENERATED ALWAYS must be specified') : undefined),
	},
	{ production: 'regularColumnDef: Typename ColQualList', hash: 'b4b78065caa7ea41810e994ce59ada79190da43489be569f6611c46aa83da34c', check: checkCollate(1) },
	{ production: 'generatedColumnDef: opt_Typename GeneratedConstraintElem ColQualList', hash: '088014f1605207ae42329a63261d4dde0f1934185d5f3bfc0f757e07445baede', check: checkCollate(2) },
	{ production: 'ConstraintElem: CHECK_P ( a_expr ) ConstraintAttributeSpec', hash: '40b09641736276a2474b479e74f6dc0df2796a77ed0089e9daf937f511eb8b8a', check: checkConstraintBits(4, 'CHECK', { notValid: true, noInherit: true }) },
	{ production: 'ConstraintElem: UNIQUE ( columnList_opt_comma ) opt_definition ConstraintAttributeSpec', hash: 'd2f62ddf6c93dff7af19bc57c9ec5e1f1de8c515e6adc201d128bda82e68e303', check: checkConstraintBits(5, 'UNIQUE', { deferrable: true }) },
	{ production: 'ConstraintElem: UNIQUE ExistingIndex ConstraintAttributeSpec', hash: '3b2a2a2159ded06147829165e94889f546561117312b7865190ecbea571cc281', check: checkConstraintBits(2, 'UNIQUE', { deferrable: true }) },
	{ production: 'ConstraintElem: PRIMARY KEY ( columnList_opt_comma ) opt_definition ConstraintAttributeSpec', hash: '341db82f3c065cdc51b76803395942396c15fa03c2a1d47c42b5d2c7f2b6569e', check: checkConstraintBits(6, 'PRIMARY KEY', { deferrable: true }) },
	{ production: 'ConstraintElem: PRIMARY KEY ExistingIndex ConstraintAttributeSpec', hash: 'ce101218248729537c5ac5e6e3003c0368bf89b12c6d717552de679c86564aaf', check: checkConstraintBits(3, 'PRIMARY KEY', { deferrable: true }) },
	{
		production: 'ConstraintElem: FOREIGN KEY ( columnList_opt_comma ) REFERENCES qualified_name opt_column_list key_match key_actions ConstraintAttributeSpec',
		hash: 'caf4ff72b7fc6085486674ecf11ef3853e598a674343ce425dbe20df806f096f',
		check: checkConstraintBits(10, 'FOREIGN KEY', { deferrable: true, notValid: true }),
	},
	{ production: 'key_match: MATCH PARTIAL', hash: 'cc8b87bdf1efcd56000deb3da7f55f281575022091d10c6a8ce6edfccc7a6f15', check: (_context, node) => errorAt(node, node.children[0], 'MATCH PARTIAL not yet implemented') },
	{ production: 'OptTemp: GLOBAL TEMPORARY', hash: '2f32dcbdad3e89067462cae25ee7a966a338454c8713056a07889df5190e916a', check: globalTemporary },
	{ production: 'OptTemp: GLOBAL TEMP', hash: 'fb56f612f895f1eac4c8e54f7ddd5371d889391058c36d9ddaf028c9921d84cc', check: globalTemporary },
	{ production: 'CreateSchemaStmt: CREATE_P SCHEMA qualified_name OptSchemaEltList', hash: '7216d5c03a3908c476389178fe6b2b45b6940eb8a9dbc68b6c237d98adc80bc5', check: checkCreateSchema(2) },
	{
		production: 'CreateSchemaStmt: CREATE_P SCHEMA IF_P NOT EXISTS qualified_name OptSchemaEltList',
		hash: 'f28b68eba34feb772ff99fef4281da9d4ff2b0645272aab0ba6fd82018946542',
		check: (context, node) => checkCreateSchema(5)(context, node) ?? (hasTokens(node.children[6]) ? errorAt(node, node.children[6], 'CREATE SCHEMA IF NOT EXISTS cannot include schema elements') : undefined),
	},
	{ production: 'CreateSchemaStmt: CREATE_P OR REPLACE SCHEMA qualified_name OptSchemaEltList', hash: 'f35644f0d12ab9667b23252871e9a7200ac16e6e705cbd52773a3835bcbf7af2', check: checkCreateSchema(4) },
	...[
		['select_no_parens: select_clause sort_clause', '4b59e03d69a4c300056ef2d886f9b272f3e8b90ef9584278d9e07d2b6b734091'],
		['select_no_parens: select_clause opt_sort_clause for_locking_clause opt_select_limit', 'a94c375742edfd31ebab8d0eaf13cb432e9dbb2f324c857d816630e2f25ccec2'],
		['select_no_parens: select_clause opt_sort_clause select_limit opt_for_locking_clause', 'ccf7584fabffacd99c0dfa16da47073cea4cbdebbc75293e08b1af8a0da9c68a'],
		['select_no_parens: with_clause select_clause', '1873d23a813f2fa5006f22eff69031642a1cf2cadd80e157844428ac6159242b'],
		['select_no_parens: with_clause select_clause sort_clause', '020681a44eaa9634ea1e1ae09e65346ec6d62ae2a71448d44ab3d31255b986b6'],
		['select_no_parens: with_clause select_clause opt_sort_clause for_locking_clause opt_select_limit', 'da7e76dbaf1b951f3f4e54dd6cfd07615d153abeeb38daae15c7afc09fc72d66'],
		['select_no_parens: with_clause select_clause opt_sort_clause select_limit opt_for_locking_clause', 'f3956ad811a451bfee0665c7d4dd536d4a2c15ddf466dfa972d0989f4a20832b'],
	].map(([production, hash]) => ({ production, hash, check: checkSelectOptions })),
	{ production: 'OptTempTableName: GLOBAL TEMPORARY opt_table qualified_name', hash: 'eb970e9b651d365d170ac253d247e228212e6cd7b374ca5e2140a27551b73115', check: globalTemporary },
	{ production: 'OptTempTableName: GLOBAL TEMP opt_table qualified_name', hash: 'a06da08283599968862e9d8880c9b5fb8e6fd8747cac9c44cdf93153d275e442', check: globalTemporary },
	{ production: 'limit_clause: LIMIT select_limit_value , select_offset_value', hash: '3a5dc39e74218d66b8aa12cd53bb8df5ee1d986f63b96da52291e9e0d7868cf9', check: (_context, node) => throwingFunctionError(node, 'errhint') },
	{
		production: 'opt_float: ( Iconst )',
		hash: '8bd579bf17797db09049228abd3b334892507b4c06573dc9a028532580e83f4e',
		check: (context, node) => {
			const precision = integerOf(context, node.children[1]);
			if (precision < 1) return errorAt(node, node.children[1], 'precision for type float must be at least 1 bit');
			return precision > 53 ? errorAt(node, node.children[1], 'precision for type float must be less than 54 bits') : undefined;
		},
	},
	{
		production: 'a_expr: row OVERLAPS row',
		hash: '4d3e7a14920e95a4ed5ec2701537fe299c896a5b96be3ea93bb1ed1db21f4edb',
		check: (context, node) => {
			if (rowLength(node.children[0]) !== 2) return errorAt(node, node.children[0], 'wrong number of parameters on left side of OVERLAPS expression');
			return rowLength(node.children[2]) !== 2 ? errorAt(node, node.children[2], 'wrong number of parameters on right side of OVERLAPS expression') : undefined;
		},
	},
	{
		production: 'func_expr: func_application within_group_clause filter_clause export_clause over_clause',
		hash: '5cbd8ec889ffa6f12e4df6c27671f3360007e6decdef43207e59c887c1895bd9',
		check: (context, node) => {
			const withinGroup = node.children[1];
			if (!hasTokens(withinGroup)) return undefined;
			const call = functionCallParts(context, node.children[0]);
			if (call.order) return errorAt(node, withinGroup, 'cannot use multiple ORDER BY clauses with WITHIN GROUP');
			if (call.distinct) return errorAt(node, withinGroup, 'cannot use DISTINCT with WITHIN GROUP');
			return call.variadic ? errorAt(node, withinGroup, 'cannot use VARIADIC with WITHIN GROUP') : undefined;
		},
	},
	{
		production: 'frame_extent: frame_bound',
		hash: 'ba7b464edabe14eae5b00327bdd039199aede2c63103e27a3fe2032b5ee553ef',
		check: (context, node) => {
			const start = frameStartOf(context, node.children[0]);
			if (start === 0x80) return errorAt(node, node.children[0], 'frame start cannot be UNBOUNDED FOLLOWING');
			return start === 0x2000 ? errorAt(node, node.children[0], 'frame starting from following row cannot end with current row') : undefined;
		},
	},
	{
		production: 'frame_extent: BETWEEN frame_bound AND frame_bound',
		hash: '6affe87d1b89a2276f2a448736a62ffd72c7cde9b4a6f47ddf6c2c4423d89523',
		check: (context, node) => {
			const start = frameStartOf(context, node.children[1]);
			const end = frameStartOf(context, node.children[3]) << 1;
			if (start === 0x80) return errorAt(node, node.children[1], 'frame start cannot be UNBOUNDED FOLLOWING');
			if (end === 0x40) return errorAt(node, node.children[3], 'frame end cannot be UNBOUNDED PRECEDING');
			if (start === 0x200 && end === 0x1000) return errorAt(node, node.children[3], 'frame starting from current row cannot have preceding rows');
			return start === 0x2000 && (end === 0x1000 || end === 0x400) ? errorAt(node, node.children[3], 'frame starting from following row cannot have preceding rows') : undefined;
		},
	},
	{
		production: 'func_name: ColId indirection',
		hash: '4fe220e55d17913a00a9ec002e949ff79a34f065da83065e4b921e5cb6bb7114',
		check: (context, node) => (hasNonNameElement(context, node.children[1]) ? scannerErrorAfter(context.source, node, 'syntax error') : undefined),
	},
	{
		production: 'AexprConst: func_name ( func_arg_list opt_sort_clause opt_ignore_nulls ) Sconst',
		hash: 'f8be1380a0c5a63ed73ab666a69fdc92bb3f9289fa9c343475365e614801fa31',
		check: (context, node) => {
			const named = tokensOf(node.children[2]).find((token) => token.kind === 'COLON_EQUALS' || token.kind === 'EQUALS_GREATER');
			if (named !== undefined) return checkError(named, 'type modifier cannot have parameter name');
			if (hasTokens(node.children[3])) return errorAt(node, node.children[3], 'type modifier cannot have ORDER BY');
			return hasTokens(node.children[4]) ? errorAt(node, node.children[4], 'type modifier cannot have IGNORE NULLS') : undefined;
		},
	},
	{
		production: 'UpdateExtensionsStmt: opt_with_clause UPDATE EXTENSIONS opt_column_list',
		hash: '7df7bf04114463eb420b165038302793d2909cda2f02e42b06c347a69641e35e',
		check: (_context, node) => (hasTokens(node.children[0]) ? errorAt(node, node.children[0], 'Providing a with clause with an UPDATE EXTENSIONS statement is not allowed') : undefined),
	},
	{
		production: 'vacuum_option_elem: IDENT',
		hash: '2a88ac61b6010bf1c4375e8f2efdd73f124245f0327fa8abac8a49f3c98f7331',
		check: (context, node) => {
			const word = textOf(context.source, node.children[0]);
			return word === 'disable_page_skipping' ? undefined : errorAt(node, node.children[0], `unrecognized VACUUM option "${word}"`);
		},
	},
	{
		production: 'zone_value: ConstInterval Sconst opt_interval',
		hash: '9edbbd563fefda86838d6173bd842629a44483b6ca3abdf9990bcbdc4b0676ac',
		check: (context, node) => {
			const units = node.children[2];
			return isNode(units) && hasTokens(units) && !timeZoneUnits.has(context.production(units)) ? errorAt(node, units, 'time zone interval must be HOUR or HOUR TO MINUTE') : undefined;
		},
	},
	{
		production: 'ViewStmt: CREATE_P OptTemp RECURSIVE VIEW qualified_name ( columnList ) opt_reloptions AS SelectStmt opt_check_option',
		hash: 'e8666f06d31d4614b428a38d52253cbc2eb138929b7885e56794ff70966d7cb7',
		check: (_context, node) => (hasTokens(node.children[11]) ? errorAt(node, node.children[11], 'WITH CHECK OPTION not supported on recursive views') : undefined),
	},
	{
		production: 'ViewStmt: CREATE_P OR REPLACE OptTemp RECURSIVE VIEW qualified_name ( columnList ) opt_reloptions AS SelectStmt opt_check_option',
		hash: 'a9b8610aa960180e840bcbdaf1a966286fa42a57256c4c13e8e1ec364798f641',
		check: (_context, node) => (hasTokens(node.children[13]) ? errorAt(node, node.children[13], 'WITH CHECK OPTION not supported on recursive views') : undefined),
	},
];

/** The grammar checks for the tables, keyed by rule name. A check whose production the tables do not have never runs. */
export function createChecks(tables: Tables): Record<string, GrammarCheck> {
	const texts = readProductionTexts(tables);
	const byText = new Map(checkedProductions.map((item) => [item.production, item.check]));
	const production = (node: CstNode): string => `${node.kind}: ${texts[node.production] ?? ''}`;
	const result: Record<string, GrammarCheck> = {};
	for (const item of checkedProductions) {
		const rule = item.production.slice(0, item.production.indexOf(':'));
		result[rule] = (node, source) => byText.get(production(node))?.({ source, production }, node);
	}
	return result;
}
