import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type CstElement, parse } from '../../../dialects/duckdb/src/index.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import { findDifferences, isParsed, type KnownDifference, readCorpus } from './oracle.ts';
import { type StructureCase, structurePath } from './structure.ts';

test('the parser parses what one of the two parsers of DuckDB parses, and gives the error of one of them where both reject a statement, except for the known differences', (context) => {
	const entries = readCorpus();
	const known = assertKnownDifferences({
		found: findDifferences(entries),
		file: new URL('differences.json', import.meta.url),
		key: (item: KnownDifference) => JSON.stringify([item.sql, item.duckdb, item.ours]),
		newText: 'These statements differ from DuckDB. Fix the parser',
		goneText: 'These known differences are gone',
	});
	const parsed = entries.filter((entry) => isParsed(entry.legacy) || isParsed(entry.peg)).length;
	context.diagnostic(
		`${entries.length} statements, ${parsed} that a parser of DuckDB parses, ${known.length} known differences.`,
	);
});

type Grouping = string | readonly Grouping[];

/**
 * The expression of `SELECT <expression>` as nested lists of its parts, without parentheses, empty nodes and nodes of one
 * child. A chain of AND or of OR is one list, because DuckDB makes one node of it.
 */
function groupingOf(source: string, element: CstElement): Grouping {
	if (element.type === 'token') return source.slice(element.start, element.end).toLowerCase();
	const children = element.children.filter((child) => child.type === 'token' || child.end > child.start);
	const [first, inner, last] = children;
	if (
		children.length === 3 && first.type === 'token' && first.kind === '(' && last.type === 'token' && last.kind === ')'
	) return groupingOf(source, inner);
	if (children.length === 1) return groupingOf(source, children[0]);
	const parts = children.map((child) => groupingOf(source, child));
	const operator = parts.length === 3 && (parts[1] === 'and' || parts[1] === 'or') ? parts[1] : undefined;
	if (operator === undefined) return parts;
	return [parts[0], parts[2]].flatMap((
		part,
	) => (Array.isArray(part) && part[1] === operator ? part.filter((_, index) => index % 2 === 0) : [part])).flatMap((
		part,
		index,
	) => (index === 0 ? [part] : [operator, part]));
}

function findNode(element: CstElement, kind: string): CstElement | undefined {
	if (element.type === 'token') return undefined;
	if (element.kind === kind) return element;
	for (const child of element.children) {
		const found = findNode(child, kind);
		if (found !== undefined) return found;
	}
	return undefined;
}

/**
 * The parser binds `->` as the legacy parser does. The PEG parser binds the arrow like the other operators on its left side,
 * so `a = b -> c` is `a = (b -> c)`, and it chains an arrow to the left when another arrow follows its body. But the body of
 * a lambda takes all operators, and one precedence level for `->` cannot give the three. So an expression with an arrow
 * that the two parsers read in different ways is compared with the legacy parser.
 */
/**
 * Both parsers read `a -> b ->> c` as `(a -> b) ->> c`, and the parser reads `a -> (b ->> c)`. `->>` binds like the other
 * operators, so that `a = b ->> c` is `a = (b ->> c)` as in the PEG parser, and the body of a lambda takes all operators.
 */
const knownPairs = new Set(['a -> b ->> c and a -> (b ->> c)', 'a -> b ->> c and (a -> b) ->> c']);

const isArrowDifference = (item: StructureCase): boolean =>
	/->(?!>)/.test(item.expression) && hasTree(item.peg) && hasTree(item.legacy) && item.peg !== item.legacy;

const hasTree = (printed: string): boolean => !printed.startsWith('error: ') && !printed.startsWith('syntax error: ');

test('the parser groups the operators as the PEG parser of DuckDB does, and as the legacy parser where the PEG parser rejects one of two texts and for the arrow', () => {
	const cases = JSON.parse(readFileSync(structurePath, 'utf8')) as StructureCase[];
	const groups = new Map<string, (StructureCase & { readonly grouping: string })[]>();
	const wrongAnswers: string[] = [];
	for (const structureCase of cases) {
		const source = `SELECT ${structureCase.expression}`;
		const result = parse(source);
		const isRejected = structureCase.peg.startsWith('syntax error: ')
			&& structureCase.legacy.startsWith('syntax error: ');
		if (isRejected !== result.errors.length > 0) wrongAnswers.push(structureCase.expression);
		if (result.errors.length > 0) continue;
		const key = structureCase.expression.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
		groups.set(key, [...(groups.get(key) ?? []), {
			...structureCase,
			grouping: JSON.stringify(groupingOf(source, findNode(result.statements[0].cst, 'target_el')!)),
		}]);
	}
	assert.deepEqual(wrongAnswers, []);
	const wrongGroupings: string[] = [];
	const foundKnown = new Set<string>();
	let pairs = 0;
	let arrowPairs = 0;
	for (const group of groups.values()) {
		for (const [index, left] of group.entries()) {
			for (const right of group.slice(index + 1)) {
				const isPegRejected = left.peg.startsWith('syntax error: ') || right.peg.startsWith('syntax error: ');
				const isArrow = isArrowDifference(left) || isArrowDifference(right);
				const parser = hasTree(left.peg) && hasTree(right.peg) && !isArrow
					? 'peg'
					: (isPegRejected || isArrow) && hasTree(left.legacy) && hasTree(right.legacy)
					? 'legacy'
					: undefined;
				if (isArrow) arrowPairs++;
				if (parser === undefined) continue;
				pairs++;
				const pair = `${left.expression} and ${right.expression}`;
				if ((left.grouping === right.grouping) === (left[parser] === right[parser])) continue;
				if (knownPairs.has(pair)) foundKnown.add(pair);
				else {wrongGroupings.push(
						`${pair}: ${left.grouping} and ${right.grouping}, ${parser}: ${left[parser]} and ${right[parser]}`,
					);}
			}
		}
	}
	assert.deepEqual(wrongGroupings, []);
	assert.deepEqual([...foundKnown].sort(), [...knownPairs].sort());
	assert.ok(arrowPairs > 5, `${arrowPairs} pairs with an arrow`);
	assert.ok(pairs > 2000, `${pairs} pairs`);
});
