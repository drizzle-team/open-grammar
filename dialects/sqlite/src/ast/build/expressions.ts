import {
	childOf,
	createImpliedNode,
	createNode,
	createNodeAt,
	findChild,
	findFilledChild,
	hasToken,
	matchProduction,
	productionOf,
	unexpectedNode,
} from '../../../../../shared/ast/cst.ts';
import type { NodeOfProduction } from '../../../../../shared/ast/typed-cst.ts';
import type { CstElement, CstNode, CstToken } from '../../../../../shared/parser/types.ts';
import type { CstNodes } from '../../generated/cst.ts';
import { type BuildContext, createNodeOf } from '../cst.ts';
import type {
	CaseExpression,
	ColumnReference,
	Expression,
	FunctionCall,
	IntegerLiteral,
	NumericLiteral,
	TypeName,
	WhenClause,
	WindowReference,
	WindowSpecification,
} from '../types/expressions.ts';
import { childNodes, firstToken, levelsOf, nameOf, namesOf, qualifiedName, tokenOf, valueOfToken } from './names.ts';
import { buildSelectStatement, buildSortList, buildWindowSpecification } from './queries.ts';

const binaryOperators: Readonly<Record<string, string>> = {
	EQ: '=',
	NE: '<>',
	LT: '<',
	GT: '>',
	LE: '<=',
	GE: '>=',
	BITAND: '&',
	BITOR: '|',
	LSHIFT: '<<',
	RSHIFT: '>>',
	PLUS: '+',
	MINUS: '-',
	STAR: '*',
	SLASH: '/',
	REM: '%',
	CONCAT: '||',
};

const int64Limit = 2n ** 63n;

/** The text of a number token without the `_` separators. */
function numberText(ctx: BuildContext, token: CstToken): string {
	return ctx.source.slice(token.start, token.end).replaceAll('_', '');
}

/** An integer value as SQLite stores it, as an integer literal when JavaScript holds it exactly. */
function integerOrNumeric(cst: CstElement, start: number, value: bigint): IntegerLiteral | NumericLiteral {
	const number = Number(value);
	if (Number.isSafeInteger(number)) {
		return createNodeAt<IntegerLiteral>(cst, start, cst.end, { kind: 'integerLiteral', value: number });
	}
	return createNodeAt<NumericLiteral>(cst, start, cst.end, { kind: 'numericLiteral', value: value.toString() });
}

/**
 * A number literal. A hexadecimal number is a 64-bit integer, so `0xffffffffffffffff` is -1. A decimal integer that does not
 * fit 64 bits is a real number in SQLite, and an integer that JavaScript cannot hold exactly is a numeric literal with its digits.
 */
export function buildNumber(
	ctx: BuildContext,
	cst: CstElement,
	token: CstToken,
	isNegative: boolean,
	start = cst.start,
): IntegerLiteral | NumericLiteral {
	const text = numberText(ctx, token);
	if (/^0x/i.test(text)) {
		let value = BigInt(text);
		if (value >= int64Limit && value < 2n * int64Limit) value -= 2n * int64Limit;
		return integerOrNumeric(cst, start, isNegative ? -value : value);
	}
	if (/^\d+$/.test(text)) {
		const value = isNegative ? -BigInt(text) : BigInt(text);
		if (value >= -int64Limit && value < int64Limit) return integerOrNumeric(cst, start, value);
	}
	return createNodeAt<NumericLiteral>(cst, start, cst.end, {
		kind: 'numericLiteral',
		value: isNegative ? `-${text}` : text,
	});
}

function isNumberToken(element: CstElement | undefined): element is CstToken {
	return element !== undefined && element.type === 'token'
		&& (element.kind === 'INTEGER' || element.kind === 'FLOAT' || element.kind === 'QNUMBER');
}

/** A literal of `term`. */
export function buildTerm(ctx: BuildContext, node: CstNodes['term']): Expression {
	const token = firstToken(node);
	const text = ctx.source.slice(token.start, token.end);
	switch (token.kind) {
		case 'NULL':
			return createNodeOf(node, { kind: 'nullLiteral' });
		case 'STRING':
			return createNodeOf(node, { kind: 'stringLiteral', value: valueOfToken(ctx, token) });
		case 'INTEGER':
		case 'FLOAT':
		case 'QNUMBER':
			return buildNumber(ctx, node, token, false);
		case 'BLOB':
			return createNodeOf(node, { kind: 'blobLiteral', value: text.slice(2, -1).toLowerCase() });
		case 'CTIME_KW': {
			const word = text.toLowerCase();
			return createNodeOf(node, {
				kind: 'sqlValueFunction',
				function: word === 'current_date'
					? 'currentDate'
					: word === 'current_time'
					? 'currentTime'
					: 'currentTimestamp',
			});
		}
	}
	throw unexpectedNode(node);
}

