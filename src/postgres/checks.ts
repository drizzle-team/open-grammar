import type { CheckError, GrammarCheck } from '../core/dialect.ts';
import type { CstElement, CstNode, CstToken } from '../core/types.ts';
import {
	alternativeOf,
	childrenOfKind,
	expressionLocation,
	firstToken,
	hasTokens,
	integerOf,
	isNode,
	nextTokenAfter,
	nodeAt,
	tokensOf,
	valueOf,
	wordOf,
} from './cst-helpers.ts';

/*
 * The grammar checks of gram.y: the errors that the C actions of the grammar raise for SQL that fits the grammar.
 * Each check runs when the parser builds the node of its production, as the action runs when Bison reduces it.
 */

const syntaxError = '42601';
const featureNotSupported = '0A000';
const invalidParameterValue = '22023';
const duplicateObject = '42710';
const windowingError = '42P20';
const reservedName = '42939';

interface ErrorExtras {
	readonly detail?: string;
	readonly hint?: string;
}

/**
 * An error at the location of `at`, as parser_errposition gives it. If `at` has no tokens, Postgres reports
 * no position, and the error covers `node`.
 */
function errorAt(node: CstNode, at: CstElement, message: string, code: string, extras?: ErrorExtras): CheckError {
	const target = hasTokens(at) ? at : node;
	return { kind: 'check', message, code, start: target.start, end: target.end, ...extras };
}

/** An error at a raw offset, for a location that Postgres keeps in a parse node. */
function errorAtOffset(offset: number, end: number, message: string, code: string, extras?: ErrorExtras): CheckError {
	return { kind: 'check', message, code, start: offset, end, ...extras };
}

/**
 * The error of parser_yyerror: the message with the token that the lexer read last.
 * When the parser has read the next token to decide the reduction, that is the token after the node.
 */
function scannerError(source: string, message: string, token: { readonly start: number; readonly end: number } | undefined): CheckError {
	if (token === undefined) {
		return { kind: 'check', message: `${message} at end of input`, code: syntaxError, start: source.length, end: source.length };
	}
	return { kind: 'check', message: `${message} at or near "${source.slice(token.start, token.end)}"`, code: syntaxError, start: token.start, end: token.end };
}

function scannerErrorAfter(source: string, node: CstNode, message: string): CheckError {
	return scannerError(source, message, nextTokenAfter(source, node.end));
}

function child(node: CstNode, index: number): CstElement {
	return node.children[index];
}

/** check_indirection: a `.*` must be the last element of an indirection list. */
function hasStarBeforeEnd(indirection: CstNode): boolean {
	const elements = indirection.children;
	for (let index = 0; index < elements.length - 1; index++) {
		const element = elements[index];
		if (isNode(element) && alternativeOf(element) === 1) return true;
	}
	return false;
}

function checkIndirection(source: string, node: CstNode, indirection: CstNode): CheckError | undefined {
	return hasStarBeforeEnd(indirection) ? scannerErrorAfter(source, node, 'improper use of "*"') : undefined;
}

/** check_qualified_name and check_func_name: every element of the indirection must be `.name`. */
function hasNonNameElement(indirection: CstNode): boolean {
	for (const element of indirection.children) {
		if (isNode(element) && alternativeOf(element) !== 0) return true;
	}
	return false;
}

/** The names of `.name` elements in an indirection or attrs list. */
function dottedNames(source: string, list: CstNode): string[] {
	const names: string[] = [];
	for (const element of list.children) {
		if (!isNode(element)) continue;
		names.push(wordOf(source, element.kind === 'indirection_el' ? element.children[1] : element));
	}
	return names;
}

function tooManyDottedNames(node: CstNode, at: CstElement, names: readonly string[]): CheckError {
	return errorAt(node, at, `improper qualified name (too many dotted names): ${names.join('.')}`, syntaxError);
}

/**
 * makeRangeVarFromQualifiedName, for `ColId indirection` at the given child indexes.
 * If the node ends with a token after which the parser reduces without reading the next token, the scanner error names that token.
 */
function checkQualifiedName(source: string, node: CstNode, nameIndex: number, indirectionIndex: number, isReducedAtLastToken = false): CheckError | undefined {
	const indirection = nodeAt(node, indirectionIndex);
	if (hasNonNameElement(indirection)) {
		if (isReducedAtLastToken) return scannerError(source, 'syntax error', tokensOf(node).at(-1));
		return scannerErrorAfter(source, node, 'syntax error');
	}
	if (indirection.children.length <= 2) return undefined;
	const name = child(node, nameIndex);
	return tooManyDottedNames(node, name, [wordOf(source, name), ...dottedNames(source, indirection)]);
}

/** makeRangeVarFromAnyName: an any_name with more than three parts. */
function checkAnyName(source: string, node: CstNode, index: number): CheckError | undefined {
	const anyName = nodeAt(node, index);
	if (anyName.children.length < 2) return undefined;
	const names = [wordOf(source, anyName.children[0]), ...dottedNames(source, nodeAt(anyName, 1))];
	return names.length > 3 ? tooManyDottedNames(node, anyName, names) : undefined;
}

const attributeNotDeferrable = 0x01;
const attributeDeferrable = 0x02;
const attributeInitiallyImmediate = 0x04;
const attributeInitiallyDeferred = 0x08;
const attributeNotValid = 0x10;
const attributeNoInherit = 0x20;
const attributeNotEnforced = 0x40;
const attributeEnforced = 0x80;

/** The attribute bits of one ConstraintAttributeElem. Its alternatives are in the order of the bits. */
function attributeBit(element: CstNode): number {
	return 1 << alternativeOf(element);
}

function attributeBits(spec: CstNode): number {
	let bits = 0;
	for (const element of spec.children) {
		if (isNode(element)) bits |= attributeBit(element);
	}
	return bits;
}

interface AttributeSupport {
	readonly isDeferrableAllowed: boolean;
	readonly isInitiallyDeferredAllowed: boolean;
	readonly isEnforcedAllowed: boolean;
	readonly isNotValidAllowed: boolean;
	readonly isNoInheritAllowed: boolean;
}

/** processCASbits: an error for an attribute that the constraint type does not take. */
function checkAttributes(node: CstNode, specIndex: number, constraintType: string, support: AttributeSupport): CheckError | undefined {
	const spec = child(node, specIndex);
	if (!isNode(spec)) return undefined;
	const bits = attributeBits(spec);
	const fail = (marking: string): CheckError => errorAt(node, spec, `${constraintType} constraints cannot be marked ${marking}`, featureNotSupported);
	if (bits & (attributeDeferrable | attributeInitiallyDeferred) && !support.isDeferrableAllowed) return fail('DEFERRABLE');
	if (bits & attributeInitiallyDeferred && !support.isInitiallyDeferredAllowed) return fail('DEFERRABLE');
	if (bits & attributeNotValid && !support.isNotValidAllowed) return fail('NOT VALID');
	if (bits & attributeNoInherit && !support.isNoInheritAllowed) return fail('NO INHERIT');
	if (bits & attributeNotEnforced && !support.isEnforcedAllowed) return fail('NOT ENFORCED');
	if (bits & attributeEnforced && !support.isEnforcedAllowed) return fail('ENFORCED');
	return undefined;
}

function support(deferrable: boolean, initiallyDeferred: boolean, enforced: boolean, notValid: boolean, noInherit: boolean): AttributeSupport {
	return {
		isDeferrableAllowed: deferrable,
		isInitiallyDeferredAllowed: initiallyDeferred,
		isEnforcedAllowed: enforced,
		isNotValidAllowed: notValid,
		isNoInheritAllowed: noInherit,
	};
}

const checkConstraintSupport = support(false, false, true, true, true);
const notNullSupport = support(false, false, false, true, true);
const indexConstraintSupport = support(true, true, false, false, false);
const foreignKeySupport = support(true, true, true, true, false);
const domainCheckSupport = support(false, false, false, true, true);
const domainNotNullSupport = support(false, false, false, false, false);

