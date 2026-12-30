import { addAlternatives, choice, keyword, optional, rule, sequence, token } from '../../../../generator/rules.ts';
import {
	a_expr,
	BY,
	ColLabel,
	FCONST,
	ICONST,
	JOIN,
	join_qual,
	join_type,
	joined_table,
	table_ref,
	TYPE,
} from '../duckdb.ts';

/**
 * The joins of DuckDB 2.0. SHA-256 hash of the file, after `normalizeSource` in generator/upstream-hash.ts. The path is relative
 * to `dialects/duckdb/upstream/`.
 */
export const upstreamFiles = {
	'duckdb-v2.0.1/src/parser/peg/grammar/statements/select.gram':
		'8dcdf332489cea8c400a782fb642a7fbf4cd5c4adc327fb6de6eb542e9aab366',
} as const;

/** `JOIN BY (TYPE SEMI)` names the join type by a label. The transformer checks the label. */
export const joinByType = addAlternatives(
	joined_table,
	sequence(table_ref, JOIN, BY, '(', TYPE, ColLabel, ')', table_ref, join_qual),
);

export const APPROX = keyword('approx', 'unreserved', 'as label');
export const DISTANCE = keyword('distance', 'unreserved', 'as label');
export const EXACT = keyword('exact', 'unreserved', 'as label');
export const NEAREST = keyword('nearest', 'unreserved', 'as label');
export const SIMILARITY = keyword('similarity', 'unreserved', 'as label');

/**
 * NEAREST, APPROX and EXACT can be the alias of the table before them, so the token filter makes these tokens when the next
 * token decides: NEAREST before BY or a number, and APPROX or EXACT before NEAREST.
 */
export const NEAREST_LA = token('NEAREST_LA');
export const APPROX_LA = token('APPROX_LA');
export const EXACT_LA = token('EXACT_LA');

/** The number of matches is a number literal, and the transformer accepts only a positive integer. */
export const NearestMethod = rule(() => optional(choice(APPROX_LA, EXACT_LA)));
export const NearestCount = rule(() => optional(choice(ICONST, FCONST)));
export const NearestClause = rule(() =>
	sequence(NearestMethod, NEAREST_LA, NearestCount, BY, choice(DISTANCE, SIMILARITY), a_expr)
);

/** A NEAREST join takes the nearest rows of the right side by a distance or a similarity. The transformer checks the join type. */
export const nearestJoins = addAlternatives(
	joined_table,
	sequence(table_ref, JOIN, table_ref, NearestClause),
	sequence(table_ref, join_type, JOIN, table_ref, NearestClause),
);
