import { join } from 'node:path';
import ts from 'typescript';
import type { NodeField } from '../shared/ast/node-table.ts';
import { repositoryDir } from './writer.ts';

const baseFields: ReadonlySet<string> = new Set(['kind', 'start', 'end', 'cst']);

const membersOf = (type: ts.Type): readonly ts.Type[] => (type.isUnion() ? type.types : [type]);

/** The compiler gives the members of a union in an order that depends on the files it read before, so the table sorts them. */
const sorted = (names: Iterable<string>): string[] => [...new Set(names)].sort();

const quote = (text: string): string => `'${text.replace(/[\\']/g, '\\$&')}'`;
const renderList = (names: readonly string[]): string => `[${names.map(quote).join(', ')}]`;

/**
 * The modules about the AST node kinds of a dialect by file name, read from the interfaces of `src/ast/types/nodes.ts` of the
 * dialect: the full table for the tests, and the fields that can hold nodes for the walk.
 */
export function renderNodeTableModules(dialect: string): Record<'node-table.ts' | 'child-fields.ts', string> {
	const file = `dialects/${dialect}/src/ast/types/nodes.ts`;
	const program = ts.createProgram([join(repositoryDir, file)], { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, strict: true, allowImportingTsExtensions: true, noEmit: true, types: [] });
	const checker = program.getTypeChecker();
	const exported = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(join(repositoryDir, file))!)!);
	const nodeMap = checker.getDeclaredTypeOfSymbol(exported.find(({ name }) => name.toLowerCase() === `${dialect}nodes`)!);
	const typeOf = (parent: ts.Type, name: string): ts.Type => checker.getTypeOfSymbol(parent.getProperty(name)!);
	const kindOf = (node: ts.Type): string => (typeOf(node, 'kind') as ts.StringLiteralType).value;

	const readField = (place: string, type: ts.Type): NodeField => {
		const kinds: string[] = [];
		const values: ('boolean' | 'number' | 'string')[] = [];
		const words: string[] = [];
		const nullDepths = new Set<number>();
		const valueDepths = new Set<number>();
		const visit = (member: ts.Type, depth: number): void => {
			if (member.isUnion()) return member.types.forEach((item) => visit(item, depth));
			if (checker.isArrayType(member)) return visit(checker.getTypeArguments(member as ts.TypeReference)[0], depth + 1);
			if (member.flags & ts.TypeFlags.Null) {
				nullDepths.add(depth);
				return;
			}
			valueDepths.add(depth);
			if (member.flags & ts.TypeFlags.BooleanLike) values.push('boolean');
			else if (member.flags & ts.TypeFlags.Number) values.push('number');
			else if (member.flags & ts.TypeFlags.String) values.push('string');
			else if (member.isStringLiteral()) words.push(member.value);
			else if (member.getProperty('kind') !== undefined) kinds.push(kindOf(member));
			else throw new Error(`The table of the node kinds cannot describe the type ${checker.typeToString(member)} of ${place}.`);
		};
		visit(type, 0);
		const [listDepth] = valueDepths;
		if (valueDepths.size !== 1 || listDepth > 2 || [...nullDepths].some((depth) => depth > 1 || depth > listDepth)) {
			throw new Error(`The table of the node kinds cannot describe the lists of the type ${checker.typeToString(type)} of ${place}.`);
		}
		return {
			...(kinds.length > 0 && { kinds: sorted(kinds) }),
			...(values.length > 0 && { values: sorted(values) as typeof values }),
			...(words.length > 0 && { words: sorted(words) }),
			...(listDepth > 0 && { listDepth: listDepth as 1 | 2 }),
			...(nullDepths.has(0) && { canBeNull: true }),
			...(nullDepths.has(1) && { canItemBeNull: true }),
		};
	};

	const unionNames = new Map<string, string>();
	for (const { name } of nodeMap.getProperties()) {
		const nodes = membersOf(typeOf(nodeMap, name));
		const text = renderList(sorted(nodes.filter((node) => node.getProperty('kind') !== undefined).map(kindOf)));
		if (nodes.length > 1 && !unionNames.has(text)) unionNames.set(text, name);
	}
	const usedUnions = new Set<string>();
	const renderKinds = (kinds: readonly string[]): string => {
		const text = renderList(kinds);
		const name = unionNames.get(text);
		if (name === undefined) return text;
		usedUnions.add(text);
		return name;
	};

	const nodes = new Map(membersOf(typeOf(nodeMap, 'node')).map((node) => [kindOf(node), node]));
	const kindsByChildFields = new Map<string, string[]>();
	const entries = sorted(nodes.keys()).map((kind) => {
		const childFields: string[] = [];
		const fields = nodes.get(kind)!.getProperties().filter(({ name }) => !baseFields.has(name)).map((property) => {
			const { kinds, values, words, ...flags } = readField(`${kind}.${property.name}`, checker.getTypeOfSymbol(property));
			const parts = Object.entries(flags).map(([name, value]) => `${name}: ${value}`);
			if (words !== undefined) parts.unshift(`words: ${renderList(words)}`);
			if (values !== undefined) parts.unshift(`values: ${renderList(values)}`);
			if (kinds !== undefined) {
				parts.unshift(`kinds: ${renderKinds(kinds)}`);
				childFields.push(property.name);
			}
			return `\t\t${property.name}: { ${parts.join(', ')} },\n`;
		});
		const childFieldText = childFields.join(' ');
		kindsByChildFields.set(childFieldText, [...(kindsByChildFields.get(childFieldText) ?? []), kind]);
		return `\t${kind}: {${fields.length === 0 ? '' : `\n${fields.join('')}\t`}},\n`;
	});
	const unions = [...unionNames].filter(([text]) => usedUnions.has(text)).map(([text, name]) => `const ${name} = ${text} as const;\n`);
	const header = `// This file is generated by \`npm run generate\` from ${file}. Do not edit it.\n`;
	return {
		'node-table.ts': `${header}
import type { NodeTable } from '../../../../shared/ast/node-table.ts';

${unions.join('')}
export const nodeTable = {
${entries.join('')}} as const satisfies NodeTable;
`,
		'child-fields.ts': `${header}
import { readChildFields } from '../../../../shared/ast/walk.ts';

export const childFields = /* @__PURE__ */ readChildFields(\`${[...kindsByChildFields].map(([fields, kinds]) => `${kinds.join(' ')}:${fields}`).join('\n')}\`);
`,
	};
}
