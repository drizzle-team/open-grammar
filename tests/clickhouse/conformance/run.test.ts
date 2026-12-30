import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { type CstElement, type CstNode, parse } from '../../../dialects/clickhouse/src/index.ts';
import { assertKnownDifferences } from '../../kit/known.ts';
import { type Answer, compareEntry, type Difference, type Entry, readJson } from './compare.ts';

const directory = import.meta.dirname;

test('the parser agrees with the judge on the stored corpus and on the statements of extra.json, except for the known differences', (context) => {
	const extra = readJson<Pick<Entry, 'sql'>[]>(join(directory, 'extra.json')).map((item): Entry => ({
		file: 'extra.json',
		line: 1,
		...item,
	}));
	const entries = [...readJson<Entry[]>(join(directory, 'corpus.json')), ...extra];
	const answers = [
		...readJson<Answer[]>(join(directory, 'corpus-oracle.json')),
		...readJson<Answer[]>(join(directory, 'extra-oracle.json')),
	];
	const found = entries.flatMap((entry, index) => compareEntry(entry, answers[index]) ?? []);
	const known = assertKnownDifferences<Difference>({
		found,
		file: new URL('differences.json', import.meta.url),
		key: (item) => JSON.stringify([item.sql, item.settings ?? {}, item.kind, item.judge ?? null, item.parser ?? null]),
		newText: 'These statements differ from the judge. Fix the parser',
		goneText: 'These known differences are gone',
	});
	context.diagnostic(`${entries.length} statements compared, ${known.length} known differences.`);
});

// ---- The tree of an expression in the notation of tests/clickhouse/conformance/structure.ts ----

const operatorFunctions: Readonly<Record<string, string>> = {
	'=': 'equals',
	NOT_EQUALS: 'notEquals',
	SPACESHIP: 'isNotDistinctFrom',
	'<': 'less',
	'>': 'greater',
	LESS_OR_EQUALS: 'lessOrEquals',
	GREATER_OR_EQUALS: 'greaterOrEquals',
	LIKE: 'like',
	ILIKE: 'ilike',
	'NOT LIKE': 'notLike',
	'NOT ILIKE': 'notILike',
	REGEXP: 'match',
	TILDE: 'match',
	TILDE_ASTERISK: 'matchCaseInsensitive',
	NOT_TILDE: 'notMatch',
	NOT_TILDE_ASTERISK: 'notMatchCaseInsensitive',
	'SIMILAR TO': 'similarTo',
	'NOT SIMILAR TO': 'notSimilarTo',
	IN: 'in',
	'NOT IN': 'notIn',
	'GLOBAL IN': 'globalIn',
	'GLOBAL NOT IN': 'globalNotIn',
	PIPE: '__compose',
	CONCAT: 'concat',
	'+': 'plus',
	'-': 'minus',
	'*': 'multiply',
	'/': 'divide',
	'%': 'modulo',
	MOD: 'modulo',
	DIV: 'intDiv',
	OR: 'or',
	AND: 'and',
};
const mergeable = new Set(['or', 'and', 'concat']);
const intervalFunctions: Readonly<Record<string, string>> = {
	DAY: 'Day',
	HOUR: 'Hour',
	MINUTE: 'Minute',
	SECOND: 'Second',
	WEEK: 'Week',
	MONTH: 'Month',
	YEAR: 'Year',
	MICROSECOND: 'Microsecond',
};

/** Prints the expression of `SELECT <expression>` as the judge prints its first select item. */
class TreePrinter {
	readonly source: string;
	constructor(source: string) {
		this.source = source;
	}

	text(element: CstElement): string {
		return this.source.slice(element.start, element.end);
	}

	nodes(element: CstElement): CstNode[] {
		return element.type === 'node' ? element.children.filter((child): child is CstNode => child.type === 'node') : [];
	}

	/** The items of a list of elements or of bracket elements, in order. */
	items(node: CstNode): CstNode[] {
		return node.children.flatMap((child): CstNode[] => {
			if (child.type === 'token') return [];
			if (child.kind === 'element' || child.kind === 'bracket_element') return [child];
			return this.items(child);
		});
	}

	isLiteral(element: CstElement): boolean {
		const printed = this.print(element);
		return /^(-?[\d.]+|'.*'|NULL|true|false|\[.*\]|\(.*\))$/.test(printed) && !/^\(.* AS .*\)$/.test(printed)
			&& !printed.startsWith('(subquery');
	}

