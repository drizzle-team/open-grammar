import { firstToken } from '../../../../shared/ast/cst.ts';
import type { CheckError } from '../../../../shared/parser/dialect.ts';
import type { CstElement, CstNode } from '../../../../shared/parser/types.ts';
import {
	alternativeOf,
	childrenOfKind,
	expressionLocation,
	hasTokens,
	integerOf,
	isNode,
	nodeAt,
	wordOf,
} from '../ast/cst.ts';
import { constraintChecks } from './constraints.ts';
import {
	always,
	checkColumnQualifiers,
	type CheckedProduction,
	checkError,
	checkFunctionName,
	checkIndirection,
	checkQualifiedName,
	child,
	errorAtOffset,
	featureNotSupported,
	helpers,
	ifNotEmpty,
	invalidParameterValue,
	isSameWordIgnoringCase,
	limitPartsOf,
	none,
	nonEmpty,
	reservedName,
	syntaxError,
} from './helpers.ts';

/*
 * The grammar checks of gram.y: the errors that the C actions of the grammar raise for SQL that fits the grammar.
 * Each check runs when the parser builds the node of its production, as the action runs when Bison reduces it.
 * This file holds the checks of the rules that the query dialect reaches. `statements.ts` holds the other checks,
 * and `helpers.ts` the helpers of both.
 */

const windowingError = '42P20';

/** func_expr: the order clause of WITHIN GROUP and of the aggregate arguments share a field. */
function checkWithinGroup(_source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	const withinGroup = child(node, 1);
	if (!hasTokens(withinGroup)) return undefined;
	const application = nodeAt(node, 0);
	const alternative = alternativeOf(alternatives, application);
	const sort = childrenOfKind(application, 'opt_sort_clause')[0];
	if (sort !== undefined && hasTokens(sort)) {
		return checkError(node, withinGroup, 'cannot use multiple ORDER BY clauses with WITHIN GROUP', syntaxError);
	}
	if (alternative === 5) return checkError(node, withinGroup, 'cannot use DISTINCT with WITHIN GROUP', syntaxError);
	if (alternative === 2 || alternative === 3) {
		return checkError(node, withinGroup, 'cannot use VARIADIC with WITHIN GROUP', syntaxError);
	}
	return undefined;
}

/** The options that insertSelectOptions has put into a SelectStmt so far. */
interface SelectOptions {
	hasSort: boolean;
	hasOffset: boolean;
	hasLimit: boolean;
	hasSkipLocked: boolean;
	hasWith: boolean;
}

function emptySelectOptions(): SelectOptions {
	return { hasSort: false, hasOffset: false, hasLimit: false, hasSkipLocked: false, hasWith: false };
}

/** The clauses of one select_no_parens production, by role. */
interface SelectClauses {
	readonly selectClause: CstNode;
	readonly sort: CstNode | undefined;
	readonly locking: CstNode | undefined;
	readonly limit: CstNode | undefined;
	readonly withClause: CstNode | undefined;
}

function clausesOf(alternatives: Int16Array, node: CstNode): SelectClauses | undefined {
	const at = (index: number): CstNode | undefined => nonEmpty(node.children[index]);
	switch (alternativeOf(alternatives, node)) {
		case 1:
			return {
				selectClause: nodeAt(node, 0),
				sort: at(1),
				locking: undefined,
				limit: undefined,
				withClause: undefined,
			};
		case 2:
			return { selectClause: nodeAt(node, 0), sort: at(1), locking: at(2), limit: at(3), withClause: undefined };
		case 3:
			return { selectClause: nodeAt(node, 0), sort: at(1), locking: at(3), limit: at(2), withClause: undefined };
		case 4:
			return {
				selectClause: nodeAt(node, 1),
				sort: undefined,
				locking: undefined,
				limit: undefined,
				withClause: at(0),
			};
		case 5:
			return { selectClause: nodeAt(node, 1), sort: at(2), locking: undefined, limit: undefined, withClause: at(0) };
		case 6:
			return { selectClause: nodeAt(node, 1), sort: at(2), locking: at(3), limit: at(4), withClause: at(0) };
		case 7:
			return { selectClause: nodeAt(node, 1), sort: at(2), locking: at(4), limit: at(3), withClause: at(0) };
		default:
			return undefined;
	}
}