function checkConstraintAttributeSpec(_source: string, node: CstNode): CheckError | undefined {
	const elements = childrenOfKind(node, 'ConstraintAttributeElem');
	const last = elements[elements.length - 1];
	const bits = attributeBits(node);
	if ((bits & (attributeNotDeferrable | attributeInitiallyDeferred)) === (attributeNotDeferrable | attributeInitiallyDeferred)) {
		return errorAt(node, last, 'constraint declared INITIALLY DEFERRED must be DEFERRABLE', syntaxError);
	}
	if (
		(bits & (attributeNotDeferrable | attributeDeferrable)) === (attributeNotDeferrable | attributeDeferrable) ||
		(bits & (attributeInitiallyImmediate | attributeInitiallyDeferred)) === (attributeInitiallyImmediate | attributeInitiallyDeferred) ||
		(bits & (attributeNotEnforced | attributeEnforced)) === (attributeNotEnforced | attributeEnforced)
	) {
		return errorAt(node, last, 'conflicting constraint properties', syntaxError);
	}
	return undefined;
}

function checkCreateConstraintTrigger(_source: string, node: CstNode): CheckError | undefined {
	const spec = nodeAt(node, 10);
	const bits = attributeBits(spec);
	const fail = (marking: string): CheckError => errorAt(node, spec, `constraint triggers cannot be marked ${marking}`, featureNotSupported);
	if (bits & attributeNotValid) return fail('NOT VALID');
	if (bits & attributeNoInherit) return fail('NO INHERIT');
	if (bits & attributeNotEnforced) return fail('NOT ENFORCED');
	if (hasTokens(child(node, 1))) return errorAt(node, child(node, 0), 'CREATE OR REPLACE CONSTRAINT TRIGGER is not supported', featureNotSupported);
	return undefined;
}

function checkAlterConstraint(_source: string, node: CstNode): CheckError | undefined {
	const spec = nodeAt(node, 3);
	if (attributeBits(spec) & attributeNotValid) return errorAt(node, spec, 'constraints cannot be altered to be NOT VALID', featureNotSupported);
	return undefined;
}

/** SplitColQualList: at most one COLLATE clause in a ColQualList. */
function checkColumnQualifiers(node: CstNode, index: number): CheckError | undefined {
	let hasCollate = false;
	for (const constraint of childrenOfKind(nodeAt(node, index), 'ColConstraint')) {
		if (alternativeOf(constraint) !== 3) continue;
		if (hasCollate) return errorAt(node, constraint, 'multiple COLLATE clauses not allowed', syntaxError);
		hasCollate = true;
	}
	return undefined;
}

const argumentModeDefault = 0;
const argumentModeIn = 1;
const argumentModeOut = 2;
const argumentModeInOut = 3;
const argumentModeVariadic = 4;

/** The mode of a func_arg. The alternatives of arg_class are IN, OUT, INOUT, IN OUT and VARIADIC. */
function argumentMode(functionArgument: CstNode): number {
	const argumentClass = childrenOfKind(functionArgument, 'arg_class')[0];
	if (argumentClass === undefined) return argumentModeDefault;
	return [argumentModeIn, argumentModeOut, argumentModeInOut, argumentModeInOut, argumentModeVariadic][alternativeOf(argumentClass)];
}

function isOutputArgument(functionArgument: CstNode): boolean {
	const mode = argumentMode(functionArgument);
	return mode !== argumentModeDefault && mode !== argumentModeIn && mode !== argumentModeVariadic;
}

const typeNameAliases: Readonly<Record<string, string>> = {
	INT_P: 'pg_catalog.int4',
	INTEGER: 'pg_catalog.int4',
	SMALLINT: 'pg_catalog.int2',
	BIGINT: 'pg_catalog.int8',
	REAL: 'pg_catalog.float4',
	FLOAT_P: 'pg_catalog.float8',
	DOUBLE_P: 'pg_catalog.float8',
	PRECISION: '',
	DECIMAL_P: 'pg_catalog.numeric',
	DEC: 'pg_catalog.numeric',
	NUMERIC: 'pg_catalog.numeric',
	BOOLEAN_P: 'pg_catalog.bool',
};

/**
 * A text form of a func_type for the comparison that equal() does on two TypeName nodes.
 * The keyword types become their names in pg_catalog, so INTEGER equals INT but not the plain name int4.
 * Other spellings of one type, such as FLOAT(53) and DOUBLE PRECISION, compare as different.
 */
function typeKey(source: string, functionType: CstElement): string {
	return tokensOf(functionType)
		.map((token) => typeNameAliases[token.kind] ?? valueOf(source, token))
		.filter((part) => part !== '')
		.join(' ');
}

/** makeOrderedSetArgs: a VARIADIC direct argument needs one VARIADIC aggregated argument of the same type. */
function checkOrderedSetArguments(source: string, node: CstNode): CheckError | undefined {
	const direct = childrenOfKind(nodeAt(node, 1), 'aggr_arg');
	const ordered = childrenOfKind(nodeAt(node, 4), 'aggr_arg');
	const lastDirect = nodeAt(direct[direct.length - 1], 0);
	if (argumentMode(lastDirect) !== argumentModeVariadic) return undefined;
	const firstOrdered = nodeAt(ordered[0], 0);
	const lastDirectType = lastDirect.children[lastDirect.children.length - 1];
	const firstOrderedType = firstOrdered.children[firstOrdered.children.length - 1];
	if (ordered.length !== 1 || argumentMode(firstOrdered) !== argumentModeVariadic || typeKey(source, lastDirectType) !== typeKey(source, firstOrderedType)) {
		return errorAt(
			node,
			firstOrdered,
			'an ordered-set aggregate with a VARIADIC direct argument must have one VARIADIC aggregated argument of the same data type',
			featureNotSupported,
		);
	}
	return undefined;
}

/** mergeTableFuncParameters: no OUT or INOUT arguments in a function that returns TABLE. */
function checkTableFunctionArguments(_source: string, node: CstNode): CheckError | undefined {
	const list = childrenOfKind(nodeAt(node, 4), 'func_args_with_defaults_list')[0];
	if (list === undefined) return undefined;
	for (const argument of childrenOfKind(list, 'func_arg_with_default')) {
		const functionArgument = nodeAt(argument, 0);
		if (isOutputArgument(functionArgument)) {
			return errorAt(node, functionArgument, "OUT and INOUT arguments aren't allowed in TABLE functions", syntaxError);
		}
	}
	return undefined;
}

function checkFunctionName(source: string, node: CstNode): CheckError | undefined {
	return hasNonNameElement(nodeAt(node, 1)) ? scannerErrorAfter(source, node, 'syntax error') : undefined;
}

