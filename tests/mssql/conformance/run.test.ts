import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { type CstElement, type CstNode, parse } from '../../../dialects/mssql/src/index.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import { compareEntry, type Difference, type Entry, type OracleEntry, readJson, type ServerEntry } from './compare.ts';

const directory = import.meta.dirname;

test('the parser agrees with the deciding judge on the stored corpus, except for the known differences', (context) => {
	const entries = readJson<Entry[]>(join(directory, 'corpus.json'));
	const answers = readJson<OracleEntry[]>(join(directory, 'corpus-oracle.json'));
	const servers = readJson<ServerEntry[]>(join(directory, 'server-oracle.json'));
	const found = entries.flatMap((entry, index) => compareEntry(entry, answers[index], servers[index]));
	const known = assertKnownDifferences<Difference>({
		found,
		file: new URL('differences.json', import.meta.url),
		key: (item) =>
			JSON.stringify([item.sql, item.quotedIdentifier ?? true, item.kind, item.judge ?? null, item.parser ?? null]),
		newText: 'These texts differ from the deciding judge. Fix the parser',
		goneText: 'These known differences are gone',
	});
	context.diagnostic(`${entries.length} texts compared, ${known.length} known differences.`);
});

test('each statement of an accepted text parses alone into the tree that it has in its batch', () => {
	const entries = readJson<Entry[]>(join(directory, 'corpus.json'));
	const shape = (
		element: CstElement,
	): string => (element.type === 'token' ? element.kind : `${element.kind}(${element.children.map(shape).join(' ')})`);
	const differences: string[] = [];
	for (const entry of entries) {
		if (/quoted_identifier/i.test(entry.sql)) continue;
		const result = parse(entry.sql);
		if (result.errors.length > 0 || result.statements.length < 2) continue;
		for (const statement of result.statements) {
			if (statement.start === statement.end) continue;
			const text = entry.sql.slice(statement.start, statement.terminator?.end ?? statement.end);
			const alone = parse(text);
			const isSame = alone.statements.length === 1 && alone.errors.length === 0
				&& shape(alone.statements[0].cst) === shape(statement.cst);
			if (!isSame) differences.push(text.slice(0, 120));
		}
	}
	assert.deepEqual(differences, []);
});

// ---- The tree of an expression in the notation of tests/mssql/conformance/structure.ts ----

interface StructureCase {
	readonly kind: 'scalar' | 'boolean';
	readonly expression: string;
	readonly tree: string;
	readonly server: string;
}

/**
 * The trees where the server groups otherwise than ScriptDOM: the server puts `<<` and `>>` on the level of `+`, `&` and
 * `|`, as the values of structure.json show, and ScriptDOM on the level of `*`.
 */
const serverTrees: Readonly<Record<string, string>> = {
	'a + b >> c': '((a + b) >> c)',
	'a + b << c': '((a + b) << c)',
	'a << b * c': '(a << (b * c))',
	'a & b << c': '((a & b) << c)',
	'a | b << c': '((a | b) << c)',
};

/**
 * The conditions that end before their predicate is complete. ScriptDOM reports them at their last token, and the
 * parser at the end of the input, where ScriptDOM also reports most errors at the end (error 46029).
 */
const endErrors: Readonly<Record<string, string>> = {
	a: 'error at 1',
	'a = 1 AND b': 'error at 11',
	'a BETWEEN b AND c AND d': 'error at 23',
};

const binaryTokens: Readonly<Record<string, string>> = {
	'+': '+',
	'-': '-',
	'*': '*',
	'/': '/',
	'%': '%',
	AMPERSAND: '&',
	VERTICAL_LINE: '|',
	'^': '^',
	LEFT_SHIFT: '<<',
	RIGHT_SHIFT: '>>',
	CONCAT: '||',
	'=': '=',
	NOT_EQUALS_ANSI: '<>',
	NOT_EQUALS: '!=',
	'<': '<',
	'>': '>',
	LESS_OR_EQUALS: '<=',
	GREATER_OR_EQUALS: '>=',
	NOT_LESS: '!<',
	NOT_GREATER: '!>',
	OR: 'OR',
	AND: 'AND',
};

