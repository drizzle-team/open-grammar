// Adds the table option TABLESPACE name COMPRESSED, with the new unreserved keyword COMPRESSED.
import { addAlternatives, keyword, sequence } from '../../../generator/rules.ts';
import { name, OptTableSpace, TABLESPACE } from '../../../grammar/postgres.ts';

export const COMPRESSED = keyword('compressed', 'unreserved', 'bare label');

export const compressedTableSpace = addAlternatives(OptTableSpace, sequence(TABLESPACE, name, COMPRESSED));