/** A column of one part. SQLite reads a name in double quotes as a string, and `true` and `false` as booleans, when no column has the name. */
function buildColumnName(ctx: BuildContext, node: CstNodes['expr']): ColumnReference {
	const token = firstToken(node);
	const text = ctx.source.slice(token.start, token.end);
	const withoutColumn = text.startsWith('"')
		? 'stringLiteral'
		: token.kind === 'ID' && /^(true|false)$/i.test(text)
		? 'booleanLiteral'
		: null;
	return createNode<ColumnReference>(node, {
		kind: 'columnReference',
		name: [valueOfToken(ctx, token)],
		withoutColumn,
	});
}

/** The expressions of `exprlist` or `nexprlist`. */
export function buildExpressionList(ctx: BuildContext, node: CstNodes['nexprlist' | 'exprlist']): Expression[] {
	const list = node.kind === 'exprlist' ? findChild(node, 'nexprlist') : node;
	return list === null ? [] : childNodes(list, 'expr').map((item) => buildExpression(ctx, item));
}

/**
 * Builds an expression from `expr`. The parser nests a chain of operators with a left operand, such as `a + b + c`
 * or `x COLLATE a COLLATE b`, on the left side, and the chain can be very long. So the walk goes down the left operands
 * and through redundant parentheses in a loop, and builds the operators on the way back.
 */
/** The expression of an optional clause such as `where_opt`, or null when the clause is empty. */
export function buildOptionalExpression(
	ctx: BuildContext,
	node: CstNodes['where_opt' | 'when_clause'],
): Expression | null {
	const expression = findChild(node, 'expr');
	return expression === null ? null : buildExpression(ctx, expression);
}

export function buildExpression(ctx: BuildContext, node: CstNodes['expr']): Expression {
	const frames: CstNodes['expr'][] = [];
	let current = node;
	for (;;) {
		const production = productionOf(ctx, current);
		if (production === 'LP expr RP') {
			current = childOf(current, 'expr');
		} else if (production.startsWith('expr ')) {
			frames.push(current);
			current = childOf(current, 'expr');
		} else {
			break;
		}
	}
	let result = buildOperand(ctx, current);
	for (let index = frames.length - 1; index >= 0; index--) {
		let frame = frames[index];
		const production = productionOf(ctx, frame);
		if (production === 'expr AND expr' || production === 'expr OR expr') {
			const operands = [result];
			for (;;) {
				operands.push(buildExpression(ctx, rightOperand(frame)));
				if (index === 0 || productionOf(ctx, frames[index - 1]) !== production) break;
				frame = frames[--index];
			}
			result = createNodeOf(frame, { kind: production === 'expr AND expr' ? 'and' : 'or', operands });
		} else {
			result = buildOperator(ctx, frame, result);
		}
	}
	return result;
}

function rightOperand(node: CstNodes['expr']): CstNodes['expr'] {
	const operands = childNodes(node, 'expr');
	return operands[operands.length - 1];
}

