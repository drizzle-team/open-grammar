import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse, type CstElement } from '../../src/mysql/index.ts';
import { compareAll, coveredKinds, dataDir, differenceKey, differencesPath, kindOf, readEntries, type KnownDifference } from '../../tools/corpus/mysql/conformance.ts';
import { servers } from '../../tools/corpus/mysql/servers.ts';

const entries = readEntries();

test('the parser agrees with the servers on the statements of its kinds, except for the known differences', (context) => {
	const known = JSON.parse(readFileSync(differencesPath, 'utf8')) as KnownDifference[];
	const { differences, compared, skipped } = compareAll(entries);
	const knownKeys = new Set(known.map(differenceKey));
	const foundKeys = new Set(differences.map(differenceKey));
	assert.deepEqual(
		differences.filter((item) => !knownKeys.has(differenceKey(item))),
		[],
		'These statements differ from the servers. Fix the parser, or add them with a reason to test/conformance/mysql/differences.json.',
	);
	assert.deepEqual(
		known.filter((item) => !foundKeys.has(differenceKey(item))),
		[],
		'These known differences are gone. Remove them from test/conformance/mysql/differences.json.',
	);
	assert.ok(known.every((item) => item.reason.length > 0));
	const skippedText = [...skipped].sort((left, right) => right[1] - left[1]).map(([kind, count]) => `${kind} ${count}`).join(', ');
	context.diagnostic(`${compared} statements compared, ${known.length} known differences. Skipped by kind: ${skippedText}.`);
});

test('a statement of these kinds that only some server versions accept is accepted', (context) => {
	const known = new Set((JSON.parse(readFileSync(differencesPath, 'utf8')) as KnownDifference[]).map((item) => item.sql));
	const versions = servers.map((server) => server.version);
	const split = entries.filter((entry) => coveredKinds.has(kindOf(entry.sql, entry.sqlMode)) && new Set(versions.map((version) => entry.answers[version].accepted)).size > 1);
	assert.ok(split.length > 0);
	const rejected = split.filter((entry) => !known.has(entry.sql) && !versions.some((version) => entry.answers[version].accepted && parse(entry.sql, { sqlMode: entry.sqlMode, version }).errors.length === 0));
	assert.deepEqual(
		rejected.map((entry) => entry.sql),
		[],
	);
	context.diagnostic(`${split.length} statements that only some versions accept: ${split.map((entry) => entry.sql).join(' | ')}`);
});

interface StructureCase {
	readonly expression: string;
	readonly sqlMode?: string;
	readonly printed: Readonly<Record<string, string>>;
}

/** The expression of `SELECT <expression>` as nested brackets of its parts, without parentheses and without nodes of one child. */
function groupingOf(source: string, element: CstElement): string {
	if (element.type === 'token') return source.slice(element.start, element.end).toLowerCase();
	const [first, inner, last] = element.children;
	if (element.children.length === 3 && first.type === 'token' && first.kind === '(' && last.type === 'token' && last.kind === ')') return groupingOf(source, inner);
	if (element.children.length === 1) return groupingOf(source, element.children[0]);
	return `[${element.children.map((child) => groupingOf(source, child)).join(' ')}]`;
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

test('the parser groups the operators as the servers do in a view', () => {
	const cases = JSON.parse(readFileSync(join(dataDir, 'structure.json'), 'utf8')) as StructureCase[];
	const groups = new Map<string, { readonly printed: string; readonly grouping: string; readonly expression: string }[]>();
	for (const structureCase of cases) {
		const printed = new Set(Object.values(structureCase.printed));
		assert.equal(printed.size, 1, `The versions print ${structureCase.expression} in different ways.`);
		const source = `SELECT ${structureCase.expression}`;
		const result = parse(source, { sqlMode: structureCase.sqlMode });
		assert.deepEqual(result.errors, [], structureCase.expression);
		const item = findNode(result.statements[0].cst, 'target_el')!;
		const key = `${structureCase.sqlMode ?? ''} ${structureCase.expression.replace(/[()\s]/g, '')}`;
		const group = groups.get(key) ?? [];
		group.push({ printed: [...printed][0], grouping: groupingOf(source, item), expression: structureCase.expression });
		groups.set(key, group);
	}
	let pairs = 0;
	for (const group of groups.values()) {
		for (const left of group) {
			for (const right of group) {
				if (left === right) continue;
				pairs++;
				assert.equal(left.grouping === right.grouping, left.printed === right.printed, `${left.expression} and ${right.expression}: ${left.grouping} and ${right.grouping}`);
			}
		}
	}
	assert.ok(pairs > 100);
});
