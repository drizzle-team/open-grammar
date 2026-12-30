import {
	type CstElement,
	type CstToken,
	grammarOf,
	Parser,
	type Tables,
	terminalOf,
} from '../../shared/parser/index.ts';

/** Parses a list of token kinds with the tables, and gives the CST as text such as `e(e(NUM) PLUS e(NUM))`, or null on an error. */
export function parseKinds(tables: Tables, kinds: readonly string[]): string | null {
	const grammar = grammarOf(tables);
	const parser = new Parser(grammar);
	let offset = 0;
	for (const kind of kinds) {
		const token: CstToken = {
			type: 'token',
			kind,
			tokenClass: 'keyword',
			start: offset,
			end: offset + 1,
			leading: [],
			isMissing: false,
		};
		offset += 2;
		if (!parser.push(terminalOf(grammar, kind), token)) return null;
	}
	return parser.pushEnd(offset) && parser.root !== null ? shape(parser.root) : null;
}

function shape(element: CstElement): string {
	if (element.type === 'token') return element.kind;
	return `${element.kind}(${element.children.map(shape).join(' ')})`;
}