function hasSkipLocked(alternatives: Int16Array, locking: CstNode | undefined): boolean {
	if (locking === undefined) return false;
	const clause = locking.kind === 'opt_for_locking_clause' ? nodeAt(locking, 0) : locking;
	const items = childrenOfKind(clause, 'for_locking_items')[0];
	if (items === undefined) return false;
	for (const item of childrenOfKind(items, 'for_locking_item')) {
		const waitPolicy = nodeAt(item, 2);
		if (alternativeOf(alternatives, waitPolicy) === 1) return true;
	}
	return false;
}

/** The options of the SelectStmt that a select_clause gives, after all inner levels of parentheses. */
function selectOptionsOf(alternatives: Int16Array, selectClause: CstNode): SelectOptions {
	let current: CstElement = selectClause.children[0];
	while (isNode(current) && current.kind === 'select_with_parens') current = current.children[1];
	if (!isNode(current) || current.kind !== 'select_no_parens') return emptySelectOptions();
	const clauses = clausesOf(alternatives, current);
	if (clauses === undefined) return emptySelectOptions();
	const options = selectOptionsOf(alternatives, clauses.selectClause);
	const limitParts = clauses.limit === undefined ? undefined : limitPartsOf(alternatives, clauses.limit);
	if (clauses.sort !== undefined) options.hasSort = true;
	if (hasSkipLocked(alternatives, clauses.locking)) options.hasSkipLocked = true;
	if (limitParts?.offset !== undefined) options.hasOffset = true;
	if (limitParts?.limit !== undefined) options.hasLimit = true;
	if (clauses.withClause !== undefined) options.hasWith = true;
	return options;
}

/** The error for a second ORDER BY, at the first sort expression that has a location, as exprLocation gives it for a list. */
function multipleOrderByError(alternatives: Int16Array, node: CstNode, sort: CstNode): CheckError {
	const sortClause = sort.kind === 'opt_sort_clause' ? nodeAt(sort, 0) : sort;
	const expressions = childrenOfKind(nodeAt(sortClause, 2), 'sortby').map((sortBy) => sortBy.children[0]);
	for (const expression of expressions) {
		const location = expressionLocation(alternatives, expression);
		if (location >= 0) {
			return errorAtOffset(location, expression.end, 'multiple ORDER BY clauses not allowed', syntaxError);
		}
	}
	return checkError(node, sortClause, 'multiple ORDER BY clauses not allowed', syntaxError);
}

/** insertSelectOptions: the clauses of one level must not repeat the clauses of an inner level in parentheses. */
function checkSelectOptions(_source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	const clauses = clausesOf(alternatives, node);
	if (clauses === undefined) return undefined;
	const inner = selectOptionsOf(alternatives, clauses.selectClause);
	if (clauses.sort !== undefined && inner.hasSort) return multipleOrderByError(alternatives, node, clauses.sort);
	const hasSort = inner.hasSort || clauses.sort !== undefined;
	const isSkipLocked = inner.hasSkipLocked || hasSkipLocked(alternatives, clauses.locking);
	if (clauses.limit !== undefined) {
		const parts = limitPartsOf(alternatives, clauses.limit);
		if (parts.offset !== undefined && inner.hasOffset) {
			return checkError(node, parts.offset, 'multiple OFFSET clauses not allowed', syntaxError);
		}
		if (parts.limit !== undefined && inner.hasLimit) {
			return checkError(node, firstToken(parts.limit)!, 'multiple LIMIT clauses not allowed', syntaxError);
		}
		if (parts.withTies !== undefined) {
			if (!hasSort) {
				return checkError(node, parts.withTies, 'WITH TIES cannot be specified without ORDER BY clause', syntaxError);
			}
			if (isSkipLocked) {
				return checkError(
					node,
					parts.withTies,
					'SKIP LOCKED and WITH TIES options cannot be used together',
					syntaxError,
				);
			}
		}
	}
	if (clauses.withClause !== undefined && inner.hasWith) {
		return checkError(node, firstToken(clauses.withClause)!, 'multiple WITH clauses not allowed', syntaxError);
	}
	return undefined;
}