	print(element: CstElement): string {
		if (element.type === 'token') return this.token(element.kind, this.text(element));
		switch (element.kind) {
			case 'aliased_expression':
			case 'element':
			case 'bracket_element': {
				const [value, as, name] = element.children;
				if (element.children.length === 1) return this.print(value);
				const alias = as.type === 'node' ? this.text(as).replace(/^AS\s+/i, '') : this.text(name);
				return `(${this.print(value)} AS ${alias.replace(/^`|`$/g, '')})`;
			}
			case 'expression':
			case 'between_bound':
				return this.expression(element);
			case 'operand':
				return this.operand(element);
			case 'name':
				return this.identifier(element);
			case 'constant':
			case 'string_constant':
				return this.constant(element);
			case 'function_call':
				return this.functionCall(element);
			case 'special_function':
				return this.special(element);
			case 'case_expression':
				return this.caseExpression(element);
			case 'interval_expression':
				return this.interval(element);
			case 'columns_matcher':
				return '<ColumnsRegexpMatcher>';
			case 'select_with_parens':
				return '(subquery)';
			case 'query_parameter':
				return this.text(element).replace(/\s+/g, '');
		}
		const nodes = this.nodes(element);
		if (nodes.length === 1 && element.children.length === 1) return this.print(nodes[0]);
		return `<${element.kind}>`;
	}

