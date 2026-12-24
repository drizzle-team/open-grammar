import type { DialectNodes } from '../../../../../shared/ast/node.ts';
import type { AdministrationNode } from './administration.ts';
import type { DefinitionNode } from './definitions.ts';
import type {
	ColumnTransformer,
	Expression,
	ExpressionNode,
	FrameBound,
	FunctionArgument,
	FunctionCall,
	SortItem,
	TypeName,
	WhenClause,
	WindowDefinition,
	WindowFrame,
	WindowSpecification,
} from './expressions.ts';
import type { Alias, AssignmentTarget, CommonTableExpression, FromItem, GroupingElement, QueryNode, Relation, SelectStatement, Target, WithClause } from './queries.ts';
import type { SecurityNode } from './security.ts';
import type { SessionStatement } from './sessions.ts';
import type { Parallel, Statement } from './statement.ts';
import type { ColumnDefinition, TableConstraint, TableNode } from './tables.ts';

/** Every node of the ClickHouse AST. */
export type AstNode = ExpressionNode | QueryNode | TableNode | DefinitionNode | AdministrationNode | SecurityNode | SessionStatement | Parallel;

/** The node types of ClickHouse for the shared nodes (ADR 0006). */
export interface ClickhouseNodes extends DialectNodes {
	readonly node: AstNode;
	readonly statement: Statement;
	readonly expression: Expression;
	readonly selectStatement: SelectStatement;
	readonly preparableStatement: SelectStatement;
	readonly explainableStatement: Statement;
	readonly fromItem: FromItem;
	readonly alias: Alias;
	readonly relation: Relation;
	readonly target: Target;
	readonly withClause: WithClause;
	readonly commonTableExpression: CommonTableExpression;
	readonly groupingElement: GroupingElement;
	readonly sortItem: SortItem;
	readonly typeName: TypeName;
	readonly functionArgument: FunctionArgument;
	readonly functionExpression: FunctionCall;
	readonly whenClause: WhenClause;
	readonly windowDefinition: WindowDefinition;
	readonly windowSpecification: WindowSpecification;
	readonly windowFrame: WindowFrame;
	readonly frameBound: FrameBound;
	readonly assignmentTarget: AssignmentTarget;
	readonly setItem: import('./queries.ts').Assignment;
	readonly returning: never;
	readonly indexElement: import('./definitions.ts').IndexElement;
	readonly columnDefinition: ColumnDefinition;
	readonly tableConstraint: TableConstraint;
}

export type { ColumnTransformer };