/** func_expr: the order clause of WITHIN GROUP and of the aggregate arguments share a field. */
function checkWithinGroup(_source: string, node: CstNode): CheckError | undefined {
	const withinGroup = child(node, 1);
	if (!hasTokens(withinGroup)) return undefined;
	const application = nodeAt(node, 0);
	const alternative = alternativeOf(application);
	const sort = childrenOfKind(application, 'opt_sort_clause')[0];
	if (sort !== undefined && hasTokens(sort)) return errorAt(node, withinGroup, 'cannot use multiple ORDER BY clauses with WITHIN GROUP', syntaxError);
	if (alternative === 5) return errorAt(node, withinGroup, 'cannot use DISTINCT with WITHIN GROUP', syntaxError);
	if (alternative === 2 || alternative === 3) return errorAt(node, withinGroup, 'cannot use VARIADIC with WITHIN GROUP', syntaxError);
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

function nonEmpty(element: CstElement | undefined): CstNode | undefined {
	return isNode(element) && hasTokens(element) ? element : undefined;
}

function clausesOf(node: CstNode): SelectClauses | undefined {
	const at = (index: number): CstNode | undefined => nonEmpty(node.children[index]);
	switch (alternativeOf(node)) {
		case 1:
			return { selectClause: nodeAt(node, 0), sort: at(1), locking: undefined, limit: undefined, withClause: undefined };
		case 2:
			return { selectClause: nodeAt(node, 0), sort: at(1), locking: at(2), limit: at(3), withClause: undefined };
		case 3:
			return { selectClause: nodeAt(node, 0), sort: at(1), locking: at(3), limit: at(2), withClause: undefined };
		case 4:
			return { selectClause: nodeAt(node, 1), sort: undefined, locking: undefined, limit: undefined, withClause: at(0) };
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

interface LimitParts {
	readonly offset: CstNode | undefined;
	readonly limit: CstNode | undefined;
	/** The WITH of WITH TIES. */
	readonly withTies: CstToken | undefined;
}

function limitPartsOf(limitNode: CstNode): LimitParts {
	const selectLimit = limitNode.kind === 'opt_select_limit' ? nodeAt(limitNode, 0) : limitNode;
	const offset = childrenOfKind(selectLimit, 'offset_clause')[0];
	const limit = childrenOfKind(selectLimit, 'limit_clause')[0];
	let withTies: CstToken | undefined;
	if (limit !== undefined) {
		const alternative = alternativeOf(limit);
		if (alternative === 3 || alternative === 5) withTies = limit.children[limit.children.length - 2] as CstToken;
	}
	return { offset, limit, withTies };
}

function hasSkipLocked(locking: CstNode | undefined): boolean {
	if (locking === undefined) return false;
	const clause = locking.kind === 'opt_for_locking_clause' ? nodeAt(locking, 0) : locking;
	const items = childrenOfKind(clause, 'for_locking_items')[0];
	if (items === undefined) return false;
	for (const item of childrenOfKind(items, 'for_locking_item')) {
		const waitPolicy = nodeAt(item, 2);
		if (alternativeOf(waitPolicy) === 1) return true;
	}
	return false;
}

/** The options of the SelectStmt that a select_clause gives, after all inner levels of parentheses. */
function selectOptionsOf(selectClause: CstNode): SelectOptions {
	let current: CstElement = selectClause.children[0];
	while (isNode(current) && current.kind === 'select_with_parens') current = current.children[1];
	if (!isNode(current) || current.kind !== 'select_no_parens') return emptySelectOptions();
	const clauses = clausesOf(current);
	if (clauses === undefined) return emptySelectOptions();
	const options = selectOptionsOf(clauses.selectClause);
	const limitParts = clauses.limit === undefined ? undefined : limitPartsOf(clauses.limit);
	if (clauses.sort !== undefined) options.hasSort = true;
	if (hasSkipLocked(clauses.locking)) options.hasSkipLocked = true;
	if (limitParts?.offset !== undefined) options.hasOffset = true;
	if (limitParts?.limit !== undefined) options.hasLimit = true;
	if (clauses.withClause !== undefined) options.hasWith = true;
	return options;
}

/** The error for a second ORDER BY, at the first sort expression that has a location, as exprLocation gives it for a list. */
function multipleOrderByError(node: CstNode, sort: CstNode): CheckError {
	const sortClause = sort.kind === 'opt_sort_clause' ? nodeAt(sort, 0) : sort;
	const expressions = childrenOfKind(nodeAt(sortClause, 2), 'sortby').map((sortBy) => sortBy.children[0]);
	for (const expression of expressions) {
		const location = expressionLocation(expression);
		if (location >= 0) return errorAtOffset(location, expression.end, 'multiple ORDER BY clauses not allowed', syntaxError);
	}
	return errorAt(node, sortClause, 'multiple ORDER BY clauses not allowed', syntaxError);
}

/** insertSelectOptions: the clauses of one level must not repeat the clauses of an inner level in parentheses. */
function checkSelectOptions(_source: string, node: CstNode): CheckError | undefined {
	const clauses = clausesOf(node);
	if (clauses === undefined) return undefined;
	const inner = selectOptionsOf(clauses.selectClause);
	if (clauses.sort !== undefined && inner.hasSort) return multipleOrderByError(node, clauses.sort);
	const hasSort = inner.hasSort || clauses.sort !== undefined;
	const isSkipLocked = inner.hasSkipLocked || hasSkipLocked(clauses.locking);
	if (clauses.limit !== undefined) {
		const parts = limitPartsOf(clauses.limit);
		if (parts.offset !== undefined && inner.hasOffset) return errorAt(node, parts.offset, 'multiple OFFSET clauses not allowed', syntaxError);
		if (parts.limit !== undefined && inner.hasLimit) return errorAt(node, firstToken(parts.limit)!, 'multiple LIMIT clauses not allowed', syntaxError);
		if (parts.withTies !== undefined) {
			if (!hasSort) return errorAt(node, parts.withTies, 'WITH TIES cannot be specified without ORDER BY clause', syntaxError);
			if (isSkipLocked) return errorAt(node, parts.withTies, 'SKIP LOCKED and WITH TIES options cannot be used together', syntaxError);
		}
	}
	if (clauses.withClause !== undefined && inner.hasWith) {
		return errorAt(node, firstToken(clauses.withClause)!, 'multiple WITH clauses not allowed', syntaxError);
	}
	return undefined;
}

/** PLpgSQL_Expr: WITH TIES needs ORDER BY. */
function checkPlpgsqlExpression(_source: string, node: CstNode): CheckError | undefined {
	const limit = nonEmpty(node.children[8]);
	if (limit === undefined) return undefined;
	const parts = limitPartsOf(limit);
	if (parts.withTies !== undefined && !hasTokens(child(node, 7))) {
		return errorAt(node, parts.withTies, 'WITH TIES cannot be specified without ORDER BY clause', syntaxError);
	}
	return undefined;
}

const publicationTable = 0;
const publicationTablesInSchema = 1;
const publicationTablesInCurrentSchema = 2;
const publicationContinuation = 3;

/** The fields of a PublicationObjSpec node that preprocess_pubobj_list reads. */
interface PublicationObject {
	readonly type: number;
	readonly hasName: boolean;
	readonly hasTable: boolean;
	readonly hasColumns: boolean;
	readonly hasWhere: boolean;
	/** The location field. TABLE and extended_relation_expr objects do not set it, so it stays 0. */
	readonly location: number;
	readonly end: number;
}

function publicationObjectOf(spec: CstNode): PublicationObject {
	const alternative = alternativeOf(spec);
	const optional = (kind: string): boolean => {
		const found = childrenOfKind(spec, kind)[0];
		return found !== undefined && hasTokens(found);
	};
	const hasColumns = optional('opt_column_list');
	const hasWhere = optional('OptWhereClause');
	const at = (index: number): { location: number; end: number } => ({ location: spec.children[index].start, end: spec.children[index].end });
	switch (alternative) {
		case 0:
			return { type: publicationTable, hasName: false, hasTable: true, hasColumns, hasWhere, location: 0, end: 0 };
		case 1:
			return { type: publicationTablesInSchema, hasName: true, hasTable: false, hasColumns: false, hasWhere: false, ...at(3) };
		case 2:
			return { type: publicationTablesInCurrentSchema, hasName: false, hasTable: false, hasColumns: false, hasWhere: false, ...at(3) };
		case 3: {
			const hasTable = hasColumns || hasWhere;
			return { type: publicationContinuation, hasName: !hasTable, hasTable, hasColumns, hasWhere, ...at(0) };
		}
		case 4:
			return { type: publicationContinuation, hasName: false, hasTable: true, hasColumns, hasWhere, ...at(0) };
		case 5:
			return { type: publicationContinuation, hasName: false, hasTable: true, hasColumns, hasWhere, location: 0, end: 0 };
		default:
			return { type: publicationContinuation, hasName: false, hasTable: false, hasColumns: false, hasWhere: false, ...at(0) };
	}
}

function publicationError(object: PublicationObject, message: string, extras?: ErrorExtras): CheckError {
	return errorAtOffset(object.location, object.end, message, syntaxError, extras);
}

/** preprocess_pubobj_list, on the pub_obj_list at the given child index. */
function checkPublicationObjects(node: CstNode, index: number): CheckError | undefined {
	const objects = childrenOfKind(nodeAt(node, index), 'PublicationObjSpec').map(publicationObjectOf);
	if (objects[0].type === publicationContinuation) {
		return publicationError(objects[0], 'invalid publication object list', {
			detail: 'One of TABLE or TABLES IN SCHEMA must be specified before a standalone table or schema name.',
		});
	}
	let previousType = publicationContinuation;
	for (const object of objects) {
		let type = object.type === publicationContinuation ? previousType : object.type;
		if (type === publicationTable) {
			if (!object.hasName && !object.hasTable) return publicationError(object, 'invalid table name');
		} else if (type === publicationTablesInSchema || type === publicationTablesInCurrentSchema) {
			if (object.hasTable && object.hasWhere) return publicationError(object, 'WHERE clause not allowed for schema');
			if (object.hasTable && object.hasColumns) return publicationError(object, 'column specification not allowed for schema');
			if (object.hasName) type = publicationTablesInSchema;
			else if (!object.hasTable) type = publicationTablesInCurrentSchema;
			else return publicationError(object, 'invalid schema name');
		}
		previousType = type;
	}
	return undefined;
}

/** preprocess_pub_all_objtype_list: ALL TABLES and ALL SEQUENCES at most once each. */
function checkPublicationAllObjects(node: CstNode, index: number): CheckError | undefined {
	let isTablesSeen = false;
	let isSequencesSeen = false;
	for (const spec of childrenOfKind(nodeAt(node, index), 'PublicationAllObjSpec')) {
		const isTables = alternativeOf(spec) === 0;
		if (isTables ? isTablesSeen : isSequencesSeen) {
			return errorAt(node, spec, 'invalid publication object list', syntaxError, {
				detail: `${isTables ? 'ALL TABLES' : 'ALL SEQUENCES'} can be specified only once.`,
			});
		}
		if (isTables) isTablesSeen = true;
		else isSequencesSeen = true;
	}
	return undefined;
}

const roleOptions = new Set([
	'superuser',
	'nosuperuser',
	'createrole',
	'nocreaterole',
	'replication',
	'noreplication',
	'createdb',
	'nocreatedb',
	'login',
	'nologin',
	'bypassrls',
	'nobypassrls',
	'noinherit',
]);

/** The sequence options that ALTER COLUMN ... SET does not take, by their first keyword. */
const unsupportedIdentityOptions = new Map([
	['AS', 'as'],
	['RESTART', 'restart'],
	['OWNED', 'owned_by'],
]);

/** pg_strcasecmp for ASCII words. */
function isSameWordIgnoringCase(word: string, lowerCaseWord: string): boolean {
	return word.replace(/[A-Z]/g, (letter) => letter.toLowerCase()) === lowerCaseWord;
}

function checkPartitionBound(source: string, node: CstNode): CheckError | undefined {
	let isModulusSeen = false;
	let isRemainderSeen = false;
	for (const element of childrenOfKind(nodeAt(node, 4), 'hash_partbound_elem')) {
		const name = wordOf(source, element.children[0]);
		if (name === 'modulus') {
			if (isModulusSeen) return errorAt(node, element, 'modulus for hash partition provided more than once', duplicateObject);
			isModulusSeen = true;
		} else if (name === 'remainder') {
			if (isRemainderSeen) return errorAt(node, element, 'remainder for hash partition provided more than once', duplicateObject);
			isRemainderSeen = true;
		} else {
			return errorAt(node, element, `unrecognized hash partition bound specification "${name}"`, syntaxError);
		}
	}
	if (!isModulusSeen) return errorAt(node, child(node, 2), 'modulus for hash partition must be specified', syntaxError);
	if (!isRemainderSeen) return errorAt(node, child(node, 2), 'remainder for hash partition must be specified', syntaxError);
	return undefined;
}

function checkXmlTableColumn(source: string, node: CstNode): CheckError | undefined {
	let isDefaultSeen = false;
	let isPathSeen = false;
	let isNullabilitySeen = false;
	for (const option of childrenOfKind(nodeAt(node, 2), 'xmltable_column_option_el')) {
		const alternative = alternativeOf(option);
		const name = alternative === 0 ? wordOf(source, option.children[0]) : alternative === 1 ? 'default' : alternative === 4 ? 'path' : '__pg__is_not_null';
		if (name === 'default') {
			if (isDefaultSeen) return errorAt(node, option, 'only one DEFAULT value is allowed', syntaxError);
			isDefaultSeen = true;
		} else if (name === 'path') {
			if (isPathSeen) return errorAt(node, option, 'only one PATH value per column is allowed', syntaxError);
			isPathSeen = true;
		} else if (name === '__pg__is_not_null') {
			if (isNullabilitySeen) {
				return errorAt(node, option, `conflicting or redundant NULL / NOT NULL declarations for column "${wordOf(source, node.children[0])}"`, syntaxError);
			}
			isNullabilitySeen = true;
		} else {
			return errorAt(node, option, `unrecognized column option "${name}"`, syntaxError);
		}
	}
	return undefined;
}

/** The a_expr of json_table must be a string constant, maybe in parentheses. */
function isStringConstant(expression: CstNode): boolean {
	let current: CstElement = expression;
	for (;;) {
		if (!isNode(current) || current.children.length === 0) return false;
		if (current.kind === 'a_expr' && current.children.length === 1) {
			current = current.children[0];
		} else if (current.kind === 'c_expr' && alternativeOf(current) === 3 && !hasTokens(current.children[3])) {
			current = current.children[1];
		} else if (current.kind === 'c_expr' && alternativeOf(current) === 1) {
			return alternativeOf(nodeAt(current, 0)) === 2;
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

function checkFrameBetween(_source: string, node: CstNode): CheckError | undefined {
	const start = alternativeOf(nodeAt(node, 1));
	const end = alternativeOf(nodeAt(node, 3));
	if (start === unboundedFollowing) return errorAt(node, child(node, 1), 'frame start cannot be UNBOUNDED FOLLOWING', windowingError);
	if (end === unboundedPreceding) return errorAt(node, child(node, 3), 'frame end cannot be UNBOUNDED PRECEDING', windowingError);
	if (start === currentRow && end === offsetPreceding) {
		return errorAt(node, child(node, 3), 'frame starting from current row cannot have preceding rows', windowingError);
	}
	if (start === offsetFollowing && (end === offsetPreceding || end === currentRow)) {
		return errorAt(node, child(node, 3), 'frame starting from following row cannot have preceding rows', windowingError);
	}
	return undefined;
}

/** The number of expressions in a `row` node. */
function rowLength(row: CstNode): number {
	switch (alternativeOf(row)) {
		case 0:
			return childrenOfKind(nodeAt(row, 2), 'a_expr').length;
		case 1:
			return 0;
		default:
			return childrenOfKind(nodeAt(row, 1), 'a_expr').length + 1;
	}
}

function checkOverlaps(_source: string, node: CstNode): CheckError | undefined {
	if (rowLength(nodeAt(node, 0)) !== 2) return errorAt(node, child(node, 0), 'wrong number of parameters on left side of OVERLAPS expression', syntaxError);
	if (rowLength(nodeAt(node, 2)) !== 2) return errorAt(node, child(node, 2), 'wrong number of parameters on right side of OVERLAPS expression', syntaxError);
	return undefined;
}

function checkTypeModifierConstant(_source: string, node: CstNode): CheckError | undefined {
	for (const argument of childrenOfKind(nodeAt(node, 2), 'func_arg_expr')) {
		if (alternativeOf(argument) !== 0) return errorAt(node, argument, 'type modifier cannot have parameter name', syntaxError);
	}
	if (hasTokens(child(node, 3))) return errorAt(node, child(node, 3), 'type modifier cannot have ORDER BY', syntaxError);
	return undefined;
}

function checkRoleId(source: string, node: CstNode): CheckError | undefined {
	const spec = nodeAt(node, 0);
	switch (alternativeOf(spec)) {
		case 0:
			return wordOf(source, spec) === 'public' ? errorAt(node, spec, 'role name "public" is reserved', reservedName) : undefined;
		case 1:
			return errorAt(node, spec, 'CURRENT_ROLE cannot be used as a role name here', reservedName);
		case 2:
			return errorAt(node, spec, 'CURRENT_USER cannot be used as a role name here', reservedName);
		default:
			return errorAt(node, spec, 'SESSION_USER cannot be used as a role name here', reservedName);
	}
}

/** opt_interval of a time zone: HOUR, MINUTE or HOUR TO MINUTE. */
function isHourOrMinuteInterval(interval: CstNode): boolean {
	const kinds = tokensOf(interval).map((token) => token.kind).join(' ');
	return kinds === 'HOUR_P' || kinds === 'MINUTE_P' || kinds === 'HOUR_P TO MINUTE_P';
}

type AlternativeCheck = (source: string, node: CstNode) => CheckError | undefined;

/** A production of gram.y whose action raises an error, and the hand port of that action. */
export interface CheckedProduction {
	readonly rule: string;
	readonly alternative: number;
	/** The hash of the production in production-hashes.ts when the check was written. */
	readonly hash: string;
	/** The epilogue functions of gram.y that the check ports, with their hashes in production-hashes.ts. */
	readonly helpers: Readonly<Record<string, string>>;
	readonly check: AlternativeCheck;
}

const helperHash = {
	makeColumnRef: 'bd8b254a1077a559b12b580eb1a2a897fcb8b758289a76f39605b26bf73f6084',
	check_qualified_name: '80c6c469a5337e71828fe82e1ce755ec2eb337f14b72830c1ae29f617e2faa46',
	check_func_name: '0720d93f97f925a571b5b4a75b1c86410e12f7941ba1b5d8f7512ac88b0b8bdb',
	check_indirection: 'afa440376208b197ab9521d7af0828a2aff2149ae8d8278fbcb64ae92c1cceb0',
	makeOrderedSetArgs: 'd4786eb7e08823bf4b763fd92cbd3cf095e33bc93a5579ab3a85f53cf63e570b',
	insertSelectOptions: 'b5b031389a23cc72bdb4af017dbfb76c470de21c48d22529c20fdf940d681389',
	mergeTableFuncParameters: '2fa367c6c49a0af3b03a9e2776fe2b9e7d2a95772e972798b73ea2c93c92f313',
	makeRangeVarFromAnyName: 'c8cd173ee9f44c6976ec0522a2f30e0e012dad0a4519d0bceec4a8cd2bccb491',
	makeRangeVarFromQualifiedName: 'd242d27be79d33fdfe53f1d8256c514c75a185093e092a26ce7a0ce2ec98ec4a',
	SplitColQualList: 'dcaa2d498104cc0dd996493e1833981a4c28323874305cc8853d7655b9073f89',
	processCASbits: '5f6c5be186171a84ed966d19dd2173056ed10020c725f4b6ae5dcab33235ff09',
	parsePartitionStrategy: 'ad4923522f908dc4add0d4e11066ca3efc0d10944a50a579e745ba2e194c04cc',
	preprocess_pub_all_objtype_list: 'c9ba18bb4a91f0a5a5ad9659d4a8ec605dd7df94059e95e2c661f179160e7a50',
	preprocess_pubobj_list: '73602f616e6105f4b02f48ca91bfc41e4e86f47b6fd927eeec04048cef70bd44',
	makeRecursiveViewSelect: '842644329b31bbb6c54317041d9653c306085a1b11c4d0b33a0621980b7b90b8',
} as const;

type HelperName = keyof typeof helperHash;

function helpers(...names: HelperName[]): Readonly<Record<string, string>> {
	const result: Record<string, string> = {};
	for (const name of names) result[name] = helperHash[name];
	return result;
}

const none = helpers();

function always(message: string, code: string, index: number, extras?: ErrorExtras): AlternativeCheck {
	return (_source, node) => errorAt(node, child(node, index), message, code, extras);
}

function attributes(index: number, constraintType: string, allowed: AttributeSupport): AlternativeCheck {
	return (_source, node) => checkAttributes(node, index, constraintType, allowed);
}

function ifNotEmpty(index: number, message: string, code: string): AlternativeCheck {
	return (_source, node) => (hasTokens(child(node, index)) ? errorAt(node, child(node, index), message, code) : undefined);
}

export const checkedProductions: readonly CheckedProduction[] = [
	{
		rule: 'AlterOptRoleElem',
		alternative: 3,
		hash: '083c23490c3604fa0a4c7039e278e17c1b077b8c516184ff97fae476054a8224',
		helpers: none,
		check: always('UNENCRYPTED PASSWORD is no longer supported', featureNotSupported, 0, {
			hint: 'Remove UNENCRYPTED to store the password in encrypted form instead.',
		}),
	},
	{
		rule: 'AlterOptRoleElem',
		alternative: 8,
		hash: 'f616de61b4b8cd04e432619149dd14e5e90630a0857ad4eeabd757d50642eaab',
		helpers: none,
		check: (source, node) => {
			const option = wordOf(source, node);
			return roleOptions.has(option) ? undefined : errorAt(node, node, `unrecognized role option "${option}"`, syntaxError);
		},
	},
	{ rule: 'CreateSchemaStmt', alternative: 2, hash: 'deeb79361ca5fb46d0a265e347ff29e411cdd4b266e58f933defb467b134caf6', helpers: none, check: ifNotEmpty(8, 'CREATE SCHEMA IF NOT EXISTS cannot include schema elements', featureNotSupported) },
	{ rule: 'CreateSchemaStmt', alternative: 3, hash: '55d8c77398aef0f42e6ac719a223412bcda127cf601a8ea4e5b1ef60160fa755', helpers: none, check: ifNotEmpty(6, 'CREATE SCHEMA IF NOT EXISTS cannot include schema elements', featureNotSupported) },
	{ rule: 'set_rest_more', alternative: 3, hash: '7c6f2c251ea4f8dbf177b12aa0a6633c93f332a9355ca66efde3331ea8891341', helpers: none, check: always('current database cannot be changed', featureNotSupported, 1) },
	{
		rule: 'zone_value',
		alternative: 2,
		hash: 'e7e39582740d71d7ff57e8d78787460ad22f9320217d7a490d6a1910d78433ee',
		helpers: none,
		check: (_source, node) => {
			const interval = nodeAt(node, 2);
			if (!hasTokens(interval) || isHourOrMinuteInterval(interval)) return undefined;
			return errorAt(node, interval, 'time zone interval must be HOUR or HOUR TO MINUTE', syntaxError);
		},
	},
	{
		rule: 'alter_table_cmd',
		alternative: 11,
		hash: '9f6ebe5e3eeadbb87c1cbbba7eb98ceafdbdac626978ae4bfb558d4fe68328bb',
		helpers: none,
		check: (source, node) => {
			const value = integerOf(source, node.children[2]);
			if (value > 0 && value <= 32767) return undefined;
			return errorAt(node, child(node, 2), 'column number must be in range from 1 to 32767', invalidParameterValue);
		},
	},
	{ rule: 'alter_table_cmd', alternative: 25, hash: 'a508097ab25f01ac3f4eb15ebe1a197c893a68077917ff372651b539c0f2ba12', helpers: helpers('processCASbits'), check: checkAlterConstraint },
	{
		rule: 'alter_identity_column_option',
		alternative: 2,
		hash: '3a876be72c25f83e967071b54b2b10a0e7e58c889b2f6316132c26b4818202af',
		helpers: none,
		check: (_source, node) => {
			const option = nodeAt(node, 1);
			const name = unsupportedIdentityOptions.get(firstToken(option)!.kind);
			return name === undefined ? undefined : errorAt(node, option, `sequence option "${name}" not supported here`, syntaxError);
		},
	},
	{ rule: 'PartitionBoundSpec', alternative: 0, hash: 'd593d6e11288e543ca5cffc351e9b736d41ee387c1704e37fed2e4532f25685f', helpers: none, check: checkPartitionBound },
	{ rule: 'AlterCompositeTypeStmt', alternative: 0, hash: '0e410d4fce1029365315fbdd9cbce1f44171a04afb9aa7f9470977a11548b553', helpers: helpers('makeRangeVarFromAnyName'), check: (source, node) => checkAnyName(source, node, 2) },
	{
		rule: 'CopyStmt',
		alternative: 0,
		hash: '0cdb6f0eded00be60bbf0cacbf031899dd50f18556478f058bdcdd823c993f0b',
		helpers: none,
		check: (_source, node) => {
			if (hasTokens(child(node, 5)) && firstToken(child(node, 6))!.kind !== 'SCONST') {
				return errorAt(node, child(node, 7), 'STDIN/STDOUT not allowed with PROGRAM', syntaxError);
			}
			if (firstToken(child(node, 4))!.kind === 'TO' && hasTokens(child(node, 10))) {
				return errorAt(node, child(node, 10), 'WHERE clause not allowed with COPY TO', syntaxError, { hint: 'Try the COPY (SELECT ... WHERE ...) TO variant.' });
			}
			return undefined;
		},
	},
	{
		rule: 'CopyStmt',
		alternative: 1,
		hash: 'f8166e91297020951d433ba4f59efab4848ef7edbcd997b0392484766639a864',
		helpers: none,
		check: (_source, node) => {
			if (hasTokens(child(node, 5)) && firstToken(child(node, 6))!.kind !== 'SCONST') {
				return errorAt(node, child(node, 4), 'STDIN/STDOUT not allowed with PROGRAM', syntaxError);
			}
			return undefined;
		},
	},
	{ rule: 'columnDef', alternative: 0, hash: '0e211543b4728f49b2906b6837caf7cacb83955d37bf4757b84eb194c4fcf7d5', helpers: helpers('SplitColQualList'), check: (_source, node) => checkColumnQualifiers(node, 5) },
	{ rule: 'columnOptions', alternative: 0, hash: 'b0a1653683ec467e8cb709f2d03c42a4eff959a9c286b213ac5f4e1e714bb1b7', helpers: helpers('SplitColQualList'), check: (_source, node) => checkColumnQualifiers(node, 1) },
	{ rule: 'columnOptions', alternative: 1, hash: '84f5030237ca326fb5bb86975720e44f2cb3fb8e53b9cd07a6960836a656004c', helpers: helpers('SplitColQualList'), check: (_source, node) => checkColumnQualifiers(node, 3) },
	{
		rule: 'ColConstraintElem',
		alternative: 7,
		hash: 'a852f413108461f82078c1114dea01b9888a34167071ed8aa07eb76322df293e',
		helpers: none,
		check: (_source, node) => {
			const when = nodeAt(node, 1);
			return alternativeOf(when) === 0 ? undefined : errorAt(node, when, 'for a generated column, GENERATED ALWAYS must be specified', syntaxError);
		},
	},
	{ rule: 'ConstraintElem', alternative: 0, hash: '9da6183824b5f408ebb01533d9421e91d6ea13d932d3f4c545ca63bb6cfba681', helpers: helpers('processCASbits'), check: attributes(4, 'CHECK', checkConstraintSupport) },
	{ rule: 'ConstraintElem', alternative: 1, hash: '5c066b0652c08930bd361f93e9d765b05bcb4356245bea291bdfdec0332b1726', helpers: helpers('processCASbits'), check: attributes(3, 'NOT NULL', notNullSupport) },
	{ rule: 'ConstraintElem', alternative: 2, hash: 'e5a551d93ba95059947f7b9c34c31300ca695af6be84520dbbc369af2b4b5b60', helpers: helpers('processCASbits'), check: attributes(9, 'UNIQUE', indexConstraintSupport) },
	{ rule: 'ConstraintElem', alternative: 3, hash: '84e68c9eb9efd0c6e599a0a5948c1273add6003f598c0733fd97228297dcf928', helpers: helpers('processCASbits'), check: attributes(2, 'UNIQUE', indexConstraintSupport) },
	{ rule: 'ConstraintElem', alternative: 4, hash: '5151441decb76b2c019796fcef82ac84b21747a27ca6212c1a1d812a6cfc4681', helpers: helpers('processCASbits'), check: attributes(9, 'PRIMARY KEY', indexConstraintSupport) },
	{ rule: 'ConstraintElem', alternative: 5, hash: 'e57d9a0da4252db064c74843ae27a8030786932f7c4644586676b402b58e66dc', helpers: helpers('processCASbits'), check: attributes(3, 'PRIMARY KEY', indexConstraintSupport) },
	{ rule: 'ConstraintElem', alternative: 6, hash: 'e5615005bc2affae3dc8a483b0840861c7c00cdef6dee131380f73b9a7ed7864', helpers: helpers('processCASbits'), check: attributes(9, 'EXCLUDE', indexConstraintSupport) },
	{ rule: 'ConstraintElem', alternative: 7, hash: '8e85e1bda7343b42fe13bd3651acbcc392843c50d57834457f89b16f357be0ff', helpers: helpers('processCASbits'), check: attributes(11, 'FOREIGN KEY', foreignKeySupport) },
	{ rule: 'DomainConstraintElem', alternative: 0, hash: '50220c2a0393a1df68bd63380e7ec07fa7ba713f2ec10d24af3de26465af977c', helpers: helpers('processCASbits'), check: attributes(4, 'CHECK', domainCheckSupport) },
	{ rule: 'DomainConstraintElem', alternative: 1, hash: 'b7e9680770129fe1463afd6fe4b0ccfbcc2fb9b46413cc64ef40fc4f6d0b02c1', helpers: helpers('processCASbits'), check: attributes(2, 'NOT NULL', domainNotNullSupport) },
	{ rule: 'key_match', alternative: 1, hash: '4bfd0290bfcf8556a8f3f45fd8066dfb906f5850b56b17bd4a92f691c17c7ccb', helpers: none, check: always('MATCH PARTIAL not yet implemented', featureNotSupported, 0) },
	{
		rule: 'key_update',
		alternative: 0,
		hash: 'd5a8d5a1f9950cc18edb7327fc875dc54847e5e4746aae91c07535b848e47d7b',
		helpers: none,
		check: (_source, node) => {
			const action = nodeAt(node, 2);
			const alternative = alternativeOf(action);
			if (alternative < 3 || !hasTokens(child(action, 2))) return undefined;
			const actionName = alternative === 3 ? 'SET NULL' : 'SET DEFAULT';
			return errorAt(node, child(node, 0), `a column list with ${actionName} is only supported for ON DELETE actions`, featureNotSupported);
		},
	},
	{
		rule: 'PartitionSpec',
		alternative: 0,
		hash: '692a622ff60e5e9ec5314f2e729a60cb9c1850f018a94ec26db2d220afcd2ccc',
		helpers: helpers('parsePartitionStrategy'),
		check: (source, node) => {
			const strategy = wordOf(source, node.children[2]);
			if (['list', 'range', 'hash'].some((word) => isSameWordIgnoringCase(strategy, word))) return undefined;
			return errorAt(node, child(node, 2), `unrecognized partitioning strategy "${strategy}"`, invalidParameterValue);
		},
	},
	{ rule: 'create_extension_opt_item', alternative: 2, hash: '0bc5c027ce57c52cafe23a1e5d546e4d642248ee16cea83ea5553618697b10b7', helpers: none, check: always('CREATE EXTENSION ... FROM is no longer supported', featureNotSupported, 0) },
	{
		rule: 'RowSecurityDefaultPermissive',
		alternative: 0,
		hash: 'eb091a67028062b60562ca6d6ea1a38490bd94b080255b5a8c66fc5febf68e1d',
		helpers: none,
		check: (source, node) => {
			const option = wordOf(source, node.children[1]);
			if (option === 'permissive' || option === 'restrictive') return undefined;
			return errorAt(node, child(node, 1), `unrecognized row security option "${option}"`, syntaxError, {
				hint: 'Only PERMISSIVE or RESTRICTIVE policies are supported currently.',
			});
		},
	},
	{ rule: 'CreateTrigStmt', alternative: 1, hash: '7f2e7f5110698e9292dbbe573c597e290727739234a2ecdcccaefe11bfbb96e8', helpers: helpers('processCASbits'), check: checkCreateConstraintTrigger },
	{
		rule: 'TriggerEvents',
		alternative: 1,
		hash: 'e388d126b78ae4b475f754b249684f86913c72348fac224811db117f39954d53',
		helpers: none,
		check: (source, node) => {
			const events = childrenOfKind(node, 'TriggerOneEvent');
			const last = events[events.length - 1];
			const lastKind = firstToken(last)!.kind;
			if (!events.slice(0, -1).some((event) => firstToken(event)!.kind === lastKind)) return undefined;
			// After a single INSERT, DELETE or TRUNCATE the parser reduces without reading the next token.
			const isReadAhead = lastKind === 'UPDATE';
			return isReadAhead ? scannerErrorAfter(source, node, 'duplicate trigger events specified') : scannerError(source, 'duplicate trigger events specified', firstToken(last));
		},
	},
	{ rule: 'ConstraintAttributeSpec', alternative: 1, hash: '2d4b778b7194853ea2c229584681706fc8c23e34fc221145a956a0ff0cb3a64c', helpers: none, check: checkConstraintAttributeSpec },
	{ rule: 'CreateAssertionStmt', alternative: 0, hash: '0eabf152ecbbc92abb5d3bf6821a6ec5c8d6adc1d40d1f915d86ed614dda9198', helpers: none, check: always('CREATE ASSERTION is not yet implemented', featureNotSupported, 0) },
	{ rule: 'DefineStmt', alternative: 5, hash: '3e03fb3dad6a902b36e32f48edda96dbc11f1ad5326689f484cf122fe35c180d', helpers: helpers('makeRangeVarFromAnyName'), check: (source, node) => checkAnyName(source, node, 2) },
	{ rule: 'AlterEnumStmt', alternative: 4, hash: '866a0fa706ae178b9defccb2316b0143b7394c858fb93263aeb49efdbf41c806', helpers: none, check: always('dropping an enum value is not implemented', featureNotSupported, 3) },
	{ rule: 'CreateFunctionStmt', alternative: 1, hash: 'f4aa57db66054a55b61a92d8f1f49c57ee35e8e56165b6d61cc2783c27eae6a4', helpers: helpers('mergeTableFuncParameters'), check: checkTableFunctionArguments },
	{ rule: 'function_with_argtypes', alternative: 3, hash: '7a1c6cd1428b6442c2e44e18cddda3072e5f2e41daaeaf03c8b0f62e292d44d5', helpers: helpers('check_func_name'), check: checkFunctionName },
	{
		rule: 'aggr_arg',
		alternative: 0,
		hash: '745de118507817b10caa7bd814f2eb7f339df554ca6a1fb814216fbfc2648c7c',
		helpers: none,
		check: (_source, node) => (isOutputArgument(nodeAt(node, 0)) ? errorAt(node, node, 'aggregates cannot have output arguments', featureNotSupported) : undefined),
	},
	{ rule: 'aggr_args', alternative: 3, hash: '9d2836a7deb8c3560ec083b9575803d5363a55ef5815d1c2881578a4bf7d59fd', helpers: helpers('makeOrderedSetArgs'), check: checkOrderedSetArguments },
	{
		rule: 'oper_argtypes',
		alternative: 0,
		hash: '3bddf1cc028c4b21522692d18163959ab9fc2a6e47c481ddeabfaf87be972025',
		helpers: none,
		check: always('missing argument', syntaxError, 2, { hint: 'Use NONE to denote the missing argument of a unary operator.' }),
	},
	{ rule: 'RenameStmt', alternative: 54, hash: '9627cb72233df39ac445e85792c8103539761287634b906dcbc95c4e0d7372c7', helpers: helpers('makeRangeVarFromAnyName'), check: (source, node) => checkAnyName(source, node, 2) },
	{ rule: 'CreatePublicationStmt', alternative: 1, hash: '580118e04b539a67f4a1ee2eb7557e1519a394ef14e4e9cf8741e679415ccd13', helpers: helpers('preprocess_pub_all_objtype_list'), check: (_source, node) => checkPublicationAllObjects(node, 4) },
	{ rule: 'CreatePublicationStmt', alternative: 2, hash: '0e413a925628f646d6aab65c3894cb91a7e8cf8608f4db54008a4027f43bd38d', helpers: helpers('preprocess_pubobj_list'), check: (_source, node) => checkPublicationObjects(node, 4) },
	{
		rule: 'PublicationObjSpec',
		alternative: 4,
		hash: 'daf36fc096ec13620cb8a16de789b0add57461fa90e17d7c84afa9de55d6b4d2',
		helpers: helpers('makeRangeVarFromQualifiedName', 'check_qualified_name'),
		check: (source, node) => checkQualifiedName(source, node, 0, 1, hasTokens(child(node, 3))),
	},
	{ rule: 'AlterPublicationStmt', alternative: 1, hash: '39d617162af2134cdba8083016b390dbf622ed4fbd8d8b4e770c9e829c366c8f', helpers: helpers('preprocess_pubobj_list'), check: (_source, node) => checkPublicationObjects(node, 4) },
	{ rule: 'AlterPublicationStmt', alternative: 2, hash: '104a9c25fb7ac6d04f2a184ec8bcbce6a5ad6fd58ff4c731fa9637e9b4112401', helpers: helpers('preprocess_pubobj_list'), check: (_source, node) => checkPublicationObjects(node, 4) },
	{ rule: 'AlterPublicationStmt', alternative: 3, hash: 'eccb91e4e8be6f37bd97ce4f4fe53ae3fe962e0aa113ec6c11c3e27370dd31ef', helpers: helpers('preprocess_pub_all_objtype_list'), check: (_source, node) => checkPublicationAllObjects(node, 4) },
	{ rule: 'AlterPublicationStmt', alternative: 4, hash: '0f6d341e4bf03a60dc9c9736defaff72c7028670840147c6fb8d002a9103c7fd', helpers: helpers('preprocess_pubobj_list'), check: (_source, node) => checkPublicationObjects(node, 4) },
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
	{ rule: 'CreateDomainStmt', alternative: 0, hash: 'a4f76cf2e878dbcfd3da5aaacd03d14a2d839bac4f9c7223c60e60ea1241cc35', helpers: helpers('SplitColQualList'), check: (_source, node) => checkColumnQualifiers(node, 5) },
	{ rule: 'insert_column_item', alternative: 0, hash: 'e04d4c271d1f64a16bb5c67371f825b94d2f257422e536634faf51ce85c05bf3', helpers: helpers('check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 1)) },
	{ rule: 'set_target', alternative: 0, hash: '90c1b292bebd0f4698c8a26678dd7aac15529ee9d6adb93f4bc7a9e27f693918', helpers: helpers('check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 1)) },
	{ rule: 'select_no_parens', alternative: 1, hash: 'c5a4eb20f521f2e0dd3a65f2ce707cb4587e52979996f73dace95e8fed86348a', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{ rule: 'select_no_parens', alternative: 2, hash: '428cbce56eca0c7c5ca9af799c351061f1a66c33d5dc4591d14287de118d94ae', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{ rule: 'select_no_parens', alternative: 3, hash: '05dd5c8f9d3479a1169749c830e26a7b30a19610d2ba1a185cb9551e95151eed', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{ rule: 'select_no_parens', alternative: 4, hash: '2539bfe33d2a2e253d8e6ad94c990b46bf0dec9c23e3a5d2b1afd7244a0b28e8', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{ rule: 'select_no_parens', alternative: 5, hash: '220329997c824131cf4a33f690b080616264ddde0596a339fb5e70aafbf6c2bc', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{ rule: 'select_no_parens', alternative: 6, hash: '23026cb51f95468632c0c9373afcfb49fb3768779e7ef889d45a71f720664d15', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{ rule: 'select_no_parens', alternative: 7, hash: 'f95aae9983a7346c413a1b2268da4d56570f4ea1b3a9628b77ddd9d6d49e226d', helpers: helpers('insertSelectOptions'), check: checkSelectOptions },
	{
		rule: 'limit_clause',
		alternative: 1,
		hash: '40c2ec98a2c2c9c9a0c1cb9a3370173ba24cdc2048cff86f66261bba3296ea10',
		helpers: none,
		check: always('LIMIT #,# syntax is not supported', syntaxError, 0, { hint: 'Use separate LIMIT and OFFSET clauses.' }),
	},
	{ rule: 'xmltable_column_el', alternative: 1, hash: '36a929b9ba3375b84a4b7f13aaf52a2e6b86004e0008ace1e4f5fdc5ea794d9a', helpers: none, check: checkXmlTableColumn },
	{
		rule: 'xmltable_column_option_el',
		alternative: 0,
		hash: '57852b4085e3156bb4e7bc0ff8ca2e46efbac41d4ec13dfbeb2db435aca6bbba',
		helpers: none,
		check: (source, node) => {
			const name = wordOf(source, node.children[0]);
			return name === '__pg__is_not_null' ? errorAt(node, child(node, 0), `option name "${name}" cannot be used in XMLTABLE`, syntaxError) : undefined;
		},
	},
	{
		rule: 'json_table',
		alternative: 0,
		hash: 'df1592eb1e2230d939d64ee60a9c1dc0a5a91d13c4b5d23b70537a53ac037ae7',
		helpers: none,
		check: (_source, node) => {
			const path = nodeAt(node, 4);
			return isStringConstant(path) ? undefined : errorAt(node, path, 'only string constants are supported in JSON_TABLE path specification', featureNotSupported);
		},
	},
	{
		rule: 'opt_float',
		alternative: 0,
		hash: '63551e7e78a1a97197471b1bb789330337cb37cf6cc269116c30cea5f1ddd9f2',
		helpers: none,
		check: (source, node) => {
			const precision = integerOf(source, node.children[1]);
			if (precision < 1) return errorAt(node, child(node, 1), 'precision for type float must be at least 1 bit', invalidParameterValue);
			if (precision > 53) return errorAt(node, child(node, 1), 'precision for type float must be less than 54 bits', invalidParameterValue);
			return undefined;
		},
	},
	{ rule: 'a_expr', alternative: 41, hash: 'f534f26252ff814e3a7cb8dab6525f451151ce4ba3d015e9be1404d6029d659a', helpers: none, check: checkOverlaps },
	{ rule: 'a_expr', alternative: 60, hash: '59f95fe15ca862c6e28b531a2ee793563611f06d20b3bfead372239155da0f40', helpers: none, check: always('UNIQUE predicate is not yet implemented', featureNotSupported, 0) },
	{ rule: 'c_expr', alternative: 2, hash: 'c72a1946be56b4823a7541fbcdfa1d83cd58be8e278c9b22ce1803be0e056387', helpers: helpers('check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 1)) },
	{ rule: 'c_expr', alternative: 3, hash: '740523c54296f97b6abea9b1b5335e5580b61c756c8429a018a0a6140f195f23', helpers: helpers('check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 3)) },
	{ rule: 'c_expr', alternative: 7, hash: 'd52316c0995179f30de705477ed53914815a0a3690466d045e3c27ef3d926d4d', helpers: helpers('check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 1)) },
	{ rule: 'func_expr', alternative: 0, hash: '32574107da5b896bb2425c0eea74ab94813de6c640b16c30b019bf57c3f868f4', helpers: none, check: checkWithinGroup },
	{
		rule: 'frame_extent',
		alternative: 0,
		hash: '87f8545f2d58799fb4a7e4a6389c0948dfff8ecfeb21a442cf3e0ede1d8924db',
		helpers: none,
		check: (_source, node) => {
			const bound = alternativeOf(nodeAt(node, 0));
			if (bound === unboundedFollowing) return errorAt(node, node, 'frame start cannot be UNBOUNDED FOLLOWING', windowingError);
			if (bound === offsetFollowing) return errorAt(node, node, 'frame starting from following row cannot end with current row', windowingError);
			return undefined;
		},
	},
	{ rule: 'frame_extent', alternative: 1, hash: 'dcbe794e4076e088259d1fdb056d2c606a79e2280c1f1b8e502c0077d13ff783', helpers: none, check: checkFrameBetween },
	{ rule: 'columnref', alternative: 1, hash: 'b57cec1deae41ace74a7d5f411acecbdd9c2f7f7b6d910a7842fb3023ba84240', helpers: helpers('makeColumnRef', 'check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 1)) },
	{
		rule: 'json_format_clause',
		alternative: 0,
		hash: '009c6e53504316bc5eccd58116ff13136c5014a62516228a766943485ec28dee',
		helpers: none,
		check: (source, node) => {
			const encoding = wordOf(source, node.children[3]);
			if (['utf8', 'utf16', 'utf32'].some((word) => isSameWordIgnoringCase(encoding, word))) return undefined;
			return errorAt(node, child(node, 3), `unrecognized JSON encoding: ${encoding}`, invalidParameterValue);
		},
	},
	{
		rule: 'qualified_name',
		alternative: 1,
		hash: '5e4b0ace8e28ea8a29645f91238bed7bce68ac810bad77c267f0dd851fd85a91',
		helpers: helpers('makeRangeVarFromQualifiedName', 'check_qualified_name'),
		check: (source, node) => checkQualifiedName(source, node, 0, 1),
	},
	{ rule: 'func_name', alternative: 1, hash: '4fe220e55d17913a00a9ec002e949ff79a34f065da83065e4b921e5cb6bb7114', helpers: helpers('check_func_name'), check: checkFunctionName },
	{ rule: 'AexprConst', alternative: 6, hash: '6ca2428b176a0ac7438776233669435c1fc6d2c17cd90150ec1eac7f72e92485', helpers: none, check: checkTypeModifierConstant },
	{ rule: 'RoleId', alternative: 0, hash: 'a23404a1abbad364faf651b2c8b5b73841e91761392baebcb031348373e3b205', helpers: none, check: checkRoleId },
	{
		rule: 'RoleSpec',
		alternative: 0,
		hash: '0e65a406817abfc48ebef64125845aef944cef07ba6e2c0f6edc1ddd9d7ba413',
		helpers: none,
		check: (source, node) => (wordOf(source, node) === 'none' ? errorAt(node, node, 'role name "none" is reserved', reservedName) : undefined),
	},
	{ rule: 'PLpgSQL_Expr', alternative: 0, hash: '84027055a5114ac42d8c1433240c345a3cedf10c2343229d1ad7e6c218bce4a8', helpers: none, check: checkPlpgsqlExpression },
	{ rule: 'PLAssignStmt', alternative: 0, hash: 'c03a50b7ca9d1c787af35b44bff9d230086330f409df8c7dc614541bb9d9855b', helpers: helpers('check_indirection'), check: (source, node) => checkIndirection(source, node, nodeAt(node, 1)) },
];

function buildChecks(): Record<string, GrammarCheck> {
	const byRule = new Map<string, AlternativeCheck[]>();
	for (const production of checkedProductions) {
		let list = byRule.get(production.rule);
		if (list === undefined) {
			list = [];
			byRule.set(production.rule, list);
		}
		list[production.alternative] = production.check;
	}
	const result: Record<string, GrammarCheck> = {};
	for (const [rule, list] of byRule) {
		result[rule] = (node, source) => {
			const check = list[alternativeOf(node)];
			return check === undefined ? undefined : check(source, node);
		};
	}
	return result;
}

/** The grammar checks of Postgres, keyed by rule name. */
export const checks: Readonly<Record<string, GrammarCheck>> = buildChecks();
