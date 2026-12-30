// Adds the table option TABLESPACE name COMPRESSED, with the new unreserved keyword COMPRESSED.
import { name, OptTableSpace, TABLESPACE } from '../../../../dialects/postgres/grammar/postgres.ts';
import { addAlternatives, keyword, sequence } from '../../../../generator/rules.ts';

export const COMPRESSED = keyword('compressed', 'unreserved', 'bare label');

export const compressedTableSpace = addAlternatives(OptTableSpace, sequence(TABLESPACE, name, COMPRESSED));
