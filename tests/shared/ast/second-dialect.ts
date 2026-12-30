// A type-level test, checked by `npm run typecheck`: a second dialect builds its AST types from the shared fields
// without a cast. It adds a field to a shared node, adds its own node, and has no field of Postgres.
import type {
	Expression as PostgresExpression,
	Select as PostgresSelect,
} from '../../../dialects/postgres/src/ast/index.ts';
import {
	allColumns,
	columnReference,
	integerLiteral,
	sharedBinaryExpression,
	sharedCase,
	sharedFrameBound,
	sharedFunctionCall,
	sharedSortItem,
	sharedWhenClause,
	sharedWindowDefinition,
	sharedWindowFrame,
	sharedWindowSpecification,
	stringLiteral,
	windowReference,
} from '../../../shared/ast/expressions.ts';
import { defineNodes, type NodeFrom, type NodeTypesOf } from '../../../shared/ast/node-schema.ts';
import type { NodeBase } from '../../../shared/ast/node.ts';
import {
	sharedAlias,
	sharedCommonTableExpression,
	sharedRelation,
	sharedSelect,
	sharedSetOperation,
	sharedTarget,
	sharedValues,
	sharedWith,
} from '../../../shared/ast/queries.ts';

const schema = defineNodes({
	groups: {
		expression: [
			'integerLiteral',
			'stringLiteral',
			'columnReference',
			'allColumns',
			'blobLiteral',
			'binaryExpression',
			'case',
			'functionCall',
		],
		selectStatement: ['select', 'values', 'setOperation'],
		preparableStatement: ['selectStatement'],
		fromItem: ['relation'],
		groupingElement: ['expression'],
		functionArgument: ['expression'],
		windowTarget: ['windowReference', 'windowSpecification'],
	},
	nodes: {
		allColumns,
		columnReference,
		integerLiteral,
		stringLiteral,
		windowReference,
		blobLiteral: { value: 'string' },
		binaryExpression: sharedBinaryExpression,
		case: sharedCase,
		whenClause: sharedWhenClause,
		functionCall: sharedFunctionCall,
		windowDefinition: sharedWindowDefinition,
		windowSpecification: sharedWindowSpecification,
		windowFrame: sharedWindowFrame,
		frameBound: sharedFrameBound,
		sortItem: { ...sharedSortItem, direction: ['asc', 'desc'] },
		alias: sharedAlias,
		relation: { ...sharedRelation, indexHint: 'string?' },
		select: { ...sharedSelect, isDistinct: 'boolean' },
		values: sharedValues,
		setOperation: sharedSetOperation,
		target: sharedTarget,
		with: sharedWith,
		commonTableExpression: sharedCommonTableExpression,
	},
});

type Schema = typeof schema;
type ExampleNodes = { readonly [Kind in keyof Schema['nodes']]: NodeFrom<Kind, Schema['nodes'][Kind], ExampleTypes> };
interface ExampleTypes extends ExampleNodes {
	readonly expression: ExampleTypes[Schema['groups']['expression'][number]];
	readonly selectStatement: ExampleTypes[Schema['groups']['selectStatement'][number]];
	readonly preparableStatement: ExampleTypes['selectStatement'];
	readonly fromItem: ExampleTypes['relation'];
	readonly groupingElement: ExampleTypes['expression'];
	readonly functionArgument: ExampleTypes['expression'];
	readonly windowTarget: ExampleTypes['windowReference' | 'windowSpecification'];
}
type Checked<Types extends NodeTypesOf<Schema> = ExampleTypes> = Types;
type ExampleSelect = Checked['select'];

declare const cst: NodeBase['cst'];
const at = { start: 0, end: 1, cst };

export const select: ExampleSelect = {
	kind: 'select',
	...at,
	isDistinct: false,
	targets: [{ kind: 'target', ...at, expression: { kind: 'blobLiteral', ...at, value: '00' }, alias: null }],
	from: [{ kind: 'relation', ...at, name: ['t'], alias: { kind: 'alias', ...at, name: 'x' }, indexHint: 'i' }],
	where: {
		kind: 'binaryExpression',
		...at,
		operator: ['='],
		left: { kind: 'columnReference', ...at, name: ['a'] },
		right: { kind: 'integerLiteral', ...at, value: 1 },
	},
	groupBy: [],
	having: null,
	windows: [],
	with: null,
	orderBy: [{
		kind: 'sortItem',
		...at,
		expression: { kind: 'columnReference', ...at, name: ['a'] },
		direction: 'desc',
	}],
	limit: null,
	offset: null,
};

/** A function for the construct that both dialects share. */
export function relationNames(item: ExampleSelect | PostgresSelect): string[] {
	return item.from.flatMap((from) => (from.kind === 'relation' ? [from.name.join('.')] : []));
}

relationNames(select);

// @ts-expect-error The second dialect has no locking clause of Postgres.
export const locking = select.locking;

const blobLiteral: Checked['blobLiteral'] = { kind: 'blobLiteral', ...at, value: '00' };
// @ts-expect-error A blob literal is no Postgres expression.
export const blob: PostgresExpression = blobLiteral;

export function lockingOf(item: ExampleSelect | PostgresSelect): number {
	// @ts-expect-error A field of one dialect needs a check before it is read.
	item.locking;
	return 'locking' in item ? item.locking.length : 0;
}