function checkXmlTableColumn(source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	let isDefaultSeen = false;
	let isPathSeen = false;
	let isNullabilitySeen = false;
	for (const option of childrenOfKind(nodeAt(node, 2), 'xmltable_column_option_el')) {
		const alternative = alternativeOf(alternatives, option);
		const name = alternative === 0
			? wordOf(source, option.children[0])
			: alternative === 1
			? 'default'
			: alternative === 4
			? 'path'
			: '__pg__is_not_null';
		if (name === 'default') {
			if (isDefaultSeen) return checkError(node, option, 'only one DEFAULT value is allowed', syntaxError);
			isDefaultSeen = true;
		} else if (name === 'path') {
			if (isPathSeen) return checkError(node, option, 'only one PATH value per column is allowed', syntaxError);
			isPathSeen = true;
		} else if (name === '__pg__is_not_null') {
			if (isNullabilitySeen) {
				return checkError(
					node,
					option,
					`conflicting or redundant NULL / NOT NULL declarations for column "${wordOf(source, node.children[0])}"`,
					syntaxError,
				);
			}
			isNullabilitySeen = true;
		} else {
			return checkError(node, option, `unrecognized column option "${name}"`, syntaxError);
		}
	}
	return undefined;
}

/** The a_expr of json_table must be a string constant, maybe in parentheses. */
function isStringConstant(alternatives: Int16Array, expression: CstNode): boolean {
	let current: CstElement = expression;
	for (;;) {
		if (!isNode(current) || current.children.length === 0) return false;
		if (current.kind === 'a_expr' && current.children.length === 1) {
			current = current.children[0];
		} else if (
			current.kind === 'c_expr' && alternativeOf(alternatives, current) === 3 && !hasTokens(current.children[3])
		) {
			current = current.children[1];
		} else if (current.kind === 'c_expr' && alternativeOf(alternatives, current) === 1) {
			return alternativeOf(alternatives, nodeAt(current, 0)) === 2;
		} else {
			return false;
		}
	}
}

/** The bounds of frame_bound: UNBOUNDED PRECEDING, UNBOUNDED FOLLOWING, CURRENT ROW, offset PRECEDING, offset FOLLOWING. */
const unboundedPreceding = 0;
const unboundedFollowing = 1;
const currentRow = 2;
const offsetPreceding = 3;
const offsetFollowing = 4;

function checkFrameBetween(_source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	const start = alternativeOf(alternatives, nodeAt(node, 1));
	const end = alternativeOf(alternatives, nodeAt(node, 3));
	if (start === unboundedFollowing) {
		return checkError(node, child(node, 1), 'frame start cannot be UNBOUNDED FOLLOWING', windowingError);
	}
	if (end === unboundedPreceding) {
		return checkError(node, child(node, 3), 'frame end cannot be UNBOUNDED PRECEDING', windowingError);
	}
	if (start === currentRow && end === offsetPreceding) {
		return checkError(
			node,
			child(node, 3),
			'frame starting from current row cannot have preceding rows',
			windowingError,
		);
	}
	if (start === offsetFollowing && (end === offsetPreceding || end === currentRow)) {
		return checkError(
			node,
			child(node, 3),
			'frame starting from following row cannot have preceding rows',
			windowingError,
		);
	}
	return undefined;
}

/** The number of expressions in a `row` node. */
function rowLength(alternatives: Int16Array, row: CstNode): number {
	switch (alternativeOf(alternatives, row)) {
		case 0:
			return childrenOfKind(nodeAt(row, 2), 'a_expr').length;
		case 1:
			return 0;
		default:
			return childrenOfKind(nodeAt(row, 1), 'a_expr').length + 1;
	}
}

