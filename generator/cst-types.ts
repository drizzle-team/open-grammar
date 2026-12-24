import { grammarOf } from '../shared/parser/parser.ts';
import { rightSideOfRule, type Tables } from '../shared/parser/tables.ts';

/**
 * The module with the type of the CST node of each rule: a union with one member for each production.
 * A rule that the parser flattens has the children of the inner lists first, then the symbols of the production.
 */
export function renderCstTypesModule(tables: Tables, header: string, typesModule: string): string {
	// A token keeps its own kind when the parser reads it as another terminal, so the production does not give the kind of the token.
	if (tables.fallback !== undefined || tables.wildcard !== undefined) throw new Error('The CST types do not support a grammar with a fallback or a wildcard terminal.');
	const { ruleNames, splicePositions } = grammarOf(tables);
	const quote = (text: string): string => `'${text.replace(/[\\']/g, '\\$&')}'`;
	const typeOf = (symbol: number): string => (symbol < tables.terminalCount ? `Token<${quote(tables.symbolNames[symbol])}>` : `${tables.symbolNames[symbol]}_node`);

	const rulesByName = new Map<string, number[]>();
	// Rule 1 is `$accept`, which gives no node.
	for (let rule = 2; rule <= tables.ruleCount; rule++) rulesByName.set(ruleNames[rule], [...(rulesByName.get(ruleNames[rule]) ?? []), rule]);

	const lines: string[] = [];
	for (const [name, rules] of rulesByName) {
		const ownTypes = rules.map((rule) => {
			const types = Array.from(rightSideOfRule(tables, rule), typeOf);
			// The parser puts the children of the inner list in place of the first symbol (1) or the last symbol (2).
			if (splicePositions[rule] === 1) types.shift();
			if (splicePositions[rule] === 2) types.pop();
			return types;
		});
		if (rules.some((rule) => splicePositions[rule] !== 0)) lines.push(`type ${name}_item = ${[...new Set(ownTypes.flat())].join(' | ')};`);
		const members = rules.map((rule, index) => {
			const inner = `...${name}_item[]`;
			const types = splicePositions[rule] === 1 ? [inner, ...ownTypes[index]] : splicePositions[rule] === 2 ? [...ownTypes[index], inner] : ownTypes[index];
			const text = Array.from(rightSideOfRule(tables, rule), (symbol) => tables.symbolNames[symbol]).join(' ');
			return `\n\t| Production<'${name}', ${rule}, ${quote(text)}, readonly [${types.join(', ')}]>`;
		});
		lines.push(`type ${name}_node =${members.join('')};`);
	}
	return `${header}

import type { CstProduction as Production, CstTerminal as Token } from '${typesModule}';

${lines.join('\n')}

/** The type of the CST node of each rule, by rule name. It describes the nodes of a statement without a repair. */
export interface CstNodes {
${[...rulesByName.keys()].map((name) => `\treadonly ${name}: ${name}_node;`).join('\n')}
}
`;
}
