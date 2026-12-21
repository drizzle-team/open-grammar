import type { SchemaDescription } from '../../../../shared/names/index.ts';
import type { AstNode } from '../ast/types/nodes.ts';
import { analyze } from '../utils/names.ts';

type Node = { readonly kind: string; readonly [field: string]: unknown };

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).kind === 'string';

const namelessKinds = new Set([
	'integerLiteral', 'numericLiteral', 'stringLiteral', 'booleanLiteral', 'nullLiteral', 'bitStringLiteral', 'parameter', 'binaryExpression', 'unaryExpression',
	'and', 'or', 'not', 'nullTest', 'booleanTest', 'distinctFrom', 'like', 'similarTo', 'between', 'inList', 'inSubquery', 'subqueryComparison', 'arrayComparison',
]);
const ownNames: Readonly<Record<string, string>> = {
	nullIf: 'nullif', coalesce: 'coalesce', greatest: 'greatest', least: 'least', exists: 'exists', arraySubquery: 'array', arrayConstructor: 'array', row: 'row', grouping: 'grouping',
	extract: 'extract', position: 'position', substring: 'substring', overlay: 'overlay', normalize: 'normalize', atTimeZone: 'timezone', atLocal: 'timezone',
};

interface ColumnName {
	readonly name: string;
	/** A weak name gives way to the type name of a cast around the expression. */
	readonly isWeak: boolean;
}

/**
 * The name that Postgres gives an output column without an alias. Null means that the expression gives no name,
 * and the column is then `?column?`. Undefined means that the rule for this expression is not known here.
 */