function checkOverlaps(_source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	if (rowLength(alternatives, nodeAt(node, 0)) !== 2) {
		return checkError(
			node,
			child(node, 0),
			'wrong number of parameters on left side of OVERLAPS expression',
			syntaxError,
		);
	}
	if (rowLength(alternatives, nodeAt(node, 2)) !== 2) {
		return checkError(
			node,
			child(node, 2),
			'wrong number of parameters on right side of OVERLAPS expression',
			syntaxError,
		);
	}
	return undefined;
}

function checkTypeModifierConstant(_source: string, node: CstNode, alternatives: Int16Array): CheckError | undefined {
	for (const argument of childrenOfKind(nodeAt(node, 2), 'func_arg_expr')) {
		if (alternativeOf(alternatives, argument) !== 0) {
			return checkError(node, argument, 'type modifier cannot have parameter name', syntaxError);
		}
	}
	if (hasTokens(child(node, 3))) {
		return checkError(node, child(node, 3), 'type modifier cannot have ORDER BY', syntaxError);
	}
	return undefined;
}

/** The checks of the rules that the query dialect reaches. */
export const queryChecks: readonly CheckedProduction[] = [
	...constraintChecks,
	{
		rule: 'ViewStmt',
		alternative: 2,
		hash: '0ceb16cb14fc6e67c5ec66be4819774db9ed5972b849f4039e48e5935e6dc864',
		helpers: helpers('makeRecursiveViewSelect', 'makeColumnRef'),
		check: ifNotEmpty(11, 'WITH CHECK OPTION not supported on recursive views', featureNotSupported),
	},
	{
		rule: 'ViewStmt',
		alternative: 3,
		hash: '5531cb0be60f20bdb01ee7810885c9deaeee527515e9426ebd65ed7af275ea10',
		helpers: helpers('makeRecursiveViewSelect', 'makeColumnRef'),
		check: ifNotEmpty(13, 'WITH CHECK OPTION not supported on recursive views', featureNotSupported),
	},
	{
		rule: 'insert_column_item',
		alternative: 0,
		hash: 'e04d4c271d1f64a16bb5c67371f825b94d2f257422e536634faf51ce85c05bf3',
		helpers: helpers('check_indirection'),
		check: (source, node, alternatives) => checkIndirection(alternatives, source, node, nodeAt(node, 1)),
	},
	{
		rule: 'set_target',
		alternative: 0,
		hash: '90c1b292bebd0f4698c8a26678dd7aac15529ee9d6adb93f4bc7a9e27f693918',
		helpers: helpers('check_indirection'),
		check: (source, node, alternatives) => checkIndirection(alternatives, source, node, nodeAt(node, 1)),
	},
	{
		rule: 'select_no_parens',
		alternative: 1,
		hash: 'c5a4eb20f521f2e0dd3a65f2ce707cb4587e52979996f73dace95e8fed86348a',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'select_no_parens',
		alternative: 2,
		hash: '428cbce56eca0c7c5ca9af799c351061f1a66c33d5dc4591d14287de118d94ae',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'select_no_parens',
		alternative: 3,
		hash: '05dd5c8f9d3479a1169749c830e26a7b30a19610d2ba1a185cb9551e95151eed',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'select_no_parens',
		alternative: 4,
		hash: '2539bfe33d2a2e253d8e6ad94c990b46bf0dec9c23e3a5d2b1afd7244a0b28e8',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'select_no_parens',
		alternative: 5,
		hash: '220329997c824131cf4a33f690b080616264ddde0596a339fb5e70aafbf6c2bc',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'select_no_parens',
		alternative: 6,
		hash: '23026cb51f95468632c0c9373afcfb49fb3768779e7ef889d45a71f720664d15',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'select_no_parens',
		alternative: 7,
		hash: 'f95aae9983a7346c413a1b2268da4d56570f4ea1b3a9628b77ddd9d6d49e226d',
		helpers: helpers('insertSelectOptions'),
		check: checkSelectOptions,
	},
	{
		rule: 'limit_clause',
		alternative: 1,
		hash: '40c2ec98a2c2c9c9a0c1cb9a3370173ba24cdc2048cff86f66261bba3296ea10',
		helpers: none,
		check: always('LIMIT #,# syntax is not supported', syntaxError, 0, {
			hint: 'Use separate LIMIT and OFFSET clauses.',
		}),
	},
	{
		rule: 'xmltable_column_el',
		alternative: 1,
		hash: '36a929b9ba3375b84a4b7f13aaf52a2e6b86004e0008ace1e4f5fdc5ea794d9a',
		helpers: none,
		check: checkXmlTableColumn,
	},
	{
		rule: 'xmltable_column_option_el',
		alternative: 0,
		hash: '57852b4085e3156bb4e7bc0ff8ca2e46efbac41d4ec13dfbeb2db435aca6bbba',
		helpers: none,
		check: (source, node) => {
			const name = wordOf(source, node.children[0]);
			return name === '__pg__is_not_null'
				? checkError(node, child(node, 0), `option name "${name}" cannot be used in XMLTABLE`, syntaxError)
				: undefined;
		},
	},
	{
		rule: 'json_table',
		alternative: 0,
		hash: 'df1592eb1e2230d939d64ee60a9c1dc0a5a91d13c4b5d23b70537a53ac037ae7',
		helpers: none,
		check: (_source, node, alternatives) => {
			const path = nodeAt(node, 4);
			return isStringConstant(alternatives, path)
				? undefined
				: checkError(
					node,
					path,
					'only string constants are supported in JSON_TABLE path specification',
					featureNotSupported,
				);
		},
	},
	{
		rule: 'opt_float',
		alternative: 0,
		hash: '63551e7e78a1a97197471b1bb789330337cb37cf6cc269116c30cea5f1ddd9f2',
		helpers: none,
		check: (source, node) => {
			const precision = integerOf(source, node.children[1]);
			if (precision < 1) {
				return checkError(
					node,
					child(node, 1),
					'precision for type float must be at least 1 bit',
					invalidParameterValue,
				);
			}
			if (precision > 53) {
				return checkError(
					node,
					child(node, 1),
					'precision for type float must be less than 54 bits',
					invalidParameterValue,
				);
			}
			return undefined;
		},
	},
	{
		rule: 'a_expr',
		alternative: 41,
		hash: 'f534f26252ff814e3a7cb8dab6525f451151ce4ba3d015e9be1404d6029d659a',
		helpers: none,
		check: checkOverlaps,
	},
	{
		rule: 'a_expr',
		alternative: 60,
		hash: '59f95fe15ca862c6e28b531a2ee793563611f06d20b3bfead372239155da0f40',
		helpers: none,
		check: always('UNIQUE predicate is not yet implemented', featureNotSupported, 0),
	},
	{
		rule: 'c_expr',
		alternative: 2,
		hash: 'c72a1946be56b4823a7541fbcdfa1d83cd58be8e278c9b22ce1803be0e056387',
		helpers: helpers('check_indirection'),
		check: (source, node, alternatives) => checkIndirection(alternatives, source, node, nodeAt(node, 1)),
	},
	{
		rule: 'c_expr',
		alternative: 3,
		hash: '740523c54296f97b6abea9b1b5335e5580b61c756c8429a018a0a6140f195f23',
		helpers: helpers('check_indirection'),
		check: (source, node, alternatives) => checkIndirection(alternatives, source, node, nodeAt(node, 3)),
	},
	{
		rule: 'c_expr',
		alternative: 7,
		hash: 'd52316c0995179f30de705477ed53914815a0a3690466d045e3c27ef3d926d4d',
		helpers: helpers('check_indirection'),
		check: (source, node, alternatives) => checkIndirection(alternatives, source, node, nodeAt(node, 1)),
	},
	{
		rule: 'func_expr',
		alternative: 0,
		hash: '32574107da5b896bb2425c0eea74ab94813de6c640b16c30b019bf57c3f868f4',
		helpers: none,
		check: checkWithinGroup,
	},
	{
		rule: 'frame_extent',
		alternative: 0,
		hash: '87f8545f2d58799fb4a7e4a6389c0948dfff8ecfeb21a442cf3e0ede1d8924db',
		helpers: none,
		check: (_source, node, alternatives) => {
			const bound = alternativeOf(alternatives, nodeAt(node, 0));
			if (bound === unboundedFollowing) {
				return checkError(node, node, 'frame start cannot be UNBOUNDED FOLLOWING', windowingError);
			}
			if (bound === offsetFollowing) {
				return checkError(node, node, 'frame starting from following row cannot end with current row', windowingError);
			}
			return undefined;
		},
	},
	{
		rule: 'frame_extent',
		alternative: 1,
		hash: 'dcbe794e4076e088259d1fdb056d2c606a79e2280c1f1b8e502c0077d13ff783',
		helpers: none,
		check: checkFrameBetween,
	},
	{
		rule: 'columnref',
		alternative: 1,
		hash: 'b57cec1deae41ace74a7d5f411acecbdd9c2f7f7b6d910a7842fb3023ba84240',
		helpers: helpers('makeColumnRef', 'check_indirection'),
		check: (source, node, alternatives) => checkIndirection(alternatives, source, node, nodeAt(node, 1)),
	},
	{
		rule: 'json_format_clause',
		alternative: 0,
		hash: '009c6e53504316bc5eccd58116ff13136c5014a62516228a766943485ec28dee',
		helpers: none,
		check: (source, node) => {
			const encoding = wordOf(source, node.children[3]);
			if (['utf8', 'utf16', 'utf32'].some((word) => isSameWordIgnoringCase(encoding, word))) return undefined;
			return checkError(node, child(node, 3), `unrecognized JSON encoding: ${encoding}`, invalidParameterValue);
		},
	},
	{
		rule: 'qualified_name',
		alternative: 1,
		hash: '5e4b0ace8e28ea8a29645f91238bed7bce68ac810bad77c267f0dd851fd85a91',
		helpers: helpers('makeRangeVarFromQualifiedName', 'check_qualified_name'),
		check: (source, node, alternatives) => checkQualifiedName(alternatives, source, node, 0, 1),
	},
	{
		rule: 'func_name',
		alternative: 1,
		hash: '4fe220e55d17913a00a9ec002e949ff79a34f065da83065e4b921e5cb6bb7114',
		helpers: helpers('check_func_name'),
		check: checkFunctionName,
	},
	{
		rule: 'AexprConst',
		alternative: 6,
		hash: '6ca2428b176a0ac7438776233669435c1fc6d2c17cd90150ec1eac7f72e92485',
		helpers: none,
		check: checkTypeModifierConstant,
	},
	{
		rule: 'columnDef',
		alternative: 0,
		hash: '0e211543b4728f49b2906b6837caf7cacb83955d37bf4757b84eb194c4fcf7d5',
		helpers: helpers('SplitColQualList'),
		check: (_source, node, alternatives) => checkColumnQualifiers(alternatives, node, 5),
	},
	{
		rule: 'ColConstraintElem',
		alternative: 7,
		hash: 'a852f413108461f82078c1114dea01b9888a34167071ed8aa07eb76322df293e',
		helpers: none,
		check: (_source, node, alternatives) => {
			const when = nodeAt(node, 1);
			return alternativeOf(alternatives, when) === 0
				? undefined
				: checkError(node, when, 'for a generated column, GENERATED ALWAYS must be specified', syntaxError);
		},
	},
	{
		rule: 'RowSecurityDefaultPermissive',
		alternative: 0,
		hash: 'eb091a67028062b60562ca6d6ea1a38490bd94b080255b5a8c66fc5febf68e1d',
		helpers: none,
		check: (source, node) => {
			const option = wordOf(source, node.children[1]);
			if (option === 'permissive' || option === 'restrictive') return undefined;
			return checkError(node, child(node, 1), `unrecognized row security option "${option}"`, syntaxError, {
				hint: 'Only PERMISSIVE or RESTRICTIVE policies are supported currently.',
			});
		},
	},
	{
		rule: 'RoleSpec',
		alternative: 0,
		hash: '0e65a406817abfc48ebef64125845aef944cef07ba6e2c0f6edc1ddd9d7ba413',
		helpers: none,
		check: (
			source,
			node,
		) => (wordOf(source, node) === 'none'
			? checkError(node, node, 'role name "none" is reserved', reservedName)
			: undefined),
	},
];
