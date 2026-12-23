import type { SchemaDescription } from '../../../../shared/names/index.ts';
import { expression, indexElement } from './ast.ts';
import { normalize, type NormalizeContext } from './compare.ts';
import { namesIn, type TextNames } from './names.ts';
import { parse, parseAst } from './parse.ts';
import { isSameTree, resolvedQuery } from './resolve.ts';

export type * from '../../../../shared/parser/types.ts';
export type * from '../ast/types/expressions.ts';
export type * from '../ast/types/node.ts';
export type { AstNode } from '../ast/types/nodes.ts';
export type * from '../ast/types/options.ts';
export type * from '../ast/types/queries.ts';
export type { CreatePolicy, RoleSpecification } from '../ast/types/access.ts';
export type {
	CheckConstraint,
	ColumnCheck,
	ColumnConstraintAttribute,
	ColumnConstraintClause,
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
	IdentityGenerationOption,
	NotNullConstraint,
	PrimaryKeyConstraint,
	ReferentialAction,
	RelationPersistence,
	SequenceCycle,
	SequenceDataType,
	SequenceNameOption,
	SequenceNumberOption,
	SequenceOption,
	SequenceOwnedBy,
	SequencePersistence,
	TableConstraint,
	UniqueConstraint,
} from '../ast/types/tables.ts';
export { AstBuildError } from '../../../../shared/ast/errors.ts';
export * as ast from './ast.ts';
export { isSameAst, isSameNode, type SameAstOptions } from './compare.ts';
export type { AstDefinition } from './definition.ts';
export { parse, parseAst, type ParsedAst, type QueryStatement } from './parse.ts';
export { tokenize, tokenValue } from '../lexer.ts';
export { childrenOf, walk, type KindVisitor, type NodeLike, type NodeOfKind, type NodePath, type VisitFunction, type VisitResult, type Visitor } from '../utils/ast.ts';
export { applyEdits, type TextEdit } from '../../../../shared/ast/edits.ts';
export * as utils from '../utils/index.ts';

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

export type { SchemaColumn, SchemaDescription, SchemaNamespace, SchemaRelation } from '../../../../shared/names/index.ts';

export interface SameQueryOptions {
	/** The tables of the database with their columns in order. It gives the columns of `*` and the table of a column without a qualifier. */
	readonly schema?: SchemaDescription;
}

/**
 * True if the two queries mean the same, for example the query of a view as the schema has it and as `pg_get_viewdef` gives it.
 * Postgres stores `*` as the list of columns, puts the relation before the name of a column, gives every output column
 * its name and adds casts. These rewrites make no difference. The result is null, which means that the comparison cannot
 * tell, if a text has a syntax error or is no single query, or if the schema description does not say what a name means.
 * Decide what null means for the caller before you use the result as a condition, because `!isSameQuery(...)` treats null as a difference.
 *
 * @example
 * isSameQuery('select * from users', 'SELECT id, name FROM users', { schema }); // true
 * isSameQuery('select id from users where id > 1', 'SELECT id FROM users WHERE id > 2'); // false
 * isSameQuery('select * from users', 'SELECT id FROM users'); // null
 * const canKeepView = isSameQuery(left, right) !== false; // keeps the view unless a difference is known
 * const isUnchanged = isSameQuery(left, right) === true; // needs proof that the queries are the same
 */
export function isSameQuery(left: string, right: string, options: SameQueryOptions = {}): boolean | null {
	const treeOf = (source: string): unknown | null => {
		const statement = parse(source).ast;
		if (statement === null || statement.kind === 'createView' || statement.kind === 'createMaterializedView') return null;
		const resolved = resolvedQuery(statement, options.schema);
		if (resolved === null) return null;
		const context: NormalizeContext = { columnTypes: {}, table: undefined, renamedColumns: {}, tablesByAlias: new Map() };
		const tree = normalize(resolved, context);
		// A subquery can use a column before the FROM clause that gives the alias, so the aliases need a second walk.
		return context.tablesByAlias.size > 0 ? normalize(tree, context) : tree;
	};
	const leftTree = treeOf(left);
	const rightTree = treeOf(right);
	if (leftTree === null || rightTree === null) return null;
	return isSameTree(leftTree, rightTree);
}
