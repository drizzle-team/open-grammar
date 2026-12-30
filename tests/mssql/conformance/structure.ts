// Shows how ScriptDOM groups the operators of an expression, and how the
// server evaluates expressions whose value depends on the grouping.
//
// Usage: node tests/mssql/conformance/structure.ts
// It reads the expressions and queries of structure.json and writes the
// "tree" and "value" fields.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isTree, type Tree, withJudge } from './servers.ts';

interface StructureCase {
	readonly kind: 'scalar' | 'boolean';
	readonly expression: string;
	tree?: string;
	/** The answer of the server under PARSEONLY to `SELECT <expression>` or `SELECT 1 WHERE <expression>`. */
	server?: string;
}
interface ValueCase {
	readonly query: string;
	value?: string;
}
interface Structure {
	cases: StructureCase[];
	values: ValueCase[];
}

type Node = Tree;

const binary: Record<string, string> = {
	Add: '+',
	Subtract: '-',
	Multiply: '*',
	Divide: '/',
	Modulo: '%',
	BitwiseAnd: '&',
	BitwiseOr: '|',
	BitwiseXor: '^',
	LeftShift: '<<',
	RightShift: '>>',
	Concat: '||',
};
const unary: Record<string, string> = { Positive: '+', Negative: '-', BitwiseNot: '~' };
const comparison: Record<string, string> = {
	Equals: '=',
	GreaterThan: '>',
	LessThan: '<',
	GreaterThanOrEqualTo: '>=',
	LessThanOrEqualTo: '<=',
	NotEqualToBrackets: '<>',
	NotEqualToExclamation: '!=',
	NotLessThan: '!<',
	NotGreaterThan: '!>',
	IsDistinctFrom: 'IS DISTINCT FROM',
	IsNotDistinctFrom: 'IS NOT DISTINCT FROM',
};

function nodeAt(value: unknown): Node {
	if (!isTree(value)) throw new Error('The tree has no node where the printer expects one.');
	return value;
}
const nodesAt = (value: unknown): Node[] => (Array.isArray(value) ? value.map(nodeAt) : []);
const optionalNode = (value: unknown): Node | undefined => (value === undefined ? undefined : nodeAt(value));
const identifiers = (node: unknown): string =>
	nodesAt(nodeAt(node).Identifiers).map((identifier) => identifier.Value).join('.');

