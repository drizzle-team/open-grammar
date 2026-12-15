import { buildDelete, buildInsert, buildMerge, buildUpdate } from '../build/dml.ts';
import { buildSelectStatement } from '../build/queries.ts';
import { registerStatementBuilder } from '../registry.ts';

registerStatementBuilder('SelectStmt', buildSelectStatement);
registerStatementBuilder('InsertStmt', buildInsert);
registerStatementBuilder('UpdateStmt', buildUpdate);
registerStatementBuilder('DeleteStmt', buildDelete);
registerStatementBuilder('MergeStmt', buildMerge);
