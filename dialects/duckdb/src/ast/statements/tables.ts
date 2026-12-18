import { AstBuildError } from '../../../../../shared/ast/errors.ts';
import type { BuildersByKind } from '../cst.ts';
import { buildDelete, buildInsert, buildMerge, buildUpdate } from '../build/dml.ts';
import {
	buildAlterDatabase,
	buildAlterObjectSchema,
	buildAlterSchema,
	buildAlterSequence,
	buildAlterTable,
	buildComment,
	buildCreateIndex,
	buildCreateMacro,
	buildCreateSchema,
	buildCreateSecret,
	buildCreateSequence,
	buildCreateTable,
	buildCreateTableAs,
	buildCreateTrigger,
	buildCreateType,
	buildCreateView,
	buildDrop,
	buildDropExtensionRepository,
	buildDropSecret,
	buildRename,
} from '../build/tables.ts';

/** The builders of the statements that define and change the objects of the catalog. */
export const tableBuilders: BuildersByKind = {
	CreateStmt: buildCreateTable,
	CreateAsStmt: buildCreateTableAs,
	ViewStmt: buildCreateView,
	IndexStmt: buildCreateIndex,
	CreateSeqStmt: buildCreateSequence,
	AlterSeqStmt: buildAlterSequence,
	CreateSchemaStmt: buildCreateSchema,
	CreateFunctionStmt: buildCreateMacro,
	CreateTypeStmt: buildCreateType,
	CreateSecretStmt: buildCreateSecret,
	DropSecretStmt: buildDropSecret,
	CreateTriggerStmt: (ctx, node) =>
		buildCreateTrigger(ctx, node, (body) => {
			switch (body.kind) {
				case 'InsertStmt':
					return buildInsert(ctx, body);
				case 'UpdateStmt':
					return buildUpdate(ctx, body);
				case 'DeleteStmt':
					return buildDelete(ctx, body);
				case 'MergeIntoStmt':
					return buildMerge(ctx, body);
				default:
					throw new AstBuildError(`A trigger cannot run ${body.kind}.`);
			}
		}),
	DropStmt: buildDrop,
	DropExtensionRepositoryStmt: buildDropExtensionRepository,
	AlterTableStmt: buildAlterTable,
	AlterObjectSchemaStmt: buildAlterObjectSchema,
	RenameStmt: buildRename,
	AlterSchemaStmt: buildAlterSchema,
	AlterDatabaseStmt: buildAlterDatabase,
	CommentOnStmt: buildComment,
};

