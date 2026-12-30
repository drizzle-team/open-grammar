// Shows how the ClickHouse parser groups the operators of an expression.
// The judge parses `SELECT <expression>` and gives the tree, and this tool
// prints its first select item as nested function calls.
//
// Usage: node tests/clickhouse/conformance/structure.ts [cases.json]
// The default is tests/clickhouse/conformance/structure.json. Each case is
// { expression }. The tool writes the printed tree into the "tree" field.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Tree, withJudge, writeJsonLines } from './oracle.ts';

interface StructureCase {
	readonly expression: string;
	tree?: string;
}

type Node = Readonly<Record<string, unknown>>;

function printValue(value: { field_type: string; value: unknown }): string {
	switch (value.field_type) {
		case 'String':
			return `'${String(value.value).replaceAll("'", "\\'")}'`;
		case 'Null':
			return 'NULL';
		case 'Array':
			return `[${(value.value as Array<{ field_type: string; value: unknown }>).map(printValue).join(', ')}]`;
		case 'Tuple':
			return `(${(value.value as Array<{ field_type: string; value: unknown }>).map(printValue).join(', ')})`;
		default:
			return JSON.stringify(value.value);
	}
}

const children = (list: unknown): Node[] => ((list as Node | undefined)?.children as Node[] | undefined) ?? [];

// Prints an expression with every operator as its function. A literal keeps
// its value, so `-1` is a literal and `negate(1)` is an operator.
export function printTree(node: Node): string {
	let text: string;
	switch (node.type) {
		case 'Identifier': {
			// A part that is not a plain word was quoted, so that `a.\`1\`` differs from the tuple element `a.1`.
			const parts = (node.name_parts as string[] | undefined) ?? [String(node.name)];
			text = parts.map((part) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(part) ? part : `\`${part}\``)).join('.');
			break;
		}
		case 'Literal':
			text = printValue(node.value as { field_type: string; value: unknown });
			break;
		case 'Function': {
			const parameters = node.parameters === undefined
				? ''
				: `(${children(node.parameters).map(printTree).join(', ')})`;
			text = `${node.name}${parameters}(${children(node.arguments).map(printTree).join(', ')})`;
			if (node.is_window_function === true) {
				text += typeof node.window_name === 'string'
					? ` OVER ${node.window_name}`
					: ' OVER (<WindowDefinition>)';
			}
			break;
		}
		case 'Asterisk':
			text = node.transformers === undefined
				? '*'
				: `* ${children(node.transformers).map((transformer) => `<${transformer.type}>`).join(' ')}`;
			break;
		case 'QueryParameter':
			text = `{${node.name}:${node.param_type}}`;
			break;
		case 'Subquery':
			text = '(subquery)';
			break;
		default:
			text = `<${node.type}>`;
	}
	return typeof node.alias === 'string' ? `(${text} AS ${node.alias})` : text;
}

function firstSelectItem(tree: Tree): Node {
	const select = children(tree.list_of_selects)[0];
	return children(select.select)[0];
}

async function main() {
	const path = resolve(process.argv[2] ?? join(import.meta.dirname, 'structure.json'));
	const cases: StructureCase[] = JSON.parse(readFileSync(path, 'utf8'));
	await withJudge(async ({ judge }) => {
		for (const structureCase of cases) {
			const parse = await judge.parse(`SELECT ${structureCase.expression}`);
			if (!parse.accepted) {
				structureCase.tree = `error ${parse.code} at ${
					parse.position === null ? 'no position' : parse.position - 'SELECT '.length
				}`;
			} else if (parse.tree === null) throw new Error(`The server gave no tree for ${structureCase.expression}.`);
			else structureCase.tree = printTree(firstSelectItem(parse.tree));
		}
	});
	writeJsonLines(path, cases);
	for (const structureCase of cases) console.log(`${structureCase.expression}  =>  ${structureCase.tree}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
