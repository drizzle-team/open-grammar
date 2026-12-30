import { buildAst, libsqlAstBuilder } from '../../dialects/libsql/src/ast/index.ts';
import { schema } from '../../dialects/libsql/src/ast/schema.ts';
import { parse, tokenize } from '../../dialects/libsql/src/dialect.ts';
import { createDocument } from '../../dialects/libsql/src/document.ts';
import { format, formatText } from '../../dialects/libsql/src/format.ts';
import { tables } from '../../dialects/libsql/src/generated/tables.ts';
import { AstNotImplementedError } from '../../shared/ast/errors.ts';
import type { DialectKit } from '../kit/dialect.ts';
import { nodeTableOf } from '../kit/node-schema.ts';
import { sqliteAuditRules } from '../sqlite/kit.ts';
import { readAnswers } from './conformance/oracle.ts';

export const kit: DialectKit = {
	name: 'libsql',
	/** The statements of the stored answers of the libsql package. */
	corpus: () => readAnswers().map(([sql, answer]) => ({ sql, options: {}, isAccepted: answer === true })),
	parse: (sql) => parse(sql),
	tokenize: (sql) => tokenize(sql),
	createDocument: (sql) => createDocument(sql),
	buildAst: (sql, statement) => buildAst(sql, statement),
	isNotImplemented: (error) => error instanceof AstNotImplementedError,
	format,
	formatText,
	tables,
	nodeTable: nodeTableOf(schema),
	audit: sqliteAuditRules(tables, libsqlAstBuilder, [
		{
			name: 'type of the old column',
			reason:
				'In `ALTER TABLE t ALTER COLUMN a type TO definition`, libSQL passes only the name of the old column to libsqlAlterAlterColumn.',
			applies: (token) => {
				const index = token.ancestors.findIndex((node) => node.kind === 'columnname');
				const isFirstColumn = index > 0
					&& token.ancestors[index - 1].children.find((child) => child.kind === 'columnname')
						=== token.ancestors[index];
				return isFirstColumn && token.ancestors.some((node) => node.kind === 'typetoken');
			},
			alternatives: () => [],
		},
	]),
	sharedNodeDifferences: {
		'with a as (select 1), b as (select column_one, column_two from some_table where column_one is not null) select * from a, b where exists (select 1 from b)':
			'SQLite reads a comma in FROM as a join.',
		'select -1, - -1, a - -1, +b, count(*), f(a, b), t.*, x in (1, 2), x not in (select 1)':
			'Postgres folds a minus before a number into the number, as Postgres does, so `- -1` is the number 1.',
	},
};
