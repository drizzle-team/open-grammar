// A type-level test, checked by `npm run typecheck`: a second dialect builds its AST types from the shared nodes
// without a cast. It adds a field to a shared node, adds its own node, and has no field of Postgres.
import type {
	AllColumns,
	ColumnReference,
	IntegerLiteral,
	SharedBinaryExpression,
	SharedCaseExpression,
	SharedFrameBound,
	SharedFunctionCall,
	SharedSortItem,
	SharedWhenClause,
	SharedWindowDefinition,
	SharedWindowFrame,
	SharedWindowSpecification,
	StringLiteral,
} from '../../src/shared/ast/expressions.ts';
import type { DialectNodes, NodeBase } from '../../src/shared/ast/node.ts';
import type {
	SharedAlias,
	SharedAssignment,
	SharedAssignmentTarget,
	SharedCommonTableExpression,
	SharedDelete,
	SharedIndexElement,
	SharedInsert,
	SharedRelation,
	SharedReturningClause,
	SharedSelect,
	SharedSetOperation,
	SharedTarget,
	SharedUpdate,
	SharedValues,
	SharedWithClause,
} from '../../src/shared/ast/queries.ts';
import type { SharedColumnDefinition, SharedCreateTable } from '../../src/shared/ast/tables.ts';
import type { Expression as PostgresExpression, Select as PostgresSelect } from '../../src/postgres/ast/index.ts';

interface BlobLiteral extends NodeBase {
	readonly kind: 'blobLiteral';
	readonly value: string;
}

interface ExampleTypeName extends NodeBase {
	readonly kind: 'typeName';
	readonly text: string;
}

interface ExampleRelation extends SharedRelation<ExampleNodes> {
	readonly indexHint: string | null;
}

interface ExampleSelect extends SharedSelect<ExampleNodes> {
	readonly isDistinct: boolean;
}

interface ExampleSortItem extends SharedSortItem<ExampleNodes> {
	readonly direction: 'asc' | 'desc';
}

type ExampleExpression =
	| IntegerLiteral
	| StringLiteral
	| ColumnReference
	| AllColumns
	| BlobLiteral
	| SharedBinaryExpression<ExampleNodes>
	| SharedCaseExpression<ExampleNodes>
	| SharedFunctionCall<ExampleNodes>;
type ExampleSelectStatement = ExampleSelect | SharedValues<ExampleNodes> | SharedSetOperation<ExampleNodes>;
type ExampleStatement = ExampleSelectStatement | SharedInsert<ExampleNodes> | SharedUpdate<ExampleNodes> | SharedDelete<ExampleNodes> | SharedCreateTable<ExampleNodes>;

interface ExampleNodes extends DialectNodes {
	readonly node: ExampleStatement | ExampleExpression | ExampleRelation | SharedTarget<ExampleNodes> | ExampleTypeName;
	readonly statement: ExampleStatement;
	readonly expression: ExampleExpression;
	readonly selectStatement: ExampleSelectStatement;
	readonly preparableStatement: ExampleStatement;
	readonly fromItem: ExampleRelation;
	readonly alias: SharedAlias;
	readonly relation: ExampleRelation;
	readonly target: SharedTarget<ExampleNodes>;
	readonly withClause: SharedWithClause<ExampleNodes>;
	readonly commonTableExpression: SharedCommonTableExpression<ExampleNodes>;
	readonly groupingElement: ExampleExpression;
	readonly sortItem: ExampleSortItem;
	readonly typeName: ExampleTypeName;
	readonly functionArgument: ExampleExpression;
	readonly functionExpression: SharedFunctionCall<ExampleNodes>;
	readonly whenClause: SharedWhenClause<ExampleNodes>;
	readonly windowDefinition: SharedWindowDefinition<ExampleNodes>;
	readonly windowSpecification: SharedWindowSpecification<ExampleNodes>;
	readonly windowFrame: SharedWindowFrame<ExampleNodes>;
	readonly frameBound: SharedFrameBound<ExampleNodes>;
	readonly assignmentTarget: SharedAssignmentTarget;
	readonly setItem: SharedAssignment<ExampleNodes>;
	readonly returning: SharedReturningClause<ExampleNodes>;
	readonly indexElement: SharedIndexElement<ExampleNodes>;
	readonly columnConstraint: never;
	readonly tableElement: SharedColumnDefinition<ExampleNodes>;
}

declare const cst: NodeBase['cst'];
const at = { start: 0, end: 1, cst };

export const select: ExampleSelect = {
	kind: 'select',
	...at,
	isDistinct: false,
	targets: [{ kind: 'target', ...at, expression: { kind: 'blobLiteral', ...at, value: '00' }, alias: null }],
	from: [{ kind: 'relation', ...at, name: ['t'], alias: { kind: 'alias', ...at, name: 'x' }, indexHint: 'i' }],
	where: { kind: 'binaryExpression', ...at, operator: ['='], left: { kind: 'columnReference', ...at, name: ['a'] }, right: { kind: 'integerLiteral', ...at, value: 1 } },
	groupBy: [],
	having: null,
	windows: [],
	with: null,
	orderBy: [{ kind: 'sortItem', ...at, expression: { kind: 'columnReference', ...at, name: ['a'] }, direction: 'desc', nulls: null }],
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

const blobLiteral: BlobLiteral = { kind: 'blobLiteral', ...at, value: '00' };
// @ts-expect-error A blob literal is no Postgres expression.
export const blob: PostgresExpression = blobLiteral;

export function lockingOf(item: ExampleSelect | PostgresSelect): number {
	// @ts-expect-error A field of one dialect needs a check before it is read.
	item.locking;
	return 'locking' in item ? item.locking.length : 0;
}
