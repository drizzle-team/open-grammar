import { addAlternatives, sequence, token } from '../../../../generator/rules.ts';
import { a_expr, parse_toplevel } from '../postgres.ts';

/** The start token of the parse of one expression, as `MODE_TYPE_NAME` is the start token of the parse of one type name. */
export const MODE_EXPRESSION = token('MODE_EXPRESSION');

export const expressionClause = addAlternatives(parse_toplevel, sequence(MODE_EXPRESSION, a_expr));
