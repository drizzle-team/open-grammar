import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileGrammar } from '../../generator/compile.ts';
import { renderCstTypesModule } from '../../generator/cst-types.ts';
import { buildTables, loadDefinition } from '../../generator/main.ts';
import type { CstElement, CstNode, ParseResult } from '../../shared/parser/types.ts';

const readGeneratedText = (dialect: string): string =>
	readFileSync(new URL(`../../dialects/${dialect}/src/generated/cst.ts`, import.meta.url), 'utf8');

/** Fails when the committed CST types of the dialect differ from the types that its grammar definition gives. */
export async function assertCstTypesAreFresh(dialect: string): Promise<void> {
	const generatedText = readGeneratedText(dialect);
	const { tables } = buildTables(compileGrammar(await loadDefinition(`dialects/${dialect}/grammar/index.ts`)).grammar);
	const [header] = generatedText.split('\n');
	const typesModule = /from '([^']+)'/.exec(generatedText)![1];
	assert.ok(renderCstTypesModule(tables, header, typesModule) === generatedText, 'Run bun run generate.');
}

/** The type names of a tuple or a union. A token whose name holds the separator gets another spelling before the split. */
function splitTypes(text: string, separator: string): string[] {
	if (text === '') return [];
	const protect = (name: string): string =>
		name.replace(/'[^']*'/g, (quoted) => quoted.replaceAll(',', '\u0001').replaceAll('|', '\u0002'));
	return protect(text).split(separator).map((type) => type.replaceAll('\u0001', ',').replaceAll('\u0002', '|'));
}

/**
 * Fails when a node of a statement without errors and repairs has children that the generated type of its production does not
 * have, or when the statements have fewer than `minimumSeen` productions.
 */
export function assertCstTypesMatch(dialect: string, results: Iterable<ParseResult>, minimumSeen: number): void {
	const generatedText = readGeneratedText(dialect);
	const tokenKinds = new Map(
		[...generatedText.matchAll(/^type (\w+_token) = Token<(.*)>;$/gm)].map((
			[, name, kinds],
		) => [name, new Set(splitTypes(kinds, ' | '))]),
	);
	const itemTypes = new Map(
		[...generatedText.matchAll(/^type (\w+_item) = (.*);$/gm)].map((
			[, name, types],
		) => [name, splitTypes(types, ' | ')]),
	);
	const productions = new Map(
		[...generatedText.matchAll(/^\t\| Production<'(\w+)', (\d+), '.*?', readonly \[(.*)\]>;?$/gm)].map((
			[, kind, production, types],
		) => [Number(production), { kind, types: splitTypes(types, ', ') }]),
	);
	const hasType = (element: CstElement, type: string): boolean =>
		element.type === 'node'
			? type === `${element.kind}_node`
			: type === `Token<'${element.kind}'>` || tokenKinds.get(type)?.has(`'${element.kind}'`) === true;

	const seen = new Set<number>();
	const check = (node: CstNode): void => {
		const production = productions.get(node.production);
		assert.ok(production !== undefined, `The production ${node.production} of ${node.kind} has no type.`);
		assert.equal(production.kind, node.kind);
		const { types } = production;
		const children = [...node.children];
		const rest = types.findIndex((type) => type.startsWith('...'));
		const expected = types.filter((_, index) => index !== rest);
		if (rest >= 0) {
			const items = itemTypes.get(types[rest].slice(3, -2))!;
			for (const item of children.splice(rest, children.length - expected.length)) {
				assert.ok(items.some((type) => hasType(item, type)), `${node.kind} has no item of the kind ${item.kind}.`);
			}
		}
		assert.equal(children.length, expected.length, `The number of children of ${node.kind} (${node.production})`);
		children.forEach((child, index) =>
			assert.ok(
				hasType(child, expected[index]),
				`${node.kind} (${node.production}) has ${child.kind} at the place of ${expected[index]}.`,
			)
		);
		seen.add(node.production);
	};
	for (const { statements } of results) {
		for (const statement of statements) {
			if (statement.errors.length > 0 || statement.hasRepair) continue;
			const pending: CstElement[] = [statement.cst];
			while (pending.length > 0) {
				const element = pending.pop()!;
				if (element.type === 'token') continue;
				check(element);
				for (const child of element.children) pending.push(child);
			}
		}
	}
	assert.ok(seen.size > minimumSeen, `The corpus covers only ${seen.size} productions.`);
}