/** Prints the CST of an expression as structure.ts prints the tree of ScriptDOM. */
class TreePrinter {
	readonly source: string;
	constructor(source: string) {
		this.source = source;
	}

	text(element: CstElement): string {
		return this.source.slice(element.start, element.end);
	}

	nodes(element: CstNode): CstNode[] {
		return element.children.filter((child): child is CstNode => child.type === 'node');
	}

	words(node: CstNode): string[] {
		return node.children.flatMap((child) => (child.type === 'token' ? [this.text(child).toUpperCase()] : []));
	}

	print(element: CstElement): string {
		if (element.type === 'token') return this.text(element);
		const children = element.children;
		switch (element.kind) {
			case 'expression':
			case 'condition':
			case 'predicate':
				return this.operation(element);
			case 'collated_operand':
				return children.length === 1
					? this.print(children[0])
					: `(${this.print(children[0])} COLLATE ${this.text(children[2])})`;
			case 'operand':
				return this.operand(element);
			case 'qualified_name':
				return this.text(element).replace(/\s+/g, '');
			case 'constant':
				return this.text(element);
			case 'select_with_parens':
				return '(subquery)';
			case 'cast_function':
				return '<CastCall>';
			case 'case_expression':
				return '<SearchedCaseExpression>';
			case 'function_call':
				return this.call(element);
			case 'member_target':
				return children.length === 3 ? `paren(${this.print(children[1])})` : this.print(children[0]);
			case 'member_access':
				return this.member(element);
			case 'static_member': {
				const [type, , name, ...rest] = children;
				return rest.length === 0
					? `${this.text(type)}::${this.text(name)}`
					: `${this.text(type)}::${this.text(name)}(${this.arguments(rest[0])})`;
			}
		}
		if (children.length === 1) return this.print(children[0]);
		return `<${element.kind}>`;
	}

	operation(node: CstNode): string {
		const children = node.children;
		if (children.length === 1) return this.print(children[0]);
		const first = children[0];
		if (first.type === 'token') {
			if (first.kind === '(') return `paren(${this.print(children[1])})`;
			if (first.kind === 'NOT') return `(NOT ${this.print(children[1])})`;
			if (first.kind === 'EXISTS') return 'EXISTS (subquery)';
			const sign = first.kind === 'TILDE' ? '~' : this.text(first);
			return `(${sign}${this.print(children[1])})`;
		}
		const middle = children[1];
		const rest = children.slice(2);
		if (middle.type === 'token' && binaryTokens[middle.kind] !== undefined) {
			return `(${this.print(first)} ${binaryTokens[middle.kind]} ${this.print(rest[0])})`;
		}
		if (middle.type === 'token' && middle.kind === 'AT_TIME_ZONE') {
			return `(${this.print(first)} AT TIME ZONE ${this.print(rest[0])})`;
		}
		if (middle.type === 'node' && middle.kind === 'comparison_operator') {
			const operator = this.text(middle).replace(/\s+/g, '');
			if (rest.length === 2) {
				return `(${this.print(first)} ${operator} ${
					this.text(rest[0]).toUpperCase().replace('SOME', 'ANY')
				} (subquery))`;
			}
			return `(${this.print(first)} ${operator} ${this.print(rest[0])})`;
		}
		const words = this.words(node);
		const operands = this.nodes(node).filter((child) =>
			!child.kind.endsWith('_optional_NOT') && child.kind !== 'comparison_operator'
		);
		const not = this.nodes(node).some((child) => child.kind.endsWith('_optional_NOT') && child.children.length > 0)
			? 'NOT '
			: '';
		if (words.includes('BETWEEN')) {
			return `(${this.print(operands[0])} ${not}BETWEEN ${this.print(operands[1])} AND ${this.print(operands[2])})`;
		}
		if (words.includes('LIKE')) {
			const escape = operands.length > 2 && operands[2].children.length > 0
				? ` ESCAPE ${this.print(this.nodes(operands[2])[0])}`
				: '';
			return `(${this.print(operands[0])} ${not}LIKE ${this.print(operands[1])}${escape})`;
		}
		if (words.includes('IN')) {
			const set = operands[1].kind === 'select_with_parens'
				? '(subquery)'
				: `(${this.nodes(operands[1]).map((item) => this.print(item)).join(', ')})`;
			return `(${this.print(operands[0])} ${not}IN ${set})`;
		}
		if (words.includes('DISTINCT')) {
			return `(${this.print(operands[0])} ${not === '' ? 'IS DISTINCT FROM' : 'IS NOT DISTINCT FROM'} ${
				this.print(operands[1])
			})`;
		}
		if (words[0] === 'IS') return `(${this.print(operands[0])} ${not === '' ? 'IS NULL' : 'IS NOT NULL'})`;
		return `<${node.kind}>`;
	}