/** An expression whose production starts with a left operand, which is already built. */
function buildOperator(ctx: BuildContext, node: CstNodes['expr'], left: Expression): Expression {
	const operands = childNodes(node, 'expr');
	const { text: production, matched } = matchProduction(ctx, node);
	switch (production) {
		case 'expr COLLATE ID':
		case 'expr COLLATE STRING':
			return createNodeOf(node, {
				kind: 'collate',
				expression: left,
				collation: [valueOfToken(ctx, matched.children[2])],
			});
		case 'expr PTR expr': {
			const operator = matched.children[1];
			return createNodeOf(node, {
				kind: 'binaryExpression',
				operator: [ctx.source.slice(operator.start, operator.end)],
				left,
				right: buildExpression(ctx, operands[1]),
			});
		}
		case 'expr likeop expr':
		case 'expr likeop expr ESCAPE expr': {
			const operator = childOf(matched, 'likeop');
			const word = operator.children[operator.children.length - 1];
			const fields = {
				expression: left,
				pattern: buildExpression(ctx, operands[1]),
				escape: operands[2] === undefined ? null : buildExpression(ctx, operands[2]),
				isNegated: hasToken(operator, 'NOT'),
			};
			const operatorName = ctx.source.slice(word.start, word.end).toLowerCase();
			if (operatorName === 'like') return createNodeOf(node, { kind: 'like', ...fields });
			if (operatorName !== 'glob' && operatorName !== 'regexp' && operatorName !== 'match') throw unexpectedNode(node);
			return createNodeOf(node, { kind: 'patternMatch', operator: operatorName, ...fields });
		}
		case 'expr ISNULL':
		case 'expr NOTNULL':
		case 'expr NOT NULL':
			return createNodeOf(node, { kind: 'nullTest', expression: left, isNegated: production !== 'expr ISNULL' });
		case 'expr IS expr':
		case 'expr IS NOT expr':
		case 'expr IS NOT DISTINCT FROM expr':
		case 'expr IS DISTINCT FROM expr': {
			const right = buildExpression(ctx, operands[1]);
			const isSame = production === 'expr IS expr' || production === 'expr IS NOT DISTINCT FROM expr';
			// SQLite makes `x IS NULL` and `x IS NOT NULL` the null tests, but not the DISTINCT FROM forms.
			if (right.kind === 'nullLiteral' && (production === 'expr IS expr' || production === 'expr IS NOT expr')) {
				return createNodeOf(node, { kind: 'nullTest', expression: left, isNegated: !isSame });
			}
			return createNodeOf(node, { kind: 'distinctFrom', left, right, isNegated: isSame });
		}
		case 'expr between_op expr AND expr':
			return createNodeOf(node, {
				kind: 'between',
				expression: left,
				lower: buildExpression(ctx, operands[1]),
				upper: buildExpression(ctx, operands[2]),
				isNegated: hasToken(childOf(matched, 'between_op'), 'NOT'),
			});
		case 'expr in_op LP exprlist RP':
			return createNodeOf(node, {
				kind: 'inList',
				expression: left,
				values: buildExpressionList(ctx, childOf(matched, 'exprlist')),
				isNegated: hasToken(childOf(matched, 'in_op'), 'NOT'),
			});
		case 'expr in_op LP select RP':
			return createNodeOf(node, {
				kind: 'inSubquery',
				expression: left,
				query: buildSelectStatement(ctx, childOf(matched, 'select')),
				isNegated: hasToken(childOf(matched, 'in_op'), 'NOT'),
			});
		case 'expr in_op nm dbnm paren_exprlist': {
			const argumentList = childOf(matched, 'paren_exprlist');
			return createNodeOf(node, {
				kind: 'inTable',
				expression: left,
				table: qualifiedName(ctx, childOf(matched, 'nm'), childOf(matched, 'dbnm')),
				arguments: argumentList.children.length === 0
					? null
					: buildExpressionList(ctx, childOf(argumentList, 'exprlist')),
				isNegated: hasToken(childOf(matched, 'in_op'), 'NOT'),
			});
		}
	}
	const operator = binaryOperators[node.children[1]?.kind ?? ''];
	if (operator === undefined || operands.length !== 2) throw unexpectedNode(node);
	return createNodeOf(node, {
		kind: 'binaryExpression',
		operator: [operator],
		left,
		right: buildExpression(ctx, operands[1]),
	});
}

/** An expression whose production does not start with an operand. */
function buildOperand(ctx: BuildContext, node: CstNodes['expr']): Expression {
	const { text: production, matched } = matchProduction(ctx, node);
	switch (production) {
		case 'term':
			return buildTerm(ctx, childOf(matched, 'term'));
		case 'ID':
		case 'INDEXED':
		case 'JOIN_KW':
			return buildColumnName(ctx, node);
		case 'nm DOT nm':
		case 'nm DOT nm DOT nm':
			return createNodeOf(node, { kind: 'columnReference', name: namesOf(ctx, node), withoutColumn: null });
		case 'VARIABLE': {
			const parameter = ctx.parameters.get(node.start);
			if (parameter === undefined) throw unexpectedNode(node);
			return createNodeOf(node, { kind: 'parameter', number: parameter.number, name: parameter.name });
		}
		case 'CAST LP expr AS typetoken RP': {
			const typeNode = childOf(matched, 'typetoken');
			const type = buildTypeName(ctx, typeNode)
				?? createImpliedNode<TypeName>(typeNode, { kind: 'typeName', name: '', modifiers: [] });
			return createNodeOf(node, { kind: 'cast', expression: buildExpression(ctx, childOf(matched, 'expr')), type });
		}
		case 'LP nexprlist COMMA expr RP':
			return createNodeOf(node, {
				kind: 'row',
				items: [
					...buildExpressionList(ctx, childOf(matched, 'nexprlist')),
					buildExpression(ctx, childOf(matched, 'expr')),
				],
			});
		case 'NOT expr':
			return createNodeOf(node, { kind: 'not', operand: buildExpression(ctx, childOf(matched, 'expr')) });
		case 'BITNOT expr':
			return createNodeOf(node, {
				kind: 'unaryExpression',
				operator: ['~'],
				operand: buildExpression(ctx, childOf(matched, 'expr')),
			});
		case 'PLUS expr':
		case 'MINUS expr': {
			const operand = childOf(matched, 'expr');
			const literal = productionOf(ctx, operand) === 'term' ? childOf(operand, 'term').children[0] : undefined;
			if (production === 'MINUS expr' && isNumberToken(literal)) return buildNumber(ctx, node, literal, true);
			return createNodeOf(node, {
				kind: 'unaryExpression',
				operator: [production === 'PLUS expr' ? '+' : '-'],
				operand: buildExpression(ctx, operand),
			});
		}
		case 'LP select RP':
			return createNodeOf(node, {
				kind: 'scalarSubquery',
				query: buildSelectStatement(ctx, childOf(matched, 'select')),
			});
		case 'EXISTS LP select RP':
			return createNodeOf(node, { kind: 'exists', query: buildSelectStatement(ctx, childOf(matched, 'select')) });
		case 'CASE case_operand case_exprlist case_else END':
			return buildCase(ctx, matched);
		case 'RAISE LP IGNORE RP':
			return createNodeOf(node, { kind: 'raise', action: 'ignore', message: null });
		case 'RAISE LP raisetype COMMA expr RP': {
			const action = firstToken(childOf(matched, 'raisetype')).kind;
			return createNodeOf(node, {
				kind: 'raise',
				action: action === 'ROLLBACK' ? 'rollback' : action === 'ABORT' ? 'abort' : 'fail',
				message: buildExpression(ctx, childOf(matched, 'expr')),
			});
		}
	}
	if (/^(ID|INDEXED|JOIN_KW) LP /.test(production)) return buildFunctionCall(ctx, node, production);
	throw unexpectedNode(node);
}