function columnNameOf(expression: Node): ColumnName | null | undefined {
	const strong = (name: string): ColumnName => ({ name, isWeak: false });
	if (namelessKinds.has(expression.kind)) return null;
	if (Object.hasOwn(ownNames, expression.kind)) return strong(ownNames[expression.kind]);
	switch (expression.kind) {
		case 'columnReference':
		case 'functionCall':
			return strong((expression.name as readonly string[]).at(-1) as string);
		case 'sqlValueFunction':
			return strong((expression.function as string).replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`));
		case 'trim':
			return strong({ both: 'btrim', leading: 'ltrim', trailing: 'rtrim' }[expression.side as 'both' | 'leading' | 'trailing']);
		case 'collate':
			return columnNameOf(expression.expression as Node);
		case 'indirection': {
			const field = (expression.path as readonly Node[]).filter((step) => step.kind === 'fieldSelection').at(-1);
			return field ? strong(field.name as string) : columnNameOf(expression.base as Node);
		}
		case 'cast': {
			const inner = columnNameOf(expression.expression as Node);
			if (inner === undefined || (inner !== null && !inner.isWeak)) return inner;
			return { name: ((expression.type as Node).name as readonly string[]).at(-1) as string, isWeak: true };
		}
		case 'case': {
			const result = expression.defaultResult === null ? null : columnNameOf(expression.defaultResult as Node);
			if (result === undefined || (result !== null && !result.isWeak)) return result;
			return { name: 'case', isWeak: true };
		}
		case 'scalarSubquery': {
			const query = expression.query as Node;
			const targets = query.kind === 'select' ? (query.targets as readonly Node[]) : [];
			if (targets.length !== 1 || (targets[0].expression as Node).kind === 'allColumns') return undefined;
			if (targets[0].alias !== null) return strong(targets[0].alias as string);
			const inner = columnNameOf(targets[0].expression as Node);
			return inner == null ? inner : strong(inner.name);
		}
		default:
			return undefined;
	}
}

/** The query without the aliases of its output columns. A set operation takes the names of its columns from its first query only. */
const withoutAliases = (query: Record<string, unknown>): Record<string, unknown> => {
	if (query.kind === 'setOperation') return { ...query, left: withoutAliases(query.left as Record<string, unknown>), right: withoutAliases(query.right as Record<string, unknown>) };
	if (query.kind !== 'select') return query;
	return { ...query, targets: (query.targets as readonly Record<string, unknown>[]).map((target) => ({ ...target, alias: null })) };
};

const mergesColumns = (item: Node): boolean =>
	item.kind === 'join' && (item.isNatural === true || (item.using as readonly string[]).length > 0 || mergesColumns(item.left as Node) || mergesColumns(item.right as Node));

/**
 * The statement in the form that Postgres stores for a view: every column has the name of its relation before it,
 * `*` is the list of its columns, and every output column has its name as the alias. The result has no positions.
 * It is null if the statement and the schema description do not say what a name means.
 */
export function resolvedQuery(statement: AstNode, schema: SchemaDescription | undefined): unknown | null {
	const analysis = analyze(statement, { schema });
	const searchPath = schema?.searchPath ?? ['public'];
	let isKnown = true;
	const unknown = <T>(value: T): T => {
		isKnown = false;
		return value;
	};

	const columnOf = (node: Node): Node => {
		const resolution = analysis.resolve(node as never);
		const name = node.name as readonly string[];
		if (resolution.kind === 'output' || resolution.kind === 'wholeRow') return node;
		if (resolution.kind === 'column') {
			const relation = resolution.relation.referenceName;
			return relation === null ? unknown(node) : { ...node, name: [relation, resolution.column, ...resolution.fields] };
		}
		if (resolution.kind !== 'unknown') return unknown(node);
		// A name with a qualifier needs no column list. A name without one belongs to the only relation of a query without an outer query.
		if (name.length === 2) return node;
		const scope = analysis.scopeOf(node as never);
		const relation = scope !== null && scope.parent === null && scope.relations.length === 1 ? scope.relations[0].referenceName : null;
		return name.length === 1 && relation !== null ? { ...node, name: [relation, name[0]] } : unknown(node);
	};

	const columnsOf = (target: Node): Node[] => {
		const resolution = analysis.resolve(target.expression as never);
		const scope = analysis.scopeOf(target.expression as never);
		if (resolution.kind !== 'allColumns' || scope === null || ((scope.node as unknown as Node).from as readonly Node[] | undefined ?? []).some(mergesColumns)) return unknown([]);
		return resolution.relations.flatMap((relation) => {
			const name = relation.referenceName;
			if (name === null || !relation.isComplete || relation.kind === 'join') return unknown([]);
			return relation.columns.map((column) => ({ kind: 'target', expression: { kind: 'columnReference', name: [name, column] }, alias: column }));
		});
	};

	const walk = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.flatMap((item) => (isNode(item) && item.kind === 'target' && isNode(item.expression) && item.expression.kind === 'allColumns' ? columnsOf(item) : [walk(item)]));
		if (typeof value !== 'object' || value === null) return value;
		if (isNode(value) && value.kind === 'columnReference') return columnOf(value);
		const node: Record<string, unknown> = {};
		for (const [field, child] of Object.entries(value)) {
			if (field !== 'start' && field !== 'end' && field !== 'cst') node[field] = walk(child);
		}
		if (node.kind === 'target' && node.alias === null) {
			const name = columnNameOf((value as Node).expression as Node);
			node.alias = name === undefined ? unknown(null) : (name?.name ?? '?column?');
		}
		return rewritten(value as Node, node);
	};

	/** The walked node after the rewrites that need the node before the walk. */
	const rewritten = (original: Node, node: Record<string, unknown>): unknown => {
		switch (node.kind) {
			case 'setOperation':
				return { ...node, right: withoutAliases(node.right as Record<string, unknown>) };
			// Postgres stores these in another form, which is not built here.
			case 'similarTo':
			case 'lockingClause':
				return unknown(node);
			case 'join':
				return node.isNatural === true ? unknown(node) : node;
			case 'functionSource': {
				// Postgres stores `f() g` as `f() g(g)`.
				const alias = node.alias as Node | null;
				const columns = (alias?.columns ?? []) as readonly string[];
				return alias !== null && columns.length === 1 && columns[0] === alias.name ? { ...node, alias: { ...alias, columns: [] } } : node;
			}
			case 'relation': {
				const name = node.name as readonly string[];
				const alias = node.alias as Node | null;
				// Postgres stores a column alias list with a name for every column of the table.
				if (alias !== null && (alias.columns as readonly string[]).length > 0) return unknown(node);
				return name.length === 2 && searchPath.includes(name[0]) ? { ...node, name: name.slice(1) } : node;
			}
			case 'select': {
				// Postgres stores the expression of the output column in place of its number or its name.
				const outputOf = (before: Node, after: unknown): unknown => {
					if (before.kind === 'integerLiteral') return ((node.targets as readonly Node[])[(before.value as number) - 1]?.expression) ?? unknown(after);
					if (before.kind !== 'columnReference') return after;
					const resolution = analysis.resolve(before as never);
					return resolution.kind === 'output' && resolution.target !== null ? walk(resolution.target.expression) : after;
				};
				return {
					...node,
					groupBy: (original.groupBy as readonly Node[]).map((item, index) => outputOf(item, (node.groupBy as readonly unknown[])[index])),
					orderBy: (original.orderBy as readonly Node[]).map((item, index) => ({ ...(node.orderBy as readonly Node[])[index], expression: outputOf(item.expression as Node, (node.orderBy as readonly Node[])[index].expression) })),
				};
			}
			default:
				return node;
		}
	};

	const tree = walk(statement);
	return isKnown ? tree : null;
}

interface Moment {
	readonly fields: string;
	/** The same point in time as a text in UTC, or null for a text without a time zone. */
	readonly instant: string | null;
}

export function momentOf(text: string): Moment | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)?$/i.exec(text.trim());
	if (match === null) return null;
	const [, year, month, day, hour = '00', minute = '00', second = '00', fraction = '', utc, sign, offsetHours, offsetMinutes = '00'] = match;
	const part = fraction.replace(/0+$/, '');
	const fields = `${year}-${month}-${day} ${hour}:${minute}:${second}${part === '' ? '' : `.${part}`}`;
	if (utc === undefined && sign === undefined) return { fields, instant: null };
	const offset = sign === undefined ? 0 : (sign === '-' ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes));
	const utcTime = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)) - offset * 60_000).toISOString();
	return { fields, instant: `${utcTime.slice(0, 10)} ${utcTime.slice(11, 19)}${part === '' ? '' : `.${part}`}+00` };
}

/** True for two spellings of one date or time. Postgres stores such a literal with the time and with the time zone of the session. */
function isSameMoment(left: string, right: string): boolean {
	const first = momentOf(left);
	const second = momentOf(right);
	if (first === null || second === null) return false;
	return first.instant !== null && second.instant !== null ? first.instant === second.instant : first.fields === second.fields;
}

const numberKinds = new Set(['integerLiteral', 'numericLiteral']);

function numberOf(node: Record<string, unknown>): number | null {
	if (numberKinds.has(node.kind as string)) return Number(node.value);
	return node.kind === 'stringLiteral' && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(node.value as string) ? Number(node.value) : null;
}

/**
 * True if two normalized trees mean the same query. A cast that only one side has makes no difference, unless it is
 * the whole expression of an output column: Postgres adds a cast where an operator or a function needs another type.
 */
export function isSameTree(left: unknown, right: unknown, isOutput = false): boolean {
	if (Array.isArray(left) || Array.isArray(right)) {
		return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => isSameTree(item, right[index]));
	}
	if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) return left === right;
	const first = left as Record<string, unknown>;
	const second = right as Record<string, unknown>;
	if (!isOutput && first.kind === 'cast' && second.kind !== 'cast') return isSameTree(first.expression, second);
	if (!isOutput && second.kind === 'cast' && first.kind !== 'cast') return isSameTree(first, second.expression);
	// Postgres stores a negative number and a number with an exponent as a text with a cast.
	if (numberKinds.has(first.kind as string) || numberKinds.has(second.kind as string)) {
		const [one, other] = [numberOf(first), numberOf(second)];
		return one !== null && one === other;
	}
	if (first.kind === 'stringLiteral' && second.kind === 'stringLiteral' && first.value !== second.value) return isSameMoment(first.value as string, second.value as string);
	const fields = Object.keys(first);
	return fields.length === Object.keys(second).length && fields.every((field) => Object.hasOwn(second, field) && isSameTree(first[field], second[field], first.kind === 'target' && field === 'expression'));
}
