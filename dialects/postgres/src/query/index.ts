import { expression, indexElement } from './ast.ts';
import { namesIn, type TextNames } from './names.ts';
import { parse, parseAst } from './parse.ts';

export { applyEdits, type TextEdit } from '../../../../shared/ast/edits.ts';
export { AstBuildError } from '../../../../shared/ast/errors.ts';
export type * from '../../../../shared/parser/types.ts';
export type { CreatePolicy, RoleSpecification } from '../ast/types/access.ts';
export type * from '../ast/types/expressions.ts';
export type * from '../ast/types/node.ts';
export type { AstNode } from '../ast/types/nodes.ts';
export type * from '../ast/types/options.ts';
export type * from '../ast/types/queries.ts';
export type {
	CheckConstraint,
	ColumnCheck,
	ColumnDefault,
	ColumnDefinition,
	ColumnForeignKey,
	ColumnGenerated,
	ColumnIdentity,
	ColumnNotNull,
	ColumnNull,
	ColumnPrimaryKey,
	ColumnUnique,
	ConstraintDeferral,
	CreateIndex,
	CreateMaterializedView,
	CreateView,
	ExclusionConstraint,
	ExclusionElement,
	ForeignKeyConstraint,
	ForeignKeyMatch,
	IdentityGeneration,
	NotNullConstraint,
	PrimaryKeyConstraint,
	ReferentialAction,
	RelationPersistence,
	SequenceOptions,
	TableConstraint,
	UniqueConstraint,
} from '../ast/types/tables.ts';
export { tokenize, tokenValue } from '../lexer.ts';
export {
	type AstNodeKind,
	childrenOf,
	type KindVisitor,
	nodeFrom,
	type NodeLike,
	type NodeOfKind,
	type NodePath,
	rewrite,
	type RewriteRules,
	type VisitFunction,
	type Visitor,
	type VisitResult,
	walk,
} from '../utils/ast.ts';
export * as utils from '../utils/index.ts';
export * as ast from './ast.ts';
export type { AstDefinition } from './definition.ts';
export { buildAst, parse, parseAst, type ParsedAst, type QueryStatement } from './parse.ts';

export type { TextNames } from './names.ts';

/**
 * Reads the names of a text. A `query` is one query or one view definition. An `expression` is one expression or one
 * column of an index, such as `lower(email) desc`. The result is null for a text with a syntax error.
 *
 * @example
 * readNames('query', 'select id from app.users')?.relations; // [['app', 'users']]
 * readNames('expression', "nextval('seq') + price")?.sequences; // ['seq']
 */
export function readNames(kind: 'query' | 'expression', source: string): TextNames | null {
	try {
		if (kind === 'expression') {
			const node = parseAst(source, expression).ast ?? parseAst(source, indexElement).ast;
			return node === null ? null : namesIn(node);
		}
		const { ast } = parse(source);
		return ast === null ? null : namesIn(ast);
	} catch {
		return null;
	}
}

export type {
	SchemaColumn,
	SchemaDescription,
	SchemaNamespace,
	SchemaRelation,
} from '../../../../shared/names/index.ts';