	token(kind: string, text: string): string {
		if (kind === 'NUMBER') {
			const value = Number(text.replaceAll('_', ''));
			return Number.isNaN(value) ? text : String(value);
		}
		if (kind === 'NULL') return 'NULL';
		if (kind === 'TRUE' || kind === 'FALSE') return kind.toLowerCase();
		if (kind === 'STRING') {
			if (/^[xX]'/.test(text)) return `'${Buffer.from(text.slice(2, -1), 'hex').toString()}'`;
			return `'${text.slice(1, -1).replace(/''/g, "\\'")}'`;
		}
		if (kind === 'HEREDOC') return `'${text.replace(/^\$\w*\$|\$\w*\$$/g, '')}'`;
		return text;
	}

	constant(node: CstNode): string {
		const [first, second] = node.children;
		if (first.type === 'token' && (first.kind === 'DATE' || first.kind === 'TIMESTAMP')) {
			return `${first.kind === 'DATE' ? 'toDate' : 'toDateTime'}(${this.print(second)})`;
		}
		return this.print(first);
	}

	identifier(node: CstNode): string {
		const raw = this.text(node);
		if (/^inf$/i.test(raw)) return '"+Inf"';
		if (/^nan$/i.test(raw)) return '"nan"';
		const name = /^[`"]/.test(raw) ? raw.slice(1, -1) : raw;
		return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `\`${name}\``;
	}

	operator(node: CstNode): string {
		const words = node.children
			.filter((child) =>
				child.type === 'token' || child.kind === 'match_operator' || child.kind === 'comparison_operator'
				|| child.kind.startsWith('expression_optional')
			)
			.map((
				child,
			) => (child.type === 'token'
				? child.kind
				: child.children.map((token) => (token.type === 'token'
					? (token.kind === 'NOT_LA' ? 'NOT' : token.kind === 'GLOBAL_LA' ? 'GLOBAL' : token.kind)
					: '')
				).join(' '))
			);
		return words.join(' ');
	}

	expression(node: CstNode): string {
		const children = node.children;
		const [first, second] = children;
		if (children.length === 1) return this.print(first);
		if (first.type === 'token') {
			if (first.kind === 'NOT') return `not(${this.print(second)})`;
			if (first.kind === '+') return this.print(second);
			const operand = second.type === 'node' ? this.unwrap(second) : second;
			if (operand.type === 'token' && operand.kind === 'NUMBER') return `-${this.print(operand)}`;
			if (
				operand.type === 'node' && operand.kind === 'operand' && operand.children[1]?.type === 'token'
				&& operand.children[1].kind === 'DOUBLE_COLON'
			) {
				const base = this.unwrap(operand.children[0]);
				if (base.type === 'token' && base.kind === 'NUMBER') {
					return `CAST('-${this.text(base)}', '${this.text(operand.children[2])}')`;
				}
			}
			return `negate(${this.print(second)})`;
		}
		const operator = this.operator(node);
		const right = children[children.length - 1];
		if (second.type === 'token' && second.kind === 'ARROW') {
			const parameters = this.unwrap(first);
			const names = parameters.type === 'node' && parameters.kind === 'operand'
				? this.items(parameters).map((item) => this.print(item))
				: [this.print(first)];
			return `lambda(tuple(${names.join(', ')}), ${this.print(right)})`;
		}
		if (second.type === 'token' && second.kind === 'QUESTION') {
			return `if(${this.print(first)}, ${this.print(children[2])}, ${this.print(children[4])})`;
		}
		if (operator.startsWith('IS')) {
			const tail = operator.replace(/^IS\s*/, '');
			if (tail === 'NULL' || tail === 'UNKNOWN') return `isNull(${this.print(first)})`;
			if (tail === 'NOT NULL' || tail === 'NOT UNKNOWN') return `isNotNull(${this.print(first)})`;
			if (tail === 'TRUE' || tail === 'FALSE') return `isNotDistinctFrom(${this.print(first)}, ${tail.toLowerCase()})`;
			if (tail === 'NOT TRUE' || tail === 'NOT FALSE') {
				return `isDistinctFrom(${this.print(first)}, ${tail.slice(4).toLowerCase()})`;
			}
			return `${tail.startsWith('NOT') ? 'isNotDistinctFrom' : 'isDistinctFrom'}(${this.print(first)}, ${
				this.print(right)
			})`;
		}
		if (operator.includes('BETWEEN')) {
			const [low, high] = [
				this.print(children.find((child) => child.type === 'node' && child.kind === 'between_bound')!),
				this.print(right),
			];
			const value = this.print(first);
			return operator.includes('NOT_BETWEEN')
				? `or(less(${value}, ${low}), greater(${value}, ${high}))`
				: `and(greaterOrEquals(${value}, ${low}), lessOrEquals(${value}, ${high}))`;
		}
		if (operator === 'AT TIME ZONE') return `toTimeZone(${this.print(first)}, ${this.print(right)})`;
		const name = operatorFunctions[operator] ?? operator;
		const printedRight = name.endsWith('n') || name.endsWith('In') ? this.inRight(right) : this.print(right);
		if (mergeable.has(name)) {
			const leftText = this.print(first);
			const prefix = `${name}(`;
			const isSame = first.type === 'node' && first.kind === 'expression' && first.children.length === 3
				&& operatorFunctions[this.operator(first)] === name;
			if (isSame) return `${leftText.slice(0, -1)}, ${printedRight})`;
			return `${prefix}${leftText}, ${printedRight})`;
		}
		return `${name}(${this.print(first)}, ${printedRight})`;
	}

	/** The right side of IN: a tuple of one element is the element. */
	inRight(element: CstElement): string {
		const operand = this.unwrap(element);
		if (
			operand.type === 'node' && operand.kind === 'operand' && operand.children.length === 3
			&& operand.children[0].type === 'token' && operand.children[0].kind === '('
		) return this.print(operand.children[1]);
		return this.print(element);
	}

	unwrap(element: CstElement): CstElement {
		let current = element;
		while (
			current.type === 'node' && current.children.length === 1 && current.kind !== 'name'
			&& current.kind !== 'select_with_parens'
		) current = current.children[0];
		return current;
	}

	operand(node: CstNode): string {
		const children = node.children;
		const [first, second, third] = children;
		const kinds = children.map((child) => (child.type === 'token' ? child.kind : child.kind));
		if (first.type === 'token' && first.kind === '(') {
			if (children.length === 2) return 'tuple()';
			const items = this.items(node);
			const isTuple = children.length > 3 || (children.length === 4 && kinds[2] === ',');
			if (!isTuple) return this.print(items[0]);
			const printed = items.map((item) => this.print(item));
			return items.every((item) => this.isLiteral(item) && !/^\(.* AS /.test(this.print(item)))
				? `(${printed.join(', ')})`
				: `tuple(${printed.join(', ')})`;
		}
		if (first.type === 'token' && first.kind === '[') {
			const items = this.items(node);
			if (items.length === 0) return '[]';
			const printed = items.map((item) => this.print(item));
			return items.every((item) => this.isLiteral(item)) ? `[${printed.join(', ')}]` : `array(${printed.join(', ')})`;
		}
		if (first.type === 'token' && first.kind === '*') {
			return children.length === 1
				? '*'
				: `* ${
					this.nodes(node).flatMap((transformers) => this.nodes(transformers)).map((transformer) =>
						`<Columns${
							this.text(transformer).split(/\s/)[0].replace(/^./, (c) => c.toUpperCase()).toLowerCase().replace(
								/^./,
								(c) => c.toUpperCase(),
							)
						}Transformer>`
					).join(' ')
				}`;
		}
		if (first.type === 'token' && first.kind === 'EXISTS') return 'exists((subquery))';
		if (second?.type === 'token' && second.kind === '.') {
			if (third.type === 'token' && third.kind === '*') return '<QualifiedAsterisk>';
			const base = this.print(first);
			if (third.type === 'token' && third.kind === 'NUMBER') return `tupleElement(${base}, ${this.text(third)})`;
			const isIdentifier = /^[A-Za-z_`][\w.`]*$/.test(base) && !base.includes('(');
			return isIdentifier ? `${base}.${this.print(third)}` : `tupleElement(${base}, '${this.print(third)}')`;
		}
		if (second?.type === 'token' && second.kind === '[') {
			return `arrayElement(${this.print(first)}, ${this.print(third)})`;
		}
		if (second?.type === 'token' && second.kind === 'DOUBLE_COLON') {
			const base = this.unwrap(first);
			const isLiteral = this.isLiteral(first) && !(base.type === 'node' && base.kind === 'name');
			const value = isLiteral ? `'${this.print(first).replace(/^'(.*)'$/, '$1')}'` : this.print(first);
			return `CAST(${value}, '${this.text(third)}')`;
		}
		if (first.type === 'token' && first.kind === 'DOUBLE_AT') return `@@${this.text(second)}`;
		return this.print(first);
	}

	functionCall(node: CstNode): string {
		const head = node.children[0] as CstNode;
		const name = this.text(head.children[0]);
		const argumentLists = head.children.filter((child) =>
			child.type === 'node' && child.kind === 'function_arguments'
		) as CstNode[];
		const printList = (list: CstNode) => {
			if (this.text(list) === '*') return '*';
			const items = this.items(list).map((item) => this.print(item));
			const words = list.children[0]?.type === 'node' ? this.text(list.children[0]).toUpperCase() : '';
			return { items, isDistinct: words === 'DISTINCT' };
		};
		const lists = argumentLists.map(printList);
		const last = lists[lists.length - 1];
		const lastText = typeof last === 'string' ? last : last.items.join(', ');
		const isDistinct = typeof last !== 'string' && last.isDistinct;
		const parameters = lists.length > 1 ? `(${(lists[0] as { items: string[] }).items.join(', ')})` : '';
		const over =
			node.children.some((child) =>
					child.type === 'node' && child.kind.endsWith('over_clause') && child.children.length > 0
				)
				? ' OVER (<WindowDefinition>)'
				: '';
		return `${name}${isDistinct ? 'Distinct' : ''}${parameters}(${lastText})${over}`;
	}

	special(node: CstNode): string {
		const [keyword] = node.children;
		if (keyword.type === 'token' && keyword.kind === 'CAST_FUNCTION') {
			const asIndex = node.children.findIndex((child) => child.type === 'token' && child.kind === 'AS');
			if (asIndex > 0) return `CAST(${this.print(node.children[2])}, '${this.text(node.children[asIndex + 1])}')`;
			const items = this.items(node);
			return `CAST(${items.map((item) => this.print(item)).join(', ')})`;
		}
		return `<${this.text(keyword)}>`;
	}

	caseExpression(node: CstNode): string {
		const whens = node.children.filter((child) => child.type === 'node' && child.kind.includes('when_clause')).flatMap((
			child,
		) =>
			(child as CstNode).kind === 'when_clause'
				? [child as CstNode]
				: this.nodes(child).filter((item) => item.kind === 'when_clause')
		);
		const subject = node.children[1];
		const elseNode = node.children.find((child) => child.type === 'node' && child.kind.includes('ELSE'));
		const parts = whens.flatMap((when) => [this.print(when.children[1]), this.print(when.children[3])]);
		const elseText = elseNode !== undefined && elseNode.type === 'node' && elseNode.children.length > 0
			? this.print(elseNode.children[1])
			: 'NULL';
		const hasSubject = subject.type === 'node' && subject.children.length > 0;
		return hasSubject
			? `caseWithExpression(${this.print(subject)}, ${parts.join(', ')}, ${elseText})`
			: `multiIf(${parts.join(', ')}, ${elseText})`;
	}

	interval(node: CstNode): string {
		const [keyword, value, unit] = node.children;
		const kind = (word: string) => `toInterval${intervalFunctions[word.toUpperCase().replace(/S$/, '')] ?? word}`;
		if (keyword.type === 'token' && keyword.kind === 'INTERVAL_TEXT') {
			const pairs = [...this.text(value).slice(1, -1).matchAll(/(-?\d+)\s+(\w+)/g)].map((match) =>
				`${kind(match[2])}(${match[1]})`
			);
			return pairs.length === 1 ? pairs[0] : `tuple(${pairs.join(', ')})`;
		}
		return `${kind(this.text(unit))}(${this.print(value)})`;
	}
}

test('the parser groups the expressions of structure.json as the judge does', () => {
	const cases = readJson<{ expression: string; tree: string }[]>(join(directory, 'structure.json'));
	const failures: string[] = [];
	for (const { expression, tree } of cases) {
		const source = `SELECT ${expression}`;
		const result = parse(source);
		const error = result.errors[0];
		let printed: string;
		if (error !== undefined) printed = `error ${error.code} at ${error.start - 'SELECT '.length}`;
		else {
			const findItem = (element: CstElement): CstNode | undefined =>
				element.type === 'node'
					? (element.kind === 'aliased_expression'
						? element
						: element.children.map(findItem).find((item) => item !== undefined))
					: undefined;
			printed = new TreePrinter(source).print(findItem(result.statements[0].cst)!);
		}
		if (printed !== tree) failures.push(`${expression}: ${printed} instead of ${tree}`);
	}
	assert.deepEqual(failures, []);
	assert.equal(cases.length, 255);
});
