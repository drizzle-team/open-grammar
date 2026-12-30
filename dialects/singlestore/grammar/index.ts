import { defineGrammar } from '../../../generator/rules.ts';
import { grammar as mysql } from '../../mysql/grammar/index.ts';
import * as administration from './changes/administration.ts';
import * as expressions from './changes/expressions.ts';
import * as keywords from './changes/keywords.ts';
import * as pipelines from './changes/pipelines.ts';
import * as programs from './changes/programs.ts';
import * as tables from './changes/tables.ts';

/** The grammar of the SingleStore dialect: the grammar of the MySQL dialect with the syntax that SingleStore adds. */
export const grammar = defineGrammar({
	base: mysql,
	changes: [administration, expressions, keywords, pipelines, programs, tables],
});
