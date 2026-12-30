// Shows how the two parsers of DuckDB 2.0.1 group the operators of an expression. Both give the tree of `SELECT <expression>`
// through json_serialize_sql, which parses and runs nothing, and the tool prints each tree as text with every operator in
// parentheses.
//
// node tests/duckdb/conformance/structure.ts <extension directory>
//
// The extension directory holds the extension legacy_parser, as the build of the corpus downloads it (README.md). The tool
// writes tests/duckdb/conformance/structure.json: each case is { expression, peg, legacy }, with the printed tree of each
// parser, or its error.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { conformanceDir, openJudge } from './oracle.ts';

export const structurePath = join(conformanceDir, 'structure.json');

/** The binary operators by level of the PEG grammar (expression.gram), from the weakest to the strongest binding. COLLATE takes a name, so it is a postfix operator here. */
const binaryLevels: readonly (readonly string[])[] = [
	['or'],
	['and'],
	['is distinct from', 'is not distinct from'],
	['=', '<', '<>', '>=', '=='],
	['like', 'glob', 'similar to', 'not like', '~', '~~', '!~~*', '~~~'],
	['||', '->>', '@>', '^@'],
	['&', '|', '<<', '>>'],
	['+', '-'],
	['*', '/', '//', '%'],
	['^', '**'],
	['at time zone'],
];

const prefixOperators = ['not', '~', '-', '+', '@'];
const postfixOperators = [
	' in (c)',
	' not in (c)',
	' between c and d',
	' collate c',
	' is null',
	' is not true',
	' isnull',
	' notnull',
	' not null',
	'!',
	'::int',
	'[1]',
	'[1:2]',
	'.f',
];

/** The cases: each pair of operators of the same or of neighboring levels, and each prefix and postfix operator with each binary operator. */
function structureCases(): string[] {
	const cases: string[] = [];
	const binary = (left: string, operator: string, right: string): string => `${left} ${operator} ${right}`;
	const groupings = (first: string, second: string): string[] => [
		binary(binary('a', first, 'b'), second, 'c'),
		binary(`(${binary('a', first, 'b')})`, second, 'c'),
		binary('a', first, `(${binary('b', second, 'c')})`),
	];
	for (const [index, level] of binaryLevels.entries()) {
		const neighbors = [...level, ...(binaryLevels[index + 1] ?? [])];
		for (const first of level) {
			for (const second of neighbors) {
				cases.push(...groupings(first, second));
				if (second !== first && !level.includes(second)) cases.push(...groupings(second, first));
			}
		}
	}
	for (const operator of binaryLevels.flat()) {
		for (const prefix of prefixOperators) {
			cases.push(
				`${prefix} a ${operator} b`,
				`(${prefix} a) ${operator} b`,
				`${prefix} (a ${operator} b)`,
				`a ${operator} ${prefix} b`,
			);
		}
		for (const postfix of postfixOperators) {
			cases.push(`a ${operator} b${postfix}`, `(a ${operator} b)${postfix}`, `a ${operator} (b${postfix})`);
		}
	}
	// The arrow of a lambda against one operator of each level, on both sides.
	for (const level of binaryLevels) cases.push(...groupings(level[0], '->'), ...groupings('->', level[0]));
	for (const prefix of prefixOperators) {
		for (const postfix of postfixOperators) {
			cases.push(`${prefix} a${postfix}`, `(${prefix} a)${postfix}`, `${prefix} (a${postfix})`);
		}
	}
	cases.push(
		'2 * 3!',
		'a -> b + c',
		'(a -> b) + c',
		'a -> b ->> c',
		'a -> (b ->> c)',
		'(a -> b) ->> c',
		'a between b and c and d',
		'a between b + c and d',
		'a not between b and c or d',
		'a in (b) = c',
		'(a in (b)) = c',
		'a like b escape c || d',
		'a = any (select 1) = b',
		'- a ** b',
		'a::int[]',
		'a ^ - b',
		'a = b -> c',
		'(a = b) -> c',
		'a = (b -> c)',
		'a -> b = c',
		'a -> b -> c',
		'(a -> b) -> c',
		'a -> (b -> c)',
		'a || b -> c',
		'a -> b || c',
		'a in (b) in (c)',
		'(a in (b)) in (c)',
		'a in (b) like c',
		'(a in (b)) like c',
		'a like b in (c)',
		'a like (b in (c))',
		'a between b and c in (d)',
		'a in (b) between c and d',
		'a & b ~~ c',
		'a = b ->> c',
		'a ->> b = c',
		'a = any (select 1)',
		'a || b = any (select 1)',
		'a = - b!',
		'lambda x: x + 1',
		'a::int[]::text',
	);
	return [...new Set(cases)];
}

