import { addAlternatives, sequence, token } from '../../../../generator/rules.ts';
import { a_expr, index_elem, parse_toplevel, TableConstraint } from '../postgres.ts';

/** The start token of the parse of one expression, as `MODE_TYPE_NAME` is the start token of the parse of one type name. */
export const MODE_EXPRESSION = token('MODE_EXPRESSION');

export const expressionClause = addAlternatives(parse_toplevel, sequence(MODE_EXPRESSION, a_expr));

/** The start token of the parse of one column of an index. */
export const MODE_INDEX_ELEMENT = token('MODE_INDEX_ELEMENT');

export const indexElementClause = addAlternatives(parse_toplevel, sequence(MODE_INDEX_ELEMENT, index_elem));

/** The start token of the parse of one constraint of a table. */
export const MODE_TABLE_CONSTRAINT = token('MODE_TABLE_CONSTRAINT');

export const tableConstraintClause = addAlternatives(parse_toplevel, sequence(MODE_TABLE_CONSTRAINT, TableConstraint));
