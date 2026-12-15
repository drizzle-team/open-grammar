// Adds the table option TABLESPACE name COMPRESSED, with the new unreserved keyword COMPRESSED.
import { addAlternatives, keyword, sequence } from '../../../generator/rules.ts';
import { name } from '../../../grammar/postgres/names.ts';
import { OptTableSpace } from '../../../grammar/postgres/statements-create-table.ts';
import { TABLESPACE } from '../../../grammar/postgres/tokens.ts';

export const COMPRESSED = keyword('compressed', 'unreserved', 'bare label');

export const compressedTableSpace = addAlternatives(OptTableSpace, sequence(TABLESPACE, name, COMPRESSED));
