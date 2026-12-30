import { addAlternatives, sequence } from '../../../../generator/rules.ts';
import {
	access_method_clause,
	CREATE,
	EXISTS,
	IF,
	INDEX,
	index_name,
	index_params,
	IndexStmt,
	NOT,
	ON,
	opt_concurrently,
	opt_index_name,
	opt_reloptions,
	opt_unique,
	qualified_name,
	where_clause,
} from '../duckdb.ts';
import { SchemaTemporary } from './schemas.ts';

/**
 * The temporary indexes of the PEG grammar, which the transformer rejects. SHA-256 hash of the file, after `normalizeSource`
 * in generator/upstream-hash.ts. The path is relative to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/create_index.gram':
		'92a826c0e47d1ce589aad1d1cc0908da7a4877940b167ff5f7d3e8f07ab7bec5',
} as const;

export const temporaryIndexes = addAlternatives(
	IndexStmt,
	sequence(
		CREATE,
		SchemaTemporary,
		opt_unique,
		INDEX,
		opt_concurrently,
		opt_index_name,
		ON,
		qualified_name,
		access_method_clause,
		'(',
		index_params,
		')',
		opt_reloptions,
		where_clause,
	),
	sequence(
		CREATE,
		SchemaTemporary,
		opt_unique,
		INDEX,
		opt_concurrently,
		IF,
		NOT,
		EXISTS,
		index_name,
		ON,
		qualified_name,
		access_method_clause,
		'(',
		index_params,
		')',
		opt_reloptions,
		where_clause,
	),
);