	operand(node: CstNode): string {
		const children = node.children;
		if (children.length === 1) return this.print(children[0]);
		if (children[0].type === 'token' && children[0].kind === '(') return `paren(${this.print(children[1])})`;
		return `<operand>`;
	}

	arguments(element: CstElement): string {
		if (element.type === 'token') return '';
		const items: string[] = [];
		const visit = (node: CstNode): void => {
			for (const child of node.children) {
				if (child.type !== 'node') continue;
				if (child.kind === 'argument' || child.kind === 'function_argument') items.push(this.print(child));
				else visit(child);
			}
		};
		visit(element);
		return items.join(', ');
	}

	call(node: CstNode): string {
		const [name, , ...rest] = node.children;
		const parts = this.text(name).split('.');
		const prefix = parts.length > 1 ? `[${parts.slice(0, -1).join('.')}].` : '';
		const argumentsNode = rest.find((child) => child.type === 'node' && child.kind.includes('function_arguments'));
		return `${prefix}${parts[parts.length - 1]}(${argumentsNode === undefined ? '' : this.arguments(argumentsNode)})`;
	}

	member(node: CstNode): string {
		const [target, , name, call] = node.children;
		const base = this.print(target);
		if (call === undefined || (call.type === 'node' && call.children.length === 0)) {
			return `property(${base}.${this.text(name)})`;
		}
		return `${base}.${this.text(name)}(${this.arguments(call)})`;
	}
}

/** The node of the expression in `SELECT <expression>` or of the condition in `SELECT 1 WHERE <condition>`. */
function expressionNode(root: CstNode, kind: 'expression' | 'condition'): CstNode | undefined {
	let found: CstNode | undefined;
	const visit = (node: CstNode): void => {
		if (found !== undefined) return;
		if (node.kind === kind) {
			found = node;
			return;
		}
		for (const child of node.children) if (child.type === 'node') visit(child);
	};
	visit(root);
	return found;
}

test('the operators group as structure.json shows, with the levels of the server for << and >>', () => {
	const cases = readJson<{ cases: StructureCase[] }>(join(directory, 'structure.json')).cases;
	const differences: string[] = [];
	for (const item of cases) {
		const prefix = item.kind === 'scalar' ? 'SELECT ' : 'SELECT 1 WHERE ';
		const sql = prefix + item.expression;
		const result = parse(sql);
		const expected = serverTrees[item.expression] ?? item.tree;
		const errorMatch = /^error \d+ at (\d+)$/.exec(expected);
		const error = result.errors[0];
		let ours: string;
		if (error !== undefined) {
			ours = `error at ${error.start - prefix.length}`;
		} else {
			const node = expressionNode(result.statements[0].cst, item.kind === 'scalar' ? 'expression' : 'condition');
			ours = node === undefined ? '<none>' : new TreePrinter(sql).print(node);
		}
		const theirs = endErrors[item.expression] ?? (errorMatch === null ? expected : `error at ${errorMatch[1]}`);
		if (ours !== theirs) differences.push(`${item.expression}: ${ours}, the judge ${theirs}`);
	}
	assert.deepEqual(differences, []);
});