function buildFunctionCall(ctx: BuildContext, node: CstNodes['expr'], production: string): FunctionCall {
	const hasStar = production.includes('LP STAR RP');
	const distinct = findChild(node, 'distinct');
	const sorting = findChild(node, 'sortlist');
	const filterOver = findChild(node, 'filter_over');
	const filterClause = filterOver === null ? null : findChild(filterOver, 'filter_clause');
	const overClause = filterOver === null ? null : findChild(filterOver, 'over_clause');
	return createNode<FunctionCall>(node, {
		kind: 'functionCall',
		name: [valueOfToken(ctx, firstToken(node))],
		arguments: hasStar ? [] : buildExpressionList(ctx, childOf(node, 'exprlist')),
		hasStar,
		isDistinct: distinct !== null && hasToken(distinct, 'DISTINCT'),
		orderBy: sorting === null ? [] : buildSortList(ctx, sorting),
		filter: filterClause === null ? null : buildExpression(ctx, childOf(filterClause, 'expr')),
		over: overClause === null ? null : buildOver(ctx, overClause),
	});
}

function buildOver(ctx: BuildContext, node: CstNodes['over_clause']): WindowSpecification | WindowReference {
	const window = findChild(node, 'window');
	if (window === null) {
		return createNode<WindowReference>(node, { kind: 'windowReference', name: nameOf(ctx, childOf(node, 'nm')) });
	}
	return buildWindowSpecification(ctx, window, node);
}

function buildCase(
	ctx: BuildContext,
	node: NodeOfProduction<CstNodes['expr'], 'CASE case_operand case_exprlist case_else END'>,
): CaseExpression {
	const operand = findFilledChild(node, 'case_operand');
	const elseClause = findFilledChild(node, 'case_else');
	const whenClauses = levelsOf(childOf(node, 'case_exprlist')).map((level) => {
		const [condition, result] = childNodes(level, 'expr');
		return createNodeAt<WhenClause>(level, tokenOf(level, 'WHEN').start, result.end, {
			kind: 'whenClause',
			condition: buildExpression(ctx, condition),
			result: buildExpression(ctx, result),
		});
	});
	return createNode<CaseExpression>(node, {
		kind: 'case',
		argument: operand === null ? null : buildExpression(ctx, childOf(operand, 'expr')),
		whenClauses,
		defaultResult: elseClause === null ? null : buildExpression(ctx, childOf(elseClause, 'expr')),
	});
}

/** A number of `signed`, `plus_num` or `minus_num`. */
export function buildSignedNumber(ctx: BuildContext, node: CstNodes['signed']): IntegerLiteral | NumericLiteral {
	const inner = node.kind === 'signed' ? (node.children[0] as CstNode) : node;
	const token = inner.children[inner.children.length - 1];
	if (!isNumberToken(token)) throw unexpectedNode(inner);
	return buildNumber(ctx, inner, token, inner.kind === 'minus_num');
}

/** The type of `typetoken`, or null for an empty one. */
export function buildTypeName(ctx: BuildContext, node: CstNodes['typetoken']): TypeName | null {
	if (node.children.length === 0) return null;
	const words = childOf(node, 'typename').children.map((token) => valueOfToken(ctx, token as CstToken));
	return createNode<TypeName>(node, {
		kind: 'typeName',
		name: words.join(' '),
		modifiers: childNodes(node, 'signed').map((item) => buildSignedNumber(ctx, item)),
	});
}