// Prints an expression with each operator in brackets: `(a + (b * c))`. A
// bracket of the source is `paren(...)`, so it differs from the grouping.
export function printTree(node: Node): string {
	const child = (name: string) => printTree(nodeAt(node[name]));
	let text: string;
	switch (node.type) {
		case 'BinaryExpression':
			text = `(${child('FirstExpression')} ${
				binary[node.BinaryExpressionType as string] ?? node.BinaryExpressionType
			} ${child('SecondExpression')})`;
			break;
		case 'UnaryExpression':
			text = `(${unary[node.UnaryExpressionType as string] ?? node.UnaryExpressionType}${child('Expression')})`;
			break;
		case 'ParenthesisExpression':
		case 'BooleanParenthesisExpression':
			text = `paren(${child('Expression')})`;
			break;
		case 'BooleanBinaryExpression':
			text = `(${child('FirstExpression')} ${String(node.BinaryExpressionType).toUpperCase()} ${
				child('SecondExpression')
			})`;
			break;
		case 'BooleanNotExpression':
			text = `(NOT ${child('Expression')})`;
			break;
		case 'BooleanComparisonExpression':
			text = `(${child('FirstExpression')} ${comparison[node.ComparisonType as string] ?? node.ComparisonType} ${
				child('SecondExpression')
			})`;
			break;
		case 'BooleanTernaryExpression':
			text = `(${child('FirstExpression')} ${node.TernaryExpressionType === 'NotBetween' ? 'NOT BETWEEN' : 'BETWEEN'} ${
				child('SecondExpression')
			} AND ${child('ThirdExpression')})`;
			break;
		case 'LikePredicate':
			text = `(${child('FirstExpression')} ${node.NotDefined ? 'NOT LIKE' : 'LIKE'} ${child('SecondExpression')}${
				node.EscapeExpression ? ` ESCAPE ${child('EscapeExpression')}` : ''
			})`;
			break;
		case 'InPredicate':
			text = `(${child('Expression')} ${node.NotDefined ? 'NOT IN' : 'IN'} ${
				node.Subquery ? '(subquery)' : `(${nodesAt(node.Values).map(printTree).join(', ')})`
			})`;
			break;
		case 'BooleanIsNullExpression':
			text = `(${child('Expression')} ${node.IsNot ? 'IS NOT NULL' : 'IS NULL'})`;
			break;
		case 'SubqueryComparisonPredicate':
			text = `(${child('Expression')} ${comparison[node.ComparisonType as string] ?? node.ComparisonType} ${
				String(node.SubqueryComparisonPredicateType).toUpperCase()
			} (subquery))`;
			break;
		case 'DistinctPredicate':
			text = `(${child('FirstExpression')} ${node.IsNot ? 'IS NOT DISTINCT FROM' : 'IS DISTINCT FROM'} ${
				child('SecondExpression')
			})`;
			break;
		case 'ExistsPredicate':
			text = 'EXISTS (subquery)';
			break;
		case 'ColumnReferenceExpression':
			text = node.MultiPartIdentifier ? identifiers(node.MultiPartIdentifier) : String(node.ColumnType);
			break;
		case 'IntegerLiteral':
		case 'NumericLiteral':
		case 'RealLiteral':
		case 'MoneyLiteral':
		case 'BinaryLiteral':
			text = String(node.Value);
			break;
		case 'StringLiteral':
			text = `'${String(node.Value).replaceAll("'", "''")}'`;
			break;
		case 'NullLiteral':
			text = 'NULL';
			break;
		case 'VariableReference':
		case 'GlobalVariableExpression':
			text = String(node.Name);
			break;
		case 'FunctionCall': {
			const target = optionalNode(node.CallTarget);
			const prefix = target === undefined
				? ''
				: target.type === 'ExpressionCallTarget'
				? `${printTree(nodeAt(target.Expression))}.`
				: target.type === 'MultiPartIdentifierCallTarget'
				? `[${identifiers(target.MultiPartIdentifier)}].`
				: target.type === 'UserDefinedTypeCallTarget'
				? `${identifiers(target.SchemaObjectName)}::`
				: `<${target.type}>.`;
			text = `${prefix}${nodeAt(node.FunctionName).Value}(${nodesAt(node.Parameters).map(printTree).join(', ')})`;
			break;
		}
		case 'AtTimeZoneCall':
			text = `(${child('DateValue')} AT TIME ZONE ${child('TimeZone')})`;
			break;
		case 'ScalarSubquery':
			text = '(subquery)';
			break;
		case 'UserDefinedTypePropertyAccess': {
			const target = nodeAt(node.CallTarget);
			const prefix = target.type === 'ExpressionCallTarget'
				? printTree(nodeAt(target.Expression))
				: target.type === 'UserDefinedTypeCallTarget'
				? `${identifiers(target.SchemaObjectName)}:`
				: `[${identifiers(target.MultiPartIdentifier)}]`;
			text = `property(${prefix}.${nodeAt(node.PropertyName).Value})`;
			break;
		}
		default:
			text = `<${node.type}>`;
	}
	const collation = optionalNode(node.Collation);
	return collation ? `(${text} COLLATE ${collation.Value})` : text;
}

async function main() {
	const path = join(import.meta.dirname, 'structure.json');
	const structure: Structure = JSON.parse(readFileSync(path, 'utf8'));
	await withJudge(
		async (judge) => {
			for (const structureCase of structure.cases) {
				const result = await judge.expression(structureCase.expression, { kind: structureCase.kind });
				structureCase.tree = result.accepted
					? printTree(nodeAt(result.tree))
					: `error ${result.errors[0].number} at ${result.errors[0].offset}`;
				// PARSEONLY rejects an undeclared variable (error 137), so the variables of the cases are declared.
				const declare = structureCase.expression.includes('@') ? 'DECLARE @x xml, @g geography; ' : '';
				const server = await judge.server(
					`${declare}${structureCase.kind === 'scalar' ? 'SELECT' : 'SELECT 1 WHERE'} ${structureCase.expression}`,
					{ mode: 'parseonly' },
				);
				structureCase.server = 'skipped' in server
					? 'skipped'
					: server.accepted
					? 'accepted'
					: `error ${server.errors[0].number}`;
			}
			for (const valueCase of structure.values) {
				try {
					const rows = await judge.query(valueCase.query);
					valueCase.value = String(rows[0][0]);
				} catch (error) {
					// The data keeps the number of an error of the server and not its message.
					const number = /SqlException: (\d+) /.exec(String(error))?.[1];
					if (number === undefined) throw error;
					valueCase.value = `error ${number}`;
				}
			}
		},
		{ server: true },
	);
	writeFileSync(
		path,
		'{\n\t"cases": [\n' + structure.cases.map((item) => '\t\t' + JSON.stringify(item)).join(',\n')
			+ '\n\t],\n\t"values": [\n' + structure.values.map((item) => '\t\t' + JSON.stringify(item)).join(',\n')
			+ '\n\t]\n}\n',
	);
	for (const structureCase of structure.cases) {
		console.log(
			`${
				structureCase.kind === 'boolean' ? 'B' : 'S'
			}  ${structureCase.expression}  =>  ${structureCase.tree}  [server: ${structureCase.server}]`,
		);
	}
	for (const valueCase of structure.values) console.log(`V  ${valueCase.query}  =>  ${valueCase.value}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