const defaults: Readonly<Record<string, unknown>> = {
	alias: '',
	schema: '',
	catalog: '',
	filter: null,
	distinct: false,
	export_state: false,
	is_legacy_function_call: false,
	is_operator: true,
};

/** The text of an expression of json_serialize_sql: each operator call with its arguments in parentheses, and other nodes by their type. */
export function printExpression(node: unknown): string {
	if (Array.isArray(node)) return `[${node.map(printExpression).join(', ')}]`;
	if (node === null || typeof node !== 'object') return JSON.stringify(node);
	const record = node as Record<string, unknown>;
	if (record.class === 'CONSTANT') return (record.literal as { text: string }).text;
	if (record.class === 'COLUMN_REF') return (record.column_names as string[]).join('.');
	if (record.class === 'FUNCTION') {
		const args = (record.arguments as { expression: unknown }[]).map((argument) =>
			printExpression(argument.expression)
		);
		const name = String(record.function_name);
		return record.is_operator === true && args.length === 2
			? `(${args[0]} ${name} ${args[1]})`
			: `${name}(${args.join(', ')})`;
	}
	const parts = Object.entries(record)
		.filter(([key, value]) =>
			!key.startsWith('query_location') && key !== 'class' && key !== 'type' && defaults[key] !== value
		)
		.map(([key, value]) => `${key}: ${printExpression(value)}`);
	return `${String(record.type)}{${parts.join(', ')}}`;
}

/**
 * The printed tree of the first item of the select list, `syntax error: <message>` when the parser rejects the expression, or
 * `error: <message>` when only the transformer rejects it after the parse.
 */
function printSelectItem(json: string): string {
	const result = JSON.parse(json) as {
		error: boolean;
		error_message?: string;
		error_subtype?: string;
		statements?: { node: { select_list: unknown[] } }[];
	};
	if (result.error) {
		return `${result.error_subtype === 'SYNTAX_ERROR' ? 'syntax error' : 'error'}: ${result.error_message}`;
	}
	return printExpression(result.statements?.[0].node.select_list[0]);
}

export interface StructureCase {
	readonly expression: string;
	readonly peg: string;
	readonly legacy: string;
}

if (import.meta.main) {
	const extensionDir = process.argv[2];
	if (extensionDir === undefined) throw new Error('Give the extension directory that holds legacy_parser.');
	const peg = await openJudge('peg', extensionDir);
	const legacy = await openJudge('legacy', extensionDir);
	const cases: StructureCase[] = [];
	for (const expression of structureCases()) {
		const sql = `SELECT ${expression}`;
		cases.push({
			expression,
			peg: printSelectItem(await peg.serialize(sql)),
			legacy: printSelectItem(await legacy.serialize(sql)),
		});
	}
	peg.close();
	legacy.close();
	writeFileSync(structurePath, `[\n${cases.map((item) => JSON.stringify(item)).join(',\n')}\n]\n`);
	const differences = cases.filter((item) => item.peg !== item.legacy);
	console.log(`${cases.length} cases, ${differences.length} that the parsers read in different ways:`);
	for (const item of differences) console.log(`  ${item.expression}  =>  ${item.peg}  |  ${item.legacy}`);
}
